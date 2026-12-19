# v1.0.0-rc.3

- MCP apply, undo and redo require explicit form confirmation. Read-only
  mode remains the default. Refused and unsupported approvals return errors
  without writing. Tool responses include structured output and legacy text.
- Studio reconstructs reviewed source bytes in the shared Core before saving.
  Project switches invalidate stale proposals and preview work. Studio history
  can return through several revisions to the original generated preview.
- Codex App Server exercised the approval round trip with test responses.
  Gemini CLI 0.74.1's bundled MCP client exercised inspect, plan and review,
  then confirmed that mutation is refused when form approval is unavailable.
- This candidate has no desktop deliverable. Studio continues to save reviewed
  revisions locally and export source. External folder writes and general
  JSX structure round trips to the design canvas remain outside this candidate.

# v1.0.0-rc.2

- One headless Core Protocol for filesystem and Studio source planning.
- Separate candidate distributions for `@ivdni/visual-engine` and `@ivdni/mcp`.
- The CLI, Vite adapter and Playground retain their reference and diagnostic roles.
- Real Codex app-server discovery and read-only inspection passed. Gemini CLI connected to the stdio server. Gemini tool invocation remains unverified.
- The IVDNI Code integration lives on its product branch. See [ROADMAP.md](ROADMAP.md) for remaining stable release gates.

# v1.0.0-rc.1

- Review cross-file transactions with durable undo, conflict checks, and interrupted-write recovery.
- Edit real JSX and CSS through the Playground canvas, inspector, and structure controls.
- Review breakpoint and token changes in two synchronized viewports.
- Integrate with Node, browsers, Vite, Next webpack development, and MCP stdio.
- Verify a source-to-design round trip with IVDNI Code's compiler, parser, and three-way sync.

See the [phase matrix](docs/phase-matrix.md) for remaining scope and the
[verification report](docs/verification.md) for the acceptance runs. Packaging
uses `npm pack` and the package stays private during candidate review.

# v0.2.0 · 2026-12-13

IVDNI Visual Code Engine v0.2.0 brings visual source editing to local React/Vite projects.

- Inspect JSX and TSX locations, component instances and matched styles, including CSS Modules.
- Preview edits in the Playground, review multi-file diffs and apply, undo or redo changes.
- Integrate via the ESM SDK, TypeScript declarations, Vite plugin and JSON CLI.
- Includes PR #2 and the Vite compatibility correction in 780845f. The original v0.2.0-rc.1 tag is unchanged.

Use Node.js 22.12+, React 18/19 and Vite `^6.4.0 || ^7.0.0`. Vite 8 remains unverified. Editing is for trusted local projects. The reusable plugin defaults to read-only. History lasts for the server session.

Download the SDK archive and verify it against SHA256SUMS. Install it in your app with `npm install -D ./ivdni-visual-to-source-engine-0.2.0.tgz`. No npm registry publication.

[中文安装指南](https://github.com/galokme/ivdni-visual-code-engine/blob/v0.2.0/README.zh-CN.md) · [SDK and CLI](https://github.com/galokme/ivdni-visual-code-engine/blob/v0.2.0/INTEGRATION_NOTES.md) · [Known limits](https://github.com/galokme/ivdni-visual-code-engine/blob/v0.2.0/ARCHITECTURE.md#boundaries)

# v0.2.0-rc.1 · Phase 02

Release candidate for local React/Vite projects. See [setup](README.md), [API and CLI](INTEGRATION_NOTES.md), [verification evidence](docs/verification.md) and [known limits](ARCHITECTURE.md).

- Source indexing for JSX/TSX, matched CSS, CSS Modules and inline string styles, with source maps and optional React instance evidence.
- Interactive local Playground with layer filtering, viewport presets, live preview, scope counts, source details, diff review, clipboard context and undo/redo.
- Packable ESM SDK, TypeScript declarations, Vite plugin and JSON CLI for local agents.
- Server-issued plans, syntax validation, hashes, conflict checks and bounded in-memory transaction history.

Migration from v0.1.0 replaces fixture-specific APIs and the sample recording script. Use the public package entry points and the new browser test. The editor lives at `/__ivdni/`. Private Fiber fields may change, CSS matches can be overridden and transactions are not crash durable. This candidate is intended for trusted single-user development. MIT terms remain unchanged.

中文摘要：本候选版提供可复用 SDK、CLI、Vite 插件和交互式编辑器，支持定位、预览、差异审阅、写入及撤销。旧版内部接口已替换。适用于可信的本地开发环境。

# v0.1.0

First open-source release of the independent ivdni-visual-code-engine research tool.

- Controlled visual selection, source mapping, patch previews, hash-checked apply/revert and local security checks.
- MIT for project-owned code; original third-party and font licenses retained.
- Bilingual installation/examples, architecture, contributing and security guidance.
- Original development history retained with targeted privacy and asset cleanup.
- Owner disclosure consent and final GO recorded in OPEN_SOURCE_AUDIT.md.

Existing CI passed; finalization changes documentation only. Experimental local
research limitations remain as documented in README and SECURITY.md.
