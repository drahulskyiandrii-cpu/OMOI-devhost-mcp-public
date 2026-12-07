# Leistung und reproduzierbare Messungen

[English](benchmarks.md) · **Deutsch** · [Übersicht](../README.de.md)

Dev Host reduziert potenziell die an einen Agenten zurückgegebenen Kontextdaten. Die Wirkung hängt von Aufgabe, Werkzeugwahl, Repository, Modell und Cache ab. Es gibt keine allgemeingültige Token-Einsparungsquote.

## Funktionsprüfungen wiederholen

```sh
npm ci
npm test
npm run smoke
```

Die Tests verwenden temporäre Git-Repositories: begrenzte Lesevorgänge, Suchvollständigkeit, inkrementeller Index, Worktree-Isolation, parallele Anfragen und freigabepflichtige Schreibvorgänge.

## Eigene A/B-Messung

Für Baseline (normale Such-/Lesewerkzeuge) und Dev Host denselben Commit, dasselbe Modell, dieselben Anweisungen und Aufgaben verwenden. Reihenfolge wechseln, kalte und warme Durchläufe trennen. Korrektheit, echte Provider-Eingabe-/Ausgabetokens, Cache-Tokens, Laufzeit, Werkzeugaufrufe, Fehler und Antwortgröße erfassen. Wiederholungen mit Median/Spannweite, Client-/Modellversion und Repository-Revision dokumentieren. Zeichen geteilt durch vier ergeben keine gemessenen Provider-Tokens.

```sh
node tools/omoi-dev-host/report.mjs --file /absolute/path/to/audit.jsonl --json
```

Separates Zustandsverzeichnis verwenden. Nur geprüfte anonymisierte Ergebnisse veröffentlichen, keine Rohprotokolle, privaten Repository-Daten, Quelltextausschnitte oder Zugangsdaten.

## Historische Messungen

Die [anonymisierte Audit-Zusammenfassung](../benchmarks/historical-audit-summary.json) enthält 61.518 Aufrufe verschiedener interner Versionen und Aufgaben zwischen 26.09.2026 und 07.12.2026. Zählungen enthalten Fehler und abgelehnte Vorgänge; Zeitperzentile beziehen sich nur auf erfolgreiche Aufrufe. Kein A/B-Tokenvergleich und keine Leistungsgarantie für diese Version.

## Historischer Codex-Vergleich (React)

| Fall | Eingabetokens Baseline | Eingabetokens Dev Host | Reduktion | Nicht gecacht Baseline | Nicht gecacht Dev Host |
| --- | ---: | ---: | ---: | ---: | ---: |
| H07 | 67.351 | 50.233 | 25,42 % | 1.943 | 20.665 |
| L01 | 50.129 | 20.467 | 59,17 % | 849 | 7.539 |

Zwei erhaltene anonymisierte Parser-Fixture-Paare, kein repräsentativer Durchschnitt. Gesamt-Eingabetokens sinken, nicht gecachte Eingabetokens steigen in beiden Fällen. L01 enthält beidseitig ein Fehlerereignis. Korrektheit, vergleichbarer Cache, Modellversion, Laufzeit und Kosten sind dadurch nicht unabhängig belegt. Keine Kosteneinsparung behauptet. [Numerische Beobachtungen](../benchmarks/historical-codex-react.json).

## Offline-Benchmark: begrenztes Lesen

```sh
npm ci
npm run benchmark
```

Deterministische Git-Fixture mit 2.000 Zeilen; 11 Zeilen werden bei jedem Aufruf mit einem unabhängigen Lesevorgang verglichen. Gemessen werden Bytes des vollständigen Textes, eines konventionell begrenzten Lesevorgangs und des MCP-Ergebnis-JSONs sowie erste und warme MCP-Latenzen. Kein LLM oder API-Schlüssel erforderlich.

[Beispielmessung](../benchmarks/bounded-read-sample.json): 111.991 Bytes vollständiger Text, 606 Bytes begrenzter Text, 1.039 Bytes MCP-Ergebnis-JSON. Gegenüber dem vollständigen Text 99,072 % weniger Bytes; direktes begrenztes Lesen bleibt kleiner. Keine Aussage über Modell-Tokens, Tool-Schema-Overhead oder allgemeine Beschleunigung.
