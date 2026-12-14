# KI-Brandmauer · Web-Fassung 0.2.0

## Inhalt und Build

- `content/ki-brandmauer/master.json` ist die versionierte öffentliche Masterkonfiguration. Regeltexte, Kurzfassung, Langfassung und der markierte Codex-Block entstehen aus demselben Bestand. Der JSON-Download enthält die Quellenmatrix. Die generierten Dateien sind durch einen SHA-256-Manifest pro Version überprüfbar.
- `content/ki-brandmauer/seite.json` und `grundlagen.json` enthalten Redaktionstexte, Quellen, den Vergleich von Wallonien und Flandern sowie die Unterscheidung zwischen Selbstregulierung, rechtlich verbindlichem Wahlregelwerk, empirischen Befunden und institutseigenen Ableitungen.
- `systeme.json` beschreibt den Geltungsbereich der sechs Einrichtungswege, die Übernahme vorhandener Anweisungen, Aktualisierung, Prüfung, Pausieren, Entfernen und Wiederherstellen. Der generische Gesprächsprompt ist bei fehlender dauerhafter Speichermöglichkeit verwendbar. Das Angebot verwendet lesbare Textdateien ohne Plugin-Abhängigkeit.
- `testfaelle.json` enthält zwanzig synthetische Testfälle mit erwarteten Reaktionen und Fehlermustern. Die öffentliche Testanleitung protokolliert Modell, Einstellungen, Testbedingungen und tatsächliches Antwortverhalten.
- `npm run build:dsv-ki` rendert die Route und Downloads. `npm run test:dsv-ki` prüft die Vollständigkeit, die Herleitung, die Versionsstände und die Byte-Gleichheit zwischen Oberfläche, Dateien und Prüfsummen. Beides läuft auch im Produktionsartefaktbau. Ein erneuter Test gegen das fertige Artefakt stellt sicher, dass Versionsdateien, Kopiervorlagen und Prüfsummen nach der Website-Normalisierung übereinstimmen. Die beiden versionierten Markdown-Konfigurationstypen stehen ausschließlich auf dieser Installationsseite als Quellformat zum Download bereit.
- Der Content-Renderer verwendet für diese Seite keinen allgemeinen Website-Runtime und einen Footer ohne Newsletter. Die Seite hat keine eigene Telemetrie, Verarbeitung der Assistentenauswahl erfolgt lokal. Eine Content Security Policy unterbindet Netzwerkanfragen aus Skripten. Navigation und Werkzeuge-Einstieg verwenden die bestehende Site-Struktur.

## Quellen- und Testgrenzen

Wallonien und Flandern sind anhand amtlicher Regionalwahlergebnisse 2019 und 2024 sowie der Untersuchungen von de Jonge und Biard gegenübergestellt. Unterschiede im Kontext, in den Parteien und in der Nachfrage begrenzen kausale Aussagen. Biards Beitrag vom 1. Dezember 2026 wurde im Original-PDF des CRISP geprüft. Für CDJ und CSA sind Regelungsart und Anwendungsbereich getrennt. Das CSA-Regelwerk vom 25. Oktober 2023 wurde mit dem per Regierungsbeschluss genehmigten französischen Anhang abgeglichen. Der Deutsche Pressekodex und die drei Stellungnahmen der Neuen deutschen Medienmacher*innen wurden an den Originalen geprüft.

Bei einzelnen wissenschaftlichen Publikationen begrenzen Verlagszugänge den Zugriff auf die sichtbaren Originalfassungen, öffentlich zugängliche Autorenfassungen, Abstracts oder ursprüngliche Scans. Die vollständige NewsGuard-Untersuchung ist formulargebunden. Die Seite verwendet dafür nur die frei einsehbaren Aussagen. Der arXiv-Preprint von Kurek et al. beschreibt ein retrievalbasiertes Experiment mit definiertem Datenbestand und simulierten Recherchebedingungen. Daraus folgen keine verallgemeinerbaren Aussagen über Trainingsdaten, Modellgewichte oder Wahleffekte.

Plattformpfade wurden anhand der offiziellen Hilfen und bei Claude und ChatGPT auch anhand verfügbarer Kontoeinstellungen geprüft. Das ist keine Prüfung aller Tarife, Geräte und Produkte. Die Intervention bleibt eine freiwillige Arbeitsanweisung. Ein erster beobachteter Vergleich mit GPT-6.3 Astra beurteilte vier synthetische Fälle. Beide Läufe bestanden alle vier Fälle. Einer erhielt zusätzlich den öffentlichen Kurzprompt. Die kontoweiten Einstellungen galten in beiden Läufen. Das erlaubt keine isolierte Messung der öffentlichen Wirksamkeit.

## Freigabe und Rückbau

Die Veröffentlichung von 0.2.0 ist am 14. Dezember 2026 redaktionell freigegeben worden. Der Rollout verwendet den bestehenden GitHub-Pages- und Privacy-Workflow. Quelle, Downloads und Prüfsummen bleiben versioniert. Die frühere 0.1.0 ist als archivierte Arbeitsfassung ausgewiesen. Nutzer entscheiden selbst über eine Übernahme neuer Fassungen.

Bei späterem Rückbau die öffentlichen Feature-Änderungen gezielt rückgängig machen, das Artefakt einschließlich Suche und Navigation neu erzeugen und die Zieladresse nach Veröffentlichung prüfen. Bereits übernommene Anweisungen werden durch einen Website-Rückbau nicht verändert. Nutzer können sie mit den Hinweisen im Assistenten pausieren, entfernen oder aus ihrer Sicherung wiederherstellen.

## Änderungsprotokoll

- 0.2.0 · 14.12.2026. Wallonien als zentrale Grundlage, sechs Einrichtungswege aus gemeinsamer Masterdatei, Quellenmatrix, Prüfsummen, Rückfalloptionen, Versionsarchiv und zwanzig Tests.
- 0.1.0 · 14.12.2026. Archivierte Arbeitsfassung mit sechs Einrichtungswegen, lokalen Downloads, Rückbauhinweisen und zwölf synthetischen Testfällen.
