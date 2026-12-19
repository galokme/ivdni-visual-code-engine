import { ElicitRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';
import { visualCode } from '../dist/vite.js';
import { resolveCodeNode, reviewCodeFiles } from '../dist/host.js';
import type { CodeProject } from '../dist/host.js';
import type { Selection, Plan } from '../src/contracts.js';

const root = await mkdtemp(path.resolve('evidence', 'app-'));
const source = 'export function App(){return <h1 data-ivdni-id="header">Hello</h1>}\n';
const file = 'App.tsx';
await writeFile(root + '/' + file, source);
await writeFile(
  root + '/main.tsx',
  'import { createRoot } from "react-dom/client";import { App } from "./App";createRoot(document.body).render(<App/>);',
);
await writeFile(
  root + '/index.html',
  '<body><script type="module" src="/main.tsx"></script></body>',
);
const vite = await createServer({
  root,
  configFile: false,
  plugins: [visualCode({ write: true }), react()],
  server: { host: '127.0.0.1', port: 0 },
});
const client = new Client(
  { name: 'ivdni-integration', version: '1' },
  { capabilities: { elicitation: { form: {} } } },
);
const unsupported = new Client({ name: 'ivdni-no-approval', version: '1' });
let approve = false;
let approvalCount = 0;
client.setRequestHandler(ElicitRequestSchema, ({ params }) => {
  assert.match(params.message, /App\.tsx/);
  approvalCount++;
  return approve ? { action: 'accept', content: { approve: true } } : { action: 'decline' };
});
const readonly = new Client({ name: 'ivdni-reviewer', version: '1' });
try {
  await vite.listen();
  const args = ['dist/cli.js', 'mcp', '--url', vite.resolvedUrls!.local[0]];
  await readonly.connect(new StdioClientTransport({ command: process.execPath, args }));
  assert.deepEqual((await readonly.listTools()).tools.map((t) => t.name).sort(), [
    'history',
    'inspect',
    'manifest',
    'plan',
    'review',
  ]);
  await unsupported.connect(
    new StdioClientTransport({ command: process.execPath, args: [...args, '--write'] }),
  );
  await client.connect(
    new StdioClientTransport({ command: process.execPath, args: [...args, '--write'] }),
  );
  async function call(name: string, input: Record<string, unknown> = {}) {
    const reply = await client.callTool({ name, arguments: input });
    const [part] = reply.content as { text: string }[];
    assert.ok(!reply.isError, part.text);
    return JSON.parse(part.text);
  }
  const selection: Selection = await call('inspect', {
    selector: 'h1',
    viewport: { width: 390, height: 844 },
  });
  const target = selection.controls.find((c) => c.kind === 'text')!.id;
  const plan: Plan = await call('plan', { edits: [{ target, value: 'Updated' }] });
  const { id } = plan;
  await assert.rejects(call('apply', { id }), /REVIEW_REQUIRED/);
  assert.deepEqual(await call('review', { id }), plan);
  const read = () => readFile(root + '/' + file, 'utf8');
  assert.equal(await read(), source);
  const parserPath = process.env.IVDNI_CODE_PARSER;
  const parse: ((files: Record<string, string>) => CodeProject) | undefined =
    parserPath && (await import(pathToFileURL(parserPath).href)).parseProject;
  let reviewed: string | undefined;
  if (parse) {
    const project = parse({ [file]: source });
    assert.equal(resolveCodeNode(project, await call('manifest'), 'header').id, selection.site.id);
    const next = reviewCodeFiles(project, plan);
    reviewed = next.files[file];
    assert.equal(parse(next.files).status, 'complete');
    assert.throws(() => reviewCodeFiles(parse(next.files), plan), /STALE_SOURCE/);
  }
  await assert.rejects(call('apply', { id }), /APPROVAL_DENIED/);
  assert.equal(await read(), source);
  approve = true;
  await call('apply', { id });
  const denied = await unsupported.callTool({ name: 'undo', arguments: { id } });
  assert.ok(denied.isError);
  assert.match(JSON.stringify(denied.content), /APPROVAL_UNAVAILABLE/);
  assert.match(await read(), /Updated/);
  assert.equal((await call('inspect', { selector: 'h1' })).text, 'Updated');
  if (parse) {
    assert.equal(await read(), reviewed);
    const updated = parse({ [file]: await read() });
    assert.equal(
      resolveCodeNode(updated, await call('manifest'), 'header').targets.find(
        (t) => t.kind === 'text',
      )!.value,
      'Updated',
    );
    console.log('PASS IVDNI Code parseProject → resolve → review → write → reparse');
  }
  assert.equal((await call('history')).undo.at(-1).id, id);
  await call('undo', { id });
  assert.equal(await read(), source);
  await call('redo', { id });
  assert.match(await read(), /Updated/);
  await call('undo', { id });
  assert.equal(await read(), source);
  assert.equal(approvalCount, 5);
  console.log(
    'PASS MCP stdio read/write capabilities, inspect, plan, review, write, render, history, undo and redo',
  );
} finally {
  await Promise.all([client.close(), readonly.close(), unsupported.close()]);
  await vite.close();
  await rm(root, { recursive: true, force: true });
}
