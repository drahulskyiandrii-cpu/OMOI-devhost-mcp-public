# Dev Host MCP mit Cline verbinden

[English](cline.md) · **Deutsch** · [Übersicht](../../README.de.md)

**Konfiguration:** Windows: `%APPDATA%\Code\User\globalStorage\saoudrizwan.claude-dev\settings\cline_mcp_settings.json`; macOS: `~/Library/Application Support/Code/User/globalStorage/saoudrizwan.claude-dev/settings/cline_mcp_settings.json`; Linux: `~/.config/Code/User/globalStorage/saoudrizwan.claude-dev/settings/cline_mcp_settings.json`. CLI: `~/.cline/data/settings/cline_mcp_settings.json`.

Ersetzen Sie die Beispielpfade durch absolute Pfade zur eigenen Dev-Host-Installation und zum vertrauenswürdigen Zielprojekt. Nutzen Sie ein separates, benutzereigenes Zustandsverzeichnis je Projekt. Vorhandene Konfigurationen ergänzen, nicht vollständig überschreiben.

## Konfiguration

Unter `mcpServers` eintragen; die leere `autoApprove`-Liste beibehalten.

```json
{
  "mcpServers": {
    "devhost-mcp": {
      "command": "node",
      "args": ["C:/work/devhost-mcp/tools/omoi-dev-host-mcp/server.mjs"],
      "env": { "OMOI_PROJECT_ROOT": "C:/work/myproject" },
      "disabled": false,
      "autoApprove": []
    }
  }
}
```

## Verbindung prüfen

Im Bereich **MCP Servers** Status und Werkzeuge prüfen. Speichern startet den Server neu; alternativ **Restart Server**. Node kann `.mjs` direkt ausführen, Wrapper wie `npx` benötigen unter Windows ggf. `cmd /c`.

Eine Obergrenze der Werkzeuganzahl ist in der Ausgangsdokumentation nicht angegeben.

Quelle: [Cline MCP server configuration](https://docs.cline.bot/mcp/configuring-mcp-servers), Stand der ursprünglichen Recherche: 2026-11-12.

Hinweis: Diese Anleitung beschreibt die Konfiguration, nicht eine vollständige Zertifizierung des Clients. Siehe [Prüfergebnisse](../verification.de.md) und [Sicherheit](../security.de.md).
