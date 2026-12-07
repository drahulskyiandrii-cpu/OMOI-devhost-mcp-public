# Dev Host MCP mit Augment Code verbinden

[English](augment.md) · **Deutsch** · [Übersicht](../../README.de.md)

**Konfiguration:** Windows: `%USERPROFILE%\.augment\settings.json`; macOS/Linux: `~/.augment/settings.json`; projektbezogen: `<project>/.augment/settings.json`. In der IDE: **Settings → MCP → Import from JSON**.

Ersetzen Sie die Beispielpfade durch absolute Pfade zur eigenen Dev-Host-Installation und zum vertrauenswürdigen Zielprojekt. Nutzen Sie ein separates, benutzereigenes Zustandsverzeichnis je Projekt. Vorhandene Konfigurationen ergänzen, nicht vollständig überschreiben.

## Konfiguration

Unter `mcpServers` eintragen.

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

## Verbindung prüfen

Verbindungsstatus und Werkzeugliste in den MCP-Einstellungen prüfen, gegebenenfalls neu starten. CLI: `auggie mcp list`. Ein absoluter `.mjs`-Pfad benötigt beim direkten Node-Aufruf unter Windows kein `cmd /c`.

Eine Obergrenze der Werkzeuganzahl ist in der Ausgangsdokumentation nicht angegeben.

Quelle: [Augment MCP setup](https://docs.augmentcode.com/setup-augment/mcp), Stand der ursprünglichen Recherche: 2026-11-12.

Hinweis: Diese Anleitung beschreibt die Konfiguration, nicht eine vollständige Zertifizierung des Clients. Siehe [Prüfergebnisse](../verification.de.md) und [Sicherheit](../security.de.md).
