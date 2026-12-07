# Security Policy (`SECURITY.md`)

[Deutsch](SECURITY.de.md)

## Supported Versions

| Version | Supported |
| :--- | :--- |
| `0.5.x` | Yes |
| `< 0.5.0` | No |

## Security Design and Limitations

**Dev Host MCP** is built for local execution on a developer workstation:

1. **No network exposure:** Runs strictly over `stdio` with no TCP/HTTP server or public tunnel.
2. **Canonical path confinement:** Project file operations validate paths against the configured project root; write proposals receive additional canonical-path checks.
3. **Read-only by default:** 25 of 28 registered tools have read-only annotations; there is no arbitrary shell command tool. Allowlisted verification may run project-controlled scripts. Use trusted repositories; this is not an OS sandbox.
4. **Out-of-band human approval for writes:** `prepare_project_write` stages proposals without touching project files. `apply_project_write` refuses to write unless the proposal was explicitly approved by the local user outside of chat.
5. **Sensitive file protection:** `.env*`, private keys (`*.pem`, `*.key`, `*.pfx`, `*.p12`, `*.kdbx`, `id_rsa*`), credentials (`credentials*`, `secrets*`, `.npmrc`, `.netrc`), `.git`, and `node_modules` are blocked from `PROJECT_WRITE`.
6. **Redacted audit log:** `audit.jsonl` records argument fingerprints and operational metadata instead of raw arguments and full file contents. Treat audit and index state as private. Secret filtering is not comprehensive.

For full architectural details, see [docs/security.md](./docs/security.md).

## Reporting a Vulnerability

If you discover a path traversal, symlink escape, command injection, or approval bypass vulnerability:

1. **Do not open a public GitHub issue with exploit details.**
2. Use GitHub's private vulnerability reporting feature when enabled (Security tab). If unavailable, open a contact request without sensitive technical details and arrange a private channel with the maintainer.
3. Include minimal reproduction steps, your OS and Node.js version (`node --version`), and the affected tool name.
