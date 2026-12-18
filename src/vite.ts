import { editorMiddleware } from './middleware.js';
import path from 'node:path';
import type { Plugin } from 'vite';
import { Engine } from './engine.js';
export interface Options {
  write?: boolean;
}
export function visualCode(options: Options = {}): Plugin {
  let root: string, engine: Engine;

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
      server.middlewares.use(
        editorMiddleware(engine, {
          committed(result, action) {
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
          },
        }),
      );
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
