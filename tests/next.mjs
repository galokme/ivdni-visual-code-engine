import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import path from 'node:path';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { Engine, editorMiddleware, nextLoaderPath } from '../dist/index.js';

const dir = process.env.IVDNI_NEXT_ROOT;
if (!dir) throw Error('Set IVDNI_NEXT_ROOT to a directory containing Next 15 and React 19');
const next = createRequire(path.resolve(dir, 'package.json'))('next');
const root = await mkdtemp(path.resolve(dir, 'next-test-'));
const file = 'pages/index.jsx';
const original = 'export default function Page(){return <main><h1>North</h1></main>}';
await mkdir(root + '/pages');
await writeFile(root + '/' + file, original);
const engine = new Engine(root, true);
await engine.recover();
const editor = editorMiddleware(engine, { files: [file] });
await writeFile(
  root + '/next.config.mjs',
  `export default {
  webpack(config, {dev}) {
    if (dev) config.module.rules.push({test: /\\.[jt]sx$/, enforce: 'pre',
      include: ${JSON.stringify(root + '/pages')}, use: [${JSON.stringify(nextLoaderPath)}]});
    return config;
  }
}`,
);
const app = next({ dev: true, dir: root });
const server = createServer((req, res) =>
  editor(req, res, () => app.getRequestHandler()(req, res)),
);
const browser = await chromium.launch();
try {
  await app.prepare();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const page = await browser.newPage();
  page.setDefaultTimeout(25000);
  page.on('pageerror', (e) => console.error(e.message));
  await page.goto('http://127.0.0.1:' + server.address().port + '/__ivdni/');
  const title = page.frameLocator('#window iframe').locator('h1');
  await title.waitFor();
  assert.ok(await title.getAttribute('data-ivdni-source-id'));
  await page.locator('[aria-label=text]').fill('South');
  assert.equal(await title.innerText(), 'South');
  await page.click('#review');
  await page.click('#apply');
  await page.waitForSelector('#undo:enabled');
  assert.match(await readFile(root + '/' + file, 'utf8'), /South/);
  await page.click('#reload');
  await title.filter({ hasText: 'South' }).waitFor();
  await page.click('#undo');
  await page.waitForSelector('#redo:enabled');
  assert.equal(await readFile(root + '/' + file, 'utf8'), original);
  await page.click('#reload');
  await title.filter({ hasText: 'North' }).waitFor();
  console.log(
    'PASS Next webpack development renderer → Playground edit, review, apply, reload and undo',
  );
} finally {
  await browser.close();
  server.closeAllConnections();
  server.close();
  await app.close();
  await rm(root, { recursive: true, force: true });
}

// Next's webpack development watchers can outlive its custom server.
process.exit(0);
