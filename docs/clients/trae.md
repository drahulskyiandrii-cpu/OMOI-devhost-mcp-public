# Connecting Dev Host MCP to Trae

[Deutsch](trae.de.md)

**Config:** Project config `<project>/.trae/mcp.json` on Windows and other systems. Global config is edited in **Settings → MCP → Add → Configure Manually**.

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

In **Settings → MCP**, enable **Enable Project MCP** for project config and check status and tools. Use **Retry / Restart** after editing; ensure the server is attached to the active agent.

On Windows, direct `node` execution works; package wrappers such as `npx` may need `cmd.exe /c`.

Tool count limit: not documented.

Source: [Trae MCP documentation](https://docs.trae.ai/ide/model-context-protocol), checked 2026-11-12.
