import assert from 'node:assert/strict';
import test from 'node:test';
import { indexSnapshot, planSnapshot, applySnapshotPlan, verifySnapshot } from '../src/snapshot.js';

test('the same reviewed diff rebuilds the candidate without mutating the baseline', async () => {
  const files = { 'App.jsx': 'export const App = () => <h1>Hello</h1>\n' };
  const site = indexSnapshot(files).manifest.sites[0];
  const target = site.targets.find((t) => t.kind === 'text')!;
  const { plan, candidate } = await planSnapshot(files, [{ target: target.id, value: 'Updated' }]);
  assert.deepEqual(applySnapshotPlan(files, plan), candidate);
  assert.match(files['App.jsx'], /Hello/);
  assert.throws(() => applySnapshotPlan(candidate, plan), /STALE_SOURCE/);
  assert.throws(
    () => verifySnapshot(files, { ...files, 'Other.jsx': '' }),
    /STALE_SOURCE_REVISION/,
  );
  const tampered = structuredClone(plan);
  tampered.changes[0].afterHash = tampered.changes[0].beforeHash;
  assert.throws(() => applySnapshotPlan(files, tampered), /PATCH_MISMATCH/);
  tampered.changes[0].file = '../App.jsx';
  assert.throws(() => applySnapshotPlan(files, tampered), /INVALID_PATCH/);
});
