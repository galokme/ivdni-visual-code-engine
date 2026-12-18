import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile, readFile } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { Engine } from '../src/engine.js';
import { instrument, replacement } from '../src/source.js';

test('CSS Modules preserve selectors, layers and state; token and media edits use exact ranges', () => {
  const css =
    '@theme { --color-ink: #fff; } @layer ui { .box:hover { color:var(--color-ink) } } @media (max-width:700px) { .box {width:50%} }';
  const { sites, code } = instrument('box.module.css', css);
  const theme = sites.find((s) => s.tag === '@theme')!;
  assert.equal(theme.targets[0].field, '--color-ink');
  assert.equal(code.split('}')[0], css.split('}')[0]);
  const hover = sites.find((s) => s.tag === '.box:hover')!;
  assert.deepEqual(hover.targets[0].context, ['@layer ui']);
  const media = hover.targets.find((t) => t.media)!;
  assert.equal(media.start, hover.end);
  const value = JSON.stringify({ mode: 'max', px: 600, field: 'font-size', value: '1rem' });
  assert.equal(
    replacement(media, value),
    '\n@media (max-width: 600px) {\n  .box:hover { font-size: 1rem; }\n}',
  );
  assert.throws(() => replacement(media, value.replace('1rem', '1rem; color:red')));
  assert.throws(() => replacement(media, value.replace('600', '-1')));
  assert.deepEqual(sites.find((s) => s.tag === '.box')!.targets[0].context, [
    '@media (max-width:700px)',
  ]);
});

test('static Tailwind variants, important modifiers and arbitrary utilities round trip', () => {
  const source =
    'const X=()=> <i className="md:hover:!bg-red-500 p-4! max-w-[90%] text-lg plain"/>';
  const site = instrument('test.tsx', source).sites[0];
  const ts = site.targets.filter((t) => t.utility);
  assert.deepEqual(
    ts.map((t) => t.field),
    ['background-color', 'padding', 'max-width', 'font-size'],
  );
  assert.equal(ts[2].value, '90%');
  for (const t of ts) assert.equal(source.slice(t.start, t.end), t.utility);
  assert.equal(replacement(ts[0], '#abc'), 'md:hover:!bg-[color:#abc]');
  assert.equal(replacement(ts[1], '12px'), 'p-[12px]!');
  assert.equal(replacement(ts[3], '16px'), 'text-[length:16px]');
  assert.throws(() => replacement(ts[3], '16px] w-[10px'));
});

test('dynamic attributes and spread objects defer to review', () => {
  const sites = instrument(
    'test.tsx',
    'const X=()=> <><i className={cx(a)} style={{...s}} css={cx} /><i {...props}/></>',
  ).sites;
  assert.deepEqual(sites[0].dynamic, ['className', 'style', 'css-in-js']);
  assert.deepEqual(sites[1].dynamic, ['spread']);
  assert.ok(!sites.some((s) => s.override));
});

test('batch local overrides share one attribute, preserve bindings and survive undo', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'ivdni-css-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const engine = new Engine(root, true);
  const code = 'const X=()=> <div><i style={{color:tone, width:16}}/></div>';
  const file = path.join(root, 'X.jsx');
  await writeFile(file, code);
  await engine.transform('X.jsx', code);
  const [div, i] = engine.manifest().sites;
  const prop = (id: string, field: string, value: string) => ({ target: id + ':' + field, value });
  const a = div.override!.id,
    b = i.override!.id;
  assert.equal(i.targets.find((t) => t.field === 'width')!.value, '16px');
  await assert.rejects(engine.plan([prop(b, 'color', 'blue')]));
  await assert.rejects(engine.plan([prop(a, 'danger', '1')]));
  await assert.rejects(engine.plan([prop(a, 'top', '1px'), prop(a, 'top', '2px')]));
  const plan = await engine.plan([
    prop(a, 'width', '30px'),
    prop(a, 'height', '40px'),
    prop(b, 'font-size', '18px'),
  ]);
  await engine.run('apply', plan.id);
  assert.equal(
    await readFile(file, 'utf8'),
    'const X=()=> <div style={{ width: "30px", height: "40px" }}><i style={{color:tone, width:16, fontSize: "18px"}}/></div>',
  );
  await engine.run('undo', plan.id);
  assert.equal(await readFile(file, 'utf8'), code);
});

test('rewritten class tokens compile through both Tailwind engines', async () => {
  const { default: postcss } = await import('postcss');
  const { default: tailwind3 } = await import('tailwindcss3');
  const { compile } = await import('tailwindcss4');
  const source = 'const Card=()=> <div className="p-4 text-lg hover:bg-red-500"/>';
  const targets = instrument('Card.jsx', source).sites[0].targets.filter((t) => t.utility);
  const tokens = targets.map((t, i) => replacement(t, ['18px', '27px', '#128254'][i]));
  const v3 = await postcss([
    tailwind3({ content: [{ raw: tokens.join(' ') }], corePlugins: { preflight: false } }),
  ]).process('@tailwind utilities;', { from: undefined });
  const v4 = await compile('@tailwind utilities;');
  for (const css of [v3.css, v4.build(tokens)]) {
    assert.match(css, /padding:\s*18px/);
    assert.match(css, /font-size:\s*27px/);
    assert.match(css, /:hover/);
    assert.match(css, /background-color:\s*(#128254|rgb\(18 130 84)/);
  }
});
