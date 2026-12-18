import { createServer } from 'vite';
import react from '@vitejs/plugin-react';
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { cp, readFile, mkdtemp, rm } from 'node:fs/promises';
import path from 'node:path';
import { visualCode } from '../src/vite.js';

const browser = await chromium.launch();
const root = await mkdtemp(path.resolve('evidence', 'app-structure-'));

await cp('fixture/src', root + '/src', { recursive: true });
await cp('fixture/index.html', root + '/index.html');
const server = await createServer({
  configFile: false,
  cacheDir: root + '/node_modules/.vite',
  root,
  plugins: [visualCode({ write: true }), react()],
  server: { host: '127.0.0.1', port: 5371, hmr: true },
});
try {
  const read = () => readFile(root + '/src/App.tsx', 'utf8');
  const before = await read();
  await server.listen();
  const page = await browser.newPage({ viewport: { width: 1440, height: 920 } });
  const errors: string[] = [];
  page.on('pageerror', (e) => {
    errors.push(e.message);
    console.error(e.message);
  });
  page.setDefaultTimeout(12000);
  await page.goto(server.resolvedUrls!.local[0] + '__ivdni/');
  await page.locator('#panel input[aria-label="text"]').waitFor();
  const frame = page.frameLocator('#window iframe');
  await frame.locator('h1').click();
  await page
    .locator('summary')
    .filter({ hasText: /^Structure$/ })
    .click();
  await page.getByLabel('Structure operation').selectOption('group');
  await page.getByRole('button', { name: 'Review structure' }).click();
  await page.waitForSelector('dialog[open]');
  assert.match(await page.locator('#diff').innerText(), /<div><h1/);
  assert.equal(await read(), before);
  await page.click('#apply');
  await frame.locator('.poster > div > h1 + p').waitFor();
  assert.match(await read(), /<div><h1[\s\S]*<\/p><\/div>/);
  await page.click('#undo');
  await frame.locator('.poster > h1 + p').waitFor();
  assert.equal(await read(), before);
  assert.deepEqual(errors, []);
  console.log('PASS JSX grouping → diff → file write → HMR → undo → exact byte restoration');
} finally {
  await browser.close();
  await server.close();
  await rm(root, { recursive: true, force: true });
}
