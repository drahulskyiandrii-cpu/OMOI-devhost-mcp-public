# Connecting Dev Host MCP to Claude Code

[Deutsch](claude-code.de.md)

**Claude Code** supports local `stdio` MCP servers via project-scoped `.mcp.json` files or the `claude mcp add` CLI command.

---

## Option 1: Project `.mcp.json` (Recommended for Teams / Worktrees)

Create or update `.mcp.json` in the root of your project (`C:\work\myproject\.mcp.json`):

```json
{
  "mcpServers": {
    "devhost-mcp": {
      "command": "node",
      "args": [
        "C:/work/devhost-mcp/tools/omoi-dev-host-mcp/server.mjs"
      ],
      "env": {
        "OMOI_PROJECT_ROOT": "C:/work/myproject"
      }
    }
  }
}
```

### Selecting a Specific Checked-Out Branch Worktree

If your repository uses `git worktree` and you want this server instance to resolve a specific checked-out local branch by name:

```json
{
  "mcpServers": {
    "devhost-mcp": {
      "command": "node",
      "args": [
        "C:/work/devhost-mcp/tools/omoi-dev-host-mcp/server.mjs"
      ],
      "env": {
        "OMOI_PROJECT_ROOT": "C:/work/myproject",
        "OMOI_PROJECT_BRANCH": "feature/my-branch"
      }
    }
  }
}
```

---

## Option 2: `claude mcp add` CLI Command

Run this command inside `C:\work\myproject`:

```powershell
claude mcp add devhost-mcp -e OMOI_PROJECT_ROOT=C:\work\myproject -- node C:\work\devhost-mcp\tools\omoi-dev-host-mcp\server.mjs
```

To add it at user scope (`--scope user`):

```powershell
claude mcp add --scope user devhost-mcp -e OMOI_PROJECT_ROOT=C:\work\myproject -- node C:\work\devhost-mcp\tools\omoi-dev-host-mcp\server.mjs
```

---

## Verifying inside Claude Code

1. Launch `claude` inside `C:\work\myproject`.
2. Run `/mcp` to confirm `devhost-mcp` is connected (`ready`).
3. Ask Claude:
   > *"Use `project_state` and `repo_map` from `devhost-mcp` to summarize the entry points of this project."*
