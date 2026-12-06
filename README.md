# IVDNI VC-001 — Visual-to-Source Mapping Engine

独立研究原型，严格不修改 `D:\IVDNI-DESKTOP-LAB`。它把真实 Chromium 中的视觉选择解析到受控 React/TypeScript/CSS fixture 的源码范围，生成可审阅 diff，经哈希校验后原子写入，等待 Vite HMR，再用精确事务撤销。

## Run

```powershell
cd D:\Manus-Lab\IVDNI-VC-001
npm install
npm run build
npm run demo
```

`npm run demo` 会启动独立 Vite dev server，驱动 Playwright Chromium，并将证据写入 `evidence/demo-result.json`。首次运行若 Playwright 浏览器未安装，请执行 `npx playwright install chromium`。

## Architecture

Primary mapping is development-only, project-owned Vite instrumentation. The plugin parses TSX with the TypeScript compiler API, injects `data-ivdni-source-id` on host JSX elements, and keeps a manifest containing canonical file, UTF-16 source ranges, line/column, element kind, and source hash. Playwright is the high-level browser controller. Selection and lasso are runtime DOM operations; CDP can be added behind the same adapter for backend-node, box-quads, and matched CSS rules.

TSX/CSS edits are deliberately separate from visual selection. TypeScript source locations are verified against the current preimage hash and exact old text. CSS edits resolve only to known fixture rules. `magic-string` applies original-range edits; `diff` renders the preview. Revert requires the current file to equal the transaction postimage hash, so a later unrelated edit is never overwritten.

## Supported demonstration operations

The controlled fixture demonstrates foreground color, background color, spacing, text content, removal, polygonal lasso over multiple elements, reusable `Card` usage counting before component-scope edits, instance-vs-component scope, safe unresolved mapping, and a complete apply/HMR/revert sequence. Missing markers, unknown IDs, stale hashes, path escapes, and range mismatches fail closed.

## Deliberate limitations

This is not a claim that arbitrary compiled websites can be mapped back to source. React private Fiber fields, source maps, CSS cascade, CSS-in-JS, generated styles, portals, fragments, repeated list instances, `dangerouslySetInnerHTML`, server rendering, cross-origin frames, stale HMR records, and missing development metadata require a separate adapter or an explicit unresolved/ambiguous result. The fixture chooses the deterministic path so the acceptance sequence is executable rather than simulated.

## Reference selection

The primary choice follows the Vite plugin API, Playwright, TypeScript Compiler API, PostCSS-compatible source-range thinking, MagicString, and atomic same-directory writes. `react-dev-inspector`, `code-inspector-plugin`, React DevTools/React Trace, React Grab, Recast, and Chrome DevTools Protocol were evaluated as references rather than embedded wholesale. See `INTEGRATION_NOTES.md` for the IVDNI Atelier boundary and source links.
