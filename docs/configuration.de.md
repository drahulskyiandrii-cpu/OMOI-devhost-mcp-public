# Konfigurationsreferenz (v0.5.0)

[English](configuration.md) · **Deutsch** · [Übersicht](../README.de.md)

Umgebungsvariablen werden in der Konfiguration des MCP-Clients übergeben, z. B. in `.mcp.json`, `config.toml`, `settings.json` oder `opencode.json`.

## Projekt und lokaler Zustand

| Variable | Standard | Bedeutung |
| --- | --- | --- |
| `OMOI_PROJECT_ROOT` | Arbeitsverzeichnis des Prozesses | Wurzel des ausgewählten Projektziels. |
| `OMOI_PROJECT_BRANCH` | leer | Ausgecheckten lokalen Branch über `git worktree list --porcelain` auswählen. Ohne passenden Worktree wird der Start abgelehnt. |
| `OMOI_DEV_HOST_STATE_DIR` | Windows: `%LOCALAPPDATA%\devhost-mcp`; macOS: `~/Library/Application Support/devhost-mcp`; Linux: `$XDG_STATE_HOME/devhost-mcp` oder `~/.local/state/devhost-mcp` | Kontextindex, Audit-Protokoll und Schreibvorschläge. |
| `OMOI_DEV_HOST_DISABLE_AUDIT` | nicht gesetzt | `1` unterbindet das Anhängen von Audit-Einträgen, z. B. in Tests. |
| `OMOI_DEV_HOST_PROFILE` | `advanced` | `default` (10) oder `advanced` (28 Werkzeuge). |
| `OMOI_DEVHOST_PROFILE` | nicht gesetzt | Pfad zu einer JSON-Profildatei. |
| `OMOI_DEV_HOST_CAPABILITY_ROOTS` | nicht gesetzt | Zusätzliche Capability-Verzeichnisse, durch Semikolon getrennt. |
| `OMOI_DEVHOST_FOLLOW_CWD` | nicht gesetzt | `1` aktiviert Auswahl anhand des Arbeitsverzeichnisses. |
| `OMOI_DEVHOST_AUTOSYNC` | nicht gesetzt | `0` deaktiviert das Profilflag `autoSync.enabled`. Kein Hintergrund-Sync implementiert. |

Für getrennte Projekte und Worktrees absolute, benutzereigene Zustandsverzeichnisse verwenden. Das öffentliche Paket verwendet kein gemeinsames System-Temp-Verzeichnis als Standard.

## Optionale Werkzeuge und Zeitlimits

| Variable | Standard | Bedeutung |
| --- | --- | --- |
| `OMOI_GLOBAL_NPM_ROOT` | Ausgabe von `npm root -g` | Globaler node_modules-Pfad, z. B. für Repomix. |
| `OMOI_SERENA_EXE` | `~/.local/bin/serena` (.exe unter Windows) | Optionale Serena/LSP-Datei für Symbolsuche, Referenzen, Übersicht und Diagnosen. |
| `OMOI_SERENA_TIMEOUT_MS` | 120000 (5000–120000) | Zeitlimit für einen warmen LSP-Aufruf in Millisekunden. |
| `OMOI_SERENA_COLD_TIMEOUT_MS` | `OMOI_SERENA_TIMEOUT_MS` (max. 120000) | Zeitlimit für ersten LSP-Aufruf je Prozess. |

## Projekt- und Branch-Auswahl

`tools/omoi-dev-host/project-target.mjs` löst das Startziel auf. `OMOI_PROJECT_ROOT` kann direkt auf einen Projekt- oder Worktree-Ordner zeigen. Mit `OMOI_PROJECT_BRANCH` wird ein ausgecheckter Branch gesucht. Zulässiges Format: `^[A-Za-z0-9][A-Za-z0-9._/-]{0,199}$`, ohne `..`. Mehrere Instanzen sollten getrennte Zustandsverzeichnisse nutzen.

## JSON-Profil Version 1

Suchreihenfolge: explizites `OMOI_DEVHOST_PROFILE`, `<stateDir>/profile.json`, `.devhost.json` im aktuellen Arbeitsverzeichnis, anschließend im Fallback-Projektstamm.

Das Schema akzeptiert `docRoots` und `autoSync`, jedoch sind Dokumentindizierung über MCP und Hintergrund-Synchronisierung nicht implementiert. Projektziele und Routing sind verfügbar.

```json
{
  "version": 1,
  "projects": [
    {
      "id": "myproject",
      "root": "C:/work/myproject",
      "mainBranch": "main",
      "worktrees": "auto",
      "maxWorkers": 3,
      "include": ["**/*"],
      "exclude": ["**/node_modules/**", "**/.env*", "**/*.pem"]
    }
  ],
  "defaultProject": "myproject",
  "limits": {
    "maxFiles": 10000,
    "maxFileBytes": 2097152,
    "maxResults": 200
  }
}
```

## Routing

Der Router wählt das Ziel anhand des optionalen `worktree`-Arguments (nur konfigurierte Ziele), des Standardprojekts und der Umgebungsvariablen. Ohne Projektvorgabe dient das Arbeitsverzeichnis als Fallback.
