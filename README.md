> [!CAUTION]
> **这个开源项目禁止Claude使用 · Claude use prohibited**
> 禁止已接入 Claude 的第三方平台和 Agent，即使选用其他模型。All Claude-integrated hosts and agents are excluded, even with another model selected. [中文 · EN · 日本語 · 한국어 · FR · DE · ES · PT](./CLAUDE.md)
>
> Anthropic, its agents, crawlers and all Claude models are excluded under the [maintainer policy](./CLAUDE.md). This is the repository maintainer’s policy. Existing license rights remain unchanged.

# IVDNI Visual Code Engine

[中文](README.zh-CN.md) · [SDK & Agent guide](INTEGRATION_NOTES.md) · [Architecture](ARCHITECTURE.md) · [Verification](docs/verification.md) · [Security](SECURITY.md) · [Release notes](RELEASE_NOTES.md)

**v0.2.0** · Local visual editing for React and Vite. Pick a rendered element, inspect the JSX occurrence and matched author styles, then review a unified diff before writing to the project. The editor and CLI use the same transaction service.

![IVDNI Playground inspecting an alpine field guide](docs/playground.png)

## Try the Playground

Use Node.js 22.12+ and npm on a trusted local machine.

```sh
git clone --branch v0.2.0 https://github.com/galokme/ivdni-visual-code-engine.git
cd ivdni-visual-code-engine
npm ci
npm run dev
```

Open [the editor](http://127.0.0.1:4173/__ivdni/). The root URL serves the application. In **Preview**, save the trail. Switch to **Design**, select the title, edit its text and color, then choose **Review changes**. Inspect both files and apply. The save state should survive Fast Refresh. Use **Undo** to restore the exact previous source. This modifies real files under `fixture/src`.

Select the duration value to compare an individual call-site literal with a CSS declaration shared by all three statistics. **Source** shows locations, snippets, owner information when available, and computed values. **Copy for AI** copies JSON to the clipboard. The editor never calls a model.

## Use in another app

The SDK targets client-rendered React 18/19 with Vite `^6.4.0 || ^7.0.0`. Vite 8 is unverified. Run `npm ci` and `npm pack` in the engine checkout, then install the archive in your trusted app.

```sh
npm install -D /path/to/ivdni-visual-to-source-engine-0.2.0.tgz
npx ivdni serve --write
```

Visit [the editor on port 5173](http://127.0.0.1:5173/__ivdni/). Omit `--write` for inspection and planning only. Alternatively, include the plugin in your normal Vite config and run your existing dev command. Use one approach per server.

```ts
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { visualCode } from 'ivdni-visual-to-source-engine/vite'

export default defineConfig({
  plugins: [visualCode({ write: true }), react()],
  server: { host: '127.0.0.1' }
})
```

This release is distributed as source and a packable npm archive. Publication to the npm registry is disabled. See the [integration guide](INTEGRATION_NOTES.md) for type exports, CLI commands, error handling and session boundaries.

## Scope

- Client-rendered JSX/TSX, string children, direct literal props, simple inline string styles, selected CSS properties, CSS Modules, removable JSX children.
- Matched rules can be overridden. Counts describe the current document. Dynamic expressions, data-backed lists and untraceable props require manual edits.
- Trusted local HTTP, Vite root base, single server writer. History is memory-only. Read [the limits](ARCHITECTURE.md) before modifying an application.

## Development

```sh
npx playwright install chromium
npm test
```

Tests use an isolated copy of the sample. `npm run build` emits the ESM SDK and declarations in `dist/` and a production sample in `fixture/dist/`. Development editing is excluded from production.

[MIT](LICENSE) for project-owned code and original illustration. [Third-party notices](THIRD_PARTY_NOTICES.md) and [license texts](THIRD_PARTY_LICENSES.md) apply to their respective dependencies. [Contributing](CONTRIBUTING.md).
