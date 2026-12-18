// Optional private-host gate. Run against a trusted IVDNI Code checkout.
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';
import { chromium } from 'playwright';
import { visualCode } from '../dist/vite.js';
import { connect } from '../dist/index.js';
import { resolveCodeStyle, reviewCodeSync } from '../dist/host.js';

const checkout = process.env.IVDNI_CODE_ROOT;
if (!checkout) throw Error('Set IVDNI_CODE_ROOT to an IVDNI checkout.');
const load = (name: string) => import(pathToFileURL(path.join(checkout, name + '.mjs')).href);
const { golden } = await load('tests/fixtures/code-bridge');
const { compile } = await load('studio/code/compiler');
const host = await load('studio/code/parser');
const { ir } = golden();
const exported = compile(ir);
assert.equal(exported.status, 'complete');
const project = host.parseProject(exported.files);
const root = await mkdtemp(path.resolve('evidence', 'host-'));
try {
  for (const [name, code] of Object.entries<string>(exported.files)) {
    const file = path.resolve(root, name);
    assert.ok(file.startsWith(root + path.sep));
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, code);
  }
  const server = await createServer({
    root,
    configFile: false,
    plugins: [visualCode({ write: true }), react()],
    server: { host: '127.0.0.1', port: 0 },
  });
  const browser = await chromium.launch();
  try {
    await server.listen();
    const origin = server.resolvedUrls!.local[0],
      api = await connect(origin);
    const page = await browser.newPage();
    page.setDefaultTimeout(10000);
    page.on('pageerror', (e) => console.error(e.message));
    await page.goto(origin);
    const id = 'login-title';
    const selector = project.mapping.nodes.find(
      (n: { ivdniId: string }) => n.ivdniId === id,
    ).selector;
    const title = page.locator(selector).first();
    await title.waitFor();
    const target = resolveCodeStyle(project, await api.manifest(), id, 'width');
    const original = await title.evaluate((n) => getComputedStyle(n).width);
    const plan = await api.plan([{ target: target.id, value: '321px' }]);
    const review = reviewCodeSync(project, plan, ir, host);
    const node = (data: typeof ir) => data.nodes.find((n: { id: string }) => n.id === id);
    assert.equal(node(review.imported.ir).visual.w, 321);
    const design = structuredClone(ir);
    node(design).visual.w = 333;
    assert.throws(() => reviewCodeSync(project, plan, design, host), /HOST_DESIGN_CONFLICT/);
    const read = () => readFile(path.join(root, target.file), 'utf8');
    assert.equal(await read(), project.files[target.file]);
    await api.apply(plan.id);
    assert.equal(await read(), review.files[target.file]);
    await page.waitForFunction(
      ([s, w]) => getComputedStyle(document.querySelector(s)!).width === w,
      [selector, '321px'],
    );
    const updated = host.parseProject({ ...project.files, [target.file]: await read() });
    assert.equal(node(updated.ir).visual.w, 321);
    await api.undo(plan.id);
    await page.waitForFunction(
      ([s, w]) => getComputedStyle(document.querySelector(s)!).width === w,
      [selector, original],
    );
    assert.equal(await read(), project.files[target.file]);
    console.log(
      'PASS IVDNI Code compile → Vite render → style resolution → three-way conflict guard → apply → HMR → IR reimport → undo',
    );
  } finally {
    await browser.close();
    await server.close();
  }
} finally {
  await rm(root, { recursive: true, force: true });
}
