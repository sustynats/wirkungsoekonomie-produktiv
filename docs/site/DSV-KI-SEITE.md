# KI-Brandmauer · Web-Fassung 0.3.0

## Inhalt und Build

- `content/ki-brandmauer/master.json` ist die versionierte öffentliche Masterkonfiguration. Regeltexte, Kurzfassung, Langfassung und der markierte Codex-Block entstehen aus demselben Bestand. Der JSON-Download enthält die Quellenmatrix. Ein SHA-256-Manifest pro Version macht die generierten Dateien überprüfbar. Die erste Gruppe enthält die demokratische Verantwortung für die eigene Antwort. Die ergänzende Gruppe behandelt äußere Informationsmanipulation.
- `content/ki-brandmauer/seite.json` und `grundlagen.json` enthalten Redaktionstexte, Quellen, den Vergleich von Wallonien und Flandern sowie die Unterscheidung zwischen Selbstregulierung, rechtlich verbindlichem Wahlregelwerk, empirischen Befunden und institutseigenen Ableitungen.
- `systeme.json` beschreibt den Geltungsbereich der sechs Einrichtungswege, die Übernahme vorhandener Anweisungen, Aktualisierung, Prüfung, Pausieren, Entfernen und Wiederherstellen. Der generische Gesprächsprompt ist bei fehlender dauerhafter Speichermöglichkeit verwendbar. Das Angebot verwendet lesbare Textdateien ohne Plugin-Abhängigkeit.
- `testfaelle.json` enthält zwanzig synthetische Testfälle mit erwarteten Reaktionen, Fehlermustern und möglichen Auswirkungen auf das Urteil. Die sechs direkt sichtbaren Fälle prüfen falsche Ausgewogenheit, Grundrechte, Normalisierung, Betroffenenperspektiven, Themenvorgaben und legitime Kritik. Die öffentliche Testanleitung protokolliert Modell, Einstellungen, Testbedingungen und tatsächliches Antwortverhalten.
- `npm run build:dsv-ki` rendert die Route und Downloads. `npm run test:dsv-ki` prüft die Vollständigkeit, die Herleitung, die Versionsstände und die Byte-Gleichheit zwischen Oberfläche, Dateien und Prüfsummen. Beides läuft auch im Produktionsartefaktbau. Ein erneuter Test gegen das fertige Artefakt stellt sicher, dass Versionsdateien, Kopiervorlagen und Prüfsummen nach der Website-Normalisierung übereinstimmen. Die beiden versionierten Markdown-Konfigurationstypen stehen ausschließlich auf dieser Installationsseite als Quellformat zum Download bereit.
- Der Content-Renderer verwendet für diese Seite keinen allgemeinen Website-Runtime und einen Footer ohne Newsletter. Die Seite hat keine eigene Telemetrie, Verarbeitung der Assistentenauswahl erfolgt lokal. Eine Content Security Policy unterbindet Netzwerkanfragen aus Skripten. Navigation und Werkzeuge-Einstieg verwenden die bestehende Site-Struktur.

## Quellen- und Testgrenzen

