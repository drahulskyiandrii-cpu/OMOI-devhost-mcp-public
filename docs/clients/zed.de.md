# Dev Host MCP mit Zed verbinden

[English](zed.md) · **Deutsch** · [Übersicht](../../README.de.md)

**Konfiguration:** Windows: `%APPDATA%\Zed\settings.json`; macOS: `~/Library/Application Support/Zed/settings.json`; Linux: `~/.config/zed/settings.json`.

Ersetzen Sie die Beispielpfade durch absolute Pfade zur eigenen Dev-Host-Installation und zum vertrauenswürdigen Zielprojekt. Nutzen Sie ein separates, benutzereigenes Zustandsverzeichnis je Projekt. Vorhandene Konfigurationen ergänzen, nicht vollständig überschreiben.

## Konfiguration

Unter `context_servers` eintragen.

```json
{
  "context_servers": {
    "devhost-mcp": {
      "command": "node",
      "args": ["C:/work/devhost-mcp/tools/omoi-dev-host-mcp/server.mjs"],
      "env": { "OMOI_PROJECT_ROOT": "C:/work/myproject" }
    }
  }
}
```

## Verbindung prüfen

Zed lädt beim Speichern neu. **Settings → AI → MCP Servers** oder Agent Panel auf aktiven Status prüfen. Windows: **Ctrl+Shift+P → zed: open settings file**.

Eine Obergrenze der Werkzeuganzahl ist in der Ausgangsdokumentation nicht angegeben.

Quelle: [Zed MCP documentation](https://zed.dev/docs/ai/model-context-protocol), Stand der ursprünglichen Recherche: 2026-11-12.

Hinweis: Diese Anleitung beschreibt die Konfiguration, nicht eine vollständige Zertifizierung des Clients. Siehe [Prüfergebnisse](../verification.de.md) und [Sicherheit](../security.de.md).
