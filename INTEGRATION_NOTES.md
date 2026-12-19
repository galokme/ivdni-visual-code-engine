# Integrating the engine / 接入指南

Install the archive and start the server as shown in [README](README.md). The editor accepts a same-origin route such as `/__ivdni/?path=/products`. Open the app or run `inspect` before querying the manifest. Only modules requested by Vite have entries.

## SDK

| Export | Purpose |
| --- | --- |
| `ivdni-visual-to-source-engine` | Node ESM. `connect(url)`, `Engine`, `instrument` and public types |
| `ivdni-visual-to-source-engine/vite` | `visualCode({ write?: boolean })` for Vite's dev server |
| `ivdni-visual-to-source-engine/browser` | `createInspector(manifest)`, `hit(document,x,y)`, `lasso(document,points)`, `connect` and types |

In a development-only browser integration, use the same origin. Avoid bundling a client into your production app.

```ts
import { connect, createInspector, hit } from 'ivdni-visual-to-source-engine/browser'

const api = await connect(location.href)
const inspector = createInspector(await api.manifest())
const el = hit(document, 200, 250)
if (el) {
  const selection = inspector.inspect(el)
  console.table(selection.controls)
}
```

A selection contains the host site, 1-based DOM occurrence, total host count, bounds, owner frames, and controls. A control includes the target ID, relative file, SHA-256, half-open UTF-16 range, field, value, kind and match count. The selector, computed value and priority are present when relevant. A `prop` can refer to a different file than the host. Reinspect after edits. The instance number is a snapshot of document order.

## Agent workflow

The CLI prints JSON on success for data commands. Errors go to stderr with a nonzero status. `inspect` launches a fresh Chromium context, expects one visible selector and requires the optional Playwright peer. For an existing signed-in or interactive session, use the browser SDK or the editor's **Copy for AI** command.

In a consumer project, only `ivdni inspect` needs Playwright. Install the optional peer in that project with `npm install -D "playwright@^1.52.0"`, then run `npx playwright install chromium`. The engine checkout already includes Playwright as a dev dependency.

From the engine checkout with `npm run dev` running, use a second terminal.

```sh
npx playwright install chromium
node dist/cli.js inspect '.stat:nth-child(2) strong' --url http://127.0.0.1:4173 > selection.json
```

Save the following as `proposal.mjs` next to `selection.json` and run `node proposal.mjs`. When using the installed package in another app, change the port and selector to match the app.

```js
import { readFile } from 'node:fs/promises'
import { connect } from 'ivdni-visual-to-source-engine'

const selection = JSON.parse(await readFile('selection.json', 'utf8'))
const target = selection.controls.find(c => c.kind === 'prop' && c.field === 'value')
if (!target || target.matches !== 1) throw Error('Check scope manually')
const api = await connect('http://127.0.0.1:4173')
const plan = await api.plan([{ target: target.id, value: '8 days' }])
console.log(plan.id, plan.changes.map(c => c.diff).join('\n'))
```

After reviewing the diff, pass the printed ID to `api.apply(id)` or use the CLI. A plan authorizes only its stored images. Agents should verify the rendered result, then use `api.undo(id)` on a failed acceptance check. `api.history()` returns the undo and redo stacks, with the latest entry last.

```sh
node dist/cli.js apply "$ID" --url http://127.0.0.1:4173
node dist/cli.js history --url http://127.0.0.1:4173
node dist/cli.js undo "$ID" --url http://127.0.0.1:4173
node dist/cli.js redo "$ID" --url http://127.0.0.1:4173
```

In an installed project substitute `npx ivdni` for `node dist/cli.js`. The default URL is `http://127.0.0.1:5173`. Use `ivdni plan -` with a JSON array of `{target,value}` on stdin, or pass the JSON as one quoted argument. `remove` takes an empty value. The manifest and history can contain source excerpts. Treat them as project data.

## Errors and retries

