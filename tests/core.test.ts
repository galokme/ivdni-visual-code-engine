import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile, readFile, symlink } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { Engine, checkedPath } from '../src/engine.js';
import { instrument } from '../src/source.js';
import { TraceMap, originalPositionFor } from '@jridgewell/trace-mapping';

const files = {
  'ui.jsx':
    'export function Box(){return <div><i>🔎</i><b style={{color:"red"}}>Hello &amp; you</b><b>{fn()}</b><hr/></div>}',
  'theme.css': '.test{color:blue!important;padding:12px}\n@media(min-width:20px){.test{color: green }}',
};
async function fixture(t: import('node:test').TestContext, write = true) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'ivdni-check-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const engine = new Engine(root, write);
  for (const [file, source] of Object.entries(files)) {
    await writeFile(path.join(root, file), source);
    await engine.transform(file, source);
  }
  const targets = engine.manifest().sites.flatMap((s) => s.targets);
  const edit = (old: string, value: string) => ({
    target: targets.find((t) => t.value === old)!.id,
    value,
  });
  const read = (name: string) => readFile(path.join(root, name), 'utf8');
  return { root, engine, edit, read, targets };
}
test('UTF-16 ranges, guarded expressions, inline literals and high resolution source map', () => {
  const code = files['ui.jsx'],
    out = instrument('ui.jsx', code);
  const [first, second] = out.sites.filter((s) => s.tag === 'b');
  assert.equal(code.slice(first.start, first.end), '<b style={{color:"red"}}>Hello &amp; you</b>');
  assert.equal(first.targets.find((t) => t.kind === 'inline')?.value, 'red');
  assert.ok(!second.targets.some((t) => t.kind === 'text'));
  const pos = originalPositionFor(new TraceMap(out.map.toString()), {
    line: 1,
    column: out.code.indexOf('Hello'),
  });
  assert.equal(pos.column, code.indexOf('Hello'));
  assert.equal(pos.source, 'ui.jsx');
});
test('adjacent components and duplicate labels use distinct sites', () => {
  const code = 'export const List=()=> <><Row x="one"/><Row x="one"/></>';
  const r = instrument('list.jsx', code);
  assert.notEqual(r.sites[0].id, r.sites[1].id);
  assert.doesNotThrow(() => instrument('generated.jsx', r.code));
});
test('multi-file diff, escaping, !important, ordered undo and redo', async (t) => {
  const { engine, read, edit } = await fixture(t);
  const plan = await engine.plan([
    edit('Hello &amp; you', '{a} <Box/> "'),
    edit('blue', '#353535'),
    edit('red', 'coral'),
  ]);
  assert.equal(plan.changes.length, 2);
  assert.ok(plan.changes[0].diff.includes('@@'));
  assert.equal(await read('ui.jsx'), files['ui.jsx']);
  const results = await Promise.allSettled([engine.run('apply', plan.id), engine.run('apply', plan.id)]);
  assert.deepEqual(
    results.map((r) => r.status),
    ['fulfilled', 'rejected'],
  );
  assert.ok((await read('ui.jsx')).includes('\\u003cBox/>'));
  assert.ok((await read('theme.css')).includes('#353535!important'));
  await engine.run('undo', plan.id);
  assert.equal(await read('ui.jsx'), files['ui.jsx']);
  assert.equal(await read('theme.css'), files['theme.css']);
  await engine.run('redo', plan.id);
  assert.equal(engine.history().undo.length, 1);
});
test('stale preimage blocks the batch before writing, external edits survive undo', async (t) => {
  const { root, engine, edit, read } = await fixture(t);
  const plan = await engine.plan([edit('red', 'gold'), edit('green', 'black')]);
  const css = path.join(root, 'theme.css');
  await writeFile(css, '/* other */');
  await assert.rejects(engine.run('apply', plan.id), /CONFLICT/);
  await assert.rejects(engine.plan([edit('blue', 'red')]), /STALE_SOURCE/);
  assert.equal(await read('ui.jsx'), files['ui.jsx']);
  await writeFile(css, files['theme.css']);
  await engine.run('apply', plan.id);
  await writeFile(css, '/* external */');
  await assert.rejects(engine.run('undo', plan.id), /CONFLICT/);
  assert.equal(await read('theme.css'), '/* external */');
  assert.ok((await read('ui.jsx')).includes('gold'));
});
test('paths, symlinks, forged ids, nested edits, style injection and read-only', async (t) => {
  const { root, engine, edit, targets } = await fixture(t, false);
  for (const name of ['../a.css', '/a.tsx', '.git/test.jsx', 'node_modules/a.jsx'])
    await assert.rejects(checkedPath(root, name));
  await symlink(path.join(root, 'theme.css'), path.join(root, 'alias.css'));
  await assert.rejects(checkedPath(root, 'alias.css'), /SYMLINK/);
  await assert.rejects(engine.plan([{ target: 'fake', value: 'x' }]), /UNKNOWN/);
  for (const value of ['url(foo)', 'red;opacity:0', 'red}', 'image-set(x)', 'var(--x'])
    await assert.rejects(engine.plan([edit('blue', value)]));
  const remove = targets.find(
    (t) => t.kind === 'remove' && files['ui.jsx'].slice(t.start, t.end).includes('Hello'),
  )!;
  await assert.rejects(
    engine.plan([{ target: remove.id, value: '' }, edit('red', 'blue')]),
    /OVERLAPPING/,
  );
  const plan = await engine.plan([edit('red', 'green')]);
  await assert.rejects(engine.run('apply', plan.id), /READ_ONLY/);
});
test('invalidation drops old ids and changed transform inputs are not writable', async (t) => {
  const { engine, edit } = await fixture(t);
  assert.equal(await engine.transform('ui.jsx', files['ui.jsx'] + ' '), null);
  await assert.rejects(engine.plan([edit('red', 'gold')]), /STALE/);
});
