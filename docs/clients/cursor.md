# Connecting Dev Host MCP to Cursor

[Deutsch](cursor.de.md)

**Cursor** supports project-scoped MCP configurations in `.cursor/mcp.json` or global configurations in `~/.cursor/mcp.json`.

---

## Configuration (`.cursor/mcp.json`)

Create `.cursor/mcp.json` inside `C:\work\myproject`:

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

---

## Verifying inside Cursor

1. Open **Cursor Settings → MCP** and verify that `devhost-mcp` shows a green indicator with tools enabled by the selected profile (10 in default, 28 in advanced).
2. In Cursor Agent mode, ask:
   > *"Use `project_state` and `repo_map` from `devhost-mcp` to inspect this project."*
