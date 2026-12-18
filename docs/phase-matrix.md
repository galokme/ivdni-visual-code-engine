# Phase 03–09 acceptance matrix

Baseline is main at `e159692` (v0.2.0). This branch is a v1.0 release candidate.

| Phase | Delivered and exercised | Remaining scope |
| --- | --- | --- |
| 03 | Runtime DOM and React call-site identity, source hashes, scope/evidence, rendered impact, cross-file review, external conflict rejection, persistent undo and abrupt-exit recovery, JSON context | Runtime matching counts cover the loaded document. Computed-value comparisons cover a subset of CSS and do not prove the winning declaration. |
| 04 | Native CSS, CSS Modules, literal JSX styles, supported static Tailwind classes, token declarations and media overrides | General Tailwind grammar and configuration discovery, cascade attribution across arbitrary CSS and shadow roots, CSS-in-JS provider adapters, and dynamic class rewriting |
| 05 | Selected-source inspector, color and CSS value controls, batch local edits, mixed states, live preview, shortcuts, context menu and history | Specialized controls for complex typography, gradients, and shadows. CSS value input covers the supported safe grammar. |
| 06 | Pointer selection, rectangle and freehand selection, canvas zoom and pan, rulers for distance, snaps and guides, move and resize with reviewed source writes | Arbitrary grid track manipulation, multi-object drag, and layout transforms that require relocating source or changing multiple files |
| 07 | DOM, React-owner and file navigation, guarded JSX add, remove, duplicate, reorder, nesting, grouping, attributes, static extraction, and same-file variants | Cross-file structural moves and extraction, arbitrary prop editing, global component dependency graph, and dynamic JSX refactors |
| 08 | Two viewport previews share pending edits. CSS custom properties and responsive rules write back and undo. | Full theme and token dependency graph, arbitrary viewport sets, variant registry, and general design-system synchronization |
| 09 | Node and Browser SDK, CLI, Vite, MCP stdio, React, Vue, Svelte, native HTML, Next development bridge, and IVDNI Code compiler/parser/sync integration | Shipping the bridge inside the private IDE shell, interactive Codex and Gemini client verification, and production or Turbopack integration |
| v1.0 | Playground, example project, compatibility and recovery documentation, product screenshots, recorded workflow, npm archive validation | Final API sign-off and acceptance of remaining scope before stable release |
