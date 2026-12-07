# Connecting Dev Host MCP to Cline

[Deutsch](cline.de.md)

**Config:** Windows VS Code `%APPDATA%\Code\User\globalStorage\saoudrizwan.claude-dev\settings\cline_mcp_settings.json`; macOS `~/Library/Application Support/Code/User/globalStorage/saoudrizwan.claude-dev/settings/cline_mcp_settings.json`; Linux `~/.config/Code/User/globalStorage/saoudrizwan.claude-dev/settings/cline_mcp_settings.json`. Cline CLI uses `~/.cline/data/settings/cline_mcp_settings.json`.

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

Open Cline's **MCP Servers** panel to see status and tools. Saving the config restarts the server; **Restart Server** is also available.

On Windows, direct `node` execution works with the `.mjs` path; wrappers such as `npx` may need `cmd /c`.

Tool count limit: not documented.

Source: [Cline MCP server configuration](https://docs.cline.bot/mcp/configuring-mcp-servers), checked 2026-11-12.
