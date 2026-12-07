# Dev Host MCP mit Continue verbinden

[English](continue.md) · **Deutsch** · [Übersicht](../../README.de.md)

**Konfiguration:** Windows: `%USERPROFILE%\.continue\config.yaml`; macOS/Linux: `~/.continue/config.yaml`; projektbezogen: `.continue/mcpServers/<name>.yaml` oder `.json`.

Ersetzen Sie die Beispielpfade durch absolute Pfade zur eigenen Dev-Host-Installation und zum vertrauenswürdigen Zielprojekt. Nutzen Sie ein separates, benutzereigenes Zustandsverzeichnis je Projekt. Vorhandene Konfigurationen ergänzen, nicht vollständig überschreiben.

## Konfiguration

In der globalen YAML-Konfiguration einen Eintrag in `mcpServers` ergänzen.

```yaml
name: Dev Host Config
version: 0.0.1
schema: v1
mcpServers:
  - name: devhost-mcp
    command: node
    args:
      - C:/work/devhost-mcp/tools/omoi-dev-host-mcp/server.mjs
    env:
      OMOI_PROJECT_ROOT: C:/work/myproject
```

## Verbindung prüfen

In **Agent Mode** wechseln und **Continue: Reload** in der Befehlspalette ausführen oder den Reload im Continue-Bereich nutzen. Unter Windows vermeiden Schrägstriche in YAML-Pfaden Escape-Probleme.

Eine Obergrenze der Werkzeuganzahl ist in der Ausgangsdokumentation nicht angegeben.

Quelle: [Continue MCP configuration](https://docs.continue.dev/customize/deep-dives/mcp), Stand der ursprünglichen Recherche: 2026-11-12.

Hinweis: Diese Anleitung beschreibt die Konfiguration, nicht eine vollständige Zertifizierung des Clients. Siehe [Prüfergebnisse](../verification.de.md) und [Sicherheit](../security.de.md).
