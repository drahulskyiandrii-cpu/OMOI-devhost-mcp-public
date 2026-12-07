# Connecting Dev Host MCP to Kilo Code

[Deutsch](kilo-code.de.md)

**Config:** The current CLI and extension format uses `%USERPROFILE%\.config\kilo\kilo.jsonc` on Windows (global) or `kilo.jsonc` / `.kilo/kilo.jsonc` in a project. The classic VS Code extension also supports its `mcp_settings.json` or `.kilocode/mcp.json` format.

## Configuration

For `kilo.jsonc`, add this entry under the root `mcp` object. Here `command` is an array and the environment key is `environment`:

```json
{
  "mcp": {
    "devhost-mcp": {
      "type": "local",
      "command": ["node", "C:/work/devhost-mcp/tools/omoi-dev-host-mcp/server.mjs"],
      "environment": { "OMOI_PROJECT_ROOT": "C:/work/myproject" },
      "enabled": true
    }
  }
}
```

Open **Settings → Agent Behaviour → MCP Servers** and check the connection and tool list; the panel provides a restart control.

On Windows, the current global path is `%USERPROFILE%\.config\kilo\kilo.jsonc`; wrappers such as `npx` may require `cmd /c`.

Tool count limit: not documented.

Source: [Kilo MCP configuration](https://kilo.ai/docs/automate/mcp/using-in-kilo), checked 2026-11-12.
