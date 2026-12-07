# Changelog (`CHANGELOG.md`)

[Deutsch](CHANGELOG.de.md)

All notable changes to **Dev Host MCP (`devhost-mcp`)** are documented in this file.

---

## [0.5.0] - Current Release

### Added
- Registers 28 MCP tools; the default exposure profile offers 10 and advanced exposes all 28.
- Adds JSON profile loading, project/worktree routing, target listing, and worker support.
- Adds on-demand capability search and load for skills, rules, and advanced tools.
- Uses the local symbol index by default for find_symbol; precise requests Serena/LSP, with labeled lexical fallback when the selected backend is unavailable or fails.
- Updates the English, German and Russian README, configuration, architecture, security, and client setup documentation.

### Documentation localization
- Adds German installation, configuration, architecture, tool reference, security, benchmarks, contribution and all 24 client guides.

### Standalone release hardening
- Unifies user-local state paths across Windows, Linux, and macOS; new state directories use restrictive creation modes where supported.
- Updates locked dependencies, adds repeatable Gitleaks history and tree scans to CI, and adds a directory-link containment regression.
- Publishes anonymized historical observations, an offline bounded-read benchmark, and explicit verification limitations.

### Not implemented in this release
- The MCP tools document_search and read_document_section are not registered.
- Background Git auto-sync is not implemented.

---

## [Unreleased]

No unreleased changes recorded.

---

## [0.4.0] - Previous Release

### Added
- **Stdio MCP Server (`tools/omoi-dev-host-mcp/server.mjs`):** Exposed 25 tools with read/write annotations and automatic parent-PID / `stdin` shutdown watchdog on Windows and POSIX.
- **Incremental Context Engine v1 (`tools/omoi-dev-host/context-engine.mjs`):**
  - Tracks `.ts`, `.tsx`, `.js`, `.jsx`, `.mjs`, and `.cjs` files with `(mtime, size)` fast-path checks and SHA-256 + TypeScript AST parsing only when files change.
  - Token-budgeted `repo_map` (PageRank-style dependency ranking).
  - High-level `context_bundle` and `build_context_pack` (scoped compressed Repomix integration).
  - `impact_context`, `related_tests`, `changed_symbols`, and `structural_search` (`ast-grep`).
  - `context_index_status` and `refresh_context_index`.
- **Completeness-Verified Exact Search (`exact_search`):**
  - Paginated `ripgrep` search (`limit` 1–200, `offset` 0–500, cap 500 matches) with `truncated`, `totalMatchesExact`, `perFileCapMaybeReached`, `hasMore`, and `nextOffset`.
- **Read-Only Serena/LSP Integration (`serena-call.mjs`):**
  - Semantic `find_symbol`, `find_references`, `symbol_overview`, and `file_diagnostics` with a hard 4-tool allowlist and automatic labeled `lexical-fallback` via `ripgrep`.
- **Per-Request Git Freshness (`freshness.mjs`) & Branch Worktree Resolution (`project-target.mjs`):**
  - Resolves `OMOI_PROJECT_ROOT` and `OMOI_PROJECT_BRANCH` (`git worktree list --porcelain`).
  - Adds freshness metadata to core project, Git, and context responses.
- **Out-of-Band Approval-Gated Writes (`write-policy.mjs`):**
  - `project_write_status`, `prepare_project_write`, `apply_project_write`, and `rollback_project_write` with canonical `realpath` jail, sensitive basename blocking, and SHA-256 fingerprinted `audit.jsonl`.
