import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createServer } from 'vite';
import vue from '@vitejs/plugin-vue';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { visualCode } from '../src/vite.js';
import { connect } from '../src/client.js';
import type { Selection } from '../src/contracts.js';

const browser = await chromium.launch();
try {
  for (const framework of ['vue', 'svelte']) {
    const isVue = framework === 'vue';
    const root = await mkdtemp(path.resolve('evidence', framework + '-'));
    const file = 'Heading.' + framework;
    const source = isVue
      ? '<template><h1 :class="styles.hero">Heading</h1></template><script setup>import styles from "./heading.module.css"</script>'
      : '<script>import styles from "./heading.module.css"</script><h1 class={styles.hero}>Heading</h1>';
    const css = '.hero {color: #234567;}';
    await writeFile(root + '/' + file, source);
    await writeFile(root + '/heading.module.css', css);
    await writeFile(
      root + '/index.html',
      '<div id="app"></div><script type="module" src="/main.js"></script>',
    );
    await writeFile(
      root + '/main.js',
      'import Heading from "./' +
        file +
        '";' +
        (isVue
          ? 'import {createApp} from "vue"; createApp(Heading).mount("#app")'
          : 'import {mount} from "svelte"; mount(Heading,{target:document.querySelector("#app")})'),
    );
    const server = await createServer({
      root,
      configFile: false,
      cacheDir: root + '/node_modules/.vite',
      plugins: [visualCode({ write: true }), isVue ? vue() : svelte({ configFile: false })],
      server: { host: '127.0.0.1', port: 0 },
    });
    try {
      await server.listen();
      const page = await browser.newPage();
      page.setDefaultTimeout(10000);
      page.on('pageerror', (e) => console.error(e.message));
      const origin = server.resolvedUrls!.local[0];
      const api = await connect(origin);
      await page.goto(origin);
      const title = page.locator('h1');
      await title.waitFor();
      const selection: Selection = await title.evaluate(
        async (n, m) =>
          (await import('/__ivdni/browser.js' as string)).createInspector(m).inspect(n),
        await api.manifest(),
      );
      const plan = await api.plan(
        ['text', 'color'].map((field, i) => ({
          target: selection.controls.find((t) => t.field === field)!.id,
          value: ['Edited', '#ab3412'][i],
        })),
      );
      assert.equal(plan.changes.length, 2);
      await api.apply(plan.id);
      await page.waitForFunction(() => {
        const h = document.querySelector('h1');
        return h?.textContent === 'Edited' && getComputedStyle(h).color === 'rgb(171, 52, 18)';
      });
      await api.undo(plan.id);
      await page.waitForFunction(() => {
        const h = document.querySelector('h1');
        return h?.textContent === 'Heading' && getComputedStyle(h).color === 'rgb(35, 69, 103)';
      });
      assert.equal(await readFile(root + '/' + file, 'utf8'), source);
      assert.equal(await readFile(root + '/heading.module.css', 'utf8'), css);
      await page.close();
      console.log('PASS', framework, 'template + CSS Module inspect, apply, HMR and undo');
    } finally {
      await server.close();
      await rm(root, { recursive: true, force: true });
    }
  }
} finally {
  await browser.close();
}
