# Connecting Dev Host MCP to GitHub Copilot

[Deutsch](copilot.de.md)

**GitHub Copilot** supports MCP servers in both **Copilot CLI** and **VS Code** (GitHub Copilot Chat extension).

> [!NOTE]
> Note the configuration root keys: in VS Code, the root key is `servers` (not `mcpServers`), while in Copilot CLI it is `mcpServers`. After editing the configuration, restart the client.

---

## 1. Copilot CLI (`mcp-config.json`)

Configure `~/.copilot/mcp-config.json` (Windows: `%USERPROFILE%\.copilot\mcp-config.json`):

```json
{
  "mcpServers": {
    "devhost-mcp": {
      "type": "local",
      "tools": ["*"],
      "command": "node",
      "args": ["C:/work/devhost-mcp/tools/omoi-dev-host-mcp/server.mjs"],
      "env": { "OMOI_PROJECT_ROOT": "C:/work/myproject" }
    }
  }
}
```

---

## 2. Copilot in VS Code (`.vscode/mcp.json`)

Configure `.vscode/mcp.json` in your project or user configuration (command palette: `MCP: Open User Configuration`):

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

---

## Tool Profile (`OMOI_DEV_HOST_PROFILE`)

You can set `OMOI_DEV_HOST_PROFILE` in `env` to control tool exposure:
- `default` — exposes 10 default-profile tools (saves tokens).
- `advanced` — exposes all 28 tools.

```json
{
  "servers": {
    "devhost-mcp": {
      "type": "stdio",
      "command": "node",
      "args": ["C:/work/devhost-mcp/tools/omoi-dev-host-mcp/server.mjs"],
      "env": {
        "OMOI_PROJECT_ROOT": "C:/work/myproject",
        "OMOI_DEV_HOST_PROFILE": "default"
      }
    }
  }
}
```

---

## Verifying inside Copilot

1. Restart the client (VS Code or Copilot CLI) to reload the configuration.
2. In Copilot chat, ask:
   > *"Use `project_state` and `repo_map` from `devhost-mcp` to inspect this project."*
