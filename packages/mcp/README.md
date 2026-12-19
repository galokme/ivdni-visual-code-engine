# IVDNI MCP

A stdio adapter for the Visual Engine Core Protocol. Install alongside
`@ivdni/visual-engine`. Run `ivdni-mcp --url http://127.0.0.1:5173/` to
connect to a trusted local development server. Add `--write` to enable commit
tools where the Core runtime also allows writes. Review retrieves the exact
stored plan before apply. Configure the calling client to collect user approval
for writes.

RC.3 uses MCP form elicitation for each mutation. A `review` call exposes the
plan but grants no write access. The client must present the confirmation to
its user and return explicit approval. Clients without form support can still
inspect, plan and review. A refused or cancelled approval leaves files untouched.
