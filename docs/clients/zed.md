# Connecting Dev Host MCP to Zed

[Deutsch](zed.de.md)

**Config:** Windows `%APPDATA%\Zed\settings.json`; macOS `~/Library/Application Support/Zed/settings.json`; Linux `~/.config/zed/settings.json`.

## Configuration

Add this entry under the root `context_servers` object in `settings.json`:

```json
{
  "context_servers": {
    "devhost-mcp": {
      "command": "node",
      "args": ["C:/work/devhost-mcp/tools/omoi-dev-host-mcp/server.mjs"],
      "env": { "OMOI_PROJECT_ROOT": "C:/work/myproject" }
    }
  }
}
```

Zed reloads settings when saved. Check **Settings → AI → MCP Servers** or the Agent Panel for an active status indicator.

On Windows, open the settings file with **Ctrl+Shift+P → zed: open settings file**.

Tool count limit: not documented.

Source: [Zed MCP documentation](https://zed.dev/docs/ai/model-context-protocol), checked 2026-11-12.
