# IVDNI MCP

A stdio adapter for the Visual Engine Core Protocol. Install alongside
`@ivdni/visual-engine`. Run `ivdni-mcp --url http://127.0.0.1:5173/` to
connect to a trusted local development server. Add `--write` to enable commit
tools where the Core runtime also allows writes. Review retrieves the exact
stored plan before apply. Configure the calling client to collect user approval
for writes.
