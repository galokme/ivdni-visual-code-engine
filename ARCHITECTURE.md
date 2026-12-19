# IVDNI Visual Code Engine — Architecture

See it. Edit it. Write it back.

## One core, two wings

IVDNI Code is IVDNI's sole end-user product. Studio, Canvas, Workspace,
Typography and Agent/BYOK belong to that product. Visual Code Engine is the
open-source, deterministic, headless source-editing infrastructure.

- **Core** owns the protocol, source identity, AST edits, scope and impact
  evidence, candidate diffs, preimage verification and transaction execution.
  The filesystem adapter owns checked paths, durable undo and crash recovery.
- **Studio Integration** adapts the Core to IVDNI Code's existing workbench,
  canvas, isolated renderer, compiler, access checks and project revision
  history. Browser project revisions use the same indexing and planning
  implementation as filesystem transactions.
- **MCP Server** translates the Core operations to MCP stdio and carries review
  and permission state. Each mutation requires an explicit MCP form confirmation.
  Lack of client support, cancellation and refusal leave the Core untouched.
  The adapter delegates source edits to Core. Model routing,
  multi-model orchestration and BYOK live in IVDNI Code.

The CLI supports diagnostics and automation. The Vite plugin provides runtime
maps and transport. The Playground is a protocol reference and regression
fixture. These adapters share the Core's version and have no separate product
roadmap.

## Protocol

`ivdni.visual/1` defines manifest, plan, history, apply, undo and redo. The HTTP
adapter advertises it via `X-IVDNI-Protocol`. Manifest schema version 2 is retained
for rc.1 compatibility. Stable location data uses relative paths, SHA-256, UTF-16
ranges and one-based lines and columns. A plan contains before and after hashes,
reviewable unified diffs and a session-local ID.

`SourceIndex` is shared between Node and the Studio worker. `Engine` adds
filesystem storage and the durable journal. The Studio adapter plans against an
immutable source snapshot, previews the candidate, and reconstructs the exact reviewed diff against the
current snapshot before committing a local revision through the host's actions. The host owns role enforcement and history
presentation. Snapshot editing and filesystem editing are separate storage
backends for the same source transformation.

Editing remains deterministic. Unsupported or ambiguous mappings are refused.
Preview leaves the committed revision intact. Commit checks the original bytes
or project revision, and recovery preserves externally changed files. Source
snippets and rendered messages are untrusted, and write access is explicit.

## Distribution and repositories

- `@ivdni/visual-engine` provides Core, SDK, browser and preview adapters,
  CLI and Vite subpaths.
- `@ivdni/mcp` provides the MCP stdio server and its executable.
- `ivdni` owns the product. `ivdni-visual-code-engine` owns the infrastructure.
- Typography grows inside Studio. Independent Typography Lab development and
  release work are paused. Existing source and releases remain accessible.

Both scoped registry lookups returned HTTP 404 during RC preparation. This is
not proof of ownership or availability for publication. Scope control must be
verified with an authorized npm identity before a formal release.
