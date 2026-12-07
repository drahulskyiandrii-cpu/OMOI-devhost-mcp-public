# Connecting Dev Host MCP to Qwen Code

[Deutsch](qwen-code.de.md)

**Config:** Windows `%USERPROFILE%\.qwen\settings.json`; macOS/Linux `~/.qwen/settings.json`; project config `<project>/.qwen/settings.json`.

## Configuration

Add this entry under the root `mcpServers` object. Keep client confirmations enabled rather than trusting every tool automatically:

```json
{
  "mcpServers": {
    "devhost-mcp": {
      "command": "node",
      "args": ["C:/work/devhost-mcp/tools/omoi-dev-host-mcp/server.mjs"],
      "env": { "OMOI_PROJECT_ROOT": "C:/work/myproject" },
      "trust": false
    }
  }
}
```

Restart `qwen`, then run `/mcp` in the interactive CLI to check the server and discovered tools.

On Windows, forward slash paths work; command scripts such as `.cmd` can be run through `cmd /c`.

Tool count limit: not documented.

Source: [Qwen Code repository](https://github.com/QwenLM/qwen-code), checked 2026-11-12.
