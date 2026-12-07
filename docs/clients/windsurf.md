# Connecting Dev Host MCP to Windsurf

[Deutsch](windsurf.de.md)

**Config:** Windows `%USERPROFILE%\.codeium\windsurf\mcp_config.json`; macOS/Linux `~/.codeium/windsurf/mcp_config.json`.

## Configuration

Add this entry under the root `mcpServers` object in `mcp_config.json`:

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

In Cascade, open the MCP panel and select **Refresh**, or restart Windsurf. A green indicator means the server started.

On Windows, `node` can run the `.mjs` file directly; use `cmd /c` only for command wrappers such as `.cmd` or `.bat` files.

Windsurf supports at most 100 active tools across MCP servers. To use fewer Dev Host tools, set `OMOI_DEV_HOST_PROFILE=default` for 10 tools; `advanced` enables all tools.

Source: [Windsurf MCP documentation](https://docs.windsurf.com/windsurf/cascade/mcp), checked 2026-11-12.
