# Schritt-für-Schritt-Anleitung

[English](for-people.md) · **Deutsch** · [Übersicht](../README.de.md)

Dev Host MCP ist ein lokaler Helfer für KI-Programmierassistenten. Statt große Dateien vollständig zu lesen, kann der Client Symbole suchen, die Repository-Struktur analysieren und gezielte Zeilenbereiche abrufen. Änderungen sind über einen separaten Freigabeprozess möglich.

## 1. Voraussetzungen

Node.js 24+, Git und empfohlen ripgrep:

```sh
node --version
git --version
rg --version
```

Node.js: [nodejs.org](https://nodejs.org/); Git: [git-scm.com](https://git-scm.com/). ripgrep installieren: Windows `winget install BurntSushi.ripgrep.MSVC`, macOS `brew install ripgrep`, Debian/Ubuntu `sudo apt install ripgrep`. Optionale Funktionen: `npm install -g repomix @ast-grep/cli`; Serena/LSP separat installieren.

## 2. Installation

Windows:

```powershell
git clone https://github.com/drahulskyiandrii-cpu/OMOI-devhost-mcp-public.git C:\work\devhost-mcp
cd C:\work\devhost-mcp
npm ci
$env:OMOI_PROJECT_ROOT = "C:\work\myproject"
$env:OMOI_DEV_HOST_STATE_DIR = "C:\work\myproject\.devhost-state"
node tools/omoi-dev-host/cli.mjs project_doctor
```

Linux/macOS:

```sh
git clone https://github.com/drahulskyiandrii-cpu/OMOI-devhost-mcp-public.git ~/devhost-mcp
cd ~/devhost-mcp
npm ci
export OMOI_PROJECT_ROOT=/absolute/path/to/your/project
export OMOI_DEV_HOST_STATE_DIR=/absolute/path/to/private/state
node tools/omoi-dev-host/cli.mjs project_doctor
```

Beispielpfade ersetzen. Nur vertrauenswürdige Projekte verwenden; Zustandsverzeichnisse nicht veröffentlichen. Ein Git-Projekt muss kein Node-Projekt sein.

## 3. Client anschließen und prüfen

Die [Client-Übersicht](clients/README.de.md) enthält 24 Anleitungen. Das Startkommando verweist auf `tools/omoi-dev-host-mcp/server.mjs`. Projektpfad und Zustandsverzeichnis in der Client-Konfiguration setzen, anschließend neu laden.

`project_doctor` liefert strukturierte Informationen zu Projekt und Werkzeugen. Im Chat des Clients z. B. anfordern:

> Rufe project_state und context_index_status über devhost-mcp auf. Nenne den Branch, headSha und freshness.

Branch und Worktree müssen dem Ziel entsprechen. `stale: false` und passende Index-Metadaten sind Hinweise auf Aktualität, kein Nachweis der Korrektheit sämtlicher Ergebnisse.

## 4. Sichere Dateiänderungen

`prepare_project_write` legt einen Vorschlag mit ID und 30 Minuten Gültigkeit an; der Arbeitsbaum bleibt unverändert. Im gleichen Projekt-/Zustandskontext lokal prüfen:

```sh
node tools/omoi-dev-host/approve-write.mjs --status
node tools/omoi-dev-host/approve-write.mjs <proposalId>
node tools/omoi-dev-host/approve-write.mjs --reject <proposalId>
```

Die zweite Zeile zeigt den Vorschlag zur Prüfung; nur bewusst mit `APPROVE <erste-8-Zeichen-der-ID>` bestätigen. Die dritte Zeile ist eine alternative Ablehnung, kein obligatorischer weiterer Schritt. Erst nach Freigabe kann `apply_project_write` einen genehmigten, unveränderten Vorschlag anwenden. Ein Rollback überschreibt keine zwischenzeitlich geänderte Datei. Siehe [Sicherheit](security.de.md).

## 5. Häufige Probleme

| Problem | Abhilfe |
| --- | --- |
| rg nicht gefunden | ripgrep installieren und Terminal/Editor neu starten; begrenzter lokaler Fallback kann verfügbar sein. |
| Branch ohne ausgecheckten Worktree | `OMOI_PROJECT_BRANCH` entfernen oder passenden Worktree auschecken. |
| Globales npm-Verzeichnis/Repomix fehlt | Repomix installieren bzw. `OMOI_GLOBAL_NPM_ROOT` setzen. |
| `lexical-fallback` | Backend nicht verfügbar/fehlgeschlagen; Ergebnisse gezielt prüfen. Serena bei Bedarf konfigurieren. |
| Absoluter Pfad oder Pfad außerhalb des Projekts | Werkzeugargument relativ zum gewählten Projekt angeben, ohne `..`. |
| Falsches Projekt oder stale-Index | Projektziel und `freshness` prüfen, ggf. Index neu aktualisieren. |

## 6. Installation testen

```sh
npm test
npm run smoke
npm run benchmark
```

[Prüfergebnisse](verification.de.md) · [Konfiguration](configuration.de.md)
