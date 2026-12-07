# Connecting Dev Host MCP to Antigravity IDE

[Deutsch](antigravity.de.md)

**Config:** Windows `%USERPROFILE%\.gemini\config\mcp_config.json`; macOS/Linux `~/.gemini/config/mcp_config.json`. Plugins can also provide `mcp_config.json` in their plugin directory.

## Configuration

Add this entry under the root `mcpServers` object. A `command` identifies the local stdio server; `type` is inferred:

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

Open **Additional Options (…) → MCP Servers** to check active servers and discovered tools. Reload the servers after changing the config.

On Windows, direct `node` execution supports forward slash paths; `.cmd` or `.bat` files need their extension or a direct Node invocation.

Tool count limit: not documented.

Source: [Antigravity MCP documentation](https://antigravity.google/docs/mcp), checked 2026-11-12.
