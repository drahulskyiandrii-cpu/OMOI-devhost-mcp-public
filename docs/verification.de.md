# Release-Prüfung

[English](verification.md) · **Deutsch** · [Übersicht](../README.de.md)

GitHub Actions testet die Standalone-Version unter Windows und Ubuntu mit temporären Repositories und getrennten Zustandsverzeichnissen. CI umfasst Abhängigkeitsaudit, SHA-256-geprüften Gitleaks-Scan von Git-Historie und versionierten Dateien, stdio-MCP-Smoke-Test und Offline-Benchmark.

## Lokal reproduzieren

```sh
npm ci
npm audit --omit=dev
npm test
npm run smoke
npm run benchmark
```

## Client-Prüfungen am 07.12.2026

| Client | Version | Ergebnis |
| --- | --- | --- |
| Claude Code | 2.1.322 | Lokaler stdio-Status: verbunden |
| Codex CLI | 0.167.0-alpha.3.2 | App-Server erkennt alle 28 Werkzeuge |
| OpenCode | 1.19.5 | MCP-Serverliste: verbunden |

Verbindungs-/Erkennungsprüfungen, keine vollständigen LLM-Aufgaben oder Token-Benchmarks. Der direkte MCP-Smoke-Test ruft `project_doctor`, `exact_search`, `project_state` auf und prüft das Inventar. Andere Client-Anleitungen sind Konfigurationsreferenzen, keine Zertifizierung. Antigravity wurde nicht separat mit dem öffentlichen Kandidaten verbunden. ChatGPT Web ist kein direkter lokaler stdio-Client; keine öffentliche Netzwerkbrücke. Physische macOS-Laufzeit nicht separat getestet.

Der Datei-Symlink-Test unter Windows kann bei fehlenden Betriebssystemrechten übersprungen werden; ein separater Verzeichnis-Junction-Test prüft die entsprechende Verzeichnisgrenze. Automatisierte Scanner und Tests ersetzen kein vollständiges Sicherheitsaudit.
