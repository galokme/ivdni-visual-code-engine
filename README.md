# IVDNI VC-002 — Visual-to-Source Integrity Prototype

这是基于 VC-001 baseline `f5bf733f9f4ddade7cb48a4946cc0d095a9f680b` 的独立研究分支实现，严格不修改 `D:\IVDNI-DESKTOP-LAB\` 或 Atelier 主仓库。范围限定为 React 19 + TypeScript/TSX + Vite + plain CSS。

## Reproduce

```powershell
cd D:\Manus-Lab\IVDNI-VC-001
npm install
npm run build
npm run demo
npm run record
```

`npm run demo` 启动两个独立 fixture 的 Vite dev server，驱动真实 Chromium，任何 assertion 失败都会以 nonzero exit status 结束，并写入 [`evidence/vc-002-acceptance.json`](evidence/vc-002-acceptance.json)。`npm run record` 执行真实 mapping、proposal、apply、HMR、rollback 和 lasso；录屏见 [`evidence/ivdni-vc-002-integrity-workflow.webm`](evidence/ivdni-vc-002-integrity-workflow.webm)。

## VC-002 integrity changes

- `src/shared/contracts.ts` 分离 DOM runtime instance、JSX source location、component identity、manifest revision/document version、source hash、proposal 和 transaction 状态。
- `src/engine/selection.ts` 使用真实 coordinate `elementFromPoint`；polygon lasso 保留每个 runtime instance，不按 source ID 去重；对 stale、unresolved 和 ambiguous mapping fail closed。
- `vite.config.ts` 只在 serve 模式注入由 TypeScript AST 生成的 host metadata，按文件内容 hash 去重 revision 事件，并在模块变化时使受影响 entry 失效。Windows atomic replacement 使用 polling watcher；重复 hot-update 事件按 full hash 去重。
- `src/engine/proposals.ts` 用 PostCSS 解析 CSS rules/declarations 和 source offsets；TSX 文本替换、元素删除使用 TypeScript AST node ranges，不用 `indexOf`/`lastIndexOf` 定位 JSX 边界。CSS selector/source ownership 不唯一时拒绝。
- `src/engine/transaction.ts` 提供 canonical workspace containment、symlink rejection、approval gate、per-file serialization、unique transaction ID、recoverable journal、same-directory atomic replacement、postimage verification 和 conflict-safe rollback。apply/revert 后刷新 mtime 以确保 dev watcher 可观察真实 HMR。
- `fixture-alt/` 使用不同文件名、组件名、selector、嵌套结构和 repeated component instances，验证 engine 没有 fixture-specific selector/tag/component 分支。

## Evidence

最终 machine-generated evidence 的 `ok` 为 `true`，覆盖实际 DOM text、computed foreground/background、element disappearance、runtime state `Saved` 保持、HMR 无手动 reload、12 个 runtime lasso instances、alternate fixture、stale mapping rejection、invalid path rejection 和所有 source file 的 exact SHA-256 restoration。历史 VC-001 文件 `evidence/demo-result.json` 与 `evidence/ivdni-vc-001-workflow.webm` 保留并明确作为 baseline evidence，不作为 VC-002 通过依据。

## Deliberate unsupported scenarios

本原型不声称可从任意 production/compiled website 恢复源码。缺少本地 dev metadata、production build、React fragments/portals、复杂列表与 key 复用、children 通过 props 传递、`dangerouslySetInnerHTML`、CSS Modules/CSS-in-JS/generated styles、cascade 多重来源、跨 origin frame、SSR、shadow DOM、编辑器外部并发改动和 renderer 提供未签发 manifest ID 时，应返回 unresolved/ambiguous/unsupported 或交由未来 adapter；不得猜测 component-level 修改。当前仍未解决的安全边界是 trusted workspace/session identity 与上层 approval UI 的生产化接入，以及多进程 journal recovery；本 prototype 只在受控 fixture root 内验证这些防护。

## Source entry points

完整 typed contracts 在 `src/shared/contracts.ts`；selection/mapping 在 `src/engine/selection.ts`；PostCSS/TypeScript proposal 在 `src/engine/proposals.ts`；transaction/journal/rollback 在 `src/engine/transaction.ts`；真实 acceptance 在 `scripts/demo.ts`；真实录屏在 `scripts/record.ts`。Atelier 只应适配这些 contracts，不应导入 React UI、renderer arbitrary path 或直接调用文件系统。
