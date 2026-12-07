# Connecting Dev Host MCP to Claude Desktop

[Deutsch](claude-desktop.de.md)

**Config:** Windows standard install `%APPDATA%\Claude\claude_desktop_config.json`; macOS `~/Library/Application Support/Claude/claude_desktop_config.json`.

## Configuration

Add this entry under the root `mcpServers` object:

```json
{
  "mcpServers": {
    "devhost-mcp": {
      "command": "node",
      "args": ["C:/work/devhost-mcp/tools/omoi-dev-host-mcp/server.mjs"],
      "env": { "OMOI_PROJECT_ROOT": "C:/work/myproject" }
    }
  }
}
```

Save the file, fully quit Claude Desktop from its tray menu, and reopen it. Use the tools icon in chat to confirm the server is connected.

On Windows MSIX installs, the config is under `%LOCALAPPDATA%\Packages\Claude_pzs8sxrjxfjjc\LocalCache\Roaming\Claude`; closing the window alone does not restart MCP.

Tool count limit: not documented.

Source: [MCP user quickstart](https://modelcontextprotocol.io/quickstart/user), checked 2026-11-12.
