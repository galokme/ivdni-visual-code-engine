# JSX structure edits

Open **Inspect → Structure** and choose a definition or one of its observed React call sites. The scope is a location in source. All renders of that location will change, including repeated list items. Inspect the generated diff before applying it. Structure actions use source review, followed by the app's normal HMR cycle. They do not rearrange the live DOM for speculative previews.

From an SDK client, submit a single structured operation as an ordinary plan edit.

```ts
const target = selection.site.targets.find(t => t.kind === 'structure')
if (!target) throw Error('No JSX structure target')
const plan = await api.plan([{
  target: target.id,
  value: JSON.stringify({ op: 'append', tag: 'span', text: 'Details' })
}])
console.log(plan.changes)
// After reviewing, use api.apply(plan.id).
```

Use the source site under `selection.owners[i].call` to change a component call. The engine parses the current file and resolves every offset itself. Values contain no raw code. Each operation must pass syntax validation and the transaction's file hash checks.

| Operation | Input and limits |
| --- | --- |
| append | `tag` is div, span, p, section, strong or h2. `text` is a string. Requires a supported flow container. |
| attribute | `name` is title, alt, aria-label or data-testid. `text` is a string. No spreads or dynamic initializers. |
| duplicate, remove | Direct JSX children only. Duplication rejects explicit keys, refs, IDs, spreads and potentially effectful expressions. |
| up, down | Swap adjacent JSX elements. Whitespace can separate them. Expressions, comments and literal text block a move. |
| indent, outdent | Append to the preceding open container or move after the current parent in the same JSX tree. |
| wrap, group | Wrap the selected child alone or with its next sibling in a div. |
| extract | Supply an unused uppercase component `name`. Lift a static intrinsic subtree into a function in the same module. |
| variant | Supply an unused uppercase component `name`. Clone a locally resolved top-level function component and rename only this invocation. Imported, recursive and shadowed definitions are rejected. |

Changing hierarchy can change inheritance, selectors, component state and accessibility. Syntax validation cannot prove HTML content models, type correctness or runtime behavior. Run the host project's checks and inspect the rendered result. Cross-file moves, extraction requiring captured props, and automatic refactoring of dependent selectors require manual review outside these operations.
