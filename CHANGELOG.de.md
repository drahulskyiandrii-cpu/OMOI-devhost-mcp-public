# Änderungsprotokoll

[English](CHANGELOG.md) · **Deutsch** · [Übersicht](README.de.md)

## 0.5.0 – Aktuelle Version

- 28 MCP-Werkzeuge (Profil `default`: 10, `advanced`: 28).
- JSON-Profile, Projekt-/Worktree-Routing, Zielliste und Worker.
- Bedarfsgesteuerte Suche/Laden von Skills, Regeln und erweiterten Werkzeugen.
- Standardmäßig lokale Symbolsuche; optional Serena/LSP mit gekennzeichnetem lexikalischem Fallback.
- Englische, deutsche und russische Einstiegsdokumentation; deutsche Client- und Fachleitfäden.
- Vereinheitlichte benutzerlokale Zustandspfade, restriktive Verzeichniserstellung, aktualisierte Lockfile-Abhängigkeiten.
- Gitleaks-Historien-/Dateiscan in CI, zusätzlicher Directory-Junction-Test.
- Anonymisierte historische Messungen, Offline-Benchmark und dokumentierte Prüfgrenzen.

Nicht implementiert: `document_search`, `read_document_section` als MCP-Werkzeuge sowie Hintergrund-Git-Synchronisierung.

## Unveröffentlicht

Keine weiteren Änderungen eingetragen.

## 0.4.0 – Vorherige Version

- 25 stdio-MCP-Werkzeuge mit Annotationen und Prozessüberwachung.
- Inkrementeller JS-/TS-Index: Metadaten-/Hashprüfung, AST, Importgraph, PageRank-artige `repo_map`, `context_bundle`, `build_context_pack`.
- Auswirkungs-/Testanalyse, geänderte Symbole, AST-Suche und Indexstatus/-aktualisierung.
- Exakte paginierte Suche (limit 1–200, offset 0–500, max. 500 Treffer) mit Vollständigkeitsmetadaten.
- Serena/LSP mit vier erlaubten Lesewerkzeugen und lexikalischem Fallback.
- Git-Aktualitätsmetadaten und Branch-/Worktree-Auflösung.
- `PROJECT_WRITE`-Status, Vorschlag, Freigabe, Anwendung und Rollback mit kanonischen Pfadprüfungen und Audit-Fingerprints.
