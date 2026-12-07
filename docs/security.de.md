# Sicherheitsmodell v0.5.0

[English](security.md) · **Deutsch** · [Übersicht](../README.de.md)

## 1. Lokaler Transport

Der MCP-Server nutzt ausschließlich lokalen stdio-Transport (`StdioServerTransport`), öffnet keinen TCP-/HTTP-Port und erzeugt keinen öffentlichen Tunnel. Der Transport selbst sendet keine externen Anfragen; der Client, optionale Werkzeuge und Projektprüfskripte können eigene Netzwerk- und Dateizugriffe durchführen.

## 2. Projektpfadbegrenzung

Kernwerkzeuge lösen relative Pfade gegen das ausgewählte Projektziel auf. `PROJECT_WRITE` prüft Schreibziele zusätzlich kanonisch. Absolute Pfade, Traversal-Segmente (`..`, `.`) und Windows Alternate Data Streams (`file.txt:stream`) werden abgelehnt. `fs.realpath` und Pfadprüfung sollen symbolische Links und Junctions außerhalb des Projektstamms verhindern. Dies ist keine vollständige Betriebssystem-Sandbox.

## 3. Leseorientierte Werkzeuge und erlaubte Prüfungen

25 von 28 Werkzeugen tragen `readOnlyHint: true`. `verify_subsystem` führt nur festgelegte Prüfsuiten aus; keine beliebigen Shell-Befehle oder Argumente. Prüfungen können aber npm-Skripte oder anderen projektgesteuerten Code ausführen. Nur vertrauenswürdige Projekte verbinden. Unter Windows validiert der Adapter Argumente für Kommando-Wrapper anhand einer Zeichen-Allowlist (`/^[A-Za-z0-9@._:\\/=+-]+$/`). Der Serena/LSP-Adapter beschränkt `read_only: true` auf `find_symbol`, `find_referencing_symbols`, `get_symbols_overview` und `get_diagnostics`.

## 4. Gesperrte Schreibziele

- Verwaltete Ordner: `.git`, `node_modules`, `dist`, `out`, `.serena/cache/` und `.serena/logs/`.
- Sensitive Namen: `.env`, `.env.*`, `.npmrc`, `.yarnrc`, `.pypirc`, `.netrc`, `credentials*`, `secret*`, `secrets*`.
- SSH-Schlüssel: `id_rsa*`, `id_dsa*`, `id_ecdsa*`, `id_ed25519*`; Zertifikate/Container: `*.pem`, `*.key`, `*.pfx`, `*.p12`, `*.kdbx`.
- Windows-Gerätenamen: CON, PRN, AUX, NUL, COM1–COM9, LPT1–LPT9.

Diese Regeln gelten insbesondere für Schreibvorschläge und sind kein vollständiger Geheimnisfilter für alle Lesezugriffe.

## 5. Lokale Schreibfreigabe (PROJECT_WRITE)

1. `prepare_project_write` prüft Pfad und UTF-8-Inhalt (max. 2 MiB), optional `expectedBaseSha256`. Vorschlag unter `<stateDir>/write-proposals/<proposalId>`, gültig 30 Minuten; Arbeitsbaum bleibt unverändert.
2. Der lokale Benutzer prüft den Diff über `node tools/omoi-dev-host/approve-write.mjs <proposalId>` und bestätigt bewusst mit `APPROVE <erste-8-Zeichen>`. MCP-Argumente oder Chat können die Freigabe nicht erteilen.
3. `apply_project_write` verlangt `status === 'approved'`, gültige Frist und passenden Basis-Hash. Anwendung über temporäre Datei im gleichen Verzeichnis und atomare Umbenennung.
4. `rollback_project_write` stellt die Bytes aus `base.bin` nur wieder her, wenn der Inhalt weiterhin `proposed.bin` entspricht.

## 6. Audit und Index

`context-index-v1.json` enthält Datei-Hashes, Symbolnamen/-typen, Zeilen und Importkanten, keinen vollständigen Quelltext. `audit.jsonl` protokolliert Zeitpunkt, Werkzeug, Dauer, 16-stellige SHA-256-Argument-Fingerprints und weitere Betriebsmetadaten. Audit, Capability-Index und Schreibvorschläge können sensible Informationen enthalten und müssen privat bleiben. Keine Rohprotokolle veröffentlichen; benutzereigene Zustandsverzeichnisse einsetzen.

## 7. Grenzen

Profilziele und Worktrees sind implementiert; Hintergrund-Git-Synchronisierung nicht. Automatisierte Tests und Gitleaks sind kein vollständiger Sicherheitsnachweis. [Schwachstellen melden](../SECURITY.de.md).
