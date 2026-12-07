# Anweisungen für KI-Programmieragenten

[English](AGENTS.md) · **Deutsch** · [Übersicht](README.de.md)

Die maßgebliche technische Agentenanweisung steht in [AGENTS.md](AGENTS.md). Diese Fassung ist ihre deutsche Erläuterung.

1. `project_state` zuerst: Projekt, Branch, HEAD, Dirty-Status und `freshness`.
2. `context_bundle` / `repo_map` für kompakte Orientierung.
3. `exact_search`, `find_symbol`, `find_references`, `symbol_overview` oder `structural_search` zum Lokalisieren; bei `truncated: true` keine Vollständigkeit behaupten.
4. `impact_context`, `related_tests`, `changed_symbols` vor Änderungen.
5. `read_range`: relative Pfade und höchstens 400 Zeilen je Aufruf.
6. Im eigenen Arbeitsbaum native Bearbeitungswerkzeuge verwenden; `PROJECT_WRITE` nur bei explizitem Auftrag und lokaler Freigabe.

Node.js 24+ (ESM/.mjs). Kern: `core.mjs`, `context-engine.mjs`, `freshness.mjs`, `project-target.mjs`, `write-policy.mjs` unter `tools/omoi-dev-host/` und `tools/omoi-dev-host-mcp/server.mjs`. Tests: `npm test`, `npm run smoke`. Keine Geheimnisse protokollieren, Pfadbegrenzung und Freigabe nicht schwächen.

[Ausführlicher Agentenleitfaden](docs/for-agents.de.md) · [Entwicklung](CONTRIBUTING.de.md)
