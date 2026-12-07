# Dev Host MCP mit Warp verbinden

[English](warp.md) · **Deutsch** · [Übersicht](../../README.de.md)

**Konfiguration:** Windows: `%USERPROFILE%\.warp\.mcp.json`; macOS/Linux `~/.warp/.mcp.json`; projektbezogen `.warp/.mcp.json` oder Warp Drive.

Ersetzen Sie die Beispielpfade durch absolute Pfade zur eigenen Dev-Host-Installation und zum vertrauenswürdigen Zielprojekt. Nutzen Sie ein separates, benutzereigenes Zustandsverzeichnis je Projekt. Vorhandene Konfigurationen ergänzen, nicht vollständig überschreiben.

## Konfiguration

Unter `mcpServers` eintragen.

```json
{
  "mcpServers": {
    "devhost-mcp": {
      "command": "node",
      "args": ["C:/work/devhost-mcp/tools/omoi-dev-host-mcp/server.mjs"],
      "env": { "OMOI_PROJECT_ROOT": "C:/work/myproject" },
      "working_directory": "C:/work/myproject"
    }
  }
}
```

## Verbindung prüfen

**Open MCP Servers** über die Befehlspalette oder **Settings → Agents → MCP servers** öffnen. Status, Werkzeuge und Logs prüfen; ggf. **Restart**. Unter Windows einen absoluten `working_directory` angeben, falls der Server vom Arbeitsverzeichnis abhängt.

Eine Obergrenze der Werkzeuganzahl ist in der Ausgangsdokumentation nicht angegeben.

Quelle: [Warp MCP documentation](https://docs.warp.dev/knowledge-and-collaboration/mcp), Stand der ursprünglichen Recherche: 2026-11-12.

Hinweis: Diese Anleitung beschreibt die Konfiguration, nicht eine vollständige Zertifizierung des Clients. Siehe [Prüfergebnisse](../verification.de.md) und [Sicherheit](../security.de.md).
