import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const url = process.argv[2] || 'http://127.0.0.1:5179/';
await fetch(url).then(response => assert.ok(response.ok));
const entry = fileURLToPath(new URL('../packages/mcp/cli.js', import.meta.url));
const app = spawn('codex', [
  'app-server', '-c', 'mcp_servers.ivdni_smoke.command="node"',
  '-c', 'mcp_servers.ivdni_smoke.args=' + JSON.stringify([entry, '--url', url]),
], { stdio: ['pipe', 'pipe', 'inherit'] });
const pending = new Map();
let id = 0;
createInterface({ input: app.stdout }).on('line', line => {
  let message;
  try { message = JSON.parse(line); } catch { return; }
  const handler = pending.get(message.id);
  if (handler) handler(message);
});
function request(method, params) {
  const key = ++id;
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(Error('Timed out: ' + method)), 20000);
    pending.set(key, message => {
      clearTimeout(timeout);
      pending.delete(key);
      if (message.error) reject(Error(method + ': ' + message.error.message));
      else resolve(message.result);
    });
    app.stdin.write(JSON.stringify({ id: key, method, params }) + '\n');
  });
}
try {
  await request('initialize', { clientInfo: { name: 'ivdni-release-check', version: '1' }, capabilities: { experimentalApi: true } });
  app.stdin.write(JSON.stringify({ method: 'initialized' }) + '\n');
  const inventory = await request('mcpServerStatus/list', { serverName: 'ivdni_smoke' });
  const server = inventory.data.find(server => server.name === 'ivdni_smoke');
  assert.ok(server?.tools.manifest);
  assert.ok(!server.tools.apply);
  const { thread } = await request('thread/start', { ephemeral: true, sandbox: 'read-only', approvalPolicy: 'never' });
  const result = await request('mcpServer/tool/call', { threadId: thread.id, server: 'ivdni_smoke', tool: 'inspect', arguments: { selector: 'h1' } });
  assert.ok(!result.isError);
  for (const resource of result.content) {
    if (resource.type === 'text') {
      const selected = JSON.parse(resource.text);
      assert.equal(selected.site.tag, 'h1');
      console.log('PASS Codex app-server discovered and called the read-only MCP tool');
    }
  }
} finally {
  app.stdin.end();
  app.kill();
}
