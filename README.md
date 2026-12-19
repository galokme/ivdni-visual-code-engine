# IVDNI Visual Code Engine

[中文](README.zh-CN.md) · [SDK & Agent guide](INTEGRATION_NOTES.md) · [Architecture](ARCHITECTURE.md) · [Verification](docs/verification.md) · [Security](SECURITY.md) · [Release notes](RELEASE_NOTES.md)

**v1.0.0-rc.3** · Local visual source editing. Pick a rendered element, inspect the JSX occurrence and matched author styles, then review a unified diff before writing to the project. The editor and CLI use the same transaction service.

![IVDNI Playground inspecting an alpine field guide](docs/playground.png)

[Product page source](docs/index.html) · [Workflow recording](docs/editor.mp4) · [Frameworks](docs/frameworks.md)

IVDNI Code is the only end-user product. The engine owns source editing and
transactions. Studio and MCP are the two first-class integrations. The CLI,
Vite plugin and Playground support development and verification.

[Roadmap](ROADMAP.md) · [Core architecture](ARCHITECTURE.md)

## Studio and MCP in RC.3

Studio previews an unpublished source revision in the existing workbench. Apply
reconstructs the exact reviewed diff and checks the current revision before
committing through Studio history. Undo and redo restore the revision that
Studio renders and exports.

MCP is read-only by default. With `--write` and a writable Core, apply
requires a reviewed plan and an explicit MCP form confirmation. Undo and redo
also require confirmation. Clients without form elicitation can inspect,
plan, and review, with mutations refused.

## Try the reference Playground

Use Node.js 22.12+ and npm on a trusted local machine.

```sh
git clone --branch feat/visual-engine-rc3 https://github.com/galokme/ivdni-visual-code-engine.git
cd ivdni-visual-code-engine
npm ci
npm run dev
```

Open [the editor](http://127.0.0.1:4173/__ivdni/). The root URL serves the application. In **Preview**, save the trail. Switch to **Design**, select the title, edit its text and color, then choose **Review changes**. Inspect both files and apply. The save state should survive Fast Refresh. Use **Undo** to restore the exact previous source. This modifies real files under `fixture/src`.

Select the duration value to compare an individual call-site literal with a CSS declaration shared by all three statistics. **Source** shows locations, snippets, owner information when available, and computed values. **Copy for AI** copies JSON to the clipboard. The editor never calls a model.

## Use in another app

The SDK targets client-rendered React 18/19 with Vite `^6.4.0 || ^7.0.0`. Vite 8 is unverified. Run `npm ci` and `npm pack` in the engine checkout, then install the archive in your trusted app.

```sh
npm install -D /path/to/ivdni-visual-engine-1.0.0-rc.3.tgz
npx ivdni serve --write
```

Visit [the editor on port 5173](http://127.0.0.1:5173/__ivdni/). Omit `--write` for inspection and planning only. Alternatively, include the plugin in your normal Vite config and run your existing dev command. Use one approach per server.

```ts
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { visualCode } from '@ivdni/visual-engine/vite'

export default defineConfig({
  plugins: [visualCode({ write: true }), react()],
  server: { host: '127.0.0.1' }
})
```

This release is distributed as source and a packable npm archive. Publication to the npm registry is disabled. See the [integration guide](INTEGRATION_NOTES.md) for type exports, CLI commands, error handling and session boundaries.

## Candidate scope

- Source-backed visual properties, canvas gestures, JSX structure, CSS Modules, static Tailwind utility edits, tokens and responsive rules. See the [acceptance matrix](docs/phase-matrix.md).
- Matched rules can be overridden. Counts describe the current document. Dynamic expressions, data-backed lists and untraceable props require manual edits.
- Trusted local HTTP, Vite root base, single server writer. Committed history is stored in the local journal. Read [the limits](ARCHITECTURE.md) before modifying an application.

## Development

```sh
npx playwright install chromium
npm test
```

Tests use an isolated copy of the sample. `npm run build` emits the ESM SDK and declarations in `dist/` and a production sample in `fixture/dist/`. Development editing is excluded from production.

[MIT](LICENSE) for project-owned code and original illustration. [Third-party notices](THIRD_PARTY_NOTICES.md) and [license texts](THIRD_PARTY_LICENSES.md) apply to their respective dependencies. [Contributing](CONTRIBUTING.md).
