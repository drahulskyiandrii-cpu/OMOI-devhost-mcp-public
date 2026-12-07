# Mitwirkung an Dev Host MCP

[English](CONTRIBUTING.md) · **Deutsch** · [Übersicht](README.de.md)

## Entwicklungsumgebung und Tests

Node.js 24+, Git, empfohlen ripgrep; optional Repomix, ast-grep und Serena. Abhängigkeiten anhand des Lockfiles installieren.

```sh
npm ci
npm test
npm run smoke
npm run benchmark
npm audit --omit=dev
```

Node-eigener Test-Runner (`node --test`). Vor jedem Pull Request relevante Einzeltests und die vollständige Suite ausführen.

## Entwicklungsregeln

- Abwärtskompatibilität: vorhandene Werkzeugnamen und Pflichtfelder nicht brechen; zusätzliche Parameter optional halten. `freshness` für entsprechende Kernantworten erhalten, Sonderformate berücksichtigen.
- Sicherheit: relative Pfade und `realpath`-Begrenzung beibehalten, keine ungefilterten Geheimnisse, Argumente oder Quelltexte protokollieren. Lokale Schreibfreigabe nicht umgehen.
- Tests: generische Pfade und temporäre Verzeichnisse (`os.tmpdir()`, `fs.mkdtemp`), keine privaten Daten.
- Dokumentation: implementierte und geplante Funktionen unterscheiden. Keine ungemessenen Leistungs- oder Sicherheitsversprechen.

## Übersetzungen

Englisch bleibt technische Referenz; deutsche Anleitungen werden parallel gepflegt. Bei Änderungen an Werkzeugen, Parametern, Sicherheitsgrenzen oder Installationsschritten die betroffenen deutschen Dokumente aktualisieren. Beispiele, Befehle, JSON-/TOML-/YAML-Schlüssel und technische Identifikatoren nicht übersetzen. Die russische README und relevante Verweise ebenfalls aktualisieren.
