import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';
import { visualCode } from '../dist/vite.js';

export async function createFixture() {
  const root = await mkdtemp(path.resolve('evidence', 'mcp-client-'));
  const source = 'export default function App(){return <h1>Original</h1>}\n';

  await writeFile(
    root + '/index.html',
    '<div id="root"></div><script type="module" src="/main.jsx"></script>',
  );
  await writeFile(
    root + '/main.jsx',
    'import {createRoot} from "react-dom/client";import App from "./App";createRoot(document.querySelector("#root")).render(<App/>);',
  );
  await writeFile(root + '/App.jsx', source);
  const vite = await createServer({
    root,
    configFile: false,
    plugins: [visualCode({ write: true }), react()],
    server: { host: '127.0.0.1', port: 0 },
  });
  await vite.listen();
  return {
    root,
    source,
    url: vite.resolvedUrls.local[0],
    async close() {
      await vite.close();
      await rm(root, { recursive: true, force: true });
    },
  };
}
