import { createServer } from 'vite';
import react from '@vitejs/plugin-react';
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { cp, readFile, mkdtemp, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { connect } from '../src/client.js';
import { visualCode } from '../src/vite.js';
import type { Selection } from '../src/contracts.js';

const root = await mkdtemp(path.resolve('evidence', 'app-'));
await cp('fixture/src', root + '/src', { recursive: true });
await cp('fixture/index.html', root + '/index.html');
const read = (file: string) => readFile(root + '/' + file, 'utf8');
const files = ['src/App.tsx', 'src/styles.css', 'src/Stat.tsx'];
const before = await Promise.all(files.map(read));
const server = await createServer({
  configFile: false,
  cacheDir: root + '/node_modules/.vite',
  root,
  plugins: [visualCode({ write: true }), react()],
  server: {
    host: '127.0.0.1',
    port: 0,
    hmr: true,
    // Observe rapid atomic replacements in the temporary fixture even if native events coalesce.
    watch: { usePolling: true, interval: 100 },
  },
});
const steps: string[] = [];
function passed(s: string) {
  steps.push(s);
  console.log('PASS', s);
}
const browser = await chromium.launch();
try {
  await server.listen();
  const origin = server.resolvedUrls!.local[0];
  const api = await connect(origin);
  const session = origin + '__ivdni/session';
  assert.equal(
    (await fetch(session, { headers: { origin: 'https://example.org', 'x-ivdni-client': 'sdk' } }))
      .status,
    403,
  );
  assert.equal((await fetch(origin + '__ivdni/rpc', { method: 'POST' })).status, 403);
  passed('cross-origin session and unauthenticated RPC denied');
  const page = await browser.newPage({ viewport: { width: 1440, height: 920 } });
  const errors: string[] = [];
  page.on('pageerror', (error) => {
    console.log(error.message);
    errors.push(error.message);
  });
  page.on('console', (m) => {
    if (m.type() === 'error') console.log(m.text().slice(0, 240));
  });
  page.on('response', (r) => {
    if (r.status() >= 400) console.log(r.status(), r.url());
  });
  page.setDefaultTimeout(30000);
  await page.goto(origin + '__ivdni/');
  await page.locator('#panel input[aria-label="text"]').waitFor();
  const frame = page.frameLocator('iframe');
  const app = page.frames()[1];
  await app.evaluate(() => {
    Object.assign(window, { testSentinel: 42, updates: 0 });
    window.addEventListener('ivdni:updated', () =>
      Reflect.set(window, 'updates', Reflect.get(window, 'updates') + 1),
    );
  });
  const inspect = async (selector: string): Promise<Selection> =>
    app.locator(selector).evaluate(
      async (el, m) => {
        const lib = await import('/__ivdni/browser.js' as string);
        return lib.createInspector(m).inspect(el);
      },
      await api.manifest(),
    );
  const selected = await inspect('.stat:nth-child(2) strong');
  assert.equal(selected.instance, 2);
  assert.equal(selected.count, 3);
  assert.equal(selected.site.file, 'src/Stat.tsx');
  const prop = selected.controls.find((c) => c.kind === 'prop')!;
  assert.equal(prop.file, 'src/App.tsx');
  assert.equal(prop.matches, 1);
  const shared = selected.controls.find((c) => c.field === 'color')!;
  assert.equal(shared.matches, 3);
  assert.equal(shared.computed, 'rgb(23, 57, 50)');
  passed('instance 2/3: Stat.tsx → App.tsx value prop + 3 CSS matches');
  // Independently cross-check the browser's matched author rule via CDP.
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('DOM.enable');
  await cdp.send('CSS.enable');
  const { root: documentNode } = await cdp.send('DOM.getDocument', { depth: -1, pierce: true });
  const { nodeId: iframeId } = await cdp.send('DOM.querySelector', {
    nodeId: documentNode.nodeId,
    selector: 'iframe',
  });
  const { node: frameNode } = await cdp.send('DOM.describeNode', {
    nodeId: iframeId,
    depth: 1,
    pierce: true,
  });
  const { nodeId } = await cdp.send('DOM.querySelector', {
    nodeId: frameNode.contentDocument!.nodeId,
    selector: '.stat:nth-child(2) strong',
  });
  const css = await cdp.send('CSS.getMatchedStylesForNode', { nodeId });
  assert.ok(
    css.matchedCSSRules?.some(
      (m) =>
        m.rule.selectorList.text === shared.selector &&
        m.rule.style.cssProperties.some(
          (p) => p.name === '--ivdni-rule' && p.value.trim() === shared.id.split(':')[0],
        ),
    ),
  );
  await cdp.detach();
  passed('CDP matched author rule agrees with the indexed CSS source');
  await page.screenshot({ path: 'evidence/playground.png' });
  await page.click('#preview');
  await frame.locator('button.save').click();
  await page.click('#design');
  await frame.locator('h1').click();
  await page.fill('[aria-label=text]', 'Alpine {guide}');
  await page.fill('[aria-label=color]', '#c64121');
  assert.equal(await frame.locator('h1').textContent(), 'Alpine {guide}');
  assert.equal(await frame.locator('h1').evaluate((n) => getComputedStyle(n).color), 'rgb(198, 65, 33)');
  assert.equal(await read(files[0]), before[0]);
  assert.equal(await read(files[1]), before[1]);
  await page.click('#review');
  await page.waitForSelector('dialog[open]');
  assert.equal(await page.locator('#diff pre').count(), 2);
  await page.screenshot({ path: 'evidence/diff.png' });
  await page.click('#apply');
  const expected = async (text: string, color: string) =>
    app.waitForFunction(
      ([label, hue]) => {
        const title = document.querySelector('h1');
        return title?.textContent === label && getComputedStyle(title!).color === hue;
      },
      [text, color],
    );
  await expected('Alpine {guide}', 'rgb(198, 65, 33)');
  assert.ok((await read(files[0])).includes('Alpine {guide}'));
  assert.ok((await read(files[1])).includes('#c64121'));
  await page.click('#undo');
  await expected('Dolomites', 'rgb(20, 47, 42)');
  await page.click('#redo');
  await expected('Alpine {guide}', 'rgb(198, 65, 33)');
  await page.click('#undo');
  await expected('Dolomites', 'rgb(20, 47, 42)');
  assert.equal(await frame.locator('button.save').textContent(), 'Saved');
  assert.equal(await app.evaluate(() => Reflect.get(window, 'testSentinel')), 42);
  const updates = await app.evaluate(() => Reflect.get(window, 'updates'));
  assert.ok(updates > 0);
  passed(
    'UI preview → 2-file diff → apply → undo → redo → undo, HMR events ' +
      updates +
      ', document and Saved state retained',
  );
  const plan = await api.plan([{ target: prop.id, value: '8 days' }]);
  await api.apply(plan.id);
  await app.waitForFunction(() => document.querySelectorAll('strong')[1].textContent === '8 days');
  assert.deepEqual(await frame.locator('strong').allTextContents(), ['120 km', '8 days', 'Advanced']);
  await api.undo(plan.id);
  assert.equal(await read(files[0]), before[0], 'SDK undo must restore App.tsx on disk');
  await app.waitForFunction(() => document.querySelectorAll('strong')[1].textContent === '10 days');
  passed('SDK single call-site edit and rollback');
  await page.click('[data-size="390"]');
  assert.equal(await app.evaluate(() => innerWidth), 390);
  await page.click('#source');
  await page.waitForSelector('#panel pre');
  await page.click('#history');
  assert.deepEqual(await Promise.all(files.map(read)), before);
  assert.deepEqual(errors, []);
  passed('390px viewport, source and history, original bytes restored, zero page errors');
  await writeFile(
    'evidence/browser.json',
    JSON.stringify({ chromium: browser.version(), steps }, null, 2),
  );
} finally {
  await browser.close();
  await server.close();
  await rm(root, { recursive: true, force: true });
}
