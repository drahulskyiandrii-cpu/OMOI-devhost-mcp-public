# Dev Host MCP (`devhost-mcp`) – Deutsche Dokumentation

[English](README.md) · **Deutsch** · [Русский](README.ru.md)

Ein lokaler **MCP-Server** für kontextsparende Code-Navigation, präzise Suche, inkrementelle Symbolindizierung und kontrollierte Dateiänderungen. Dev Host unterstützt KI-Programmierassistenten bei der Arbeit mit großen Git-Repositories, ohne stets ganze Dateien in das Kontextfenster zu laden.

[Installation](docs/for-people.de.md) · [Agentenleitfaden](docs/for-agents.de.md) · [Konfiguration](docs/configuration.de.md) · [Architektur](docs/architecture.de.md) · [Sicherheit](docs/security.de.md) · [Benchmarks](docs/benchmarks.de.md) · [Prüfergebnisse](docs/verification.de.md)

## Ziel und Funktionsweise

KI-Agenten wiederholen häufig breite Suchanfragen und laden große Dateien vollständig. Dev Host stellt stattdessen strukturierte, begrenzte Informationen bereit:

- `repo_map` priorisiert Symbole und Importbeziehungen innerhalb eines Kontextbudgets.
- `exact_search` liefert paginierte Suchtreffer mit Angaben zur Vollständigkeit; `read_range` liest gezielte Zeilenbereiche.
- Der inkrementelle JavaScript-/TypeScript-Index überprüft Dateiänderungen und Git-Aktualität, statt bei jeder Anfrage alle Dateien neu zu analysieren.
- Der lokale stdio-Transport öffnet keinen Netzwerkport. 25 von 28 Werkzeugen tragen Lese-Annotationen; Dateiänderungen benötigen eine lokale Freigabe. Prüfskripte können jedoch projektgesteuerten Code ausführen. Dev Host ist keine Betriebssystem-Sandbox.

## Funktionsumfang von v0.5.0

- 28 MCP-Werkzeuge über `@modelcontextprotocol/sdk`, wahlweise 10 im Profil `default`.
- Inkrementeller Kontextindex (`context-index-v1.json`) mit TypeScript-Compiler-API; Symbole, Zeilenbereiche, Hashes und Importkanten statt vollständiger Quelltexte.
- Abhängigkeitsgewichtete Repository-Karte, kompakte Kontextpakete und optionale Repomix-Integration.
- Exakte Suche mit `ripgrep` und begrenzten Ergebnissen; ohne ripgrep steht ein lokaler Fallback zur Verfügung.
- Symbolsuche standardmäßig im lokalen Index; `precise: true` fordert Serena/LSP an. Ein lexikalischer Fallback wird gekennzeichnet.
- Strukturelle AST-Suche mit optionalem `ast-grep`, Änderungs- und Auswirkungsanalyse sowie Ermittlung zugehöriger Tests.
- Auswahl konfigurierter Projekte und Git-Worktrees; Metadaten zur Aktualität von Git und Index.
- Freigabepflichtige Schreibvorschläge, atomare Anwendung und konfliktgeprüftes Rollback.
- Beendigung des MCP-Prozesses beim Schließen von stdin bzw. beim Ende des Clientprozesses.

## Alle 28 MCP-Werkzeuge

