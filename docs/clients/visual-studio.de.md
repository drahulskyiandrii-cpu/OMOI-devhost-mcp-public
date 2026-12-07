# Dev Host MCP mit Visual Studio verbinden

[English](visual-studio.md) · **Deutsch** · [Übersicht](../../README.de.md)

**Konfiguration:** Windows global `%USERPROFILE%\.mcp.json`; lösungsbezogen `<SOLUTIONDIR>\.vs\mcp.json` oder gemeinsam `<SOLUTIONDIR>\.mcp.json`.

Ersetzen Sie die Beispielpfade durch absolute Pfade zur eigenen Dev-Host-Installation und zum vertrauenswürdigen Zielprojekt. Nutzen Sie ein separates, benutzereigenes Zustandsverzeichnis je Projekt. Vorhandene Konfigurationen ergänzen, nicht vollständig überschreiben.

## Konfiguration

Unter `servers` eintragen (Visual Studio akzeptiert auch `mcpServers`).

```json
{
  "servers": {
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

Ab Visual Studio 17.14 im **GitHub Copilot Chat** den Agent-Modus und **Tools** öffnen; der JSON-Editor bietet CodeLens-Steuerung. Schrägstriche oder escaped Backslashes sind erlaubt. Bei Copilot Business/Enterprise muss ggf. die MCP-Richtlinie aktiviert werden. Dokumentierte Obergrenze: 128 Werkzeuge je Modellanfrage; `default` stellt 10, `advanced` 28 bereit.

Quelle: [Visual Studio MCP servers](https://learn.microsoft.com/en-us/visualstudio/ide/mcp-servers), Stand der ursprünglichen Recherche: 2026-11-12.

Hinweis: Diese Anleitung beschreibt die Konfiguration, nicht eine vollständige Zertifizierung des Clients. Siehe [Prüfergebnisse](../verification.de.md) und [Sicherheit](../security.de.md).
