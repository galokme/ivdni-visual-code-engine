import { createTwoFilesPatch } from 'diff';
import { registerStructure, structuralEdit } from './structure.js';
import { digest, insertStyles, instrument, replacement, validate } from './source.js';
import type { Edit, Plan, Site, Target, Manifest } from './contracts.js';

export function isSourcePath(file: string) {
  return !!file && !file.includes(':') && !file.includes('\0') &&
    !file.split(/[\\/]/).some(part => !part || part.startsWith('.') || part === 'node_modules') &&
    /[.](tsx|jsx|css|html|vue|svelte)$/.test(file);
}

export class SourceIndex {
  private readonly files = new Map<string, Site[]>();
  private readonly targets = new Map<string, Target>();

  constructor(private readonly adapter = { instrument, replacement, validate }) {}
  invalidate(file: string) {
    for (const s of this.files.get(file) ?? []) {
      for (const t of s.targets) this.targets.delete(t.id);
      if (s.override) this.targets.delete(s.override.id);
    }
    this.files.delete(file);
  }
  transform(file: string, code: string) {
    this.invalidate(file);
    if (!isSourcePath(file)) throw Error('OUTSIDE_PROJECT');
    if (new TextEncoder().encode(code).byteLength > 1024 * 1024) return null;
    const { sites, ...result } = this.adapter.instrument(file, code);
    if (!sites.length) return null;
    if (/\.[jt]sx$/.test(file)) registerStructure(sites);
    this.files.set(file, sites);
    for (const s of sites) {
      for (const t of s.targets) this.targets.set(t.id, t);
      if (s.override) this.targets.set(s.override.id, s.override);
    }
    return result;
  }
  manifest(writable = false): Manifest {
    return {
      version: 2,
      writable,
      sites: structuredClone([...this.files.values()].flat()),
    };
  }
  async prepare(edits: Edit[], read: (file: string) => string | Promise<string>) {
    if (!Array.isArray(edits) || !edits.length || edits.length > 32) throw Error('INVALID_BATCH');
    const groups = new Map<string, { target: Target; value: string }[]>();
    for (const edit of edits) {
      const id = edit?.target;
      if (typeof id !== 'string') throw Error('UNKNOWN_OR_STALE_TARGET');
      let target = this.targets.get(id);
      if (!target) {
        const colon = id.lastIndexOf(':');
        const base = this.targets.get(id.slice(0, colon));
        if (colon > 0 && base?.insert) target = { ...base, id, field: id.slice(colon + 1) };
      }
      if (!target) throw Error('UNKNOWN_OR_STALE_TARGET');
      if (!groups.has(target.file)) groups.set(target.file, []);
      groups.get(target.file)!.push({ target, value: edit.value });
    }
    const images: { file: string; before: string; after: string }[] = [],
      plan: Plan = { id: crypto.randomUUID(), changes: [] };
    let size = 0;
    for (const [file, items] of groups) {
      const before = await read(file),
        beforeHash = digest(before);
      let after = before,
        limit = before.length;
      if ((size += before.length) > 2048 * 1024) throw Error('BATCH_TOO_LARGE');
      const insertions = new Map<number, typeof items>();
      const patches: typeof items = [];
      for (const { target, value } of items) {
        if (beforeHash !== target.hash) throw Error('STALE_SOURCE: ' + file);
        if (target.insert) {
          if (!insertions.has(target.start)) insertions.set(target.start, []);
          insertions.get(target.start)!.push({ target, value });
        } else if (target.kind === 'structure') patches.push(structuralEdit(target, value, before));
        else patches.push({ target, value: this.adapter.replacement(target, value) });
      }
      for (const group of insertions.values()) {
        patches.push({ target: group[0].target, value: insertStyles(group) });
      }
      const attributes = new Set<string>();
      for (const { target: t, value } of patches.sort((a, b) => b.target.start - a.target.start)) {
        if (t.end > limit) throw Error('OVERLAPPING_EDITS');
        if (t.kind === 'structure' && t.start === t.end) {
          if (attributes.has(t.id)) throw Error('OVERLAPPING_EDITS');
          attributes.add(t.id);
        }
        after = after.slice(0, t.start) + value + after.slice(t.end);
        limit = t.start;
      }
      if (after === before) continue;
      this.adapter.validate(file, after);
      const diff = createTwoFilesPatch(file, file, before, after, 'before', 'after', {
        context: 3,
        timeout: 1000,
      });
      if (!diff) throw Error('DIFF_TIMEOUT');
      plan.changes.push({ file, beforeHash, afterHash: digest(after), diff });
      images.push({ file, before, after });
    }
    if (!images.length) throw Error('NO_CHANGE');
    return { plan, images };
  }
}
