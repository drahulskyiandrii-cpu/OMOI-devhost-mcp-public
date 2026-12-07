# Leitfaden für KI-Programmieragenten

[English](for-agents.md) · **Deutsch** · [Übersicht](../README.de.md)

## 1. Empfohlener Ablauf

1. `project_state`: `root`, `git.branch`, `git.headSha`, `git.dirty` und `freshness` prüfen. Für breite Orientierung `repo_map` (z. B. Budget 1500–4000) oder `context_bundle` verwenden.
2. `exact_search` für Literale, Schlüssel und Fehlermeldungen; `find_symbol` für Symboldefinitionen (lokaler Index, optional `precise: true` für Serena/LSP), `find_references` für Referenzen, `symbol_overview` für Symbolbäume, `structural_search` für AST-Muster in JS/TS.
3. Vor Änderungen `impact_context`, `related_tests` und bei Git-Änderungen `changed_symbols` oder `git_diff` nutzen.
4. Mit `read_range` gezielt relative Pfade und Zeilen lesen (standardmäßig 80, maximal 400 pro Aufruf); `read_ranges` bündelt bis zu acht Bereiche.
5. `verify_subsystem` nur für erlaubte Prüfungen in vertrauenswürdigen Projekten verwenden.

## 2. Werkzeugauswahl

| Ziel | Werkzeug |
| --- | --- |
| Branch, Commit, Arbeitsbaum | `project_state`, `git_status` |
| Architektur und relevante Dateien | `repo_map`, `context_bundle` |
| Zeichenfolge, Konfigurationsschlüssel | `exact_search` |
| Definition, Funktionskörper | `find_symbol` |
| Verwendungen | `find_references` (Fallback kennzeichnen) |
| Funktionen/Klassen einer Datei | `symbol_overview` |
| AST-Muster | `structural_search` |
| Tests, Abhängigkeiten | `related_tests`, `impact_context` |
| Zeilen N bis M | `read_range` |
| Git-Diff | `git_diff`, `changed_symbols` |
| Kontextpaket für 1–40 Pfade | `build_context_pack` |

Vollständige Parameter: [Werkzeugreferenz](../README.de.md).

## 3. Git- und Index-Aktualität

`freshness` wird bei relevanten Kernantworten angehängt. `capability` und andere spezielle Antworten können eine eigene Struktur haben.

```json
{
  "freshness": {
    "headSha": "48e86b5d529ac3ddbd4c5bb546af3fc027e2a767",
    "indexedSha": "48e86b5d529ac3ddbd4c5bb546af3fc027e2a767",
    "stale": false,
    "worktree": "C:\\work\\myproject",
    "branch": "main",
    "behindOriginMain": false,
    "warnings": []
  }
}
```

`stale: false` und `headSha === indexedSha` weisen auf Übereinstimmung mit Git-HEAD hin. `stale: true` kann auf Git-Änderungen während der Aktualisierung oder Indexfehler (`refreshError`) hinweisen; erneut prüfen, bei Bedarf `refresh_context_index` mit `force: true`. `behindOriginMain` basiert auf lokalen Remote-Refs, nicht auf einem garantierten aktuellen Remote-Abruf. Worktree und Branch stets abgleichen.

## 4. Vollständigkeit und Paginierung

```json
{
  "offset": 0,
  "limit": 50,
  "returned": 50,
  "capturedMatches": 120,
  "totalMatches": 120,
  "totalMatchesExact": true,
  "perFileCapMaybeReached": false,
  "hasMore": true,
  "nextOffset": 50,
  "truncated": false,
  "hardLimit": 500,
  "hardLimitReached": false
}
```

`hasMore` und `nextOffset` paginieren nur erfasste Treffer (max. 500). Wird `maxPerFile` erreicht, kann auch bei genau N Treffern keine Vollständigkeit zugesichert werden: `perFileCapMaybeReached: true`, `totalMatches: null`, `totalMatchesExact: false` und `truncated: true`. `hasMore: false` bedeutet nicht zwingend vollständig. Bei unvollständiger Suche `scope` eingrenzen oder `maxPerFile` erhöhen.

`git_diff` paginiert Patchzeilen (Standard 200, `limit` 1–1000, `offset` bis 1.000.000), enthält Datei-/Statistikübersicht und erlaubt gezielte `path`-Filter.

## 5. Nicht zulässige Arbeitsweisen

- Keine absoluten Werkzeugpfade oder `..`. Projektrelative Pfade wie `src/app.ts` verwenden.
- Große Dateien nicht in einer Schleife vollständig laden; erst Symbol/Suchtreffer lokalisieren, dann gezielt lesen.
- Schreibwerkzeuge nur auf ausdrückliche Anweisung nutzen. Lokale native Dateibearbeitung bleibt möglich, darf aber die beabsichtigte Freigaberichtlinie nicht umgehen.
- Sensitive Pfade nicht lesen oder schreiben. `PROJECT_WRITE` blockiert u. a. .env, private Schlüssel, Credentials und .git. Der Lesefilter ist nicht vollständig.
- `lexical-fallback` nicht als semantischen Beweis ausgeben; mehrdeutige Ergebnisse mit `read_range` oder `impact_context` prüfen.
- Keine Geheimnisse, Rohprotokolle oder privaten Quelltext in veröffentlichte Artefakte übernehmen.

[Client-Anleitungen](clients/README.de.md) · [Sicherheit](security.de.md)
