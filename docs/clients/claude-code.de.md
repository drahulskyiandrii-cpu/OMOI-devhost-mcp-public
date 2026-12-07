# Dev Host MCP mit Claude Code verbinden

[English](claude-code.md) · **Deutsch** · [Übersicht](../../README.de.md)

**Konfiguration:** Projektbezogene `.mcp.json` oder CLI-Befehl `claude mcp add`.

Ersetzen Sie die Beispielpfade durch absolute Pfade zur eigenen Dev-Host-Installation und zum vertrauenswürdigen Zielprojekt. Nutzen Sie ein separates, benutzereigenes Zustandsverzeichnis je Projekt. Vorhandene Konfigurationen ergänzen, nicht vollständig überschreiben.

## Konfiguration

Option 1: `.mcp.json` im Projektstamm erstellen oder ergänzen.

```json
{
  "mcpServers": {
    "devhost-mcp": {
      "command": "node",
      "args": [
        "C:/work/devhost-mcp/tools/omoi-dev-host-mcp/server.mjs"
      ],
      "env": {
        "OMOI_PROJECT_ROOT": "C:/work/myproject"
      }
    }
  }
}
```

## Weitere Option 1

Optional: Einen bestimmten ausgecheckten Branch per `OMOI_PROJECT_BRANCH` auswählen.

```json
{
  "mcpServers": {
    "devhost-mcp": {
      "command": "node",
      "args": [
        "C:/work/devhost-mcp/tools/omoi-dev-host-mcp/server.mjs"
      ],
      "env": {
        "OMOI_PROJECT_ROOT": "C:/work/myproject",
        "OMOI_PROJECT_BRANCH": "feature/my-branch"
      }
    }
  }
}
```

## Weitere Option 2

Option 2: CLI-Befehl im Zielprojekt ausführen.

```powershell
claude mcp add devhost-mcp -e OMOI_PROJECT_ROOT=C:\work\myproject -- node C:\work\devhost-mcp\tools\omoi-dev-host-mcp\server.mjs
```

## Weitere Option 3

Alternativ benutzerweit mit `--scope user` registrieren.

```powershell
claude mcp add --scope user devhost-mcp -e OMOI_PROJECT_ROOT=C:\work\myproject -- node C:\work\devhost-mcp\tools\omoi-dev-host-mcp\server.mjs
```

## Verbindung prüfen

Claude Code im Zielprojekt starten, mit `/mcp` den Status `ready` prüfen und anschließend `project_state` sowie `repo_map` aufrufen.

Hinweis: Diese Anleitung beschreibt die Konfiguration, nicht eine vollständige Zertifizierung des Clients. Siehe [Prüfergebnisse](../verification.de.md) und [Sicherheit](../security.de.md).
