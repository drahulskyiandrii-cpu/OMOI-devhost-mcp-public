# Dev Host MCP mit Kilo Code verbinden

[English](kilo-code.md) · **Deutsch** · [Übersicht](../../README.de.md)

**Konfiguration:** Aktuelle CLI/Erweiterung: global unter Windows `%USERPROFILE%\.config\kilo\kilo.jsonc`, projektbezogen `kilo.jsonc` oder `.kilo/kilo.jsonc`. Klassische VS-Code-Erweiterung: `mcp_settings.json` oder `.kilocode/mcp.json`.

Ersetzen Sie die Beispielpfade durch absolute Pfade zur eigenen Dev-Host-Installation und zum vertrauenswürdigen Zielprojekt. Nutzen Sie ein separates, benutzereigenes Zustandsverzeichnis je Projekt. Vorhandene Konfigurationen ergänzen, nicht vollständig überschreiben.

## Konfiguration

Für `kilo.jsonc` unter `mcp` eintragen. `command` ist ein Array, die Umgebungsvariablen stehen unter `environment`.

```json
{
  "mcp": {
    "devhost-mcp": {
      "type": "local",
      "command": ["node", "C:/work/devhost-mcp/tools/omoi-dev-host-mcp/server.mjs"],
      "environment": { "OMOI_PROJECT_ROOT": "C:/work/myproject" },
      "enabled": true
    }
  }
}
```

## Verbindung prüfen

Unter **Settings → Agent Behaviour → MCP Servers** Verbindung und Werkzeuge prüfen bzw. neu starten. Windows-Wrapper wie `npx` benötigen ggf. `cmd /c`.

Eine Obergrenze der Werkzeuganzahl ist in der Ausgangsdokumentation nicht angegeben.

Quelle: [Kilo MCP configuration](https://kilo.ai/docs/automate/mcp/using-in-kilo), Stand der ursprünglichen Recherche: 2026-11-12.

Hinweis: Diese Anleitung beschreibt die Konfiguration, nicht eine vollständige Zertifizierung des Clients. Siehe [Prüfergebnisse](../verification.de.md) und [Sicherheit](../security.de.md).
