import { createServer } from 'vite';
import react from '@vitejs/plugin-react';
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { cp, readFile, mkdtemp, rm } from 'node:fs/promises';
import path from 'node:path';
import { visualCode } from '../src/vite.js';

const root = await mkdtemp(path.resolve('evidence', 'canvas-'));
await cp('fixture/src', root + '/src', { recursive: true });
await cp('fixture/index.html', root + '/index.html');
const file = root + '/src/App.tsx';
const before = await readFile(file, 'utf8');
const server = await createServer({
  configFile: false,
  cacheDir: root + '/node_modules/.vite',
  root,
  plugins: [visualCode({ write: true }), react()],
  server: { host: '127.0.0.1', port: 0, hmr: true },
});
const browser = await chromium.launch();
try {
  await server.listen();
  const page = await browser.newPage({ viewport: { width: 1440, height: 920 } });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.setDefaultTimeout(7000);
  await page.goto(server.resolvedUrls!.local[0] + '__ivdni/');
  await page.locator('#highlight').waitFor();
  const title = page.frameLocator('iframe[title=Application]').locator('h1');
  const drag = async (x: number, y: number, dx: number, dy: number) => {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx, y + dy, { steps: 7 });
    await page.mouse.up();
  };
  const box = (await title.boundingBox())!;
  await drag(box.x + 40, box.y + 20, 24, 16);
  await page.locator('#review:enabled').waitFor();
  assert.equal(await title.evaluate((n) => getComputedStyle(n).marginLeft), '24px');
  assert.equal(await readFile(file, 'utf8'), before);
  await page.click('#review');
  await page.waitForSelector('dialog[open]');
  assert.match(await page.innerText('#diff'), /marginLeft/);
  await page.click('#apply');
  await page.locator('#undo:enabled').waitFor();
  assert.match(await readFile(file, 'utf8'), /marginLeft/);
  await page.click('#undo');
  await page.locator('#redo:enabled').waitFor();
  assert.equal(await readFile(file, 'utf8'), before);
  await title.evaluate((n) => {
    if (n.getAttribute('style'))
      return new Promise<void>((resolve) => {
        const observer = new MutationObserver(() => {
          observer.disconnect();
          resolve();
        });
        observer.observe(n, { attributes: true });
        setTimeout(resolve, 1000);
      });
  });
  await title.click();
  await page.click('[aria-label="Zoom out"]');
  const handle = (await page.locator('#highlight em').last().boundingBox())!;
  await drag(handle.x + handle.width / 2, handle.y + handle.height / 2, -32, 16);
  await page.locator('#review:enabled').waitFor();
  await page.click('#review');
  await page.waitForSelector('dialog[open]');
  assert.match(await page.innerText('#diff'), /width/);
  assert.match(await page.innerText('#diff'), /height/);
  await page.click('#back');
  await page.click('#reset');
  await page.click('[aria-label="Reset zoom and pan"]');
  await page.click('[aria-label="Marquee"]');
  const subtitle = (await page
    .frameLocator('iframe[title=Application]')
    .locator('.subtitle')
    .boundingBox())!;
  await drag(box.x + 12, box.y + 12, box.width * 0.9, subtitle.y + subtitle.height - box.y);
  assert.ok((await page.locator('.layer.active').count()) >= 2);
  assert.deepEqual(errors, []);
  console.log('PASS canvas drag → preview → diff → JSX write → undo, scaled resize, marquee');
} finally {
  await browser.close();
  await server.close();
  await rm(root, { recursive: true, force: true });
}
