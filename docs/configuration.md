# Configuration Reference (`docs/configuration.md`)

[Deutsch](configuration.de.md)

This document describes supported environment variables in the current release (`v0.5.0`), how project/branch/worktree resolution works today, and the implemented version 1 profile format (`.devhost.json` / `profile.json`).

---

## 1. Current Configuration via Environment Variables (Implemented in v0.5.0)

In `v0.5.0`, Dev Host MCP is configured through environment variables passed in your MCP client config (`.mcp.json`, `config.toml`, `settings.json`, `opencode.json`).

### Core Project & State Variables

| Variable | Default | Status | Description |
| :--- | :--- | :--- | :--- |
| `OMOI_PROJECT_ROOT` | Process working directory | **Implemented** | Project root (e.g., `C:\work\myproject`). File operations are confined to the selected project target. |
| `OMOI_PROJECT_BRANCH` | `""` (empty) | **Implemented** | Optional local Git branch name (e.g., `main` or `feature/search`). When set, `project-target.mjs` runs `git worktree list --porcelain` in `OMOI_PROJECT_ROOT` and selects the worktree where that branch is checked out. Fails closed at startup if the branch is not checked out in any worktree. |
| `OMOI_DEV_HOST_STATE_DIR` | `%LOCALAPPDATA%\devhost-mcp`; macOS `~/Library/Application Support/devhost-mcp`; Linux `$XDG_STATE_HOME/devhost-mcp` or `~/.local/state/devhost-mcp` | **Implemented** | Directory where Dev Host stores its context index, audit records, and write proposals. |
| `OMOI_DEV_HOST_DISABLE_AUDIT` | unset | **Implemented** | Set to `'1'` to disable appending tool call fingerprints to `audit.jsonl` (useful in automated tests). |
| `OMOI_DEV_HOST_PROFILE` | `advanced` | **Implemented** | Choose `default` (10 tools) or `advanced` (all 28 registered tools). |
| `OMOI_DEVHOST_PROFILE` | unset | **Implemented** | Optional path to a profile JSON file. |
| `OMOI_DEV_HOST_CAPABILITY_ROOTS` | unset | **Implemented** | Extra capability roots separated by semicolons. |
| `OMOI_DEVHOST_FOLLOW_CWD` | unset | **Implemented** | Set to `1` to enable follow-CWD behavior. |
| `OMOI_DEVHOST_AUTOSYNC` | unset | **Recognized flag** | Set to `0` to clear the profile autoSync enabled flag; no background sync runs in this release. |

Use an explicit absolute, user-owned state directory for isolated projects or to retain an existing state location. The public server no longer defaults to a shared system temporary directory.

### Optional Tooling & Timeout Variables

| Variable | Default | Status | Description |
| :--- | :--- | :--- | :--- |
| `OMOI_GLOBAL_NPM_ROOT` | Output of `npm root -g` | **Implemented** | Overrides the global `node_modules` path used by `context-engine.mjs` to locate globally installed tools (`repomix`). |
| `OMOI_SERENA_EXE` | `~/.local/bin/serena` (`.exe` on Windows) | **Implemented** | Path to the optional `serena` executable used for semantic LSP symbol lookup (`find_symbol`, `find_references`, `symbol_overview`, `file_diagnostics`). |
| `OMOI_SERENA_TIMEOUT_MS` | `120000` (clamped `5000..120000`) | **Implemented** | Warm timeout (in milliseconds) for a Serena/LSP invocation. |
| `OMOI_SERENA_COLD_TIMEOUT_MS` | `OMOI_SERENA_TIMEOUT_MS` (up to `120000`) | **Implemented** | Cold-start timeout (in milliseconds) for the first Serena/LSP invocation in a process. |

---

## 2. How Project, Branch, and Worktree Resolution Works Today (`v0.5.0`)

Implemented in `tools/omoi-dev-host/project-target.mjs`:

1. **Direct Worktree Path (`OMOI_PROJECT_ROOT` only):**
   - Point `OMOI_PROJECT_ROOT` directly to `C:\work\myproject` (or a specific worktree folder like `C:\work\myproject-worktrees\feature-a`).
   - Dev Host binds to that directory for the lifetime of the stdio process.
2. **Branch-Based Worktree Discovery (`OMOI_PROJECT_ROOT` + `OMOI_PROJECT_BRANCH`):**
   - Point `OMOI_PROJECT_ROOT` to the main repository (`C:\work\myproject`) and set `OMOI_PROJECT_BRANCH` to `feature/login`.
   - At startup, `resolveProjectRoot()` validates that the branch name matches `^[A-Za-z0-9][A-Za-z0-9._/-]{0,199}$` (no `..`), runs `git worktree list --porcelain`, and switches `PROJECT_ROOT` to the matching worktree path.
   - If you run multiple instances pointing at different worktrees today, set a distinct `OMOI_DEV_HOST_STATE_DIR` for each instance so they do not overwrite the same `context-index-v1.json`.

---

## 3. Profile Configuration (Implemented)

> Version 1 JSON profiles and project/worktree routing are implemented. The autoSync object is accepted as configuration, but there is no background auto-sync implementation.

### Profile Variables

| Variable | Status | Behavior |
| :--- | :--- | :--- |
| `OMOI_DEVHOST_PROFILE` | **Implemented** | Optional profile JSON path. Search order: this path, `<stateDir>/profile.json`, `.devhost.json` in the current working directory, then `.devhost.json` in the fallback project root. |
| `OMOI_DEVHOST_AUTOSYNC` | **Recognized flag** | Set to `0` to clear `autoSync.enabled`. No background Git sync runs in this release. |

### Version 1 Profile Schema

The profile file configures project targets and index limits. It accepts docRoots and autoSync fields, but docRoots are not indexed and background synchronization is not implemented:

```json
{
  "version": 1,
  "projects": [
    {
      "id": "myproject",
      "root": "C:/work/myproject",
      "mainBranch": "main",
      "worktrees": "auto",
      "maxWorkers": 3,
      "include": ["**/*"],
      "exclude": ["**/node_modules/**", "**/.env*", "**/*.pem"]
    }
  ],
  "defaultProject": "myproject",
  "limits": {
    "maxFiles": 10000,
    "maxFileBytes": 2097152,
    "maxResults": 200
  }
}
```

### Target and Worktree Resolution

The implemented router resolves configured targets and Git worktrees. It can select using:
1. The optional `worktree` argument on supported tool calls, resolved against configured project/worktree targets.
2. The configured profile default project and the `OMOI_PROJECT_ROOT` / `OMOI_PROJECT_BRANCH` overrides.
3. The server process working directory when no project root is configured.
