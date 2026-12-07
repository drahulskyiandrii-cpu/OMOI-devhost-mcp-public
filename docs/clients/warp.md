# Connecting Dev Host MCP to Warp

[Deutsch](warp.de.md)

**Config:** Windows `%USERPROFILE%\.warp\.mcp.json`; macOS/Linux `~/.warp/.mcp.json`. A project may use `.warp/.mcp.json`, or configure the server in Warp Drive.

## Configuration

Add this entry under the root `mcpServers` object:

```json
{
  "mcpServers": {
    "devhost-mcp": {
      "command": "node",
      "args": ["C:/work/devhost-mcp/tools/omoi-dev-host-mcp/server.mjs"],
      "env": { "OMOI_PROJECT_ROOT": "C:/work/myproject" },
      "working_directory": "C:/work/myproject"
    }
  }
}
```

Open **Open MCP Servers** from the command palette or **Settings → Agents → MCP servers**. Check status, tools, and logs; use **Restart** if needed.

On Windows, set an absolute `working_directory` when the server depends on its working folder.

Tool count limit: not documented.

Source: [Warp MCP documentation](https://docs.warp.dev/knowledge-and-collaboration/mcp), checked 2026-11-12.
