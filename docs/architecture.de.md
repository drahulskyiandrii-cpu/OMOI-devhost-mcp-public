# Architektur von Dev Host MCP v0.5.0

[English](architecture.md) · **Deutsch** · [Übersicht](../README.de.md)

## Aufbau

```text
KI-Client (Claude Code, Codex, Gemini CLI, OpenCode, ...)
                    |
              MCP / stdio (JSON-RPC)
                    |
          server.mjs (28 Werkzeuge, Zod)
                    |
        router.mjs (Projekt / Worktree)
                    |
          core.mjs (Werkzeug-Handler)
            /         |            \
  Kontextindex     Suchadapter     Schreibrichtlinie
  TS/JS, Imports   rg, Serena      Vorschlag, Freigabe,
  Repo Map         ast-grep        Anwendung, Rollback
  Repomix
```

## Zentrale Module

1. `tools/omoi-dev-host-mcp/server.mjs` registriert 28 Werkzeuge und übergibt die Anfragen über den Router an den Kern. stdin- und Elternprozess-Überwachung verhindern verwaiste Prozesse; der öffentliche Server benötigt keinen privaten OMOI-Artefaktspeicher.
2. `project-target.mjs` und `router.mjs` lösen Projektstamm und konfigurierte Worktrees auf. Der Startbranch wird über `git worktree list --porcelain` ermittelt.
3. `freshness.mjs` koordiniert Git-/Index-Aktualitätsprüfungen je Ziel. Relevante Antworten enthalten `headSha`, `indexedSha`, Branch, Worktree, Warnungen und `stale`; Git-Änderungen während der Aktualisierung können einen erneuten Versuch auslösen.
4. `context-engine.mjs` indiziert versionierte .ts, .tsx, .js, .jsx, .mjs und .cjs (bis 10.000 Dateien, 2 MiB je Datei). Metadatenprüfung und SHA-256/AST-Verarbeitung vermeiden unnötiges Parsen. Die TypeScript-Compiler-API (`ts.createSourceFile`) ermittelt Symbole und relative bzw. über tsconfig/jsconfig aufgelöste Importe. Der Index speichert Metadaten, keine vollständigen Quelltexte. Gewichtete Karten, Auswirkungsgraphen, Tests und Diff-Symbolzuordnung nutzen den Index; Repomix erstellt begrenzte Kontextpakete.
5. `tools/omoi-dev-host-mcp/serena-call.mjs` erlaubt nur vier LSP-Lesewerkzeuge: `find_symbol`, `find_referencing_symbols`, `get_symbols_overview`, `get_diagnostics`. `find_symbol` nutzt standardmäßig den Index; `precise: true` fordert Serena an. Fehler bzw. fehlende Backends werden durch einen gekennzeichneten lexikalischen Fallback behandelt.
6. `write-policy.mjs` verwaltet Vorschläge, lokale Freigabe, atomare Anwendung und konfliktgeprüftes Rollback. `state-directory.mjs` vereinheitlicht benutzerlokale Zustandspfade.
7. `core.mjs` validiert Projektpfade, ruft erlaubte Adapter auf und protokolliert Argument-Fingerprints und Betriebsmetadaten.

## Profile, Ziele und zusätzliche Werkzeuge

Version-1-Profile werden aus `OMOI_DEVHOST_PROFILE`, `profile.json` im Zustandsverzeichnis oder `.devhost.json` geladen. `list_targets` zeigt Ziele an. `advanced` registriert 28 Werkzeuge, `default` 10 (siehe [Werkzeugreferenz](../README.de.md)). `capability` sucht und lädt Skills, Regeln und erweiterte Werkzeuge bei Bedarf.

`autoSync` ist ein akzeptiertes Profilfeld, aber kein laufender Hintergrund-Sync. `document_search` und `read_document_section` sind nicht als MCP-Werkzeuge registriert.

## Schreibvorgang

`prepare_project_write` speichert UTF-8-Inhalt und Diff. Erst nach Freigabe über `approve-write.mjs` wird `apply_project_write` bei passenden Hashes ausgeführt. `rollback_project_write` stellt die ursprünglichen Bytes nur wieder her, wenn die aktuelle Datei noch dem angewandten Vorschlag entspricht. Details: [Sicherheit](security.de.md).
