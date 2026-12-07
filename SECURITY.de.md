# Sicherheitsrichtlinie

[English](SECURITY.md) · **Deutsch** · [Übersicht](README.de.md)

Unterstützt: Version 0.5.x. Versionen vor 0.5.0 werden nicht unterstützt.

Der lokale stdio-Server öffnet keinen Netzwerklistener. Projektpfade werden validiert; 25 Werkzeuge haben Lese-Annotationen. Erlaubte Prüfungen können projektgesteuerte Skripte ausführen: nur vertrauenswürdige Repositories verwenden. Schreibvorschläge benötigen lokale Freigabe und unveränderte Hashes; sensitive Schreibziele sind gesperrt. Das Audit verwendet Argument-Fingerprints und Betriebsmetadaten; Zustandsdaten privat behandeln. Kein vollständiger Geheimnisfilter oder OS-Sandbox.

Details: [Sicherheitsmodell](docs/security.de.md).

## Schwachstellen melden

Keine öffentlichen Issues mit Exploit-Details oder Geheimnissen eröffnen. Die private Schwachstellenmeldung von GitHub verwenden, sofern aktiviert (Registerkarte Security). Falls nicht verfügbar, eine Kontaktanfrage ohne sensible technische Details eröffnen und einen privaten Meldeweg mit dem Maintainer vereinbaren. Minimale Reproduktion, Betriebssystem, Node-Version (`node --version`), betroffene Dev-Host-Version und Werkzeug angeben. Daten zuvor anonymisieren.
