# Dev Host MCP (`devhost-mcp`)

A local, read-first **MCP server** for **token saving**, **context compression**, semantic **code search**, and incremental **repo map** generation that helps **LLM agents** and **AI coding agents** navigate large repositories without dumping entire files into the context window.

**English** · [Deutsch](README.de.md) · [Русский](README.ru.md)

[Guide for People](./docs/for-people.md) · [Guide for AI Agents](./docs/for-agents.md) · [Configuration](./docs/configuration.md) · [Architecture](./docs/architecture.md) · [Security](./docs/security.md)

---

## Why / What Problem It Solves

When **AI coding agents** (**Claude Code**, **Codex CLI**, **Gemini CLI**, **OpenCode**, **Cursor**, **GitHub Copilot**) work on a real codebase, they often burn tens of thousands of tokens running broad `grep` searches, reading whole 1,000-line files with `cat`, and re-discovering project structure from scratch on every turn.

**Dev Host MCP** sits in front of raw file reads and gives **LLM agents** a deterministic, incremental **codebase context** engine:

1. **Stop reading entire repositories:** Rank symbols and imports with a PageRank-style **repo map** fitted to an explicit token budget (`repo_map`, `context_bundle`).
2. **Bounded, verifiable search and reads:** Run paginated `ripgrep` searches with explicit completeness metadata (`exact_search`), AST pattern queries (`structural_search`), and line-bounded reads (`read_range`).
3. **Incremental cache & Git freshness:** Tracked JS/TS files are checked by `mtime`/size and only re-hashed/parsed when changed. Core project, Git, and context responses report `freshness` metadata such as `headSha`, `indexedSha`, `branch`, `worktree`, and `stale`.
4. **Safe by default:** Runs locally over stdio with no TCP port or public tunnel. 25 of 28 registered tools are annotated read-only; file writes (`prepare_project_write`, `apply_project_write`, `rollback_project_write`) are gated by out-of-band local owner approval.

---

## Features (Implemented Today — v0.5.0)

Everything listed below is implemented and active in the current codebase:

- **28 MCP tools over local stdio** (`@modelcontextprotocol/sdk`).
- **Incremental Context Engine v1:** Caches parsed TypeScript/JavaScript symbols and resolved module imports in a local state file (`context-index-v1.json`) without storing raw source text in the index.
- **Token-budgeted Repo Map (`repo_map`) & Context Bundles (`context_bundle`, `build_context_pack`):** Combines dependency-graph ranking with scoped, compressed Repomix packs so agents get relevant signatures, impact graphs, and related tests within a single call.
- **Exact Search with Completeness Metadata (`exact_search`):** Paginated `ripgrep` search (`limit` 1–200, `offset` 0–500, hard cap 500 captured matches) that explicitly reports `truncated`, `totalMatchesExact`, `perFileCapMaybeReached`, and `hasMore`.
- **Symbol Lookup (`find_symbol`, `find_references`, `symbol_overview`, `file_diagnostics`):** `find_symbol` uses the local symbol index by default; `precise: true` requests Serena/LSP. Backend failures or an unavailable index use an explicitly labeled `lexical-fallback` via `ripgrep`.
- **Structural AST Search (`structural_search`):** Read-only `ast-grep` pattern matching for `.ts`, `.tsx`, `.js`, and `.jsx`.
- **Change & Impact Analysis (`changed_symbols`, `impact_context`, `related_tests`):** Maps Git diff hunks to modified symbols, traces callers/callees, and discovers related test files via imports and naming conventions.
- **Startup Branch / Worktree Resolution:** Select a target checkout via `OMOI_PROJECT_ROOT` or resolve a checked-out local branch via `OMOI_PROJECT_BRANCH` (`git worktree list --porcelain`).
- **Per-Request Git Freshness Verification:** Core project, Git, and context responses include `freshness` (`headSha`, `indexedSha`, `stale`, `worktree`, `branch`, `behindOriginMain`, `warnings`).
- **Out-of-Band Approval-Gated Writes (`PROJECT_WRITE`):** Agents can stage UTF-8 text diffs (`prepare_project_write`), but applying (`apply_project_write`) requires the human owner to approve the proposal locally via CLI (`APPROVE <first-8-id>`). Includes atomic rename and conflict-checked rollback (`rollback_project_write`).
- **Orphan Process Prevention:** Automatically exits when `stdin` closes or the parent client process terminates on Windows/POSIX.

---

## MCP Tools Reference (28 Tools)

