# v0.2.0-rc.1 verification / 验证记录

Local Linux run, Node 24.22.3, npm 11.19.1. [Browser assertions](browser.json) · [Editor screenshot](playground.png) · [Diff review](diff.png).

| Check | Observed result |
| --- | --- |
| `npm run test:security` | 6 passed. Range and source-map tracing with an emoji, distinct adjacent invocations, CSS priority and escaped text, multi-file undo/redo, double apply, stale and conflicting files, path and symlink denial, malformed targets, read-only behavior and invalidation. |
| `npm run build` | ESM and declarations emitted. Type checking passed. Vite 6.4.6 built the sample. No `data-ivdni-source-id`, `--ivdni-rule`, `ivdni.sites` or `__ivdni` in the generated HTML, JS or CSS. |
| Browser scenario, React 19.3.1 + Vite 6.4.6 | Chromium selected instance 2 of 3 in Stat.tsx, traced a literal to App.tsx and resolved three color matches. CDP independently returned the corresponding author rule. Cross-origin bootstrap and missing session requests returned 403. |
| Interaction and HMR | Preview changed the page before either file changed. Two-file diff, apply, undo, redo and undo yielded eight after-update events during this run. The document sentinel and Saved state survived. A subsequent SDK edit changed only the second value. All three checked files returned to their original bytes. No page errors. |
| Installed consumer, React 18.3.1 + Vite 7.3.8 | Installed an npm pack archive outside the checkout. Existing plugin-react 5.2.0, entry.jsx and thing.module.css. CLI inspect → plan → apply → undo succeeded. See [recorded diff](consumer-plan.json). |

## Reproduce

From the checkout, run `npm ci`, `npx playwright install chromium`, then `npm test`. [The browser test](../tests/browser.ts) copies the sample under evidence, starts a fresh server and removes the copy in a finally block. Generated files land under `evidence/`. It compares DOM values and disk contents, and never calls page.reload. Screenshots are evidence from one run, not golden image tests.

For the independent consumer run, install the tarball and Playwright in an existing React/Vite project. The tested app rendered two sibling `Item` components with different string props, a shared inline fontSize of 22px and a hashed CSS Modules class. A second color rule was restricted to screens under 501px. In a desktop browser, `ivdni inspect 'h3:nth-child(2)'` resolved the second literal, both font-size instances and both module color matches. Changing the name, size and color left the first name and narrow media rule untouched. After undo, both files compared byte-for-byte with their originals. IDs in the recorded diff are historical and cannot be replayed on a new server.

中文摘要：核心测试 6 项通过。两组真实 React/Vite 组合覆盖 TSX、JSX、普通 CSS 和 CSS Modules。浏览器测试记录了 HMR、状态保留、双文件差异、单实例修改及完整还原。结果来自本地测试，不代表所有框架、浏览器或项目均已验证。

The [installed consumer selection](consumer-selection.json) records exact JSX and CSS ranges, selectors and counts before the edit.
