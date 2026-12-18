import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';

import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plan } from './contracts.js';
import { fileURLToPath } from 'node:url';
import { Engine, checkedPath } from './engine.js';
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

export function editorMiddleware(
  engine: Engine,
  options: {
    files?: readonly string[];
    committed?: (plan: Plan, action: 'apply' | 'undo' | 'redo') => void;
  } = {},
) {
  const session = randomUUID(),
    root = engine.root;
  return async (req: IncomingMessage, res: ServerResponse, next: () => void) => {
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
      if (route === 'session' && req.method === 'GET' && req.headers['x-ivdni-client'] === 'sdk') {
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
          for (const file of options.files ?? []) {
            engine.invalidate(file);
            const name = await checkedPath(root, file);
            await engine.transform(file, await readFile(name, 'utf8'));
          }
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
          options.committed?.(result, action);
          break;
        default:
          return fail('UNKNOWN_ACTION');
      }
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify(result));
    } catch (e) {
      fail(e instanceof Error ? e.message.replaceAll(root, '<project>') : 'FAILED');
    }
  };
}