Defined in `tools/omoi-dev-host-mcp/server.mjs`:

| Tool | Mode | Description & Key Parameters |
| :--- | :--- | :--- |
| `list_targets` | Read-only | Lists available project worktrees. |
| `project_state` | Read-only | Returns selected worktree root, project version, local Git branch/HEAD/dirty status, Node runtime, and `freshness`. |
| `project_doctor` | Read-only | Checks local toolchain versions (`node`, `npm`, `git`, `rg`, `repomix`, `ast-grep`, `serena`), CPU/RAM, audit log path, write status, and index status. |
| `subsystem_context` | Read-only | Returns scoped files and a compact ranked repo map for a configured subsystem (`name`, optional `tokenBudget` 500–1600). |
| `exact_search` | Read-only | Paginated exact string search via `ripgrep` (`query`, optional `scope`, `maxPerFile` 1–500, `limit` 1–200, `offset` 0–500) with completeness flags. |
| `find_symbol` | Read-only | Uses the local symbol index by default; `precise: true` requests Serena/LSP; backend failures or an unavailable index use labeled lexical fallback (`query`, optional `scope`, `includeBody`, `includeInfo`, `substringMatching`, `maxMatches`). |
| `find_references` | Read-only | Finds references through Serena/LSP with lexical fallback (`query`, optional `scope`, `path`). |
| `symbol_overview` | Read-only | Returns a file's symbol tree without reading the entire file (`path`, optional `depth` 0–3). |
| `file_diagnostics` | Read-only | Returns Serena/LSP compiler/language diagnostics for a source file (`path`, optional `startLine`, `endLine`, `minSeverity` 1–4). |
| `context_index_status` | Read-only | Validates and returns local incremental Context Engine cache status and Git freshness without exposing source contents. |
| `refresh_context_index` | Read-only | Incrementally hashes/parses changed tracked JS/TS files (or full rebuild when `force: true`) and returns Git freshness. |
| `repo_map` | Read-only | Builds a ranked, token-budgeted symbol/import map (`query`, `mentionedIdents`, `focusPaths`, `tokenBudget` 200–12000). |
| `changed_symbols` | Read-only | Maps Git diff hunks between `base` and `target` refs to modified source symbols (`base`, `target`, `forceIndex`). |
| `impact_context` | Read-only | Returns dependencies, dependents, related tests, and a compact repo map around a `symbol` or `path` (`depth` 1–4, `tokenBudget` 200–12000). |
| `related_tests` | Read-only | Discovers test files related to a `symbol` or `path` using import graph, file naming, and scoped `ripgrep` evidence. |
| `structural_search` | Read-only | Runs read-only `ast-grep` structural search (`pattern`, `kind`, `language` `ts\|tsx\|js\|jsx`, `scope`, `maxMatches` 1–200). |
| `build_context_pack` | Read-only | Builds a scoped compressed Repomix context pack from 1–40 indexed project paths (`paths`, `compress`, `tokenBudget` 500–30000, `style`, `lineNumbers`). |
| `context_bundle` | Read-only | High-level one-shot context route combining `repo_map`, optional impact/tests, `changed_symbols`, and a compressed source pack (`tokenBudget` 1200–20000, `maxFiles` 1–12). |
| `project_write_status` | Read-only | Inspects local `PROJECT_WRITE` policy and pending/applied proposals (`proposalId`). |
| `prepare_project_write` | Write-staged | Stages a bounded UTF-8 file change (`path`, `content` ≤ 2 MiB, optional `expectedBaseSha256`) and returns a diff without modifying the working tree. |
| `apply_project_write` | Write-gated | Applies a prepared `proposalId` **only** if it was approved out-of-band by the local owner and the base SHA-256 still matches. |
| `rollback_project_write` | Write-gated | Rolls back an applied `proposalId` to its recorded base bytes, refusing if the file was modified since apply. |
| `read_range` | Read-only | Reads a bounded line range (`path`, `start`, `end`, capped at 400 lines per call) inside the approved project root. |
| `read_ranges` | Read-only | Reads several bounded line ranges (`ranges`, up to 8 paths). |
| `git_status` | Read-only | Returns local Git branch, HEAD SHA, and working-tree status. |
| `git_diff` | Read-only | Returns a compact paginated local Git diff patch (`staged`, `path`, `limit` 1–1000, `offset` 0–1000000) plus file/stat summary. |
| `verify_subsystem` | Read-only | Runs an allowlisted verification test suite for a subsystem (`name`). Arbitrary shell commands are never accepted. |
| `capability` | Read-only | Searches or loads skills, rules, and advanced tools on demand (`action`, `query` or `ids` / `file_paths`). |

