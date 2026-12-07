# Connecting Dev Host MCP to OpenCode

[Deutsch](opencode.de.md)

**OpenCode** configures local MCP servers inside `opencode.json` at the root of your project (or in your global OpenCode config directory) using `"type": "local"`.

---

## Configuration (`opencode.json`)

Create or update `opencode.json` in `C:\work\myproject\opencode.json`:

```json
{
  "$schema": "https://opencode.ai/config.json",
  "mcp": {
    "devhost-mcp": {
      "type": "local",
      "command": [
        "node",
        "C:/work/devhost-mcp/tools/omoi-dev-host-mcp/server.mjs"
      ],
      "environment": {
        "OMOI_PROJECT_ROOT": "C:/work/myproject"
      },
      "enabled": true
    }
  }
}
```

### Optional Branch & Cache Isolation

```json
{
  "$schema": "https://opencode.ai/config.json",
  "mcp": {
    "devhost-mcp": {
      "type": "local",
      "command": [
        "node",
        "C:/work/devhost-mcp/tools/omoi-dev-host-mcp/server.mjs"
      ],
      "environment": {
        "OMOI_PROJECT_ROOT": "C:/work/myproject",
        "OMOI_PROJECT_BRANCH": "main",
        "OMOI_DEV_HOST_STATE_DIR": "C:/work/myproject/.devhost-state"
      },
      "enabled": true
    }
  }
}
```

---

## Verifying inside OpenCode

1. Launch `opencode` in `C:\work\myproject`.
2. Ask OpenCode:
   > *"Call `project_state` and `exact_search` via `devhost-mcp` to verify the MCP connection."*
