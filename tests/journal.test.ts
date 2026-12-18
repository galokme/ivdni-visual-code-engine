import { test, type TestContext } from 'node:test';
import { strict as assert } from 'node:assert';
import { mkdtemp, rm, writeFile, readFile, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Engine } from '../src/engine.js';
import { Journal } from '../src/journal.js';

const before = '.box { color: red }';
const after = '.box { color: blue }';
async function setup(t: TestContext) {
  const root = await mkdtemp(path.join(tmpdir(), 'ivdni-restart-'));
  const journal = new Journal(root);
  t.after(async () => {
    await rm(journal.file, { force: true });
    await rm(root, { recursive: true, force: true });
  });
  const file = path.join(root, 'a.css');
  await writeFile(file, before);
  return { root, journal, file };
}

test('restart preserves undo and redo stacks for writers only', async (t) => {
  const { root, file, journal } = await setup(t);
  const engine = new Engine(root, true);
  await engine.transform('a.css', before);
  const id = engine.manifest().sites[0].targets[0].id;
  const plan = await engine.plan([{ target: id, value: 'blue' }]);
  await engine.run('apply', plan.id);
  assert.equal((await stat(journal.file)).mode & 0o077, 0);
  assert.deepEqual(new Engine(root).history().undo, []);
  const reopened = new Engine(root, true);
  assert.deepEqual(reopened.history().undo, [plan]);
  await reopened.run('undo', plan.id);
  assert.equal(await readFile(file, 'utf8'), before);
  const restarted = new Engine(root, true);
  assert.deepEqual(restarted.history().redo, [plan]);
  await restarted.run('redo', plan.id);
  assert.equal(await readFile(file, 'utf8'), after);
});

test('a partial two-file write rolls back only after every image is verified', async (t) => {
  const { root, file, journal } = await setup(t);
  const second = path.join(root, 'b.css');
  await journal.exclusive(async () => {
    journal.save({
      past: [],
      future: [],
      inflight: ['a.css', 'b.css'].map((file) => ({ file, before, after })),
    });
    await writeFile(file, after);
  });
  await writeFile(second, '/*external*/');
  const engine = new Engine(root, true);
  await assert.rejects(engine.recover(), /RECOVERY_REQUIRED/);
  assert.equal(await readFile(file, 'utf8'), after);
  assert.equal(await readFile(second, 'utf8'), '/*external*/');
  await writeFile(second, before);
  await engine.transform('b.css', before);
  assert.equal(await readFile(file, 'utf8'), before);
  assert.equal(journal.read().inflight, undefined);
});

test('competing writers and damaged snapshots fail closed', async (t) => {
  const { journal, root } = await setup(t);
  await journal.exclusive(async () => {
    await assert.rejects(new Engine(root, true).recover(), /WRITER_BUSY/);
  });
  await writeFile(journal.file, JSON.stringify({ payload: '{}', hash: 'broken' }));
  assert.throws(() => new Engine(root, true), /CORRUPT_JOURNAL/);
});
