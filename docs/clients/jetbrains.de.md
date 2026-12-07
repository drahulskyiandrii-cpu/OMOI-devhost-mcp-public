# Dev Host MCP mit JetBrains verbinden

[English](jetbrains.md) · **Deutsch** · [Übersicht](../../README.de.md)

**Konfiguration:** Junie: Windows `%USERPROFILE%\.junie\mcp\mcp.json`, macOS/Linux `~/.junie/mcp/mcp.json`, projektbezogen `<project>/.junie/mcp/mcp.json`. AI Assistant kann JSON über die IDE-Einstellungen importieren.

Ersetzen Sie die Beispielpfade durch absolute Pfade zur eigenen Dev-Host-Installation und zum vertrauenswürdigen Zielprojekt. Nutzen Sie ein separates, benutzereigenes Zustandsverzeichnis je Projekt. Vorhandene Konfigurationen ergänzen, nicht vollständig überschreiben.

## Konfiguration

Unter `mcpServers` eintragen.

```json
{
  "mcpServers": {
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

**Settings | Tools | AI Assistant | Model Context Protocol (MCP)** öffnen, übernehmen und Status prüfen. Für Junie **Pass custom MCP servers** unter **Settings | Tools | AI Assistant | Agents** aktivieren. Wenn Node aus einem Versionsmanager nicht gefunden wird, den absoluten Pfad zu `node.exe` einsetzen.

Eine Obergrenze der Werkzeuganzahl ist in der Ausgangsdokumentation nicht angegeben.

Quelle: [JetBrains AI Assistant MCP](https://www.jetbrains.com/help/ai-assistant/mcp.html), Stand der ursprünglichen Recherche: 2026-11-12.

Hinweis: Diese Anleitung beschreibt die Konfiguration, nicht eine vollständige Zertifizierung des Clients. Siehe [Prüfergebnisse](../verification.de.md) und [Sicherheit](../security.de.md).
