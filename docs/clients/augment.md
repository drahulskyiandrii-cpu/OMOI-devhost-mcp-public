# Connecting Dev Host MCP to Augment Code

[Deutsch](augment.de.md)

**Config:** Windows `%USERPROFILE%\.augment\settings.json`; macOS/Linux `~/.augment/settings.json`; project config `<project>/.augment/settings.json`. In the IDE, use Augment **Settings → MCP → Import from JSON**.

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

In Augment's MCP settings, check the connection indicator and tool list; the panel also provides a restart action. The CLI can list servers with `auggie mcp list`.

On Windows, direct `node` execution with the absolute `.mjs` path does not need a `cmd /c` wrapper.

Tool count limit: not documented.

Source: [Augment MCP setup](https://docs.augmentcode.com/setup-augment/mcp), checked 2026-11-12.
