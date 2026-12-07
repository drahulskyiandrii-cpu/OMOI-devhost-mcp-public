# Guide for AI Coding Agents (`docs/for-agents.md`)

[Deutsch](for-agents.de.md)

This document provides operational instructions for **LLM agents** and **AI coding agents** (**Claude Code**, **Codex CLI**, **Gemini CLI**, **OpenCode**, **Cursor**, **GitHub Copilot**) connected to **Dev Host MCP** (`omoi-dev-host` / `devhost-mcp`).

Follow this protocol to minimize token usage, avoid redundant full-file reads, and maintain verified Git freshness.

---

## 1. Recommended Tool Call Order

When exploring a task, bug, or feature, call Dev Host tools in this order instead of dumping whole files or running unbounded shell greps:

```text
1. project_state (or context_bundle for broad tasks)
   ↓
2. exact_search / find_symbol / structural_search / symbol_overview
   ↓
3. impact_context / related_tests / changed_symbols
   ↓
4. read_range (bounded line slices, ≤ 400 lines per call)
   ↓
5. verify_subsystem (when running allowlisted subsystem verification)
```

### Step-by-Step Workflow

1. **Orient (`project_state` / `repo_map` / `context_bundle`):**
   - Start with `project_state` to confirm `root`, `git.branch`, `git.headSha`, `git.dirty`, and `freshness`.
   - For broad orientation across an unfamiliar area, call `repo_map` (with `query`, `mentionedIdents`, or `focusPaths` and a `tokenBudget` of `1500`–`4000`) or `context_bundle` (which combines `repo_map` + impact/tests + a compressed source pack in one call).
2. **Locate (`exact_search` / `find_symbol` / `structural_search` / `symbol_overview`):**
   - Use `exact_search` for literal strings, error messages, config keys, or identifiers.
   - Use `find_symbol` for the indexed symbol by default; set `precise: true` to request Serena/LSP. `find_references` queries references. Backend failures or an unavailable index are labeled `lexical-fallback`.
   - Use `symbol_overview` on a known file path to inspect its class/function tree before reading lines.
   - Use `structural_search` for AST patterns (`ts`, `tsx`, `js`, `jsx`).
3. **Trace Impact & Tests (`impact_context` / `related_tests` / `changed_symbols`):**
   - Before editing a module or symbol, call `impact_context` or `related_tests` to find direct dependencies, callers, and test files that cover it.
   - When reviewing a branch or uncommitted work, call `changed_symbols` or `git_diff` instead of reading entire modified files.
4. **Read Exact Lines (`read_range`):**
   - Once you have file paths and line numbers from search or symbol overview, call `read_range` with `path`, `start`, and `end` (default window is 80 lines; hard cap is 400 lines per call).

---

## 2. When to Call Which Tool

| Goal | Best Tool | Why |
| :--- | :--- | :--- |
| Check current branch, commit SHA, and dirty status | `project_state` or `git_status` | Structured metadata + `freshness` check. |
| Understand project architecture or rank relevant files | `repo_map` or `context_bundle` | Uses dependency-graph PageRank and fits within an explicit `tokenBudget`. |
| Find an exact string, identifier, or log message | `exact_search` | Paginated `ripgrep` with explicit truncation/completeness flags. |
| Jump to symbol definition or get its body | `find_symbol` | Local symbol index by default; `precise: true` requests Serena/LSP. Backend failures or an unavailable index use labeled `lexical-fallback`. |
| Find every caller/usage of a symbol | `find_references` | Semantic reference lookup across the workspace. |
| List functions/classes in a file without reading it | `symbol_overview` | Returns the symbol tree with line ranges at a fraction of the token cost. |
| Match AST syntax patterns (e.g., specific call shapes) | `structural_search` | Uses `ast-grep` over JS/TS ASTs. |
| Find which tests cover a file or symbol | `related_tests` or `impact_context` | Combines import graph, test naming conventions, and `ripgrep` evidence. |
| Inspect lines `N..M` of a file | `read_range` | Bounded read (max 400 lines) with line metadata and `freshness`. |
| Inspect staged or unstaged changes | `git_diff` or `changed_symbols` | Paginated diff patch (`limit` 1–1000) or diff mapped directly to AST symbols. |
| Pack multiple known files into a token budget | `build_context_pack` | Runs compressed Repomix on 1–40 explicit paths within `tokenBudget`. |

---

## 3. How to Read `freshness`

Core project, Git, index, search, and context responses report freshness metadata when applicable. Some tools such as `capability` return their own result shape and do not attach the core freshness object:

