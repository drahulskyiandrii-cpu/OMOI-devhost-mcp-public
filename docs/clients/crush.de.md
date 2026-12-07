# Dev Host MCP mit Crush verbinden

[English](crush.md) · **Deutsch** · [Übersicht](../../README.de.md)

**Konfiguration:** Windows: `%USERPROFILE%\.config\crush\crush.json` oder `%LOCALAPPDATA%\crush\crush.json`; macOS/Linux: `~/.config/crush/crush.json`; projektbezogen: `.crush.json` oder `crush.json`.

Ersetzen Sie die Beispielpfade durch absolute Pfade zur eigenen Dev-Host-Installation und zum vertrauenswürdigen Zielprojekt. Nutzen Sie ein separates, benutzereigenes Zustandsverzeichnis je Projekt. Vorhandene Konfigurationen ergänzen, nicht vollständig überschreiben.

## Konfiguration

Unter `mcp` eintragen und `type` auf `stdio` setzen.

```json
{
  "mcp": {
    "devhost-mcp": {
      "type": "stdio",
      "command": "node",
      "args": ["C:/work/devhost-mcp/tools/omoi-dev-host-mcp/server.mjs"],
      "env": { "OMOI_PROJECT_ROOT": "C:/work/myproject" }
    }
  }
}
```

## Verbindung prüfen

Crush im Terminal neu starten; die TUI zeigt den MCP-Status beim Sitzungsstart. Windows unterstützt JSON-Pfade wie `C:/work/...`.

Eine Obergrenze der Werkzeuganzahl ist in der Ausgangsdokumentation nicht angegeben.

Quelle: [Crush repository](https://github.com/charmbracelet/crush), Stand der ursprünglichen Recherche: 2026-11-12.

Hinweis: Diese Anleitung beschreibt die Konfiguration, nicht eine vollständige Zertifizierung des Clients. Siehe [Prüfergebnisse](../verification.de.md) und [Sicherheit](../security.de.md).
