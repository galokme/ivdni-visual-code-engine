# Integration notes for IVDNI Atelier — VC-002

本研究原型独立运行于 `D:\Manus-Lab\IVDNI-VC-001`，不修改 `D:\IVDNI-DESKTOP-LAB\`。Atelier Agent 未来只能适配 `src/shared/contracts.ts`，不要导入 fixture、React UI 或把 renderer 返回值直接当作文件操作参数。

## Contract boundary

浏览器层产生 `VisualSelection`（coordinate click 或 polygon points）和 runtime instance observations；本地 serve-only manifest 才能签发 `sourceId`、canonical file、AST range、source hash、manifest revision。`resolveWithManifest` 必须先验证 document version，再为每一个 instance 解析 current source entry；任何 stale、unresolved 或 ambiguous target 都应拒绝。

Proposal service (`src/engine/proposals.ts`) 负责 PostCSS declarations、TypeScript AST ranges、full-file SHA-256、完整 unified diff 和 scope。Transaction service (`src/engine/transaction.ts`) 负责 canonical containment、symlink rejection、approval、serialization、journal、atomic replacement、postimage verification 和 conflict-safe rollback。Renderer 提供的 arbitrary path、offset、replacement text 和 manifest ID 不可信。

## Suggested AgentEvent mapping

- `browser.action`: coordinate selection、lasso、manifest resolution、HMR observation。
- `permission.requested`: explicit proposal approval before apply。
- `file.changed`: only after `ApplyResult.state === written_verified`。
- `tool.failed`: use explicit `AMBIGUOUS_*`、`UNRESOLVED_*`、`STALE_*`、`PATH_OUTSIDE_TRUSTED_WORKSPACE`、`REVERT_CONFLICT` codes。
- rollback result must be surfaced as `reverted_verified` or `conflicted`; never report a generic success after a write whose postimage was not verified。

## Generalization boundary

`fixture-alt/` is an independent React/TSX/Vite/plain-CSS fixture with different filenames, component names, selectors, nesting and repeated instances. It is evidence against fixture-specific branches, not a claim of arbitrary framework support. Production builds, missing metadata, fragments, portals, complex list reconciliation, children through props, `dangerouslySetInnerHTML`, CSS Modules/CSS-in-JS/generated styles, cascade ambiguity, SSR, shadow DOM and cross-origin frames remain explicit unsupported/ambiguous scenarios.

## Security and operational limits

The prototype uses a trusted fixture root and rejects traversal plus direct symlink targets, but production integration still needs authenticated workspace/session identity, junction/race hardening, multi-process lock coordination and durable journal recovery. Approval UI must be owned by Atelier, not inferred from a renderer flag. Do not expose a general terminal or filesystem API to the browser.

## Reference sources

- Vite plugin API: https://vite.dev/guide/api-plugin.html
- Playwright: https://playwright.dev/docs/api/class-browsertype#browser-type-connect-over-cdp
- TypeScript Compiler API: https://github.com/microsoft/TypeScript/wiki/Using-the-Compiler-API
- MagicString: https://github.com/Rich-Harris/magic-string
- PostCSS: https://github.com/postcss/postcss
- Chrome DevTools Protocol DOM: https://chromedevtools.github.io/devtools-protocol/tot/DOM/
- Chrome DevTools Protocol CSS: https://chromedevtools.github.io/devtools-protocol/tot/CSS/