---

Token budgets use local estimates, not the tokenizer of a specific model. They are not hard limits on provider-billed tokens or the full MCP response.

## Quick Start

### 1. Prerequisites

- **Node.js 24+** (`node --version`)
- **Git** (`git --version`)
- **ripgrep (`rg`)** recommended in `PATH` (`rg --version`); exact search has a local fallback.
- *Optional (recommended for full Context Engine & AST/LSP features):*
  - `repomix` and `ast-grep` installed globally via npm (`npm install -g repomix @ast-grep/cli`)
  - `serena` installed as a user-local `uv` tool for semantic LSP symbol lookup (if absent, `find_symbol` uses the index by default; Serena/LSP is selected with `precise: true`, and backend failures or unavailable index use labeled lexical `ripgrep` fallback).

### 2. Clone and Install

Clone the repository into `C:\work\devhost-mcp`, then run:

```powershell
git clone https://github.com/drahulskyiandrii-cpu/OMOI-devhost-mcp-public.git C:\work\devhost-mcp
cd C:\work\devhost-mcp
npm ci
```

On macOS/Linux:

```sh
git clone https://github.com/drahulskyiandrii-cpu/OMOI-devhost-mcp-public.git ~/devhost-mcp
cd ~/devhost-mcp
npm ci
OMOI_PROJECT_ROOT=/absolute/path/to/your/project node tools/omoi-dev-host/cli.mjs project_doctor
```

Only connect trusted repositories. Use an explicit absolute project root and a separate state directory per project. Verification tools run project-controlled checks; they are not an OS sandbox. The local stdio server is not a remote ChatGPT web connector.

### 3. Verify Local Health

Run the CLI doctor against your project (for example, `C:\work\myproject`):

```powershell
$env:OMOI_PROJECT_ROOT = "C:\work\myproject"
node tools/omoi-dev-host/cli.mjs project_doctor
```

---

To verify the standalone installation, run npm test and npm run smoke. See [benchmark methodology](docs/benchmarks.md) and [release verification](docs/verification.md) for measured results, reproducible tests, and client limitations.

## Connecting AI Coding Clients

Replace `C:/work/devhost-mcp` with the path where you cloned this repository, and `C:/work/myproject` with your target codebase root.

### Claude Code (`.mcp.json` or CLI)

Add via CLI:

```powershell
claude mcp add devhost-mcp -e OMOI_PROJECT_ROOT=C:\work\myproject -- node C:\work\devhost-mcp\tools\omoi-dev-host-mcp\server.mjs
```

Or place in `.mcp.json` at the root of `C:\work\myproject`:

```json
{
  "mcpServers": {
    "devhost-mcp": {
      "command": "node",
      "args": ["C:/work/devhost-mcp/tools/omoi-dev-host-mcp/server.mjs"],
      "env": {
        "OMOI_PROJECT_ROOT": "C:/work/myproject"
      }
    }
  }
}
```

See [docs/clients/claude-code.md](./docs/clients/claude-code.md).

### Codex CLI (`~/.codex/config.toml`)

```toml
[mcp_servers.devhost-mcp]
command = "node"
args = ["C:/work/devhost-mcp/tools/omoi-dev-host-mcp/server.mjs"]

[mcp_servers.devhost-mcp.env]
OMOI_PROJECT_ROOT = "C:/work/myproject"
```

See [docs/clients/codex.md](./docs/clients/codex.md).

### Gemini CLI (`~/.gemini/settings.json`)

```json
{
  "mcpServers": {
    "devhost-mcp": {
      "command": "node",
      "args": ["C:/work/devhost-mcp/tools/omoi-dev-host-mcp/server.mjs"],
      "env": {
        "OMOI_PROJECT_ROOT": "C:/work/myproject"
      }
    }
  }
}
```

See [docs/clients/gemini-cli.md](./docs/clients/gemini-cli.md).

### OpenCode (`opencode.json`)

```json
{
  "$schema": "https://opencode.ai/config.json",
  "mcp": {
    "devhost-mcp": {
      "type": "local",
      "command": ["node", "C:/work/devhost-mcp/tools/omoi-dev-host-mcp/server.mjs"],
      "environment": {
        "OMOI_PROJECT_ROOT": "C:/work/myproject"
      },
      "enabled": true
    }
  }
}
```

