# Framework compatibility

| Stack | Verified surface |
| --- | --- |
| React 19 and Vite 6.4 | JSX styles and text, component call sites, structure, canvas, CSS Modules, Fast Refresh |
| Vue 3 and Vite 6.4 | Static template text, CSS Modules, reviewed file writes and HMR |
| Svelte 5 and Vite 6.4 | Static template text, CSS Modules, reviewed file writes and HMR |
| Native HTML and Vite 6.4 | Markup text, directly linked CSS, reload and undo |
| Next 15 webpack development | See the Next browser test and verification report |
| Tailwind 3 and 4 | Compiler acceptance for supported static class rewrites |

Existing Vite 7 and React 18 integrations remain within the declared compatibility
range. Candidate browser regressions run on Vite 6.4 and React 19. Vue and Svelte
require their compiler peers and their normal Vite plugins. Put `visualCode`
before the framework plugin. Template expressions and scoped style blocks currently
fall outside the adapter's editing surface.

For Next 15, add the exported `nextLoaderPath` as a development webpack
pre-loader for project JSX and TSX and mount `editorMiddleware` ahead of the Next
request handler on a loopback-only HTTP server. Pass the same source root to the
engine and loader, and pass an explicit file list to the middleware. See
[the runnable integration](../tests/next.mjs). Use the editor's Reload action to
refresh the preview after a write. Component ownership in React Server Components
and Turbopack are outside this integration.

For conflicts, retain the external changes and refresh the editor before creating
a new plan. After an interrupted write, the next writable engine startup attempts
to restore checked preimages. If startup reports `RECOVERY_REQUIRED`, reconcile
affected files with Git or a backup before proceeding. Preserve the journal until
the conflict is understood.
