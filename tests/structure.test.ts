import test from 'node:test';
import assert from 'node:assert/strict';
import { writeFile, readFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { instrument, validate } from '../src/source.js';
import { Engine } from '../src/engine.js';
import { structuralEdit, registerStructure } from '../src/structure.js';

const source = 'export function View(){return <main><div></div><b>β</b><i>1</i></main>}';
function edit(op: object, tag = 'b', code = source) {
  const file = 'View.tsx';
  const { sites } = instrument(file, code);
  registerStructure(sites);
  const target = sites.find((s) => s.tag === tag)!.targets.find((t) => t.kind === 'structure')!;
  const {
    target: { start, end },
    value,
  } = structuralEdit(target, JSON.stringify(op), code);
  const next = code.slice(0, start) + value + code.slice(end);
  validate(file, next);
  return next;
}

test('JSX edits preserve siblings and scope', () => {
  assert.match(edit({ op: 'duplicate' }), /<b>β<\/b><b>β<\/b>/);
  assert.match(edit({ op: 'group' }), /<div><b>β<\/b><i>1<\/i><\/div>/);
  assert.match(edit({ op: 'up' }), /<main><b>/);
  assert.match(edit({ op: 'down' }), /<\/i><b>/);
  assert.equal(edit({ op: 'outdent' }, 'b', edit({ op: 'indent' })), source);
  assert.match(edit({ op: 'append', tag: 'span', text: '<X/>' }, 'div'), /<span>\{"\\u003cX\/>"\}/);
  assert.match(edit({ op: 'attribute', name: 'title', text: 'Hi' }), /<b title=\{"Hi"\}>/);
  assert.match(edit({ op: 'extract', name: 'Label' }), /function Label\(\)/);
});

test('fork renames just the chosen invocation and copies a module-level function', () => {
  const code =
    'export function Chip(){return <i/>} export const Page=()=> <><Chip></Chip><Chip/></>';
  const op = { op: 'variant', name: 'Alternate' };
  const next = edit(op, 'Chip', code);
  assert.match(next, /<Alternate><\/Alternate><Chip\/>/);
  assert.match(next, /function Alternate\(\)\{return <i\/>\}/);
  assert.throws(() => edit(op, 'Chip', 'import Chip from "./other";export const X=()=> <Chip/>'));
  assert.throws(() => edit(op, 'Chip', 'function Chip(){} export const X=(Chip:any)=> <Chip/>'));
});

test('reject injected JSX, ambiguous and dynamic operations', () => {
  for (const action of [
    { op: 'append', tag: 'script', text: 'x' },
    { op: 'append', tag: 'i/><X', text: 'x' },
    { op: 'attribute', name: 'onClick', text: 'x' },
    { op: 'extract', name: 'View' },
    { op: 'extract', name: 'Foo(){};//' },
  ])
    assert.throws(() => edit(action, 'div'));
  assert.throws(() => edit({ op: 'extract', name: 'New' }, 'b', source.replace('β', '{props.x}')));
  assert.throws(() => edit({ op: 'duplicate' }, 'b', source.replace('<b>', '<b id="x">')));
  assert.throws(() => edit({ op: 'up' }, 'b', source.replace('<b>', '{some}<b>')));
});

test('structure plans write and undo actual JSX files', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'ivdni-structure-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const file = join(root, 'View.tsx');
  await writeFile(file, source);
  const engine = new Engine(root, true);
  await engine.transform('View.tsx', source);
  const target = engine
    .manifest()
    .sites.find((s) => s.tag === 'b')!
    .targets.find((t) => t.kind === 'structure')!;
  const plan = await engine.plan([{ target: target.id, value: JSON.stringify({ op: 'group' }) }]);
  assert.equal(await readFile(file, 'utf8'), source);
  await engine.run('apply', plan.id);
  assert.equal(await readFile(file, 'utf8'), edit({ op: 'group' }));
  await engine.run('undo', plan.id);
  assert.equal(await readFile(file, 'utf8'), source);
});
