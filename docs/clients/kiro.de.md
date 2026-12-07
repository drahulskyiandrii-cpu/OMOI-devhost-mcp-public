# Dev Host MCP mit Kiro verbinden

[English](kiro.md) · **Deutsch** · [Übersicht](../../README.de.md)

**Konfiguration:** Windows: `%USERPROFILE%\.kiro\settings\mcp.json`; macOS/Linux: `~/.kiro/settings/mcp.json`; projektbezogen `<project>/.kiro/settings/mcp.json`.

Ersetzen Sie die Beispielpfade durch absolute Pfade zur eigenen Dev-Host-Installation und zum vertrauenswürdigen Zielprojekt. Nutzen Sie ein separates, benutzereigenes Zustandsverzeichnis je Projekt. Vorhandene Konfigurationen ergänzen, nicht vollständig überschreiben.

## Konfiguration

Unter `mcpServers` eintragen; `autoApprove` leer lassen.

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

**Ctrl+Shift+P → Kiro: Open user MCP config (JSON)** oder den Workspace-Befehl wählen. Speichern verbindet neu; **View → Output → Kiro - MCP Logs** und MCP Servers prüfen. Umgebungsreferenzen wie `${VAR}` können unter Windows eine gesonderte Freigabe erfordern.

Eine Obergrenze der Werkzeuganzahl ist in der Ausgangsdokumentation nicht angegeben.

Quelle: [Kiro MCP configuration](https://kiro.dev/docs/mcp/configuration/), Stand der ursprünglichen Recherche: 2026-11-12.

Hinweis: Diese Anleitung beschreibt die Konfiguration, nicht eine vollständige Zertifizierung des Clients. Siehe [Prüfergebnisse](../verification.de.md) und [Sicherheit](../security.de.md).
