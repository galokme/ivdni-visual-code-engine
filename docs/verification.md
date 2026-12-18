# v1.0.0-rc.1 verification

Executed on Linux with Node 24.22.3, npm 11.19.1 and Playwright Chromium.
The test programs launch transient local servers and work against copied or
generated projects. The tracked fixture sources remained byte-identical.

| Gate | Observed result |
| --- | --- |
| SDK and Playground build | TypeScript declarations and ESM, project type check, and Vite production build passed. |
| Automated tests | 23 passed, including stale preimages, external modifications, abrupt process exit, journal recovery, JSX guards, adapter paths and real Tailwind 3/4 compilation. |
| React browser flow | Scoped component selection, CDP rule evidence, two-file diff, apply, undo, redo, retained document and React state. |
| Canvas and JSX structure | Drag write and undo, resize at non-unit zoom, marquee, grouping, HMR, exact byte restoration. |
| Responsive and batch | Two viewports, new media rule, CSS variable, mixed selection, computed CSS and JSX write/undo. |
| Native HTML, Vue and Svelte | Real template files, CSS or CSS Modules, browser refresh and exact undo. |
| Next 15.5.31 webpack development | Next served a mapped Pages Router project. Chromium previewed, wrote and undid JSX through the Playground. Reload confirmed both persisted states. |
| MCP | Real stdio client tested inspect, plan, review, review requirement, write, rendered output and undo/redo. |
| IVDNI Code | Host compiler generated a 37-file React project. Verified style mapping, three-way conflict rejection, browser HMR, IR reimport and byte-identical rollback. |
| Dependency and packaging | `npm audit --audit-level=high` reported zero vulnerabilities. `npm pack` emitted the candidate archive. |

## Reproduce

```sh
npm ci
npx playwright install chromium
npm test
IVDNI_NEXT_ROOT=/path/to/next15-project npm run test:next
IVDNI_CODE_ROOT=/path/to/ivdni npm run test:host
npm pack
```

The Next and IVDNI Code checks use installed dependencies in their respective
checkouts. Visual inspection covered the editor, responsive comparison and the
review dialog. See [Playground](playground.png), [responsive preview](responsive.png),
[diff](diff.png), and [recorded workflow](editor.mp4).
The [phase matrix](phase-matrix.md) tracks scope that remains open.
