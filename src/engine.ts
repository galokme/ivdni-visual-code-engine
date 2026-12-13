import { lstat, readFile, writeFile, rename, unlink, chmod } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { createTwoFilesPatch } from 'diff';
import { digest, instrument, replacement, validate } from './source.js';
import type { Edit, Plan, Site, Target, Manifest, History } from './contracts.js';

interface Image {
  file: string;
  before: string;
  after: string;
}
interface RecordSet {
  plan: Plan;
  images: Image[];
}
export async function checkedPath(root: string, file: string) {
  if (
    !file ||
    file.includes(':') ||
    path.isAbsolute(file) ||
    file.split(/[\\/]/).some((p) => !p || p === '..' || p.startsWith('.') || p === 'node_modules') ||
    !/[.](tsx|jsx|css)$/.test(file)
  )
    throw Error('OUTSIDE_PROJECT');
  let current = path.resolve(root);
  if ((await lstat(current)).isSymbolicLink()) throw Error('SYMLINK_ROOT');
  for (const part of file.split(/[\\/]/)) {
    current = path.join(current, part);
    if ((await lstat(current)).isSymbolicLink()) throw Error('SYMLINK_PATH');
  }
  if (!(await lstat(current)).isFile()) throw Error('NOT_FILE');
  return current;
}
async function atomic(root: string, file: string, expected: string, next: string) {
  const name = await checkedPath(root, file),
    temp = name + '.' + randomUUID() + '.tmp';
  const mode = (await lstat(name)).mode & 0o777;
  await writeFile(temp, next, { flag: 'wx', mode: 0o600 });
  try {
    await chmod(temp, mode);
    if ((await readFile(await checkedPath(root, file), 'utf8')) !== expected)
      throw Error('WRITE_CONFLICT: ' + file);
    await rename(temp, name);
  } finally {
    await unlink(temp).catch(() => {});
  }
}
async function commit(root: string, images: Image[], reverse: boolean) {
  const batch = images.map(({ file, before, after }) =>
    reverse ? { file, before: after, after: before } : { file, before, after },
  );
  for (const { file, before } of batch) {
    if ((await readFile(await checkedPath(root, file), 'utf8')) !== before)
      throw Error('CONFLICT: ' + file);
  }
  const done: Image[] = [];
  try {
    for (const img of batch) {
      await atomic(root, img.file, img.before, img.after);
      done.push(img);
    }
  } catch (error) {
    const failed: string[] = [];
    for (const img of done.reverse()) {
      try {
        await atomic(root, img.file, img.after, img.before);
      } catch {
        failed.push(img.file);
      }
    }
    if (failed.length) throw Error('RECOVERY_REQUIRED: ' + failed.join(', '));
    throw error;
  }
}
export class Engine {
  private readonly files = new Map<string, Site[]>();
  private readonly targets = new Map<string, Target>();
  private pending: RecordSet[] = [];
  private past: RecordSet[] = [];
  private future: RecordSet[] = [];
  private tail = Promise.resolve();
  constructor(
    readonly root: string,
    readonly writable = false,
  ) {}
  invalidate(file: string) {
    for (const s of this.files.get(file) ?? []) for (const t of s.targets) this.targets.delete(t.id);
    this.files.delete(file);
  }
  async transform(file: string, code: string) {
    this.invalidate(file);
    if (Buffer.byteLength(code) > 1024 * 1024) return null;
    const current = await readFile(await checkedPath(this.root, file));
    if (!current.equals(Buffer.from(code))) return null;
    const { sites, ...result } = instrument(file, code);
    if (!sites.length) return null;
    this.files.set(file, sites);
    for (const s of sites) for (const t of s.targets) this.targets.set(t.id, t);
    return result;
  }
  manifest(): Manifest {
    return {
      version: 2,
      writable: this.writable,
      sites: structuredClone([...this.files.values()].flat()),
    };
  }
  history(): History {
    return structuredClone({ undo: this.past.map((r) => r.plan), redo: this.future.map((r) => r.plan) });
  }
  async plan(edits: Edit[]): Promise<Plan> {
    if (!Array.isArray(edits) || !edits.length || edits.length > 32) throw Error('INVALID_BATCH');
    const groups = new Map<string, { target: Target; value: string }[]>();
    for (const edit of edits) {
      const target = this.targets.get(edit?.target);
      if (!target) throw Error('UNKNOWN_OR_STALE_TARGET');
      if (!groups.has(target.file)) groups.set(target.file, []);
      groups.get(target.file)!.push({ target, value: replacement(target, edit.value) });
    }
    const images: Image[] = [],
      plan: Plan = { id: randomUUID(), changes: [] };
    let size = 0;
    for (const [file, items] of groups) {
      const before = await readFile(await checkedPath(this.root, file), 'utf8'),
        beforeHash = digest(before);
      let after = before,
        limit = before.length;
      if ((size += before.length) > 2048 * 1024) throw Error('BATCH_TOO_LARGE');
      for (const { target: t, value } of items.sort((a, b) => b.target.start - a.target.start)) {
        if (beforeHash !== t.hash) throw Error('STALE_SOURCE: ' + file);
        if (t.end > limit) throw Error('OVERLAPPING_EDITS');
        after = after.slice(0, t.start) + value + after.slice(t.end);
        limit = t.start;
      }
      if (after === before) continue;
      validate(file, after);
      const diff = createTwoFilesPatch(file, file, before, after, 'before', 'after', {
        context: 3,
        timeout: 1000,
      });
      if (!diff) throw Error('DIFF_TIMEOUT');
      plan.changes.push({ file, beforeHash, afterHash: digest(after), diff });
      images.push({ file, before, after });
    }
    if (!images.length) throw Error('NO_CHANGE');
    this.pending = [...this.pending.slice(-9), { plan, images }];
    return structuredClone(plan);
  }
  run(action: 'apply' | 'undo' | 'redo', id: string): Promise<Plan> {
    const task = this.tail.then(async () => {
      if (!this.writable) throw Error('READ_ONLY');
      if (!['apply', 'undo', 'redo'].includes(action)) throw Error('INVALID_ACTION');
      const pool = action === 'apply' ? this.pending : action === 'undo' ? this.past : this.future;
      const item = action === 'apply' ? pool.find((r) => r.plan.id === id) : pool.at(-1);
      if (!item || item.plan.id !== id) throw Error('STALE_TRANSACTION');
      await commit(this.root, item.images, action === 'undo');
      pool.splice(pool.indexOf(item), 1);
      if (action === 'apply') this.future = [];
      const dest = action === 'undo' ? this.future : this.past;
      dest.push(item);
      if (dest.length > 20) dest.shift();
      return structuredClone(item.plan);
    });
    this.tail = task.then(
      () => {},
      () => {},
    );
    return task;
  }
}
