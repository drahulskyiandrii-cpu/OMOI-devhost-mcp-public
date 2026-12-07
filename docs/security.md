# Security Model (`docs/security.md`)

[Deutsch](security.de.md)

Dev Host MCP is designed around a **local, least-privilege, read-first** security posture for AI coding agents.

---

## 1. Core Security Principles (Implemented in `v0.5.0`)

### 1.1 No Network Listener or Public Tunnel
- The MCP server communicates exclusively over local `stdio` (`StdioServerTransport`).
- It never opens a TCP/HTTP listener, never binds a port, and never creates a public tunnel.
- The MCP transport itself does not make outbound requests. Optional tools and project-controlled verification scripts may have their own network or filesystem behavior.

### 1.2 Canonical Project-Root Jail (`realpath`)
- Core file-operation tools resolve project-relative paths against the selected project target. `PROJECT_WRITE` applies stricter canonical-root validation to write targets.
- Absolute paths (`C:\...`, `/...`), relative traversal segments (`..`, `.`), and Windows alternate data streams (`file.txt:stream`) are rejected before touching the filesystem.
- Paths are resolved through `fs.realpath` and verified to reside inside the canonical `OMOI_PROJECT_ROOT`, preventing symlink or junction escapes.

### 1.3 Read-Only by Default & No Arbitrary Shell Execution
- 25 of the 28 tools are annotated read-only (`readOnlyHint: true`).
- `verify_subsystem` only runs hardcoded, allowlisted verification suites—agents cannot pass arbitrary shell commands or arguments. These checks can execute project-controlled scripts (such as npm typecheck); only use trusted repositories and do not treat this as an OS sandbox.
- On Windows, command-shim launches (`npm`, `repomix`, `ast-grep`) validate every argument token against a strict character allowlist (`/^[A-Za-z0-9@._:\\/=+-]+$/`) to prevent command injection.
- The Serena/LSP adapter (`serena-call.mjs`) runs against a `read_only: true` Serena project and enforces a hard 4-tool allowlist (`find_symbol`, `find_referencing_symbols`, `get_symbols_overview`, `get_diagnostics`). Edit and shell tools in Serena are never exposed.

### 1.4 Sensitive File & Directory Blocking
`write-policy.mjs` blocks proposed writes to managed directories and sensitive filenames:
- **Blocked directories:** `.git`, `node_modules`, `dist`, `out`, `.serena/cache/`, `.serena/logs/`
- **Blocked sensitive basenames:**
  - `.env` and `.env.*`
  - `.npmrc`, `.yarnrc`, `.pypirc`, `.netrc`
  - `credentials*`, `secret*`, `secrets*`
  - SSH keys: `id_rsa*`, `id_dsa*`, `id_ecdsa*`, `id_ed25519*`
  - Certificates and key containers: `*.pem`, `*.key`, `*.pfx`, `*.p12`, `*.kdbx`
- **Windows device names blocked:** `CON`, `PRN`, `AUX`, `NUL`, `COM1`–`COM9`, `LPT1`–`LPT9`.

### 1.5 Out-of-Band Approval for File Writes (`PROJECT_WRITE`)
Agents cannot directly overwrite project files through MCP:
1. **`prepare_project_write`:** Validates the path, verifies the content is valid UTF-8 text (`≤ 2 MiB`), checks optional `expectedBaseSha256`, and stores a proposal under `<stateDir>/write-proposals/<proposalId>` (TTL: 30 minutes). The project working tree is untouched.
2. **Out-of-Band Human Approval:** Approval cannot be granted via MCP tool arguments or chat prompts. The human owner must inspect the diff locally and run the approval CLI (`APPROVE <first-8-id>`).
3. **`apply_project_write`:** Fails closed unless the proposal has `status === 'approved'`, has not expired, and the target file's current SHA-256 still matches the recorded base hash. Writes via an atomic same-directory temp file + rename.
4. **`rollback_project_write`:** Restores the exact original `base.bin` bytes only if the file on disk still matches `proposed.bin` (refuses to overwrite newer edits).

### 1.6 Privacy-Preserving Audit Log & Index Cache
- **No source code in index cache:** `context-index-v1.json` stores file hashes, symbol names/kinds/line numbers, and import edges—never full source text.
- **Fingerprinted audit log:** `<stateDir>/audit.jsonl` logs the timestamp, tool name, duration, and a 16-character SHA-256 fingerprint of the arguments (`fingerprintArgs`) rather than raw query strings or file contents.

---

## 2. Scope Notes

Configured project and worktree targets are resolved by the router. PROJECT_WRITE validates canonical paths and blocks sensitive targets; these checks do not constitute a complete read-path secret filter. The profile accepts autoSync settings, but background synchronization is not implemented.