See [docs/clients/opencode.md](./docs/clients/opencode.md).

### Cursor (`.cursor/mcp.json`)

```json
{
  "mcpServers": {
    "devhost-mcp": {
      "command": "node",
      "args": ["C:/work/devhost-mcp/tools/omoi-dev-host-mcp/server.mjs"],
      "env": {
        "OMOI_PROJECT_ROOT": "C:/work/myproject"
      }
    }
  }
}
```

See [docs/clients/cursor.md](./docs/clients/cursor.md).

### GitHub Copilot (Copilot CLI `mcp-config.json` / VS Code `.vscode/mcp.json`)

Copilot CLI (`~/.copilot/mcp-config.json`, Windows `%USERPROFILE%\.copilot\mcp-config.json`):

```json
{
  "mcpServers": {
    "devhost-mcp": {
      "type": "local",
      "tools": ["*"],
      "command": "node",
      "args": ["C:/work/devhost-mcp/tools/omoi-dev-host-mcp/server.mjs"],
      "env": { "OMOI_PROJECT_ROOT": "C:/work/myproject" }
    }
  }
}
```

Copilot in VS Code (`.vscode/mcp.json` or user `mcp.json`):

```json
{
  "servers": {
    "devhost-mcp": {
      "type": "stdio",
      "command": "node",
      "args": ["C:/work/devhost-mcp/tools/omoi-dev-host-mcp/server.mjs"],
      "env": { "OMOI_PROJECT_ROOT": "C:/work/myproject" }
    }
  }
}
```

See [docs/clients/copilot.md](./docs/clients/copilot.md).

### Other supported clients

| Client | Setup guide | Configuration file |
| :--- | :--- | :--- |
| Windsurf | [Windsurf](./docs/clients/windsurf.md) | `%USERPROFILE%\.codeium\windsurf\mcp_config.json` |
| Cline | [Cline](./docs/clients/cline.md) | `%APPDATA%\Code\User\globalStorage\saoudrizwan.claude-dev\settings\cline_mcp_settings.json` |
| Roo Code | [Roo Code](./docs/clients/roo-code.md) | `%APPDATA%\Code\User\globalStorage\rooveterinaryinc.roo-cline\settings\mcp_settings.json` |
| Kilo Code | [Kilo Code](./docs/clients/kilo-code.md) | `%USERPROFILE%\.config\kilo\kilo.jsonc` |
| Continue | [Continue](./docs/clients/continue.md) | `%USERPROFILE%\.continue\config.yaml` |
| Zed | [Zed](./docs/clients/zed.md) | `%APPDATA%\Zed\settings.json` |
| Claude Desktop | [Claude Desktop](./docs/clients/claude-desktop.md) | `%APPDATA%\Claude\claude_desktop_config.json` |
| JetBrains | [JetBrains](./docs/clients/jetbrains.md) | `%USERPROFILE%\.junie\mcp\mcp.json or IDE settings` |
| Goose | [Goose](./docs/clients/goose.md) | `%APPDATA%\Block\goose\config\config.yaml` |
| Amp | [Amp](./docs/clients/amp.md) | `%APPDATA%\amp\settings.json` |
| Kiro | [Kiro](./docs/clients/kiro.md) | `%USERPROFILE%\.kiro\settings\mcp.json` |
| Qwen Code | [Qwen Code](./docs/clients/qwen-code.md) | `%USERPROFILE%\.qwen\settings.json` |
| Crush | [Crush](./docs/clients/crush.md) | `%USERPROFILE%\.config\crush\crush.json` |
| Warp | [Warp](./docs/clients/warp.md) | `%USERPROFILE%\.warp\.mcp.json` |
| Augment Code | [Augment Code](./docs/clients/augment.md) | `%USERPROFILE%\.augment\settings.json` |
| Trae | [Trae](./docs/clients/trae.md) | `<project>/.trae/mcp.json` |
| Visual Studio | [Visual Studio](./docs/clients/visual-studio.md) | `%USERPROFILE%\.mcp.json or <SOLUTIONDIR>\.mcp.json` |
| Antigravity IDE | [Antigravity IDE](./docs/clients/antigravity.md) | `%USERPROFILE%\.gemini\config\mcp_config.json` |

Aider was not tested as a native MCP client.

---

## How Dev Host Compares to Alternatives

