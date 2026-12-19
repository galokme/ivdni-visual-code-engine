import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createFixture } from './mcp-smoke-fixture.mjs';

// Use the class shipped in the installed Gemini CLI distribution. The bundle
// entry changes with versions. No model turn or Gemini credentials are used.
const bundle = process.env.IVDNI_GEMINI_MCP_BUNDLE;
if (!bundle)
  throw Error('Set IVDNI_GEMINI_MCP_BUNDLE to the Gemini CLI bundle exporting McpClient.');
const { McpClient } = await import(pathToFileURL(bundle).href);
assert.equal(typeof McpClient, 'function');
const fixture = await createFixture();
const entry = fileURLToPath(new URL('../packages/mcp/cli.js', import.meta.url));
const context = {
  getDirectories: () => [fixture.root],
  onDirectoriesChanged: () => () => {},
};
const config = {
  isTrustedFolder: () => true, // Only the disposable fixture created above.
  emitMcpDiagnostic(level, message) {
    if (level === 'error') console.error(message);
  },
};
const client = new McpClient(
  'ivdni',
  {
    command: process.execPath,
    cwd: fixture.root,
    args: [entry, '--url', fixture.url, '--write'],
  },
  context,
  config,
  false,
  '0.74.1',
);
try {
  await client.connect();
  const tools = await client.discoverTools(config);
  const call = async (name, args) => {
    const tool = tools.find((item) => item.serverToolName === name);
    assert.ok(tool, name);
    const [part] = await tool.mcpTool.callTool([{ name, args }]);
    return part.functionResponse.response;
  };
  const inspection = await call('inspect', { selector: 'h1' });
  assert.equal(inspection.structuredContent.value.site.tag, 'h1');
  const target = inspection.structuredContent.value.controls.find((t) => t.kind === 'text').id;
  const {
    structuredContent: { value: plan },
  } = await call('plan', { edits: [{ target, value: 'Blocked' }] });
  assert.deepEqual((await call('review', { id: plan.id })).structuredContent.value, plan);
  const blocked = await call('apply', { id: plan.id });
  assert.ok(blocked.isError);
  assert.match(JSON.stringify(blocked.content), /APPROVAL_UNAVAILABLE/);
  assert.equal(await readFile(fixture.root + '/App.jsx', 'utf8'), fixture.source);
  console.log('PASS Gemini CLI MCP client inspect, plan, review and fail-closed mutation');
} finally {
  await client.disconnect();
  await fixture.close();
}
