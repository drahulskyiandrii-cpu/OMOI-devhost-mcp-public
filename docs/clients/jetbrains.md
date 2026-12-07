# Connecting Dev Host MCP to JetBrains

[Deutsch](jetbrains.de.md)

**Config:** Junie uses `%USERPROFILE%\.junie\mcp\mcp.json` on Windows or `~/.junie/mcp/mcp.json` on macOS/Linux; project config is `<project>/.junie/mcp/mcp.json`. AI Assistant can import the same JSON in IDE settings.

## Configuration

Add this entry under the root `mcpServers` object:

```json
{
  "mcpServers": {
    "devhost-mcp": {
      "type": "stdio",
      "command": "node",
      "args": ["C:/work/devhost-mcp/tools/omoi-dev-host-mcp/server.mjs"],
      "env": { "OMOI_PROJECT_ROOT": "C:/work/myproject" }
    }
  }
}
```

In the IDE, open **Settings | Tools | AI Assistant | Model Context Protocol (MCP)**, apply the config, and check the server status. For Junie, enable **Pass custom MCP servers** under **Settings | Tools | AI Assistant | Agents**.

On Windows, if the IDE cannot find Node installed through a version manager, set `command` to the full path to `node.exe`.

Tool count limit: not documented.

Source: [JetBrains AI Assistant MCP](https://www.jetbrains.com/help/ai-assistant/mcp.html), checked 2026-11-12.