Dev Host does not reinvent search engines from scratch—it orchestrates proven local tools (`ripgrep`, TypeScript compiler API, `repomix`, `ast-grep`, and optional `Serena` LSP) with estimated context budgets:

| Tool / Approach | Primary Strength | How `devhost-mcp` Differs |
| :--- | :--- | :--- |
| **Serena (LSP MCP)** | Deep language-server symbol definitions and references. | Dev Host wraps Serena in strictly read-only mode (`serena-call.mjs` 4-tool allowlist) and adds an automatic `ripgrep` lexical fallback plus incremental repo maps and token-budgeted context bundles. |
| **Aider Repo Map** | PageRank symbol graph fitted to a token budget inside Aider's chat loop. | Exposes token-budgeted `repo_map` and `impact_context` as standard MCP tools usable by *any* MCP client (Claude Code, Codex, Gemini CLI, OpenCode, Cursor, GitHub Copilot), backed by an incremental TS/JS symbol/import cache. |
| **Repomix** | Packs an entire repository or folder into a single LLM-friendly file. | Instead of packing the whole repo at once, `build_context_pack` and `context_bundle` pack a bounded file selection (up to 40 explicit paths for build_context_pack, up to 12 selected paths for context_bundle) within an estimated context budget. |
| **ast-grep** | Fast AST structural search and lint rules. | Exposes read-only `structural_search` over MCP with path-jail validation, bounded snippet output, and automatic Git `freshness` metadata. |
| **Sourcegraph / Zoekt** | Fleet-wide trigram indexing across hundreds of remote repositories. | Zero-server, local-first stdio process designed for a single developer machine and local dirty working trees, with incremental `mtime`/size cache validation. |

---

## Security Model Summary

- **Read-Only by Default:** 25 of 28 registered tools are annotated read-only. There is no arbitrary shell execution tool.
- **Canonical Path Jail:** Project file tools validate paths against the selected project target. `PROJECT_WRITE` adds canonical-path checks and rejects traversal, absolute paths, symlink escapes, and Windows alternate data streams.
- **Secrets & Sensitive Files Blocked:** `.env*`, `*.pem`, `*.key`, `*.pfx`, `*.p12`, `*.kdbx`, `id_rsa*`, `credentials*`, `secrets*`, `.npmrc`, `.netrc`, `.git`, and `node_modules` are blocked from `PROJECT_WRITE`.
- **Out-of-Band Write Approval:** `prepare_project_write` only creates a proposal diff. `apply_project_write` fails closed unless a human runs the local approval CLI outside of the agent session.
- **Privacy-Preserving Audit Log:** Local `audit.jsonl` records tool names, argument fingerprints and operational metadata instead of raw arguments and full file contents. Treat state as private; filtering is not comprehensive.

See [docs/security.md](./docs/security.md) and [SECURITY.md](./SECURITY.md) for full details.

---

## Profiles and Worktrees

The default tool profile is advanced and exposes all 28 registered tools. Set OMOI_DEV_HOST_PROFILE=default to expose these 10 tools: project_state, exact_search, read_ranges, read_range, capability, find_symbol, related_tests, git_diff, impact_context, and list_targets.

Profiles can define project targets and worktree behavior. OMOI_PROJECT_ROOT selects a project root; OMOI_PROJECT_BRANCH can select a branch checked out in a Git worktree. The router also accepts configured worktree targets. See [Configuration](./docs/configuration.md).

The profile schema accepts autoSync settings, but background Git auto-sync is not implemented. document_search and read_document_section are not registered MCP tools.

## FAQ

**Q: Does Dev Host send my code to any cloud service?**
The MCP stdio transport itself is local and opens no network ports. The client, optional tools and project-controlled verification scripts may have their own network behavior.

**Q: What happens if I don't have Serena installed?**
Index-backed navigation and ripgrep tools continue to work. `find_symbol` uses the index by default; `precise: true` requests Serena/LSP. An unavailable or failed selected backend is reported as `lexical-fallback`.

**Q: How does an agent know if the index is outdated after a `git checkout` or commit?**
Core project, Git, and context operations return freshness information. When an index is stale, the context engine can refresh changed tracked JavaScript and TypeScript files.

**Q: Can I use this with multiple Git worktrees today?**
Yes. The profile and router can select among configured project/worktree targets. `OMOI_PROJECT_ROOT` and `OMOI_PROJECT_BRANCH` select the startup target; supported tool calls can also select a target with `worktree`.

---

## License

MIT License — see [LICENSE](./LICENSE).
