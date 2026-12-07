# AGENTS.md — Instructions for AI Coding Agents

[Deutsch](AGENTS.de.md)

This repository provides **Dev Host MCP (`devhost-mcp`)**, a local read-first MCP server for token-saving codebase navigation, incremental symbol/import indexing, semantic/lexical search, and approval-gated writes.

---

## 1. Using the Dev Host MCP Server (`omoi-dev-host` / `devhost-mcp`)

Always prefer bounded Dev Host MCP tools over unbounded shell `grep`/`cat` commands:

1. **`project_state`** — Call first to verify `root`, `git.branch`, `git.headSha`, `git.dirty`, and `freshness`.
2. **`context_bundle` / `repo_map`** — Get a token-budgeted symbol/import map and compressed context pack before reading raw files.
3. **`exact_search` / `find_symbol` / `find_references` / `symbol_overview` / `structural_search`** — Locate exact lines and symbols.
   - Check `truncated`, `totalMatchesExact`, `perFileCapMaybeReached`, and `hasMore`/`nextOffset` in `exact_search`. Never claim a string is absent across the repo if `truncated: true`.
4. **`impact_context` / `related_tests` / `changed_symbols`** — Identify callers, dependencies, and related test files before making changes.
5. **`read_range`** — Read bounded line slices (`path`, `start`, `end`, max 400 lines) using project-relative paths (e.g., `tools/omoi-dev-host/core.mjs`).
6. **File Modifications:**
   - When editing files in your own local workspace, use your host agent's native file editing tools directly.
   - Do **not** call `prepare_project_write`, `apply_project_write`, or `rollback_project_write` unless explicitly asked by the user (they require out-of-band human CLI approval).

For full details, read [docs/for-agents.md](./docs/for-agents.md).

---

## 2. Working on This Repository

- **Runtime:** Node.js 24+ (ESM, `.mjs`).
- **Core modules:**
  - `tools/omoi-dev-host/core.mjs` — Tool handlers, path jail, `ripgrep`/`git`/`serena` adapters, audit logging.
  - `tools/omoi-dev-host/context-engine.mjs` — Incremental TypeScript/JavaScript symbol & import index (`context-index-v1.json`), `repo_map`, `impact_context`, `related_tests`, `changed_symbols`, `build_context_pack`, `context_bundle`.
  - `tools/omoi-dev-host/freshness.mjs` — Per-request Git `HEAD` and index freshness verifier.
  - `tools/omoi-dev-host/project-target.mjs` — `OMOI_PROJECT_ROOT` and `OMOI_PROJECT_BRANCH` (`git worktree list`) resolver.
  - `tools/omoi-dev-host/write-policy.mjs` — Approval-gated `PROJECT_WRITE` implementation.
  - `tools/omoi-dev-host-mcp/server.mjs` — Stdio MCP server registering all 28 tools.
- **Running tests:**
  - `node --test tools/omoi-dev-host/test.mjs`
  - `node --test tools/omoi-dev-host/context-engine.test.mjs`
  - `node --test tools/omoi-dev-host/exact-search-completeness.test.mjs`
  - `node --test tools/omoi-dev-host-mcp/test.mjs`
- **Security rules:** Never log raw secrets, never weaken `realpath` root confinement, and never expose unapproved file writes or arbitrary shell execution.
