# Dev Host MCP mit OpenCode verbinden

[English](opencode.md) · **Deutsch** · [Übersicht](../../README.de.md)

**Konfiguration:** `opencode.json` im Projektstamm oder im globalen OpenCode-Konfigurationsordner; `type` muss `local` sein.

Ersetzen Sie die Beispielpfade durch absolute Pfade zur eigenen Dev-Host-Installation und zum vertrauenswürdigen Zielprojekt. Nutzen Sie ein separates, benutzereigenes Zustandsverzeichnis je Projekt. Vorhandene Konfigurationen ergänzen, nicht vollständig überschreiben.

## Konfiguration

Datei erstellen oder ergänzen.

```json
{
  "$schema": "https://opencode.ai/config.json",
  "mcp": {
    "devhost-mcp": {
      "type": "local",
      "command": [
        "node",
        "C:/work/devhost-mcp/tools/omoi-dev-host-mcp/server.mjs"
      ],
      "environment": {
        "OMOI_PROJECT_ROOT": "C:/work/myproject"
      },
      "enabled": true
    }
  }
}
```

## Weitere Option 1

Optional: Branch und Zustandsverzeichnis getrennt konfigurieren.

```json
{
  "$schema": "https://opencode.ai/config.json",
  "mcp": {
    "devhost-mcp": {
      "type": "local",
      "command": [
        "node",
        "C:/work/devhost-mcp/tools/omoi-dev-host-mcp/server.mjs"
      ],
      "environment": {
        "OMOI_PROJECT_ROOT": "C:/work/myproject",
        "OMOI_PROJECT_BRANCH": "main",
        "OMOI_DEV_HOST_STATE_DIR": "C:/work/myproject/.devhost-state"
      },
      "enabled": true
    }
  }
}
```

## Verbindung prüfen

`opencode` im Zielprojekt starten und `project_state` sowie `exact_search` aufrufen.

Hinweis: Diese Anleitung beschreibt die Konfiguration, nicht eine vollständige Zertifizierung des Clients. Siehe [Prüfergebnisse](../verification.de.md) und [Sicherheit](../security.de.md).
