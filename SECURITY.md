# Security / 安全策略

This candidate is for trusted local projects and a single developer. Start on loopback, keep the HTTP server private, and use `--write` or `visualCode({ write: true })` only when you intend to edit real files. The bundled Playground enables writes to its sample. The reusable plugin defaults to read-only.

The service checks loopback address, host, available origin and fetch metadata, session header, request size, command name and indexed target. A browser from another origin cannot use the normal session bootstrap. Same-origin scripts and local processes can obtain the session token. They can apply plans without using the editor's review button when writes are enabled. This is a trust boundary, not user authentication. Never proxy, tunnel or expose the server. Running Vite loads project code.

Source snippets, changes and rendered text can be private. Check clipboard contents before sharing with an agent. Never run an untrusted agent with write access. Do not use symlinks or concurrent writers. Path and hash checks cannot exclude all filesystem races. Undo history is volatile. Review version-control changes after any interrupted write or failed compensation.

Report vulnerabilities using [GitHub private reporting](https://github.com/galokme/ivdni-visual-code-engine/security/advisories/new) if available. Otherwise ask for a private contact channel in an issue without exposing details or credentials. There is no guaranteed response SLA.

仅用于可信的本地项目。可复用插件默认只读，样例显式启用写入。同源脚本和本地进程可以取得会话权限。禁止公网暴露、隧道或反向代理。给 Agent 复制上下文前检查其中的源代码和页面文字。服务端退出后撤销历史丢失，写入中断请使用版本控制检查。请通过私密渠道报告安全问题。
