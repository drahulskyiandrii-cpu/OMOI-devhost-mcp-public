# Connecting Dev Host MCP to Gemini CLI

[Deutsch](gemini-cli.de.md)

**Gemini CLI** loads MCP server configurations from `~/.gemini/settings.json` (or workspace `.gemini/settings.json`).

---

## Configuration (`settings.json`)

Add `devhost-mcp` under `mcpServers`:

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

### Optional Environment Variables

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
        "OMOI_PROJECT_BRANCH": "main",
        "OMOI_DEV_HOST_STATE_DIR": "C:/work/myproject/.devhost-state"
      }
    }
  }
}
```

---

## Verifying inside Gemini CLI

1. Run `gemini` in your terminal.
2. Check loaded MCP servers with `/mcp`.
3. Ask Gemini:
   > *"Call `project_state` and `context_index_status` to check the repository index."*
