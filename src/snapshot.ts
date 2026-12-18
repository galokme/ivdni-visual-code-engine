import { SourceIndex, isSourcePath } from './core.js';
import { digest } from './source.js';
import { CORE_PROTOCOL } from './protocol.js';
import type { Edit } from './contracts.js';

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
  const { plan, images } = await index.prepare(edits, file => files[file]);
  const candidate = { ...files };
  for (const image of images) candidate[image.file] = image.after;
  return { plan, candidate };
}

export function verifySnapshot(
  baseline: Record<string, string>, current: Record<string, string>,
) {
  if (Object.keys(baseline).length !== Object.keys(current).length ||
      Object.entries(baseline).some(([file, text]) =>
        !Object.hasOwn(current, file) || digest(current[file]) !== digest(text)))
    throw Error('STALE_SOURCE_REVISION');
}