| Werkzeug | Modus | Aufgabe und wichtige Parameter |
| --- | --- | --- |
| `list_targets` | Lesen | Konfigurierte Projekt- und Worktree-Ziele auflisten. |
| `project_state` | Lesen | Projektstamm, Version, Git-Branch, HEAD, Arbeitsbaum, Node und `freshness`. |
| `project_doctor` | Lesen | Werkzeugversionen, CPU/RAM, Audit-, Index- und Schreibstatus prüfen. |
| `subsystem_context` | Lesen | Kontext und priorisierte Karte eines Subsystems (`name`, `tokenBudget` 500–1600). |
| `exact_search` | Lesen | Exakte Suche (`query`, `scope`, `maxPerFile` 1–500, `limit` 1–200, `offset` 0–500), inkl. Vollständigkeit. |
| `find_symbol` | Lesen | Lokaler Symbolindex; `precise: true` für Serena/LSP; `query`, `scope`, `includeBody`, `includeInfo`, `substringMatching`, `maxMatches`. |
| `find_references` | Lesen | Symbolreferenzen über Serena/LSP mit lexikalischem Fallback (`query`, `scope`, `path`). |
| `symbol_overview` | Lesen | Symbolbaum einer Datei (`path`, `depth` 0–3). |
| `file_diagnostics` | Lesen | LSP-Diagnosen (`path`, `startLine`, `endLine`, `minSeverity` 1–4). |
| `context_index_status` | Lesen | Zustand und Aktualität des Kontextindex. |
| `refresh_context_index` | Indexpflege | Geänderte JS-/TS-Dateien indizieren; `force: true` erzwingt Neuaufbau. |
| `repo_map` | Lesen | Gewichtete Symbol-/Importkarte (`query`, `mentionedIdents`, `focusPaths`, `tokenBudget` 200–12000). |
| `changed_symbols` | Lesen | Git-Diff zwischen `base` und `target` auf geänderte Symbole abbilden (`forceIndex`). |
| `impact_context` | Lesen | Abhängigkeiten, abhängige Dateien und Tests (`symbol` oder `path`, `depth` 1–4, `tokenBudget` 200–12000). |
| `related_tests` | Lesen | Tests zu Symbol oder Datei über Importgraph, Namen und Suchtreffer finden. |
| `structural_search` | Lesen | AST-Mustersuche (`pattern`, `kind`, `language`: ts/tsx/js/jsx, `scope`, `maxMatches` 1–200). |
| `build_context_pack` | Lesen | Repomix-Paket für 1–40 indizierte Pfade (`paths`, `compress`, `tokenBudget` 500–30000, `style`, `lineNumbers`). |
| `context_bundle` | Lesen | Karte, Auswirkungen, Tests, Änderungen und Quelltextpaket (`tokenBudget` 1200–20000, `maxFiles` 1–12). |
| `project_write_status` | Lesen | Schreibrichtlinie und Vorschlagsstatus (`proposalId`). |
| `prepare_project_write` | Vorschlag | UTF-8-Dateiänderung vorbereiten (`path`, `content` bis 2 MiB, `expectedBaseSha256`). |
| `apply_project_write` | Freigabe | Lokal genehmigten Vorschlag bei unverändertem Basis-Hash anwenden. |
| `rollback_project_write` | Kontrolliert | Ursprüngliche Bytes wiederherstellen, sofern die angewandte Datei unverändert ist. |
| `read_range` | Lesen | Zeilenbereich (`path`, `start`, `end`), höchstens 400 Zeilen je Aufruf. |
| `read_ranges` | Lesen | Bis zu acht Zeilenbereiche (`ranges`). |
| `git_status` | Lesen | Branch, HEAD-SHA und Arbeitsbaumstatus. |
| `git_diff` | Lesen | Paginierter Diff (`staged`, `path`, `limit` 1–1000, `offset` 0–1000000) und Dateistatistik. |
| `verify_subsystem` | Prüfung | Erlaubte Prüfsuite (`name`); keine frei übergebenen Shell-Befehle, aber projektgesteuerte Skripte möglich. |
| `capability` | Lesen | Skills, Regeln und erweiterte Werkzeuge suchen/laden (`action`, `query`, `ids`/`file_paths`). |

Tokenbudgets beruhen auf lokalen Schätzwerten, nicht auf dem Tokenizer eines konkreten Modells. Sie begrenzen weder garantiert die abgerechneten Tokens noch die gesamte MCP-Antwort.

## Schnellstart

Voraussetzungen: Node.js 24+, Git; ripgrep empfohlen. Optional: `npm install -g repomix @ast-grep/cli` und eine passende Serena/LSP-Installation.

Windows (PowerShell):

```powershell
git clone https://github.com/drahulskyiandrii-cpu/OMOI-devhost-mcp-public.git C:\work\devhost-mcp
cd C:\work\devhost-mcp
npm ci
$env:OMOI_PROJECT_ROOT = "C:\work\myproject"
node tools/omoi-dev-host/cli.mjs project_doctor
```

Linux/macOS:

```sh
git clone https://github.com/drahulskyiandrii-cpu/OMOI-devhost-mcp-public.git ~/devhost-mcp
cd ~/devhost-mcp
npm ci
OMOI_PROJECT_ROOT=/absolute/path/to/your/project node tools/omoi-dev-host/cli.mjs project_doctor
```

