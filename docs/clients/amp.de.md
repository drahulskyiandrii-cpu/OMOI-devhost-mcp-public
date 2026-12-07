# Dev Host MCP mit Amp verbinden

[English](amp.md) · **Deutsch** · [Übersicht](../../README.de.md)

**Konfiguration:** Windows: `%APPDATA%\amp\settings.json` oder `%USERPROFILE%\.config\amp\settings.json`; macOS/Linux: `~/.config/amp/settings.json`; projektbezogen: `.amp/settings.json`.

Ersetzen Sie die Beispielpfade durch absolute Pfade zur eigenen Dev-Host-Installation und zum vertrauenswürdigen Zielprojekt. Nutzen Sie ein separates, benutzereigenes Zustandsverzeichnis je Projekt. Vorhandene Konfigurationen ergänzen, nicht vollständig überschreiben.

## Konfiguration

Den Server unter `amp.mcpServers` eintragen.

```json
{
  "amp.mcpServers": {
    "devhost-mcp": {
      "command": "node",
      "args": ["C:/work/devhost-mcp/tools/omoi-dev-host-mcp/server.mjs"],
      "env": { "OMOI_PROJECT_ROOT": "C:/work/myproject" }
    }
  }
}
```

## Verbindung prüfen

Mit `amp mcp list` prüfen oder die Amp-Sitzung bzw. VS-Code-Erweiterung neu starten. Unter Windows kann `amp.commands.loadUserEnvironment: true` erforderlich sein.

Eine Obergrenze der Werkzeuganzahl ist in der Ausgangsdokumentation nicht angegeben.

Quelle: [Amp MCP manual](https://ampcode.com/manual#mcp), Stand der ursprünglichen Recherche: 2026-11-12.

Hinweis: Diese Anleitung beschreibt die Konfiguration, nicht eine vollständige Zertifizierung des Clients. Siehe [Prüfergebnisse](../verification.de.md) und [Sicherheit](../security.de.md).
