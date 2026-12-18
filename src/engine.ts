import { lstat, readFile, writeFile, rename, unlink, chmod } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { SourceIndex, isSourcePath } from './core.js';
import { Journal, type Image, type RecordSet } from './journal.js';
import { instrument, replacement, validate } from './adapters.js';
import type { Edit, Plan, Manifest, History } from './contracts.js';

export async function checkedPath(root: string, file: string) {
  if (!isSourcePath(file) || path.isAbsolute(file))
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
  await writeFile(temp, next, { flag: 'wx', mode: 0o600, flush: true });
  try {
    await chmod(temp, mode);
    if ((await readFile(await checkedPath(root, file), 'utf8')) !== expected)
      throw Error('WRITE_CONFLICT: ' + file);
    await rename(temp, name);
  } finally {
    await unlink(temp).catch(() => {});
  }
}
async function commit(
  root: string,
  images: Image[],
  reverse: boolean,
  checkpoint: (batch?: Image[]) => void,
  finish: () => void,
) {
  const batch = images.map(({ file, before, after }) =>
    reverse ? { file, before: after, after: before } : { file, before, after },
  );
  for (const { file, before } of batch) {
    if ((await readFile(await checkedPath(root, file), 'utf8')) !== before) throw Error('CONFLICT: ' + file);
  }
  checkpoint(batch);
  const done: Image[] = [];
  try {
    for (const img of batch) {
      await atomic(root, img.file, img.before, img.after);
      done.push(img);
    }
    finish();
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
    checkpoint();
    throw error;
  }
}
export class Engine {
  private readonly index = new SourceIndex({ instrument, replacement, validate });
  private pending: RecordSet[] = [];
  private past: RecordSet[] = [];
  private future: RecordSet[] = [];
  private tail = Promise.resolve();
  private readonly journal?: Journal;
  private recovery?: Promise<void>;
  private interrupted = false;
  constructor(
    readonly root: string,
    readonly writable = false,
  ) {
    if (writable) {
      this.journal = new Journal(root);
      const state = this.journal.read();
      this.past = state.past;
      this.future = state.future;
      this.interrupted = !!state.inflight;
    }
  }
  private async restore() {
    const { past, future, inflight } = this.journal!.read();
    if (inflight) {
      const changed: Image[] = [];
      for (const img of inflight) {
        const current = await readFile(await checkedPath(this.root, img.file), 'utf8');
        if (current === img.after) changed.push(img);
        else if (current !== img.before) throw Error('RECOVERY_REQUIRED: ' + img.file);
      }
      for (const img of changed.reverse()) await atomic(this.root, img.file, img.after, img.before);
      this.journal!.save({ past, future });
    }
    this.past = past;
    this.future = future;
    this.interrupted = false;
  }
  async recover(): Promise<void> {
    if (!this.journal) throw Error('READ_ONLY');
    return (this.recovery ??= this.journal
      .exclusive(() => this.restore())
      .finally(() => {
        this.recovery = undefined;
      }));
  }
  invalidate(file: string) { this.index.invalidate(file); }
  async transform(file: string, code: string) {
    if (this.interrupted) await this.recover();
    this.invalidate(file);
    if (Buffer.byteLength(code) > 1024 * 1024) return null;
    const current = await readFile(await checkedPath(this.root, file));
    if (!current.equals(Buffer.from(code))) return null;
    return this.index.transform(file, code);
  }
  manifest(): Manifest { return this.index.manifest(this.writable); }
  history(): History {
    return structuredClone({ undo: this.past.map((r) => r.plan), redo: this.future.map((r) => r.plan) });
  }
  async plan(edits: Edit[]): Promise<Plan> {
    if (this.interrupted) await this.recover();
    const {plan, images} = await this.index.prepare(edits, async file => readFile(await checkedPath(this.root, file), 'utf8'));
    this.pending = [...this.pending.slice(-9), { plan, images }];
    return structuredClone(plan);
  }
  run(action: 'apply' | 'undo' | 'redo', id: string): Promise<Plan> {
    const task = this.tail.then(async () => {
      if (!this.writable) throw Error('READ_ONLY');
      if (!['apply', 'undo', 'redo'].includes(action)) throw Error('INVALID_ACTION');
      const journal = this.journal!;
      return journal.exclusive(async () => {
        await this.restore();
        const pool = action === 'apply' ? this.pending : action === 'undo' ? this.past : this.future;
        const item = action === 'apply' ? pool.find((r) => r.plan.id === id) : pool.at(-1);
        if (!item || item.plan.id !== id) throw Error('STALE_TRANSACTION');
        const past = this.past.slice();
        const future = action === 'apply' ? [] : this.future.slice();
        if (action === 'undo') past.pop();
        if (action === 'redo') future.pop();
        const dest = action === 'undo' ? future : past;
        dest.push(item);
        if (dest.length > 20) dest.shift();
        let checkpointed = false;
        try {
          await commit(
            this.root,
            item.images,
            action === 'undo',
            (inflight) => {
              journal.save({ past: this.past, future: this.future, inflight });
              checkpointed = !!inflight;
            },
            () => journal.save({ past, future }),
          );
        } catch (error) {
          this.interrupted = checkpointed;
          throw error;
        }
        if (action === 'apply') pool.splice(pool.indexOf(item), 1);
        this.past = past;
        this.future = future;
        return structuredClone(item.plan);
      });
    });
    this.tail = task.then(
      () => {},
      () => {},
    );
    return task;
  }
}
