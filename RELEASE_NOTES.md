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