```json
{
  "freshness": {
    "headSha": "48e86b5d529ac3ddbd4c5bb546af3fc027e2a767",
    "indexedSha": "48e86b5d529ac3ddbd4c5bb546af3fc027e2a767",
    "stale": false,
    "worktree": "C:\\work\\myproject",
    "branch": "main",
    "behindOriginMain": false,
    "warnings": []
  }
}
```

### Rules for Agents

- **`stale: false` and `headSha === indexedSha`:** The incremental Context Engine index matches the current Git `HEAD`. Use the symbol/import graph as navigation evidence; metadata freshness is not a guarantee of semantic correctness.
- **`stale: true`:** Either Git state moved during the refresh or an index refresh error occurred (`refreshError`). Repeat the read or call `refresh_context_index` (`force: true` if needed) before making architectural claims.
- **`behindOriginMain: true`:** The local branch is behind `origin/main` according to local refs. Note the warning if your task requires up-to-date `main`.
- **Verify `worktree` and `branch`:** Always check that `freshness.worktree` and `freshness.branch` match the repository/worktree you intend to inspect.

---

## 4. How to Read `truncated` and Pagination Metadata

### In `exact_search`

`exact_search` returns completeness and pagination fields:

```json
{
  "offset": 0,
  "limit": 50,
  "returned": 50,
  "capturedMatches": 120,
  "totalMatches": 120,
  "totalMatchesExact": true,
  "perFileCapMaybeReached": false,
  "hasMore": true,
  "nextOffset": 50,
  "truncated": false,
  "hardLimit": 500,
  "hardLimitReached": false
}
```

- **Paging through captured matches:** If `hasMore: true`, request the next page with `offset: nextOffset`.
- **Understanding `perFileCapMaybeReached` and `truncated`:**
  - `ripgrep` runs with `--max-count` (`maxPerFile`, default/configurable up to 500) per file before pagination.
  - If any file hits `maxPerFile` (even if the file has exactly `N` matches), `perFileCapMaybeReached` becomes `true`, `totalMatches` becomes `null`, `totalMatchesExact` becomes `false`, and `truncated` becomes `true`.
  - **Crucial:** `hasMore` and `nextOffset` only paginate over *already captured* rows (`capturedMatches`, max 500). `hasMore` can be `false` even when `truncated: true` (for example, if a single file hit `maxPerFile`).
  - **Never claim a string is absent or fully inventoried** across the repository if `truncated: true` or `totalMatchesExact: false`. Narrow the search using `scope` (e.g., `"scope": "src/services"`) or increase `maxPerFile`.

### In `git_diff`

- `git_diff` paginates patch lines (`default` 200 lines, `limit` 1–1000, `offset` up to 1,000,000) and always includes the full changed-file summary (`files`, `numstat`).
- Check `hasMore` and `nextOffset` to read subsequent diff pages, or pass a specific `path` to scope the diff.

---

## 5. What NOT to Do (Anti-Patterns)

1. **Do NOT pass absolute paths or `..` segments:**
   - Bad: `{"path": "C:\\work\\myproject\\src\\app.ts"}` or `{"path": "../other/file.ts"}`
   - Good: `{"path": "src/app.ts"}` (always relative to `OMOI_PROJECT_ROOT`).
2. **Do NOT read whole large files in a loop with `read_range`:**
   - Call `symbol_overview` or `exact_search` first to find the exact lines (`start`..`end`), then read only that slice.
3. **Do NOT call `prepare_project_write` / `apply_project_write` unless explicitly instructed:**
   - When working directly in a local checkout where your host environment provides native file editing, use your native file editor on your working tree unless the user specifically asks to use the `PROJECT_WRITE` approval workflow.
   - Remember that `apply_project_write` will always fail closed until the human owner approves the `proposalId` out-of-band in their terminal.
4. **Do NOT attempt to read or write blocked secret paths:**
   - `.env*`, `*.pem`, `*.key`, `*.pfx`, `*.p12`, `*.kdbx`, `id_rsa*`, `credentials*`, `secrets*`, `.git`, and `node_modules` are protected by policy.
5. **Do NOT ignore `lexical-fallback` labels:**
   - When `find_symbol` or `find_references` indicates `lexical-fallback`, the selected index or Serena/LSP backend was unavailable or failed and results came from `ripgrep`. Verify ambiguous symbol names with `read_range` or `impact_context`.

For client-specific setup steps, see the [client guides](./clients/).
