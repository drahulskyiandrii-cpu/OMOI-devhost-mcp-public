# Connecting Dev Host MCP to Kiro

[Deutsch](kiro.de.md)

**Config:** Windows `%USERPROFILE%\.kiro\settings\mcp.json`; macOS/Linux `~/.kiro/settings/mcp.json`; project config `<project>/.kiro/settings/mcp.json`.

## Configuration

Add this entry under the root `mcpServers` object:

```json
{
  "mcpServers": {
    "devhost-mcp": {
      "command": "node",
      "args": ["C:/work/devhost-mcp/tools/omoi-dev-host-mcp/server.mjs"],
      "env": { "OMOI_PROJECT_ROOT": "C:/work/myproject" },
      "disabled": false,
      "autoApprove": []
    }
  }
}
```

Use **Ctrl+Shift+P → Kiro: Open user MCP config (JSON)** or the workspace config command. Saving reconnects the server; check **View → Output → Kiro - MCP Logs** and the MCP Servers panel.

On Windows, environment references such as `${VAR}` prompt for approval and are added to the approved environment variable list.

Tool count limit: not documented.

Source: [Kiro MCP configuration](https://kiro.dev/docs/mcp/configuration/), checked 2026-11-12.
