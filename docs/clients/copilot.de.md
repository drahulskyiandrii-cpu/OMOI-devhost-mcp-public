# Dev Host MCP mit GitHub Copilot verbinden

[English](copilot.md) · **Deutsch** · [Übersicht](../../README.de.md)

**Konfiguration:** Copilot CLI: `~/.copilot/mcp-config.json` (Windows: `%USERPROFILE%\.copilot\mcp-config.json`). VS Code: `.vscode/mcp.json` oder Benutzerkonfiguration über `MCP: Open User Configuration`.

Ersetzen Sie die Beispielpfade durch absolute Pfade zur eigenen Dev-Host-Installation und zum vertrauenswürdigen Zielprojekt. Nutzen Sie ein separates, benutzereigenes Zustandsverzeichnis je Projekt. Vorhandene Konfigurationen ergänzen, nicht vollständig überschreiben.

## Konfiguration

Copilot CLI verwendet `mcpServers` als Wurzelschlüssel.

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

## Weitere Option 1

VS Code verwendet dagegen `servers` (nicht `mcpServers`).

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

## Weitere Option 2

Optional: `OMOI_DEV_HOST_PROFILE` auf `default` (10 Werkzeuge, weniger Schemakontext) oder `advanced` (28 Werkzeuge) setzen.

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

## Verbindung prüfen

Client neu starten; im Copilot-Chat `project_state` und `repo_map` anfordern.

Hinweis: Diese Anleitung beschreibt die Konfiguration, nicht eine vollständige Zertifizierung des Clients. Siehe [Prüfergebnisse](../verification.de.md) und [Sicherheit](../security.de.md).