Nur vertrauenswürdige Projekte verbinden; absolute Zielpfade und ein separates Zustandsverzeichnis je Projekt verwenden. Der lokale stdio-Server ist kein direkter ChatGPT-Web-Connector.

```sh
npm test
npm run smoke
npm run benchmark
```

## MCP-Clients verbinden

Die [24 deutschsprachigen Client-Anleitungen](docs/clients/README.de.md) enthalten die jeweiligen Konfigurationsdateien, kopierbare Beispiele und Verbindungstests. Pfade an die eigene Installation anpassen. Die Anleitungen sind keine Zertifizierung sämtlicher Clients. Aider wurde nicht als nativer MCP-Client getestet.

## Vergleich mit anderen Werkzeugen

| Werkzeug | Schwerpunkt | Unterschied zu Dev Host |
| --- | --- | --- |
| Serena | Semantische LSP-Navigation | Dev Host beschränkt Serena auf vier Lesewerkzeuge und ergänzt lokalen Index, Such-Fallback und Kontextpakete. |
| Aider Repo Map | Gewichtete Symbolkarte im Chat | Dev Host stellt Karte und Auswirkungsanalyse über MCP bereit. |
| Repomix | Zusammenfassen von Dateien | Dev Host wählt relevante Dateien anhand der Abhängigkeiten aus und begrenzt das Kontextbudget. |
| ast-grep | AST-Mustersuche | Über MCP mit begrenzten Treffern und Projektpfadprüfung verfügbar. |
| Sourcegraph / Zoekt | Repository-übergreifende Suche | Dev Host ist auf lokale Arbeitsbäume und einen lokalen stdio-Prozess ausgerichtet. |

## Sicherheit und Datenschutz

Schreibvorschläge ändern den Arbeitsbaum noch nicht. Die Anwendung erfordert lokale Freigabe und unveränderte Hashes. Sensitive Pfade, Schlüsseldateien und verwaltete Ordner sind für `PROJECT_WRITE` gesperrt. Die Lesefilter sind nicht vollständig. Das Audit-Protokoll enthält Argument-Fingerprints und Betriebsmetadaten; Zustandsdaten sind vertraulich zu behandeln. Der MCP-Transport führt keine Cloud-Anfragen aus, optionale Werkzeuge, Client und Projektprüfungen können jedoch eigene Netzwerkzugriffe durchführen.

Siehe [Sicherheitsmodell](docs/security.de.md) und [Meldung von Schwachstellen](SECURITY.de.md).

## Profile, Worktrees und häufige Fragen

Das Standardprofil ist `advanced` (28 Werkzeuge). `OMOI_DEV_HOST_PROFILE=default` stellt 10 bereit: `project_state`, `exact_search`, `read_ranges`, `read_range`, `capability`, `find_symbol`, `related_tests`, `git_diff`, `impact_context` und `list_targets`.

- Ohne Serena bleiben Index und lexikalische Suche verfügbar; Fallback-Ergebnisse sind gekennzeichnet.
- `freshness` zeigt die Git-/Index-Aktualität für relevante Antworten an. Bei veraltetem Index erneut prüfen.
- `OMOI_PROJECT_ROOT` und `OMOI_PROJECT_BRANCH` bestimmen das Startziel; konfigurierte Worktrees können über `worktree` ausgewählt werden.
- `autoSync` wird als Konfiguration akzeptiert, aber Hintergrundsynchronisierung ist nicht implementiert. `document_search` und `read_document_section` sind nicht registriert.

## Leistung und Nachweise

Die [Benchmarks](docs/benchmarks.de.md) enthalten historische Token-Beobachtungen und einen reproduzierbaren Offline-Test. Die [Prüfergebnisse](docs/verification.de.md) unterscheiden lokale Tests, CI und Client-Verbindungsprüfungen. Eine allgemeine Token- oder Kosteneinsparung wird nicht garantiert.

## Mitwirkung und Lizenz

[Entwicklungsleitfaden](CONTRIBUTING.de.md) · [Änderungsprotokoll](CHANGELOG.de.md) · [Agentenregeln](AGENTS.de.md)

MIT-Lizenz – maßgeblich ist der englische [Originaltext](LICENSE).
