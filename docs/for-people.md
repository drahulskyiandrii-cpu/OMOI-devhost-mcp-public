# Guide for People (Step-by-Step)

[Deutsch](for-people.de.md)

This guide explains what **Dev Host MCP** is, how to install it, how to verify it works, and how to fix common setup issues.

---

## 1. What Is Dev Host MCP?

When you use an AI coding assistant (**Claude Code**, **Codex**, **Gemini CLI**, **OpenCode**, **Cursor**, or **GitHub Copilot**), the assistant needs to read your code to answer questions or fix bugs.

Without **Dev Host MCP**:
- The assistant runs broad searches and reads entire files from top to bottom.
- Your context window fills up quickly, responses get slower, and you spend more tokens.

With **Dev Host MCP**:
- A small local helper runs on your computer and indexes the symbols (functions, classes, imports) in your project.
- The AI assistant asks Dev Host for a compact **repo map** (`repo_map`), searches for exact matches (`exact_search`), or reads only a bounded line range (up to 400 lines per call) (`read_range`).
- By default, it is **read-only**—the assistant cannot accidentally overwrite files or run random terminal commands through it.

---

## 2. Step-by-Step Installation

### Step 1: Check Required Tools

Open **PowerShell** (Windows) or your terminal (macOS/Linux) and check that you have **Node.js 24+**, **Git**, and preferably **ripgrep (`rg`)**:

```powershell
node --version
git --version
rg --version
```

- **Node.js:** Must be `v24.x` or newer. Download from [nodejs.org](https://nodejs.org/).
- **Git:** Download from [git-scm.com](https://git-scm.com/).
- **ripgrep (`rg`):**
  - Windows (winget): `winget install BurntSushi.ripgrep.MSVC`
  - macOS (Homebrew): `brew install ripgrep`
  - Linux (apt): `sudo apt install ripgrep`

*(Optional)* Install `repomix` and `ast-grep` globally if you want compressed context bundles (`context_bundle`, `build_context_pack`) and structural AST search (`structural_search`):

```powershell
npm install -g repomix @ast-grep/cli
```

### Step 2: Download and Install `devhost-mcp`

Clone the repository into `C:\work\devhost-mcp`, then install its dependencies:

```powershell
git clone https://github.com/drahulskyiandrii-cpu/OMOI-devhost-mcp-public.git C:\work\devhost-mcp
cd C:\work\devhost-mcp
npm ci
```

### Step 3: Connect Your AI Client

Pick the guide for your AI tool and copy the configuration block:

- [Claude Code](./clients/claude-code.md)
- [Codex CLI](./clients/codex.md)
- [Gemini CLI](./clients/gemini-cli.md)
- [OpenCode](./clients/opencode.md)
- [Cursor](./clients/cursor.md)
- [GitHub Copilot](./clients/copilot.md)

Make sure to set `OMOI_PROJECT_ROOT` in the configuration to your project folder (for example, `C:/work/myproject`).

---

## 3. How to Verify It Works

### Check 1: Run `project_doctor` in Terminal

Before opening your AI client, verify that Dev Host can see your project and local tools:

```powershell
$env:OMOI_PROJECT_ROOT = "C:\work\myproject"
node C:\work\devhost-mcp\tools\omoi-dev-host\cli.mjs project_doctor
```

You should see JSON output similar to:

```json
{
  "state": {
    "root": "C:\\work\\myproject",
    "branch": "main"
  },
  "tools": {
    "node": "v24.x.x",
    "git": "git version 2.x.x",
    "rg": "ripgrep 14.x.x"
  }
}
```

### Check 2: Ask Your AI Assistant

Open your AI coding client in `C:\work\myproject` and ask:

> *"Call `project_state` and `context_index_status` from devhost-mcp and tell me which branch and commit are indexed."*

If the assistant reports your current Git branch, `headSha`, and `stale: false`, Dev Host MCP is working properly.

---

## 4. How Safe File Writes Work (`PROJECT_WRITE`)

Read operations are read-only by default; file changes use the separate approval-gated PROJECT_WRITE flow. If an agent uses `prepare_project_write` to propose a file change:

1. **Nothing on disk is modified yet.** Dev Host saves a temporary proposal with a 32-character ID (expires in 30 minutes).
2. You inspect and approve or reject the proposal in your own terminal:
   - Check pending proposals via `project_write_status`.
   - Approve locally by typing `APPROVE <first-8-chars-of-id>` in the approval CLI.
3. Only after your manual approval can `apply_project_write` write the file—and only if the file has not changed in the meantime.
4. If needed, `rollback_project_write` restores the exact original file bytes.

---

## 5. Common Errors and Fixes

| Symptom / Error Message | Cause | How to Fix |
| :--- | :--- | :--- |
| `'rg' is not recognized` or `exitCode: 127` in `exact_search` | `ripgrep` is not installed or not in your system `PATH`. | Install ripgrep (`winget install BurntSushi.ripgrep.MSVC`) and restart your terminal/editor so `PATH` refreshes. |
| `No worktree is checked out for branch: <name>` | `OMOI_PROJECT_BRANCH` is set to a branch name that does not have an active `git worktree`. | Either remove `OMOI_PROJECT_BRANCH` (to use `OMOI_PROJECT_ROOT` directly) or create/check out the worktree with `git worktree add`. |
| `Unable to resolve global npm root` when calling `build_context_pack` or `context_bundle` | `repomix` is not installed globally, or `npm root -g` failed. | Run `npm install -g repomix @ast-grep/cli`, or set `OMOI_GLOBAL_NPM_ROOT` to your global `node_modules` directory. |
| `find_symbol` returns `"backend": "lexical-fallback"` | Optional `serena` LSP tool is not installed at `~/.local/bin/serena`. | This is safe—Dev Host automatically fell back to `ripgrep`. If you want full LSP semantic lookup, install Serena via `uv tool install serena` or set `OMOI_SERENA_EXE`. |
| `Path escapes approved project root` or `Absolute paths are not accepted` | The agent passed an absolute path (`C:\work\myproject\src\index.ts`) or `..` instead of a project-relative path (`src/index.ts`). | Pass relative paths inside the project root (e.g., `src/index.ts`). |
| Incorrect project root or stale index | The selected target differs from the intended repository. | Check OMOI_PROJECT_ROOT, worktree and freshness; a Git repository does not need package.json. |

For other supported clients, see the [client guides](./clients/).
