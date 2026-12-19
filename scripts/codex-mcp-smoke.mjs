import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { readFile } from 'node:fs/promises';
import { createFixture } from './mcp-smoke-fixture.mjs';
import { fileURLToPath } from 'node:url';

const writes = process.argv.includes('--exercise-approval');
const fixture = writes ? await createFixture() : null;
const url = fixture?.url || process.argv[2] || 'http://127.0.0.1:5179/';
await fetch(url).then((response) => assert.ok(response.ok));
const entry = fileURLToPath(new URL('../packages/mcp/cli.js', import.meta.url));
const app = spawn(
  'codex',
  [
    'app-server',
    '-c',
    'mcp_servers.ivdni_smoke.command="node"',
    '-c',
    'mcp_servers.ivdni_smoke.args=' +
      JSON.stringify([entry, '--url', url, ...(writes ? ['--write'] : [])]),
  ],
  { stdio: ['pipe', 'pipe', 'inherit'] },
);
const pending = new Map();
let id = 0,
  approve = false,
  confirmations = 0;
createInterface({ input: app.stdout }).on('line', (line) => {
  let message;
  try {
    message = JSON.parse(line);
  } catch {
    return;
  }
  if (message.method === 'mcpServer/elicitation/request') {
    assert.ok(writes && message.params.serverName === 'ivdni_smoke');
    assert.match(message.params.message, /App\.jsx/);
    confirmations++;
    const result = approve
      ? { action: 'accept', content: { approve: true } }
      : { action: 'decline', content: null };
    app.stdin.write(JSON.stringify({ id: message.id, result }) + '\n');
    return;
  }
  const handler = pending.get(message.id);
  if (handler) handler(message);
});
function request(method, params) {
  const key = ++id;
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(Error('Timed out: ' + method)), 20000);
    pending.set(key, (message) => {
      clearTimeout(timeout);
      pending.delete(key);
      if (message.error) reject(Error(method + ': ' + message.error.message));
      else resolve(message.result);
    });
    app.stdin.write(JSON.stringify({ id: key, method, params }) + '\n');
  });
}
try {
  await request('initialize', {
    clientInfo: { name: 'ivdni-release-check', version: '1' },
    capabilities: { experimentalApi: true },
  });
  app.stdin.write(JSON.stringify({ method: 'initialized' }) + '\n');
  const inventory = await request('mcpServerStatus/list', { serverName: 'ivdni_smoke' });
  const server = inventory.data.find((server) => server.name === 'ivdni_smoke');
  assert.ok(server?.tools.manifest);
  assert.equal(Boolean(server.tools.apply), writes);
  const { thread } = await request('thread/start', {
    ephemeral: true,
    sandbox: 'read-only',
    approvalPolicy: 'on-request',
  });
  const call = (tool, args) =>
    request('mcpServer/tool/call', {
      threadId: thread.id,
      server: 'ivdni_smoke',
      tool,
      arguments: args,
    });
  const selection = await call('inspect', { selector: 'h1' });
  assert.ok(!selection.isError);
  assert.equal(selection.structuredContent.value.site.tag, 'h1');
  console.log('PASS Codex app-server discovered and called the MCP inspect tool');
  if (fixture) {
    const { root, source } = fixture;
    const target = selection.structuredContent.value.controls.find((t) => t.kind === 'text').id;
    const {
      structuredContent: { value: plan },
    } = await call('plan', { edits: [{ target, value: 'Confirmed' }] });
    assert.deepEqual((await call('review', { id: plan.id })).structuredContent.value, plan);
    assert.match(JSON.stringify(await call('apply', { id: plan.id })), /APPROVAL_DENIED/);
    assert.equal(await readFile(root + '/App.jsx', 'utf8'), source);
    approve = true;
    assert.ok(!(await call('apply', { id: plan.id })).isError);
    assert.match(await readFile(root + '/App.jsx', 'utf8'), /Confirmed/);
    assert.ok(!(await call('undo', { id: plan.id })).isError);
    assert.equal(await readFile(root + '/App.jsx', 'utf8'), source);
    assert.equal(confirmations, 3);
    console.log(
      'PASS Codex app-server transported decline, apply confirmation and undo confirmation',
    );
  }
} finally {
  app.stdin.end();
  app.kill();
  await fixture?.close();
}
