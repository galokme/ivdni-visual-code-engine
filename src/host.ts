import { applyPatch } from 'diff';
import { digest } from './source.js';
import type { Manifest, Plan } from './contracts.js';

/** Structural subset of IVDNI Code parseProject / worker parse result. */
export interface CodeProject {
  mappingVersion: number;
  status: string;
  files: Record<string, string>;
  sourceRanges: { file: string; ivdniId: string; range: { start: number; end: number } }[];
}

export function resolveCodeNode(project: CodeProject, manifest: Manifest, ivdniId: string) {
  if (project.mappingVersion !== 1 || project.status !== 'complete') throw Error('UNSUPPORTED_PROJECT');
  const matches = project.sourceRanges.filter((entry) => entry.ivdniId === ivdniId);
  if (matches.length !== 1) throw Error('AMBIGUOUS_CODE_NODE');
  const [{ file, range }] = matches;
  const sites = manifest.sites.filter(
    (s) => s.file === file && s.start === range.start && s.end >= range.end,
  );
  if (sites.length !== 1 || sites[0].hash !== digest(project.files[file]))
    throw Error('STALE_CODE_MAPPING');
  return sites[0];
}

/** Prepare the host's parse or sync worker input without mutating its document. */
export function reviewCodeFiles(project: CodeProject, plan: Plan) {
  if (project.mappingVersion !== 1 || project.status !== 'complete') throw Error('UNSUPPORTED_PROJECT');
  const files = { ...project.files };
  for (const { file, beforeHash, afterHash, diff } of plan.changes) {
    if (!Object.hasOwn(files, file) || digest(files[file]) !== beforeHash)
      throw Error('STALE_SOURCE: ' + file);
    const next = applyPatch(files[file], diff);
    if (next === false || digest(next) !== afterHash) throw Error('PATCH_MISMATCH: ' + file);
    files[file] = next;
  }
  return { files };
}
