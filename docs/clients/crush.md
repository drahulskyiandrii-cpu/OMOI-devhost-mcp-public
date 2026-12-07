# Connecting Dev Host MCP to Crush

[Deutsch](crush.de.md)

**Config:** Windows `%USERPROFILE%\.config\crush\crush.json` or `%LOCALAPPDATA%\crush\crush.json`; macOS/Linux `~/.config/crush/crush.json`. Project config may be `.crush.json` or `crush.json`.

## Configuration

Add this entry under the root `mcp` key; set `type` to `stdio`:

```json
{
  "mcp": {
    "devhost-mcp": {
      "type": "stdio",
      "command": "node",
      "args": ["C:/work/devhost-mcp/tools/omoi-dev-host-mcp/server.mjs"],
      "env": { "OMOI_PROJECT_ROOT": "C:/work/myproject" }
    }
  }
}
```

Restart Crush in the terminal. The TUI shows MCP server status when the session starts.

On Windows, forward slash paths such as `C:/work/...` are supported in the JSON config.

Tool count limit: not documented.

Source: [Crush repository](https://github.com/charmbracelet/crush), checked 2026-11-12.
