# Connecting Dev Host MCP to Amp

[Deutsch](amp.de.md)

**Config:** Windows `%APPDATA%\amp\settings.json` or `%USERPROFILE%\.config\amp\settings.json`; macOS/Linux `~/.config/amp/settings.json`. Project config is `.amp/settings.json`.

## Configuration

Add this entry under the root `amp.mcpServers` object:

```json
{
  "amp.mcpServers": {
    "devhost-mcp": {
      "command": "node",
      "args": ["C:/work/devhost-mcp/tools/omoi-dev-host-mcp/server.mjs"],
      "env": { "OMOI_PROJECT_ROOT": "C:/work/myproject" }
    }
  }
}
```

Run `amp mcp list` to check the server, or restart the Amp session or VS Code extension.

On Windows, if the process needs your shell environment, set `amp.commands.loadUserEnvironment` to `true` in `settings.json`.

Tool count limit: not documented.

Source: [Amp MCP manual](https://ampcode.com/manual#mcp), checked 2026-11-12.
