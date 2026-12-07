# Dev Host MCP mit Goose verbinden

[English](goose.md) · **Deutsch** · [Übersicht](../../README.de.md)

**Konfiguration:** Windows: `%APPDATA%\Block\goose\config\config.yaml`; macOS/Linux: `~/.config/goose/config.yaml`.

Ersetzen Sie die Beispielpfade durch absolute Pfade zur eigenen Dev-Host-Installation und zum vertrauenswürdigen Zielprojekt. Nutzen Sie ein separates, benutzereigenes Zustandsverzeichnis je Projekt. Vorhandene Konfigurationen ergänzen, nicht vollständig überschreiben.

## Konfiguration

Unter `extensions` eintragen. Goose verwendet `cmd` für die ausführbare Datei und `envs` für Umgebungsvariablen.

```yaml
extensions:
  devhost-mcp:
    name: devhost-mcp
    type: stdio
    enabled: true
    cmd: node
    args:
      - C:/work/devhost-mcp/tools/omoi-dev-host-mcp/server.mjs
    envs:
      OMOI_PROJECT_ROOT: C:/work/myproject
    timeout: 300
```

## Verbindung prüfen

Terminal- oder Desktop-Sitzung neu starten. Alternativ `goose configure` → **Add Extension** → **Command-line Extension** verwenden. Unter Windows liegt die Konfiguration unter `%APPDATA%\Block\goose\config\`.

Eine Obergrenze der Werkzeuganzahl ist in der Ausgangsdokumentation nicht angegeben.

Quelle: [Goose extensions guide](https://block.github.io/goose/docs/getting-started/using-extensions), Stand der ursprünglichen Recherche: 2026-11-12.

Hinweis: Diese Anleitung beschreibt die Konfiguration, nicht eine vollständige Zertifizierung des Clients. Siehe [Prüfergebnisse](../verification.de.md) und [Sicherheit](../security.de.md).
