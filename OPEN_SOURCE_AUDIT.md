# Release gate / 发行门禁

**HOLD — pending complete server-side history cleanup and final verification.**
Local rewritten branches preserve original history and import the audited release
source. Rewriting visible branches cannot delete GitHub PR refs, cached diffs,
unreachable server objects or historical attachments. These must be verified or
removed before any change to Public visibility. See HISTORY.md for the rewrite.

Local validation completed: independent npm ci, zero npm audit vulnerabilities,
TypeScript/Vite build, Gitleaks on sanitized history, and preserved graph/name/time
verification. Font assets retain the pinned provenance manifest and original OFL
licenses; optional assets use local import. Browser controls/import verification
passed. Engine security checks and real apply/revert demonstration passed.
These local results do not clear GitHub's server-side historical objects.
