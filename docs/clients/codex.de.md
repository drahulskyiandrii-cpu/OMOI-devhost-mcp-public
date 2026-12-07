# Dev Host MCP mit OpenAI Codex CLI verbinden

[English](codex.md) · **Deutsch** · [Übersicht](../../README.de.md)

**Konfiguration:** `~/.codex/config.toml` (Windows: `%USERPROFILE%\.codex\config.toml`).

Ersetzen Sie die Beispielpfade durch absolute Pfade zur eigenen Dev-Host-Installation und zum vertrauenswürdigen Zielprojekt. Nutzen Sie ein separates, benutzereigenes Zustandsverzeichnis je Projekt. Vorhandene Konfigurationen ergänzen, nicht vollständig überschreiben.

## Konfiguration

Abschnitt `[mcp_servers.devhost-mcp]` ergänzen.

```toml
[mcp_servers.devhost-mcp]
command = "node"
args = ["C:/work/devhost-mcp/tools/omoi-dev-host-mcp/server.mjs"]

[mcp_servers.devhost-mcp.env]
OMOI_PROJECT_ROOT = "C:/work/myproject"
```

## Weitere Option 1

Optional: Branch und separates Zustandsverzeichnis festlegen. Den vorhandenen `env`-Abschnitt ersetzen bzw. ergänzen, nicht doppelt definieren.

```toml
[mcp_servers.devhost-mcp.env]
OMOI_PROJECT_ROOT = "C:/work/myproject"
OMOI_PROJECT_BRANCH = "main"
OMOI_DEV_HOST_STATE_DIR = "C:/work/myproject/.devhost-state"
```

## Verbindung prüfen

`codex` im Zielprojekt starten und `project_state` mit Ausgabe von `headSha` und `freshness` anfordern.

Hinweis: Diese Anleitung beschreibt die Konfiguration, nicht eine vollständige Zertifizierung des Clients. Siehe [Prüfergebnisse](../verification.de.md) und [Sicherheit](../security.de.md).
