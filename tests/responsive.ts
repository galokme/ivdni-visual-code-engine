import { createServer } from 'vite';
import react from '@vitejs/plugin-react';
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { cp, readFile, mkdtemp, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { visualCode } from '../src/vite.js';

const root = await mkdtemp(path.resolve('evidence', 'responsive-'));
await cp('fixture/src', root + '/src', { recursive: true });
await cp('fixture/index.html', root + '/index.html');
const css = root + '/src/styles.css';
const read = () => readFile(css, 'utf8');
const original =
  ':root { --title-ink: #142f2a; }\n' +
  (await read()).replace('color: #142f2a;', 'color: var(--title-ink);');
await writeFile(css, original);
const server = await createServer({
  configFile: false,
  root,
  plugins: [visualCode({ write: true }), react()],
  server: { host: '127.0.0.1', port: 0 },
});
const browser = await chromium.launch();
try {
  await server.listen();
  const page = await browser.newPage({
    viewport: { width: 1600, height: 960 },
    recordVideo: process.env.IVDNI_RECORD
      ? { dir: 'evidence', size: { width: 1600, height: 960 } }
      : undefined,
  });
  page.setDefaultTimeout(10000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(server.resolvedUrls!.local[0] + '__ivdni/');
  await page.waitForSelector('#highlight');
  await page.click('#compare');
  const app = page.frameLocator('#window iframe'),
    phone = page.frameLocator('.phone iframe');
  await phone.locator('h1').waitFor();
  const media = page.locator('[data-selector=".title"]');
  await media.getByLabel('Breakpoint pixels').fill('450');
  await media.getByLabel('Responsive property').fill('font-size');
  await media.getByLabel('Responsive value').fill('36px');
  await media.getByRole('button').click();
  const size = () => phone.locator('h1').evaluate((n) => getComputedStyle(n).fontSize);
  assert.equal(await size(), '36px');
  assert.notEqual(await app.locator('h1').evaluate((n) => getComputedStyle(n).fontSize), '36px');
  await page.locator('[aria-label="--title-ink"]').fill('#b83219');
  assert.equal(
    await phone.locator('h1').evaluate((n) => getComputedStyle(n).color),
    'rgb(184, 50, 25)',
  );
  assert.equal(await read(), original);
  await page.screenshot({ path: 'evidence/responsive.png' });
  await page.click('#review');
  await page.waitForSelector('dialog[open]');
  assert.match(await page.innerText('#diff'), /@media \(max-width: 450px\)/);
  await page.click('#apply');
  await page.locator('#undo:enabled').waitFor();
  assert.match(await read(), /font-size: 36px/);
  await page.waitForFunction(() => {
    const n = document
      .querySelector<HTMLIFrameElement>('.phone iframe')
      ?.contentDocument?.querySelector('h1');
    return !!n && getComputedStyle(n).fontSize === '36px';
  });
  await page.click('#undo');
  await page.locator('#redo:enabled').waitFor();
  assert.equal(await read(), original);
  await page.click('#compare');
  await app.locator('h1').click();
  await app.locator('.subtitle').click({ modifiers: ['Control'] });
  const historyRefresh = page.waitForResponse(
    (response) =>
      response.url().endsWith('/__ivdni/rpc') &&
      response.request().postDataJSON()?.action === 'history',
  );
  await page.locator('#window iframe').evaluate((frame) => {
    (frame as HTMLIFrameElement).contentWindow!.dispatchEvent(new Event('ivdni:updated'));
  });
  await historyRefresh;
  await page.getByLabel('Local property').selectOption('font-size');
  assert.equal(await page.getByLabel('Local value').getAttribute('placeholder'), 'Mixed');
  await page.getByLabel('Local value').fill('28px');
  await page.locator('#window iframe').evaluate((frame) => {
    (frame as HTMLIFrameElement).contentWindow!.dispatchEvent(new Event('ivdni:updated'));
  });
  await page.waitForFunction(() =>
    document.querySelector('#status')?.textContent?.startsWith('Local preview'),
  );
  for (const selector of ['h1', '.subtitle'])
    assert.equal(await app.locator(selector).evaluate((n) => getComputedStyle(n).fontSize), '28px');
  await page.click('#review');
  await page.waitForSelector('dialog[open]');
  assert.equal((await page.innerText('#diff')).match(/fontSize: "28px"/g)?.length, 2);
  await page.click('#apply');
  await page.locator('#undo:enabled').waitFor();
  assert.equal(
    (await readFile(root + '/src/App.tsx', 'utf8')).match(/fontSize: "28px"/g)?.length,
    2,
  );
  await page.click('#undo');
  await page.locator('#redo:enabled').waitFor();
  assert.deepEqual(errors, []);
  await page.close();
  if (page.video()) await page.video()!.saveAs('evidence/editor.webm');
  console.log(
    'PASS comparison, token and breakpoint CSS preview/write/undo, mixed selection JSX batch',
  );
} finally {
  await browser.close();
  await server.close();
  await rm(root, { recursive: true, force: true });
}
