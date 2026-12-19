# IVDNI Visual Code Engine — Roadmap

See it. Edit it. Write it back.

The engine serves IVDNI Code Studio and external AI developer tools through one
headless editing protocol. The rc.1 baseline is `71d28d8` on PR #3, including
cross-file transactions, recovery, framework adapters and a compiler/parser
host round trip.

| Milestone | Exit gate |
| --- | --- |
| RC consolidation | Shared source planning and protocol, scoped packages and no regressions in the retained adapters |
| Studio integration | Select, preview, review, commit and undo from the existing Studio workbench, with runtime and source revision verification |
| MCP integration | Real Codex and Gemini CLI clients call the tools and verify permissions, review and undo |
| Stable 1.0 | Freeze API and protocol, document compatibility, pass issuance checks, then publish with owner approval |

RC.3 exercises Codex tool calls with the App Server, including the approval
round trip. Gemini CLI 0.74.1's shipped MCP client can inspect, plan and review
but does not advertise form elicitation. Its mutation refusal is covered by the
compatibility check. Gemini write approval stays open until the client supports
the required confirmation flow.

Later work is driven by actual Studio and integration needs. CSS cascade,
advanced layout, dynamic styles and cross-file refactors expand only when a
verified use case requires them.

Standalone desktop or commercial editor development, separate CLI/Vite/Playground
roadmaps, agent orchestration and an independent Typography Lab release are
outside the roadmap.
