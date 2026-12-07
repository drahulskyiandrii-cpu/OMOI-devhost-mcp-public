# Connecting Dev Host MCP to Continue

[Deutsch](continue.de.md)

**Config:** Windows global `%USERPROFILE%\.continue\config.yaml`; macOS/Linux `~/.continue/config.yaml`. Project configs can go in `.continue/mcpServers/<name>.yaml` or `.json`.

## Configuration

For the global YAML config, add a server to the root `mcpServers` list:

```yaml
name: Dev Host Config
version: 0.0.1
schema: v1
mcpServers:
  - name: devhost-mcp
    command: node
    args:
      - C:/work/devhost-mcp/tools/omoi-dev-host-mcp/server.mjs
    env:
      OMOI_PROJECT_ROOT: C:/work/myproject
```

Switch Continue to **Agent Mode**, then run **Continue: Reload** from the command palette or use the reload control in the Continue panel.

On Windows, forward slashes in YAML paths avoid escape issues.

Tool count limit: not documented.

Source: [Continue MCP configuration](https://docs.continue.dev/customize/deep-dives/mcp), checked 2026-11-12.
