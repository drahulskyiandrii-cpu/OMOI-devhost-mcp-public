# Connecting Dev Host MCP to Visual Studio

[Deutsch](visual-studio.de.md)

**Config:** Windows global `%USERPROFILE%\.mcp.json`; solution user config `<SOLUTIONDIR>\.vs\mcp.json`; shared solution config `<SOLUTIONDIR>\.mcp.json`.

## Configuration

Add this entry under the root `servers` object (Visual Studio also accepts `mcpServers`):

```json
{
  "servers": {
    "devhost-mcp": {
      "type": "stdio",
      "command": "node",
      "args": ["C:/work/devhost-mcp/tools/omoi-dev-host-mcp/server.mjs"],
      "env": { "OMOI_PROJECT_ROOT": "C:/work/myproject" }
    }
  }
}
```

In Visual Studio 17.14+, open **GitHub Copilot Chat** in Agent Mode and use **Tools** to see available tools. The `.mcp.json` editor also provides CodeLens start and restart controls.

Visual Studio accepts forward slash or escaped backslash paths. Copilot Business/Enterprise may require the MCP servers policy to be enabled.

Visual Studio allows at most 128 tools per model request. Set `OMOI_DEV_HOST_PROFILE=default` for 10 tools, or `advanced` for all tools.

Source: [Visual Studio MCP servers](https://learn.microsoft.com/en-us/visualstudio/ide/mcp-servers), checked 2026-11-12.
