# Dev Host MCP mit Cursor verbinden

[English](cursor.md) · **Deutsch** · [Übersicht](../../README.de.md)

**Konfiguration:** Projektbezogen `.cursor/mcp.json`, global `~/.cursor/mcp.json`.

Ersetzen Sie die Beispielpfade durch absolute Pfade zur eigenen Dev-Host-Installation und zum vertrauenswürdigen Zielprojekt. Nutzen Sie ein separates, benutzereigenes Zustandsverzeichnis je Projekt. Vorhandene Konfigurationen ergänzen, nicht vollständig überschreiben.

## Konfiguration

Datei im Zielprojekt erstellen oder ergänzen.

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

## Verbindung prüfen

Unter **Cursor Settings → MCP** den grünen Status und die Werkzeugliste prüfen (10 bei `default`, 28 bei `advanced`). Im Agent-Modus `project_state` und `repo_map` aufrufen.

Hinweis: Diese Anleitung beschreibt die Konfiguration, nicht eine vollständige Zertifizierung des Clients. Siehe [Prüfergebnisse](../verification.de.md) und [Sicherheit](../security.de.md).
