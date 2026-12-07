# Claude Code – Kurzregeln

[English](CLAUDE.md) · **Deutsch** · [Übersicht](README.de.md)

[Agentenregeln](AGENTS.de.md) und [Agentenleitfaden](docs/for-agents.de.md) beachten.

1. Reihenfolge: `project_state` → `repo_map`/`context_bundle` → `exact_search`/`find_symbol`/`symbol_overview` → `related_tests`/`impact_context` → `read_range`.
2. Nur projektrelative Pfade, keine absoluten Pfade und keine Traversal-Segmente.
3. `freshness.stale`, `headSha`, `indexedSha` und `truncated` prüfen; unvollständige Suche eingrenzen.
4. Native Bearbeitungswerkzeuge im eigenen Arbeitsbaum nutzen; Schreibvorschläge nur auf ausdrücklichen Auftrag.
5. Relevante Tests und `npm test` ausführen.
