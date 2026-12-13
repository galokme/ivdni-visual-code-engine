#!/usr/bin/env node

import { connect } from './client.js';

const help = `ivdni serve [root] [--port 5173] [--write]
ivdni inspect selector [--url http://127.0.0.1:5173/path]
ivdni plan '[{"target":"...","value":"..."}]' [--url URL]
ivdni plan -  (read JSON from stdin)
ivdni apply|undo|redo id [--url URL]
ivdni manifest|history [--url URL]
Use a trusted local React/Vite app. Visit /__ivdni/ for the editor. inspect requires Playwright Chromium.`;
const args = process.argv.slice(2);
function option(name: string) {
  const i = args.indexOf(name);
  if (i === -1) return;
  if (i === args.length - 1) throw Error('Missing ' + name);
  return args.splice(i, 2)[1];
}
async function main() {
  const url = option('--url') ?? 'http://127.0.0.1:5173/';
  const port = Number(option('--port') ?? 5173);
  const write = args.includes('--write');
  const [cmd, arg] = args.filter((a) => a !== '--write');
  if (!cmd || cmd === '--help' || cmd === 'help') {
    console.log(help);
    return;
  }
  if (cmd === 'serve') {
    const { visualCode } = await import('./vite.js');
    const { createServer } = await import('vite');
    const server = await createServer({
      root: arg,
      plugins: [visualCode({ write })],
      server: { host: '127.0.0.1', port, strictPort: true, open: false },
    });
    if (server.config.plugins.filter((p) => p.name === 'ivdni:visual-code').length !== 1)
      throw Error('PLUGIN_ALREADY_CONFIGURED: use the app dev command');
    await server.listen();
    console.log(write ? 'Editing enabled' : 'Read-only mode');
    return;
  }
  const api = await connect(url);
  switch (cmd) {
    case 'inspect': {
      const { chromium } = await import('playwright');
      const browser = await chromium.launch();
      try {
        const page = await browser.newPage();
        await page.goto(url);
        const locator = page.locator(arg);
        await locator.waitFor({ timeout: 10000 });
        const manifest = await api.manifest();
        return await locator.evaluate(async (el, m) => {
          const lib = await import('/__ivdni/browser.js' as string);
          return lib.createInspector(m).inspect(el);
        }, manifest);
      } finally {
        await browser.close();
      }
    }
    case 'manifest':
      return api.manifest();
    case 'history':
      return api.history();
    case 'plan': {
      let input = arg;
      if (arg === '-') {
        input = '';
        for await (const chunk of process.stdin) input += chunk;
      }
      return api.plan(JSON.parse(input));
    }
    case 'apply':
    case 'undo':
    case 'redo':
      return api[cmd](arg);
    default:
      throw Error(help);
  }
}
main()
  .then((data) => {
    if (data) console.log(JSON.stringify(data, null, 2));
  })
  .catch((error) => {
    console.error(JSON.stringify({ error: error.message }));
    process.exitCode = 1;
  });