| Error | Response |
| --- | --- |
| `UNKNOWN_OR_STALE_TARGET`, `STALE_SOURCE`, `UNMAPPED_OR_STALE` | Wait for HMR, inspect again, regenerate the diff. |
| `CONFLICT`, `WRITE_CONFLICT` | Inspect external changes. Never blindly retry an overwrite. |
| `STALE_TRANSACTION` | Check history and server lifetime. Undo and redo operate on stack tops. |
| `READ_ONLY` | The current server permits review only. |
| `OVERLAPPING_EDITS` | Separate parent deletion from edits to its descendants. |
| `RECOVERY_REQUIRED` | Compensating write failed. Inspect the listed files against version control. |

中文提示：按“选择 → 检查影响范围 → 生成提案 → 审阅 → 应用 → 核对页面”的顺序集成。事务 ID 由服务端生成，不能提交自定义文件路径或字节范围。跨文件冲突时保留外部修改，重新定位。浏览器 SDK 支持当前页面，CLI 的 inspect 会启动全新浏览器上下文。

## v1.0 candidate entry points

| Entry point | Contract |
| --- | --- |
| Package root | `Engine`, `connect`, adapter exports and `editorMiddleware` |
| `/browser` | `createInspector`, `hit`, `lasso`, and `agentContext` |
| `/vite` | `visualCode({write})`, mounted at `/__ivdni/` |
| `/agent` | `createAgentServer` and `serveStdio` |
| `/host` | `resolveCodeNode`, `resolveCodeStyle`, `reviewCodeFiles`, `reviewCodeSync` |
| `/next-loader` | Development webpack pre-loader |

Add the MCP server to a local client with command `npx` and arguments
`["ivdni", "mcp", "--url", "http://127.0.0.1:4173/"]`. Add `--write`
when the agent needs to apply approved edits. Run `plan`, read `review`,
then call `apply` by ID. The server exposes read-only tools by default.
The client config and dev-server address must refer to a trusted checkout.

For framework setup, compatibility, and recovery, see [Frameworks](docs/frameworks.md)
and [Security](SECURITY.md). The private IVDNI Code integration test needs the
host repository and its dependencies available locally. Run
`IVDNI_CODE_ROOT=/path/to/ivdni npm run test:host` to compile, inspect, review,
apply, reimport to IR, and undo using the host's real compiler and parser.

## RC.2 package migration

Install the two candidate tarballs together when MCP is needed. The engine
retains `ivdni`, `/vite`, `/browser`, and `/host`. The MCP server implementation
and its `createAgentServer` and `serveStdio` exports now live in `@ivdni/mcp`.
The engine's `ivdni mcp` command forwards to the installed MCP package.
`@ivdni/visual-engine/snapshot` is the browser-safe Studio worker entry.

Configure external clients to run `ivdni-mcp --url http://127.0.0.1:5173/`.
The client must start with a trusted project. Keep `--write` disabled for
discovery and inspection. See `scripts/codex-mcp-smoke.mjs` for a real Codex
app-server discovery and read-only tool call with no model turn.

Public queries for both package names returned HTTP 404, and npm identity was
unavailable on the development machine. Verify authorization to publish inside
the scope before stable release. Candidate packages are private and distributed
as local archives.

## RC.3 approval and client checks

Use matching RC.3 archives if developing from local packages. For model-free
compatibility checks, run `npm run build:mcp`, then
`node scripts/codex-mcp-smoke.mjs --exercise-approval`. This runs the real Codex
App Server on a disposable project and injects test accept/decline responses
over its App Server protocol. It does not exercise the Codex UI.

For Gemini CLI 0.74.1, point `IVDNI_GEMINI_MCP_BUNDLE` at the installed CLI's
bundle chunk that exports `McpClient` and run
`node scripts/gemini-mcp-smoke.mjs`. This calls the actual bundled Gemini
MCP client against a disposable project with no model credentials. Gemini's
tool invocation and refusal are covered. Its interactive approval UI is not.

MCP form approval is separate from `review`. Only the client's explicit
boolean confirmation authorizes a single mutation. A missing capability,
declined form or cancellation leaves the files untouched. Direct CLI and
Studio callers retain their own explicit local authorization paths.
