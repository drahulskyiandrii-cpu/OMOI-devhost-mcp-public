# Connecting Dev Host MCP to Roo Code

[Deutsch](roo-code.de.md)

**Config:** Windows global `%APPDATA%\Code\User\globalStorage\rooveterinaryinc.roo-cline\settings\mcp_settings.json`; macOS `~/Library/Application Support/Code/User/globalStorage/rooveterinaryinc.roo-cline/settings/mcp_settings.json`; Linux `~/.config/Code/User/globalStorage/rooveterinaryinc.roo-cline/settings/mcp_settings.json`; project config `<project>/.roo/mcp.json` (takes precedence).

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
      "alwaysAllow": []
    }
  }
}
```

Open Roo Code's **MCP Servers** panel to edit global or project config and check status. Saving restarts the server; a restart control is also available.

On Windows, use forward slashes in JSON paths, or escape each backslash; command wrappers such as `.cmd` may need `cmd /c`.

Tool count limit: not documented.

Source: [Roo Code MCP guide](https://docs.roocode.com/features/mcp/using-mcp-in-roo), checked 2026-11-12.
