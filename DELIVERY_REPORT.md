# IVDNI Research — VC-001 delivery report

## Result

The independent prototype is runnable at `D:\Manus-Lab\IVDNI-VC-001`. It does not modify `D:\IVDNI-DESKTOP-LAB`; the reference repository remained on `phase-01.5/workbench-capabilities` with its pre-existing working-tree changes.

The primary implementation is a serve-only Vite plugin that parses raw TSX with the TypeScript compiler API, injects `data-ivdni-source-id` on host JSX elements, and exposes a local manifest containing the repo-relative file, exact source range, line/column, element kind, and preimage hash. Playwright drives a real Chromium fixture. The edit layer uses original-range MagicString patches, strict hash/range checks, same-directory atomic replacement, and a transaction journal with inverse text. CSS is resolved independently to known source declarations rather than guessed from computed styles.

## Acceptance evidence

Run `npm run verify` to perform TypeScript/Vite build followed by the real Chromium workflow. The completed evidence is in [`evidence/demo-result.json`](evidence/demo-result.json). It records successful text, foreground color, background color, spacing, removal, polygon lasso, component-scope warning, unresolved mapping, HMR observations, and `sourceRestored: true`.

The lasso result is intentionally deduplicated by source identity. The two rendered `Card` instances share the same component-defined host source locations, and the report records `usageCount: 2`, `affectedInstances: 2`, and `scope: component` before a reusable-component proposal is considered. An unknown element ID returns `unresolved` with no write.

Run `npm run record` to create a short browser workflow recording under `evidence/`. The recording is a real Chromium capture with live page selection, source mapping, diff, HMR/revert status, and lasso stages; source mutation itself is demonstrated and verified by `npm run demo`.

## Research conclusion

Approach A, development-time JSX instrumentation, is the practical system of record because it is explicit and project-owned. Existing `react-dev-inspector` and `code-inspector-plugin` validate attribute-based source metadata, but their editor-launch contracts are not a transactional edit manifest. Approach B, source maps plus React runtime component information, is useful as a fallback and evidence enrichment layer, but React DevTools hooks, Fiber debug fields, and component stacks are version-sensitive and do not guarantee exact JSX identity. Approach C, DOM inspection plus AST/CSS analysis, is required for runtime truth and editing, but DOM classes and computed styles alone cannot prove a unique TSX or CSS source.

The selected stack follows the Vite plugin API, Playwright, TypeScript Compiler API, MagicString, PostCSS-compatible source-range discipline, and atomic file replacement. Key references are [Vite plugin API](https://vite.dev/guide/api-plugin.html), [Playwright CDP attachment](https://playwright.dev/docs/api/class-browsertype#browser-type-connect-over-cdp), [TypeScript Compiler API](https://github.com/microsoft/TypeScript/wiki/Using-the-Compiler-API), [MagicString](https://github.com/Rich-Harris/magic-string), [React source-mapping issue](https://github.com/facebook/react/issues/32574), [React Trace](https://github.com/shaojie-li/web-source-inspect), [Chrome DevTools Protocol DOM](https://chromedevtools.github.io/devtools-protocol/tot/DOM/), and [Chrome DevTools Protocol CSS](https://chromedevtools.github.io/devtools-protocol/tot/CSS/).

## Known limits

The prototype intentionally does not claim arbitrary compiled-site recovery. Production builds, missing development markers, stale source maps, React private internals, fragments, portals, lists with repeated JSX, children passed through props, `dangerouslySetInnerHTML`, generated CSS, CSS Modules, CSS-in-JS, cascade ambiguity, cross-origin frames, and stale HMR records must be handled by future adapters or returned as explicit unresolved/ambiguous results. The safety invariant is more important than a guessed location.

See [`README.md`](README.md), [`INTEGRATION_NOTES.md`](INTEGRATION_NOTES.md), and [`LICENSES.md`](LICENSES.md) for local startup commands, Atelier boundary notes, and the dependency manifest.
