# CLAUDE.md — Claude Code Guide for `devhost-mcp`

[Deutsch](CLAUDE.de.md)

See [AGENTS.md](./AGENTS.md) and [docs/for-agents.md](./docs/for-agents.md) for the complete agent protocol.

## Quick Rules for Claude Code

1. **Tool Order for Token Efficiency:**
   `project_state` → `repo_map` / `context_bundle` → `exact_search` / `find_symbol` / `symbol_overview` → `related_tests` / `impact_context` → `read_range`.
2. **Relative Paths Only:**
   Always pass project-relative paths (e.g., `src/index.ts`, never `C:\work\myproject\src\index.ts` or `../`).
3. **Check `freshness` and `truncated`:**
   - Verify `freshness.stale === false` and `freshness.headSha === freshness.indexedSha`.
   - In `exact_search`, inspect `truncated` and `perFileCapMaybeReached`. If `truncated: true`, narrow your search with `scope` before concluding a match does not exist.
4. **Read-Only by Default:**
   Use native file editing tools in your active checkout unless the user explicitly asks to stage a proposal via `prepare_project_write`.
5. **Testing Changes in This Repo:**
   Run unit tests with `node --test tools/omoi-dev-host/test.mjs` and `node --test tools/omoi-dev-host/context-engine.test.mjs`.
