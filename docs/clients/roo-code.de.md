# Dev Host MCP mit Roo Code verbinden

[English](roo-code.md) · **Deutsch** · [Übersicht](../../README.de.md)

**Konfiguration:** Windows: `%APPDATA%\Code\User\globalStorage\rooveterinaryinc.roo-cline\settings\mcp_settings.json`; macOS: `~/Library/Application Support/Code/User/globalStorage/rooveterinaryinc.roo-cline/settings/mcp_settings.json`; Linux: `~/.config/Code/User/globalStorage/rooveterinaryinc.roo-cline/settings/mcp_settings.json`; projektbezogen `<project>/.roo/mcp.json` (hat Vorrang).

Ersetzen Sie die Beispielpfade durch absolute Pfade zur eigenen Dev-Host-Installation und zum vertrauenswürdigen Zielprojekt. Nutzen Sie ein separates, benutzereigenes Zustandsverzeichnis je Projekt. Vorhandene Konfigurationen ergänzen, nicht vollständig überschreiben.

## Konfiguration

Unter `mcpServers` eintragen; `alwaysAllow` leer lassen.

```json
{
  "mcpServers": {
    "devhost-mcp": {
      "command": "node",
      "args": ["C:/work/devhost-mcp/tools/omoi-dev-host-mcp/server.mjs"],
      "env": { "OMOI_PROJECT_ROOT": "C:/work/myproject" },
      "disabled": false,
      "alwaysAllow": []
    }
  }
}
```

## Verbindung prüfen

Im Bereich **MCP Servers** globale oder projektbezogene Konfiguration bearbeiten und Status prüfen. Speichern startet den Server neu. JSON-Pfade mit Schrägstrichen oder escaped Backslashes schreiben; `.cmd`-Wrapper benötigen ggf. `cmd /c`.

Eine Obergrenze der Werkzeuganzahl ist in der Ausgangsdokumentation nicht angegeben.

Quelle: [Roo Code MCP guide](https://docs.roocode.com/features/mcp/using-mcp-in-roo), Stand der ursprünglichen Recherche: 2026-11-12.

Hinweis: Diese Anleitung beschreibt die Konfiguration, nicht eine vollständige Zertifizierung des Clients. Siehe [Prüfergebnisse](../verification.de.md) und [Sicherheit](../security.de.md).
