import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { visualCode } from '../src/vite.js';
import { connect } from '../src/client.js';
import type { Selection } from '../src/contracts.js';

const root = await mkdtemp(path.join(os.tmpdir(), 'ivdni-native-'));
const original =
  '<!doctype html><link rel="stylesheet" href="/theme.css"><main><h1>Welcome</h1></main>';
const css = 'h1 { color: red }';
await writeFile(path.join(root, 'index.html'), original);
await writeFile(path.join(root, 'theme.css'), css);
const server = await createServer({
  root,
  configFile: false,
  plugins: [visualCode({ write: true })],
  server: { host: '127.0.0.1', port: 0 },
});
const browser = await chromium.launch();
try {
  await server.listen();
  const origin = server.resolvedUrls!.local[0];
  const api = await connect(origin);
  const page = await browser.newPage();
  await page.goto(origin);
  const heading = page.locator('h1');
  const selected: Selection = await heading.evaluate(
    async (node, manifest) => {
      const { createInspector } = await import('/__ivdni/browser.js' as string);
      return createInspector(manifest).inspect(node);
    },
    await api.manifest(),
  );
  const plan = await api.plan(
    ['text', 'color'].map((field, i) => ({
      target: selected.controls.find((t) => t.field === field)!.id,
      value: ['<Hello>', 'blue'][i],
    })),
  );
  assert.equal(plan.changes.length, 2);
  await api.apply(plan.id);
  await page.waitForFunction(() => {
    const h = document.querySelector('h1');
    return h?.textContent === '<Hello>' && getComputedStyle(h).color === 'rgb(0, 0, 255)';
  });
  assert.ok((await readFile(path.join(root, 'index.html'), 'utf8')).includes('&#60;Hello&#62;'));
  await api.undo(plan.id);
  await page.waitForFunction(() => document.querySelector('h1')?.textContent === 'Welcome');
  assert.equal(await readFile(path.join(root, 'theme.css'), 'utf8'), css);
  assert.equal(await readFile(path.join(root, 'index.html'), 'utf8'), original);
  console.log(
    'PASS native Vite HTML + CSS inspection, multi-file transaction, browser refresh, undo',
  );
} finally {
  await browser.close();
  await server.close();
  await rm(root, { recursive: true, force: true });
}
