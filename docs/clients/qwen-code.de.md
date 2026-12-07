# Dev Host MCP mit Qwen Code verbinden

[English](qwen-code.md) · **Deutsch** · [Übersicht](../../README.de.md)

**Konfiguration:** Windows: `%USERPROFILE%\.qwen\settings.json`; macOS/Linux: `~/.qwen/settings.json`; projektbezogen `<project>/.qwen/settings.json`.

Ersetzen Sie die Beispielpfade durch absolute Pfade zur eigenen Dev-Host-Installation und zum vertrauenswürdigen Zielprojekt. Nutzen Sie ein separates, benutzereigenes Zustandsverzeichnis je Projekt. Vorhandene Konfigurationen ergänzen, nicht vollständig überschreiben.

## Konfiguration

Unter `mcpServers` eintragen. Mit `trust: false` die clientseitigen Bestätigungen nicht pauschal umgehen.

```json
{
  "mcpServers": {
    "devhost-mcp": {
      "command": "node",
      "args": ["C:/work/devhost-mcp/tools/omoi-dev-host-mcp/server.mjs"],
      "env": { "OMOI_PROJECT_ROOT": "C:/work/myproject" },
      "trust": false
    }
  }
}
```

## Verbindung prüfen

`qwen` neu starten und `/mcp` ausführen. Windows unterstützt Schrägstriche; `.cmd`-Wrapper können über `cmd /c` gestartet werden.

Eine Obergrenze der Werkzeuganzahl ist in der Ausgangsdokumentation nicht angegeben.

Quelle: [Qwen Code repository](https://github.com/QwenLM/qwen-code), Stand der ursprünglichen Recherche: 2026-11-12.

Hinweis: Diese Anleitung beschreibt die Konfiguration, nicht eine vollständige Zertifizierung des Clients. Siehe [Prüfergebnisse](../verification.de.md) und [Sicherheit](../security.de.md).
