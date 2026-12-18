import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';
import { Engine } from './engine.js';
export interface Options {
  write?: boolean;
}
const assets = new Map([
  ['', ['../src/ui/index.html', 'text/html']],
  ['canvas.js', ['../src/ui/canvas.js', 'text/javascript']],
  ['canvas.css', ['../src/ui/canvas.css', 'text/css']],
  ['structure.js', ['../src/ui/structure.js', 'text/javascript']],
  ['style-properties.js', ['../dist/style-properties.js', 'text/javascript']],
  ['ui.js', ['../src/ui/ui.js', 'text/javascript']],
  ['ui.css', ['../src/ui/ui.css', 'text/css']],
  ['browser.js', ['../dist/browser.js', 'text/javascript']],
  ['client.js', ['../dist/client.js', 'text/javascript']],
]);
export function visualCode(options: Options = {}): Plugin {
  let root: string, engine: Engine;
  const session = randomUUID();
  const pendingRefresh = new Map<string, ReturnType<typeof setTimeout>>();
  const rel = (id: string) => path.relative(root, id).split(path.sep).join('/');
  return {
    name: 'ivdni:visual-code',
    apply: 'serve',
    enforce: 'pre',
    async configResolved(config) {
      root = config.root;
      engine = new Engine(root, options.write === true);
      if (options.write) await engine.recover();
    },
    configureServer(server) {
      server.httpServer?.once('listening', () => {
        const addr = server.httpServer?.address();
        if (addr && typeof addr !== 'string')
          server.config.logger.info('  IVDNI editor → http://127.0.0.1:' + addr.port + '/__ivdni/');
      });
      server.httpServer?.once('close', () => {
        for (const timer of pendingRefresh.values()) clearTimeout(timer);
      });
      server.watcher.on('unlink', (file) => engine.invalidate(rel(file)));
      server.middlewares.use(async (req, res, next) => {
        const url = req.url?.split('?')[0] ?? '';
        if (!url.startsWith('/__ivdni/')) return next();
        const route = url.slice('/__ivdni/'.length);
        const fail = (message: string, status = 400) => {
          res.statusCode = status;
          res.setHeader('content-type', 'application/json');
          res.end(JSON.stringify({ error: message }));
        };
        const ip = req.socket.remoteAddress,
          host = req.headers.host ?? '';
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
        res.setHeader('Content-Security-Policy', "frame-ancestors 'none'");
        if (
          !['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(ip ?? '') ||
          !/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host) ||
          (req.headers.origin && req.headers.origin !== 'http://' + host) ||
          ['cross-site', 'same-site'].includes(req.headers['sec-fetch-site'] ?? '')
        )
          return fail('LOCAL_ORIGIN_ONLY', 403);
        try {
          const asset = assets.get(route);
          if (req.method === 'GET' && asset) {
            res.setHeader('content-type', asset[1] + '; charset=utf-8');
            res.end(await readFile(fileURLToPath(new URL(asset[0], import.meta.url))));
            return;
          }
          if (
            route === 'session' &&
            req.method === 'GET' &&
            req.headers['x-ivdni-client'] === 'sdk'
          ) {
            res.end(session);
            return;
          }
          if (
            route !== 'rpc' ||
            req.method !== 'POST' ||
            req.headers['x-ivdni-session'] !== session ||
            req.headers['content-type'] !== 'application/json'
          )
            return fail('FORBIDDEN', 403);
          let body = '';
          req.setEncoding('utf8');
          for await (const chunk of req) {
            body += chunk;
            if (body.length > 65536) return fail('REQUEST_TOO_LARGE', 413);
          }
          const { action, data } = JSON.parse(body);
          let result;
          switch (action) {
            case 'manifest':
              result = engine.manifest();
              break;
            case 'plan':
              result = await engine.plan(data);
              break;
            case 'history':
              result = engine.history();
              break;
            case 'apply':
            case 'undo':
            case 'redo':
              result = await engine.run(action, data);
              // Atomic saves in quick succession can be coalesced by the file watcher.
              // Retrigger Vite only if the loaded manifest still refers to the old bytes.
              for (const change of result.changes) {
                const { file } = change;
                const expected = action === 'undo' ? change.beforeHash : change.afterHash;
                clearTimeout(pendingRefresh.get(file));
                pendingRefresh.set(
                  file,
                  setTimeout(() => {
                    pendingRefresh.delete(file);
                    if (engine.manifest().sites.some((s) => s.file === file && s.hash !== expected))
                      server.watcher.emit('change', path.resolve(root, file));
                  }, 500),
                );
              }
              break;
            default:
              return fail('UNKNOWN_ACTION');
          }
          res.setHeader('content-type', 'application/json');
          res.end(JSON.stringify(result));
        } catch (e) {
          fail(e instanceof Error ? e.message.replaceAll(root, '<project>') : 'FAILED');
        }
      });
    },
    transformIndexHtml: {
      order: 'pre',
      async handler(html, ctx) {
        const result = await engine.transform(rel(ctx.filename), html).catch(() => null);
        return {
          html: result?.code ?? html,
          tags: [
            {
              tag: 'script',
              attrs: { type: 'module' },
              children: `import {createHotContext} from "/@vite/client";const hot=createHotContext("/__ivdni/bridge");hot.on("vite:afterUpdate",()=>window.dispatchEvent(new Event("ivdni:updated")));`,
            },
          ],
        };
      },
    },
    transform: {
      order: 'pre',
      async handler(code, id, opts) {
        if (id.endsWith('.css?direct')) id = id.slice(0, -7);
        if (
          (opts?.ssr && !/[.](vue|svelte)$/.test(id)) ||
          id.includes('?') ||
          !path.isAbsolute(id) ||
          !/[.](jsx|tsx|css|vue|svelte)$/.test(id)
        )
          return null;
        const file = rel(id);
        if (
          file.split('/').some((p) => p === 'node_modules' || p.startsWith('.')) ||
          path.isAbsolute(file)
        )
          return null;
        try {
          return await engine.transform(file, code);
        } catch (e) {
          this.warn(String(e));
          return null;
        }
      },
    },
  };
}