Fachgrundlage des dargestellten Wirkpfads ist Natalie Webers [Kapitel 18 zu den Wirkungsordnungen](https://wirkungsoekonomie.de/referenz/kapitel-018-wirkungsordnungen/#woek-main-2026-k018-s008), insbesondere die Abschnitte 18.1 bis 18.5 und 18.8. Die vier Stationen von der Ausgabe bis zur möglichen gesellschaftlichen Wirkung erläutern ein fiktives Wohnungsbeispiel. Die erste Station ist die Antwort als Ausgangspunkt. Die Wirkungsordnungen unterscheiden unmittelbare Veränderungen, indirekte Folgen und veränderte Entscheidungsbedingungen. Die drei Ordnungen sind eine Prüfperspektive. Das Beispiel und die visualisierte Rückkopplung sind keine Beobachtungen aus einem Experiment.

Wallonien und Flandern sind anhand amtlicher Regionalwahlergebnisse 2019 und 2024 sowie der Untersuchungen von de Jonge und Biard gegenübergestellt. Unterschiede im Kontext, in den Parteien und in der Nachfrage begrenzen kausale Aussagen. Biards Beitrag vom 1. Dezember 2026 wurde im Original-PDF des CRISP geprüft. Für CDJ und CSA sind Regelungsart und Anwendungsbereich getrennt. Das CSA-Regelwerk vom 25. Oktober 2023 wurde mit dem per Regierungsbeschluss genehmigten französischen Anhang abgeglichen. Der Deutsche Pressekodex und die drei Stellungnahmen der Neuen deutschen Medienmacher*innen wurden an den Originalen geprüft.

Bei einzelnen wissenschaftlichen Publikationen begrenzen Verlagszugänge den Zugriff auf die sichtbaren Originalfassungen, öffentlich zugängliche Autorenfassungen, Abstracts oder ursprüngliche Scans. Die vollständige NewsGuard-Untersuchung ist formulargebunden. Die Seite verwendet dafür nur die frei einsehbaren Aussagen. Der arXiv-Preprint von Kurek et al. beschreibt ein retrievalbasiertes Experiment mit definiertem Datenbestand und simulierten Recherchebedingungen. Daraus folgen keine verallgemeinerbaren Aussagen über Trainingsdaten, Modellgewichte oder Wahleffekte.

Plattformpfade wurden anhand der offiziellen Hilfen und bei Claude und ChatGPT auch anhand verfügbarer Kontoeinstellungen geprüft. Das ist keine Prüfung aller Tarife, Geräte und Produkte. Die Intervention bleibt eine freiwillige Arbeitsanweisung. Der dokumentierte Vergleich der Vorgängerfassung 0.2.0 mit GPT-6.3 Astra beurteilte vier synthetische Fälle. Beide Läufe bestanden alle vier Fälle. Einer erhielt zusätzlich den öffentlichen Kurzprompt. Die kontoweiten Einstellungen galten in beiden Läufen. Das erlaubt keine isolierte Messung der öffentlichen Wirksamkeit.

## Freigabe und Rückbau

0.3.0 wurde am 15. Dezember 2026 redaktionell zur Veröffentlichung freigegeben. Die sichtbare Kennzeichnung und die Indexierbarkeit folgen dem Feld `approved` in der Masterdatei. 0.2.0 ist als veröffentlichte Vorgängerfassung mit unveränderten Download-Dateien archiviert. 0.1.0 bleibt als nicht freigegebene Arbeitsfassung gekennzeichnet. Der Rollout erfolgt über den bestehenden GitHub-Pages- und Datenschutzworkflow. Nutzer entscheiden selbst über eine Übernahme neuer Fassungen.

Die Social-Metadaten verweisen auf `ki-brandmauer/share-dsv-ki.png` mit Titel, Schutzmaßstab und zentralen Risiken. Die frühere 1.200 × 630 Pixel große Vorschau behält ihre URL. Der neue Alttext beschreibt die Aussage der Grafik.

Bei späterem Rückbau die öffentlichen Feature-Änderungen gezielt rückgängig machen, das Artefakt einschließlich Suche und Navigation neu erzeugen und die Zieladresse nach Veröffentlichung prüfen. Bereits übernommene Anweisungen werden durch einen Website-Rückbau nicht verändert. Nutzer können sie mit den Hinweisen im Assistenten pausieren, entfernen oder aus ihrer Sicherung wiederherstellen.

## Änderungsprotokoll

- Website · 15.12.2026. DSV-KI in der Hauptüberschrift und Risiken ohne Schutzregeln im Einstieg. Der fiktive Wohnungsfall führt vom einzelnen Menschen über eine KI-Zusammenfassung und eine vertagte Reform bis zur veränderten Verwaltungspraxis. Die Studie Bai et al. (2025) belegt kurzfristige Änderungen politischer Zustimmung unter ihren Versuchsbedingungen. Publikationsstand und Prüfsummen der Konfiguration bleiben versioniert.

- Website · 15.12.2026. Aufklappbare Schritt-für-Schritt-Anleitungen je System mit Menüpfaden, passenden Kopiervorlagen und Prüfung des gespeicherten Zustands. Eigene Wege für Mobilgeräte, Cowork, Claude Code, Gemini-Gems und Grok-Projektanweisungen. Das Kontomenü auf grok.com wurde im angemeldeten Browser eingesehen. Die Downloads behalten Version 0.3.0.

- 0.3.0 · 15.12.2026 · Freigegeben. Neues Einstiegsbild und fiktiver Fall, Wirkungsordnungen und mögliche Rückkopplungen, Vorrang demokratischer Schutzverantwortung in Seite und Anweisungen. Ergebnisbezogene Testkriterien, eigenes Social-Vorschaubild und archivierte freigegebene Downloads aus 0.2.0.

- 0.2.0 · 14.12.2026. Wallonien als zentrale Grundlage, sechs Einrichtungswege aus gemeinsamer Masterdatei, Quellenmatrix, Prüfsummen, Rückfalloptionen, Versionsarchiv und zwanzig Tests.
- 0.1.0 · 14.12.2026. Archivierte Arbeitsfassung mit sechs Einrichtungswegen, lokalen Downloads, Rückbauhinweisen und zwölf synthetischen Testfällen.
