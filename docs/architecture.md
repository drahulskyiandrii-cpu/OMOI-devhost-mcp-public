# Architecture (`docs/architecture.md`)

[Deutsch](architecture.de.md)

This document describes the implemented architecture of **Dev Host MCP (`v0.5.0`)**, including profile-based project and worktree routing.

---

## 1. Current Architecture (Implemented in `v0.5.0`)

```text
+-------------------------------------------------------------------+
| AI Coding Agent (Claude Code, Codex, Gemini CLI, OpenCode, Cursor)|
+-------------------------------------------------------------------+
                                  |
                                  | MCP over stdio (JSON-RPC)
                                  v
+-------------------------------------------------------------------+
| tools/omoi-dev-host-mcp/server.mjs                                |
| - Registers 28 MCP tools with Zod schemas & read/write annotations|
| - Routes requests to configured project/worktree targets          |
| - Monitors stdin & parent PID to prevent orphan processes         |
+-------------------------------------------------------------------+
                                  |
                                  v
+-------------------------------------------------------------------+
| tools/omoi-dev-host/core.mjs                                      |
| - Resolves PROJECT_ROOT at startup via project-target.mjs         |
| - Enforces canonical realpath jail inside PROJECT_ROOT            |
| - Runs per-request Git freshness check (freshness.mjs)            |
| - Writes SHA-256 argument fingerprints to audit.jsonl             |
+-------------------------------------------------------------------+
       |                          |                          |
       v                          v                          v
+--------------------+  +------------------------+  +---------------+
| Context Engine v1  |  | External Tool Adapters |  | Write Policy  |
| context-engine.mjs |  | - ripgrep (exact_search|  | write-policy  |
| - Incremental TS   |  |   & lexical fallback)  |  | .mjs          |
|   AST symbol &     |  | - serena-call.mjs      |  | - prepare /   |
|   import parser    |  |   (4-tool read-only    |  |   apply /     |
| - PageRank repo_map|  |   LSP allowlist)       |  |   rollback    |
| - impact_context & |  | - ast-grep             |  | - out-of-band |
|   related_tests    |  |   (structural_search)  |  |   CLI approval|
| - Repomix packer   |  | - git status / diff    |  |   check       |
+--------------------+  +------------------------+  +---------------+
```

### Key Modules

1. **`tools/omoi-dev-host-mcp/server.mjs`:**
   - Entry point for stdio MCP clients.
   - Registers the 28 tools and delegates execution to `handleRequest` in `core.mjs`.
   - Includes a parent-PID watchdog (`setInterval` every 10s + `process.stdin` close handlers) so terminated client sessions never leave orphaned Node processes on Windows.

2. **`tools/omoi-dev-host/project-target.mjs`:**
   - Resolves `OMOI_PROJECT_ROOT` and optional `OMOI_PROJECT_BRANCH` (via `git worktree list --porcelain`).

3. **`tools/omoi-dev-host/freshness.mjs`:**
   - Serializes per-root freshness checks (`refreshQueues`).
   - Before each read/verification request, captures `gitState()` (`headSha`, `branch`, `status`, `behindOriginMain`), triggers an incremental `refreshContextIndex({ validate: true })`, and verifies that Git state did not change mid-refresh (retrying up to 2 attempts).

4. **`tools/omoi-dev-host/context-engine.mjs` (Context Engine v1):**
   - Indexes tracked `.ts`, `.tsx`, `.js`, `.jsx`, `.mjs`, and `.cjs` files (up to `10,000` files, `2 MiB` max per file).
   - **Two-stage incremental validation:** Checks `(mtime, size)` first; only reads, SHA-256 hashes, and parses with the TypeScript compiler API (`ts.createSourceFile`) when a file's metadata changed.
   - Resolves relative imports and `tsconfig`/`jsconfig` path aliases to build an internal dependency graph.
   - Stores only symbol metadata, line ranges, and resolved import edges in `context-index-v1.json`—**never raw source text**.
   - Computes PageRank-style scores for `repo_map`, traces callers/callees/tests for `impact_context` and `related_tests`, maps Git diff hunks to AST symbols for `changed_symbols`, and invokes Repomix on bounded file sets for `build_context_pack` and `context_bundle`.

5. **`tools/omoi-dev-host-mcp/serena-call.mjs`:**
   - Invokes Serena over local stdio with a hard allowlist of 4 read-only LSP tools (`find_symbol`, `find_referencing_symbols`, `get_symbols_overview`, `get_diagnostics`).
   - `find_symbol` uses the local index by default. `precise: true` requests Serena/LSP; if the selected backend is unavailable or fails, `core.mjs` falls back to `ripgrep` and tags the result with `lexical-fallback`.

6. **`tools/omoi-dev-host/write-policy.mjs`:**
   - Implements the 3-step `prepare_project_write` → out-of-band owner approval → `apply_project_write` / `rollback_project_write` state machine.

---

## 2. Profiles, Targets, and Additional Tools

Profile loading and target routing are implemented. The server reads a version 1 profile from OMOI_DEVHOST_PROFILE, the state directory's profile.json, or .devhost.json in the working or project root. Project targets can include local worktrees; list_targets reports available targets and the router dispatches requests to the selected target.

The default tool exposure profile is advanced and registers all 28 tools. Setting OMOI_DEV_HOST_PROFILE=default exposes these 10 names: project_state, exact_search, read_ranges, read_range, capability, find_symbol, related_tests, git_diff, impact_context, and list_targets.

The capability tool searches and loads skills, rules, and advanced tools on demand. The profile schema accepts autoSync settings, but no background Git auto-sync is implemented. No document_search or read_document_section tools are registered.

## 3. Symbol Search and Writes

find_symbol uses the incremental local symbol index by default. With precise=true, it calls Serena/LSP. An unavailable or failed selected backend returns an explicitly labeled lexical-fallback using ripgrep.

PROJECT_WRITE stages UTF-8 text and a diff, waits for local CLI approval, then applies the proposal atomically after checking the base and proposed hashes. Rollback restores the original bytes only when the current target still matches the applied proposal.
