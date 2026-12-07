# Dev Host MCP mit Windsurf verbinden

[English](windsurf.md) · **Deutsch** · [Übersicht](../../README.de.md)

**Konfiguration:** Windows: `%USERPROFILE%\.codeium\windsurf\mcp_config.json`; macOS/Linux `~/.codeium/windsurf/mcp_config.json`.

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

Im Cascade-MCP-Bereich **Refresh** wählen oder Windsurf neu starten. Grün bedeutet gestartet. Node führt `.mjs` direkt aus; `cmd /c` nur für Wrapper wie `.cmd`/`.bat` verwenden. Dokumentierte Obergrenze: 100 aktive Werkzeuge über alle MCP-Server; `default` bietet 10, `advanced` 28.

Quelle: [Windsurf MCP documentation](https://docs.windsurf.com/windsurf/cascade/mcp), Stand der ursprünglichen Recherche: 2026-11-12.

Hinweis: Diese Anleitung beschreibt die Konfiguration, nicht eine vollständige Zertifizierung des Clients. Siehe [Prüfergebnisse](../verification.de.md) und [Sicherheit](../security.de.md).
