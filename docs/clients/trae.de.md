# Dev Host MCP mit Trae verbinden

[English](trae.md) · **Deutsch** · [Übersicht](../../README.de.md)

**Konfiguration:** Projektbezogen `<project>/.trae/mcp.json`; global über **Settings → MCP → Add → Configure Manually**.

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

In **Settings → MCP** für Projektkonfiguration **Enable Project MCP** aktivieren und Status sowie Werkzeuge prüfen. Nach Änderungen **Retry / Restart** verwenden und Server dem aktiven Agenten zuordnen. Node läuft direkt; `npx` benötigt ggf. `cmd.exe /c`.

Eine Obergrenze der Werkzeuganzahl ist in der Ausgangsdokumentation nicht angegeben.

Quelle: [Trae MCP documentation](https://docs.trae.ai/ide/model-context-protocol), Stand der ursprünglichen Recherche: 2026-11-12.

Hinweis: Diese Anleitung beschreibt die Konfiguration, nicht eine vollständige Zertifizierung des Clients. Siehe [Prüfergebnisse](../verification.de.md) und [Sicherheit](../security.de.md).
