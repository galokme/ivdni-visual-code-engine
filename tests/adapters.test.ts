import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Engine } from '../src/engine.js';
import { adapters } from '../src/adapters.js';
import loader from '../src/next-loader.js';
import { compile } from 'svelte/compiler';
import { compile as compileVue } from '@vue/compiler-dom';

const body = '<p style="color:red">🏕 Hello</p>';
const templates = {
  'page.html': '<!doctype html><script>window.foo="<p>Fake</p>"</script><main>' + body + '</main>',
  'Box.vue':
    '<script setup>const x="world"</script><template><main>' + body + '<p>{{x}}</p></main></template>',
  'Box.svelte': '<script>let x="world";</script><main>' + body + '<p>{x}</p></main>',
};
for (const [file, code] of Object.entries(templates)) {
  test('template adapter, reviewed write and undo: ' + file, async (t) => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'ivdni-templates-'));
    t.after(() => rm(root, { recursive: true, force: true }));
    const name = path.join(root, file);
    await writeFile(name, code);
    const engine = new Engine(root, true);
    const out = await engine.transform(file, code);
    assert.ok(out);
    const sites = engine.manifest().sites;
    assert.equal(sites.flatMap((s) => s.targets).filter((t) => t.kind === 'text').length, 1);
    const p = sites.find((s) => s.tag === 'p')!;
    assert.ok(out.code.includes('data-ivdni-source-id="' + p.id + '"'));
    const verify = (source: string) => {
      if (file.endsWith('.vue')) compileVue(source.split('<template>')[1].split('</template>')[0]);
      if (file.endsWith('.svelte')) compile(source, {});
    };
    verify(out.code);
    const color = p.targets.find((t) => t.field === 'color')!;
    assert.equal(code.slice(color.start, color.end), 'red');
    await assert.rejects(engine.plan([{ target: color.id, value: 'red" onclick="x' }]), /UNSAFE/);
    const plan = await engine.plan([
      { target: p.targets.find((t) => t.kind === 'text')!.id, value: '<b>{{x}}&' },
      { target: color.id, value: 'blue' },
    ]);
    await engine.run('apply', plan.id);
    const after = await readFile(name, 'utf8');
    assert.equal(
      after,
      code.replace('🏕 Hello', '&#60;b&#62;&#123;&#123;x&#125;&#125;&#38;').replace('color:red', 'color:blue'),
    );
    verify(after);
    await engine.run('undo', plan.id);
    assert.equal(await readFile(name, 'utf8'), code);
  });
}

test('Next webpack loader preserves server component calls and maps host IDs in dev only', () => {
  const input = 'export default function Page(){return <Card><p>Page</p></Card>}';
  let output = '';
  const ctx = {
    rootContext: process.cwd(),
    resourcePath: path.resolve('app/page.tsx'),
    mode: 'development',
    callback(_err: null, code: string) {
      output = code;
    },
  };
  loader.call(ctx, input);
  const site = adapters.react.instrument('app/page.tsx', input).sites.find((s) => s.tag === 'p')!;
  assert.ok(output.includes(site.id));
  assert.ok(!output.includes('WeakMap'));
  assert.equal(loader.call({ ...ctx, mode: 'production' }, input), input);
});
