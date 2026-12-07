# Dev Host MCP mit Antigravity IDE verbinden

[English](antigravity.md) · **Deutsch** · [Übersicht](../../README.de.md)

**Konfiguration:** Windows: `%USERPROFILE%\.gemini\config\mcp_config.json`; macOS/Linux: `~/.gemini/config/mcp_config.json`. Plug-ins können eine eigene `mcp_config.json` bereitstellen.

Ersetzen Sie die Beispielpfade durch absolute Pfade zur eigenen Dev-Host-Installation und zum vertrauenswürdigen Zielprojekt. Nutzen Sie ein separates, benutzereigenes Zustandsverzeichnis je Projekt. Vorhandene Konfigurationen ergänzen, nicht vollständig überschreiben.

## Konfiguration

Unter `mcpServers` eintragen; `command` definiert den lokalen stdio-Server, der Typ wird automatisch erkannt.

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

Unter **Additional Options (…) → MCP Servers** Status und Werkzeuge prüfen und nach Änderungen neu laden. Unter Windows kann Node direkt mit Schrägstrichen im Pfad gestartet werden; `.cmd`- und `.bat`-Dateien benötigen ihre Endung oder einen geeigneten Wrapper.

Eine Obergrenze der Werkzeuganzahl ist in der Ausgangsdokumentation nicht angegeben.

Quelle: [Antigravity MCP documentation](https://antigravity.google/docs/mcp), Stand der ursprünglichen Recherche: 2026-11-12.

Hinweis: Diese Anleitung beschreibt die Konfiguration, nicht eine vollständige Zertifizierung des Clients. Siehe [Prüfergebnisse](../verification.de.md) und [Sicherheit](../security.de.md).
