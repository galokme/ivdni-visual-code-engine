import { applyPatch } from 'diff';
import { SourceIndex, isSourcePath } from './core.js';
import { digest } from './source.js';
import { CORE_PROTOCOL } from './protocol.js';
import type { Edit, Plan } from './contracts.js';

export { CORE_PROTOCOL };

export function indexSnapshot(files: Record<string, string>) {
  const index = new SourceIndex();
  const preview = { ...files };
  for (const [file, code] of Object.entries(files)) {
    if (!isSourcePath(file) || !/\.(tsx|jsx|css)$/.test(file)) continue;
    const result = index.transform(file, code);
    if (result) preview[file] = result.code;
  }
  return { index, preview, manifest: index.manifest() };
}

/** Produce a candidate without mutating the host's immutable revision. */
export async function planSnapshot(files: Record<string, string>, edits: Edit[]) {
  const { index } = indexSnapshot(files);
  const { plan, images } = await index.prepare(edits, (file) => files[file]);
  const candidate = { ...files };
  for (const image of images) candidate[image.file] = image.after;
  return { plan, candidate };
}

export function verifySnapshot(baseline: Record<string, string>, current: Record<string, string>) {
  if (
    Object.keys(baseline).length !== Object.keys(current).length ||
    Object.entries(baseline).some(
      ([file, text]) => !Object.hasOwn(current, file) || digest(current[file]) !== digest(text),
    )
  )
    throw Error('STALE_SOURCE_REVISION');
}

/** Reconstruct reviewed source bytes and reject stale or malformed changes. */
export function applySnapshotPlan(current: Record<string, string>, plan: Plan) {
  const files = { ...current };
  const seen = new Set<string>();
  for (const { file, beforeHash, afterHash, diff } of plan.changes) {
    if (!isSourcePath(file) || seen.has(file)) throw Error('INVALID_PATCH: ' + file);
    seen.add(file);
    if (!Object.hasOwn(files, file) || digest(files[file]) !== beforeHash)
      throw Error('STALE_SOURCE: ' + file);
    const next = applyPatch(files[file], diff);
    if (next === false || digest(next) !== afterHash) throw Error('PATCH_MISMATCH: ' + file);
    files[file] = next;
  }
  return files;
}
