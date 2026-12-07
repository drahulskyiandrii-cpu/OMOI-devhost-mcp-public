# Connecting Dev Host MCP to Goose

[Deutsch](goose.de.md)

**Config:** Windows `%APPDATA%\Block\goose\config\config.yaml`; macOS/Linux `~/.config/goose/config.yaml`.

## Configuration

Add this server under the root `extensions` key. Goose uses `cmd` for the executable and `envs` for environment variables:

```yaml
extensions:
  devhost-mcp:
    name: devhost-mcp
    type: stdio
    enabled: true
    cmd: node
    args:
      - C:/work/devhost-mcp/tools/omoi-dev-host-mcp/server.mjs
    envs:
      OMOI_PROJECT_ROOT: C:/work/myproject
    timeout: 300
```

Restart the Goose terminal or desktop session, or use `goose configure` → **Add Extension** → **Command-line Extension** to inspect the extension.

On Windows, the config is stored under the `%APPDATA%\Block\goose\config\` directory.

Tool count limit: not documented.

Source: [Goose extensions guide](https://block.github.io/goose/docs/getting-started/using-extensions), checked 2026-11-12.
