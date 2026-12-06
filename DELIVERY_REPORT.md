# IVDNI Research — VC-002 integrity delivery report

## Scope and baseline

VC-002 基于 baseline commit `f5bf733f9f4ddade7cb48a4946cc0d095a9f680b`，工作分支为 `research/vc-002-integrity`。实现和证据均位于独立目录 `D:\Manus-Lab\IVDNI-VC-001`；`D:\IVDNI-DESKTOP-LAB\`、Atelier 主仓库及其他现有项目未修改。

## Before / after findings

VC-001 的主要完整性问题是录屏使用 predetermined overlay，selection 以 source identity 去重，CSS/JSX 定位和映射边界不足，hash 与 manifest identity 不够严格，且 transaction 缺少完整的 workspace/lock/journal/rollback 保护。VC-002 的录屏现在实际调用 selection、manifest resolution、AST/PostCSS proposal、approval、atomic apply、Chromium HMR、verified rollback 和 lasso；overlay 状态只由真实 operation result 生成。

VC-002 进一步分离 DOM runtime instance、JSX source location、shared component definition/invocation scope、manifest revision/document version 与 full-file SHA-256。坐标 click 使用 `elementFromPoint`，lasso 保留每个 rendered instance。CSS 由 PostCSS rule/declaration/source range 解析；TSX 文本和 removal 由 TypeScript AST node range 完成。stale mapping 在 proposal generation 前拒绝，module entry 变化时失效，unresolved/ambiguous target 不静默丢弃。

Transaction service 现在执行 canonical containment、symlink rejection、trusted fixture root、explicit approval、per-file serialization、unique transaction ID、recoverable journal、same-directory atomic replacement、postimage verification 和 conflict-safe rollback。Windows Vite polling watcher 与 content-hash hot-update dedup 让 CSS atomic rollback 也产生可观察 HMR。

## Machine-generated acceptance

`npm run build` 通过。最终 `npm run demo` 在真实 Chromium 中通过，输出 [`evidence/vc-002-acceptance.json`](evidence/vc-002-acceptance.json)，其中 `ok: true`。它验证：实际 TSX text mutation/HMR/rollback；computed foreground change；CSS background change、HMR 和 button runtime state `Saved` 保持；AST element disappearance/rollback；polygon lasso 返回 12 个 runtime instances 且不按 source ID 去重；stale mapping rejection；invalid path rejection；primary fixture 的 App/CSS full SHA-256 exact restoration；以及不同结构的 `fixture-alt/src/Dashboard.tsx` generalized mutation/HMR/rollback。

真实执行录屏为 [`evidence/ivdni-vc-002-integrity-workflow.webm`](evidence/ivdni-vc-002-integrity-workflow.webm)。历史 [`evidence/demo-result.json`](evidence/demo-result.json) 和 VC-001 WebM 保留为 baseline evidence，不被新的通过结论冒充。

## Remaining unsupported scenarios and integrity defects

不支持 arbitrary compiled/production site reverse engineering；missing dev metadata、source maps only、fragments、portals、complex repeated lists、prop-passed children、`dangerouslySetInnerHTML`、CSS Modules/CSS-in-JS/generated styles、cascade ambiguity、SSR、shadow DOM、cross-origin frame、external concurrent edits 和 renderer arbitrary IDs 均应 unresolved/ambiguous/unsupported。尚未生产化的完整性事项是 trusted workspace/session identity 与上层 approval UI 的正式接入、多进程 journal recovery、跨进程 lock coordination，以及更广泛的 symlink/junction race hardening；本原型在受控 Windows fixture root 内验证并明确暴露这些边界，没有宣称完成 production safety。

## Integration boundary

Atelier 只应通过 `src/shared/contracts.ts` 适配 `VisualSelection`、`ElementIdentity`、`MappingResult`、`ModificationProposal`、`PatchTransaction`、`ApplyResult` 和 `RevertResult`。renderer 返回的 path、offset、replacement、manifest ID 一律不可信；source-edit service 负责 approval、hash、containment、journal 和 rollback。不得修改 `D:\IVDNI-DESKTOP-LAB\` 以集成本原型。
