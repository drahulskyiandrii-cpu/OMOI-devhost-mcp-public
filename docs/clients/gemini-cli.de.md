# Dev Host MCP mit Gemini CLI verbinden

[English](gemini-cli.md) · **Deutsch** · [Übersicht](../../README.de.md)

**Konfiguration:** `~/.gemini/settings.json` oder projektbezogen `.gemini/settings.json`.

Ersetzen Sie die Beispielpfade durch absolute Pfade zur eigenen Dev-Host-Installation und zum vertrauenswürdigen Zielprojekt. Nutzen Sie ein separates, benutzereigenes Zustandsverzeichnis je Projekt. Vorhandene Konfigurationen ergänzen, nicht vollständig überschreiben.

## Konfiguration

`devhost-mcp` unter `mcpServers` ergänzen.

```json
{
  "mcpServers": {
    "devhost-mcp": {
      "command": "node",
      "args": [
        "C:/work/devhost-mcp/tools/omoi-dev-host-mcp/server.mjs"
      ],
      "env": {
        "OMOI_PROJECT_ROOT": "C:/work/myproject"
      }
    }
  }
}
```

## Weitere Option 1

Optional: Branch und separates Zustandsverzeichnis definieren.

```json
{
  "mcpServers": {
    "devhost-mcp": {
      "command": "node",
      "args": [
        "C:/work/devhost-mcp/tools/omoi-dev-host-mcp/server.mjs"
      ],
      "env": {
        "OMOI_PROJECT_ROOT": "C:/work/myproject",
        "OMOI_PROJECT_BRANCH": "main",
        "OMOI_DEV_HOST_STATE_DIR": "C:/work/myproject/.devhost-state"
      }
    }
  }
}
```

## Verbindung prüfen

`gemini` starten, mit `/mcp` die Server prüfen und `project_state` sowie `context_index_status` aufrufen.

Hinweis: Diese Anleitung beschreibt die Konfiguration, nicht eine vollständige Zertifizierung des Clients. Siehe [Prüfergebnisse](../verification.de.md) und [Sicherheit](../security.de.md).
