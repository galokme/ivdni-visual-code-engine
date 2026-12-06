# Integration notes for IVDNI Atelier

The engine is intentionally independent. A future Atelier Agent can call the typed contracts in `src/shared/contracts.ts` without importing React UI or model inference. The closest existing reference boundary is `D:\IVDNI-DESKTOP-LAB\electron\browser-automation-contract.ts`, where `CdpSessionHandle`, `DomElementSnapshot`, `inspectRegion`, and `mapSelectionToSource` are already reserved. The engine's `VisualSelection`, `ElementIdentity`, and `MappingResult` can be adapted there; `ModificationProposal`, `PatchTransaction`, `ApplyResult`, and `RevertResult` should remain owned by the source-edit service.

Keep browser/page data untrusted. The page may return arbitrary attributes and text, so only manifest IDs that were issued by the local dev server are accepted. The filesystem adapter must be configured with one authorized fixture/worktree root, normalize Windows paths, reject traversal and symlink escapes, and never expose a general terminal or filesystem API to a renderer.

Suggested AgentEvent integration uses existing event shapes: `browser.action` for selection and reload, `file.changed` for an approved patch, `permission.requested` before apply, and `tool.failed` with `AMBIGUOUS`, `UNRESOLVED`, or `STALE_SOURCE` codes when a mapping cannot be proven. Do not modify the production protocol in this prototype.

## Approach comparison

A. Development-time JSX instrumentation is the primary route because it is explicit, deterministic, and project-owned. It still needs a manifest revision and preimage hash; path/line/column alone is not a stable identity.

B. Source maps plus runtime component information is a useful fallback. React DevTools/Fiber data is version-sensitive and component ownership is not exact JSX identity. React 19 call-site stacks need a valid source map. It must never replace explicit markers when safe editing matters.

C. DOM inspection plus AST/CSS analysis is necessary for runtime truth and patch validation but cannot infer unique source ownership from class names or computed styles. CSS cascade and generated styles are routinely many-to-one.

## Research sources

- Vite plugin API: https://vite.dev/guide/api-plugin.html
- Playwright CDP attachment: https://playwright.dev/docs/api/class-browsertype#browser-type-connect-over-cdp
- TypeScript Compiler API: https://github.com/microsoft/TypeScript/wiki/Using-the-Compiler-API
- MagicString: https://github.com/Rich-Harris/magic-string
- React DevTools source mapping issue: https://github.com/facebook/react/issues/32574
- React Trace / web-source-inspect: https://github.com/shaojie-li/web-source-inspect
- React Grab: https://github.com/aidenybai/react-grab
- Chrome DevTools Protocol DOM: https://chromedevtools.github.io/devtools-protocol/tot/DOM/
- Chrome DevTools Protocol CSS: https://chromedevtools.github.io/devtools-protocol/tot/CSS/
- PostCSS: https://github.com/postcss/postcss
- write-file-atomic: https://github.com/npm/write-file-atomic
