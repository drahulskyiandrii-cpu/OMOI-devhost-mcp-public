# Connecting Dev Host MCP to OpenAI Codex CLI

[Deutsch](codex.de.md)

**Codex CLI** configures MCP servers in `~/.codex/config.toml` (on Windows: `%USERPROFILE%\.codex\config.toml`).

---

## Configuration (`~/.codex/config.toml`)

Add the `[mcp_servers.devhost-mcp]` section to your `config.toml`:

```toml
[mcp_servers.devhost-mcp]
command = "node"
args = ["C:/work/devhost-mcp/tools/omoi-dev-host-mcp/server.mjs"]

[mcp_servers.devhost-mcp.env]
OMOI_PROJECT_ROOT = "C:/work/myproject"
```

### Optional Environment Variables

You can also customize the state directory (for isolated index caches) or point to a specific checked-out branch worktree:

```toml
[mcp_servers.devhost-mcp.env]
OMOI_PROJECT_ROOT = "C:/work/myproject"
OMOI_PROJECT_BRANCH = "main"
OMOI_DEV_HOST_STATE_DIR = "C:/work/myproject/.devhost-state"
```

---

## Verifying inside Codex CLI

1. Start `codex` in `C:\work\myproject`.
2. Ask Codex:
   > *"Call `project_state` on `devhost-mcp` and report the current `headSha` and `freshness`."*
