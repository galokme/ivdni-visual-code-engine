import fs from 'node:fs/promises';
import { lstatSync, existsSync } from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import MagicString from 'magic-string';
import { createTwoFilesPatch } from 'diff';
import type { ApplyResult, ModificationProposal, PatchTransaction, RevertResult } from '../shared/contracts.js';

export const sha256 = (text: string) => createHash('sha256').update(text, 'utf8').digest('hex');
export function safePath(root: string, candidate: string): string {
  const resolvedRoot = path.resolve(root);
  const resolved = path.resolve(resolvedRoot, candidate);
  if (resolved !== resolvedRoot && !resolved.startsWith(resolvedRoot + path.sep)) throw new Error(`PATH_OUTSIDE_ROOT: ${candidate}`);
  let current = resolvedRoot;
  if (lstatSync(current).isSymbolicLink()) throw new Error('SYMLINK_ROOT');
  for (const part of path.relative(resolvedRoot, resolved).split(path.sep).filter(Boolean)) {
    current = path.join(current, part);
    if (existsSync(current) && lstatSync(current).isSymbolicLink()) throw new Error('SYMLINK_PATH');
  }
  return resolved;
}
export async function atomicWrite(file: string, content: string): Promise<void> {
  const temp = `${file}.ivdni-${process.pid}-${Date.now()}.tmp`;
  await fs.writeFile(temp, content, 'utf8');
  await fs.rename(temp, file);
}
export function makeDiff(file: string, oldText: string, newText: string): string {
  return createTwoFilesPatch(file, file, oldText, newText, 'before', 'after', { context: 3 });
}
export async function applyProposal(root: string, proposal: ModificationProposal): Promise<ApplyResult> {
  try {
    const file = safePath(root, proposal.file);
    const before = await fs.readFile(file, 'utf8');
    if (sha256(before) !== proposal.preimageHash) return { ok: false, error: 'STALE_SOURCE: source hash changed after selection', file };
    const currentSlice = before.slice(proposal.start, proposal.end);
    if (currentSlice !== proposal.oldText) return { ok: false, error: 'STALE_RANGE: selected source text no longer matches', file };
    const ms = new MagicString(before);
    if (proposal.newText.length === 0) ms.remove(proposal.start, proposal.end);
    else ms.overwrite(proposal.start, proposal.end, proposal.newText);
    const after = ms.toString();
    const journal = safePath(root, '.ivdni-history.json');
    await atomicWrite(file, after);
    const tx: PatchTransaction = { id: proposal.id, proposal, preimageHash: proposal.preimageHash, postimageHash: sha256(after), inverseText: proposal.oldText, appliedAt: new Date().toISOString() };
    await fs.writeFile(journal, JSON.stringify(tx, null, 2), 'utf8');
    return { ok: true, transaction: tx, file };
  } catch (error) { return { ok: false, error: error instanceof Error ? error.message : String(error) }; }
}
export async function revertTransaction(root: string, tx: PatchTransaction): Promise<RevertResult> {
  try {
    const file = safePath(root, tx.proposal.file);
    const current = await fs.readFile(file, 'utf8');
    if (!tx.postimageHash || sha256(current) !== tx.postimageHash) return { ok: false, error: 'REVERT_CONFLICT: current file is not the postimage of this transaction', file };
    const postSlice = current.slice(tx.proposal.start, tx.proposal.start + tx.proposal.newText.length);
    if (postSlice !== tx.proposal.newText) return { ok: false, error: 'REVERT_RANGE: postimage range changed', file };
    const ms = new MagicString(current);
    if (tx.proposal.newText.length === 0) ms.appendLeft(tx.proposal.start, tx.inverseText);
    else ms.overwrite(tx.proposal.start, tx.proposal.start + tx.proposal.newText.length, tx.inverseText);
    await atomicWrite(file, ms.toString());
    return { ok: true, file };
  } catch (error) { return { ok: false, error: error instanceof Error ? error.message : String(error) }; }
}
