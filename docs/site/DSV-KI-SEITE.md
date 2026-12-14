# Demokratische Schutzverantwortung KI · Web-Fassung 0.1.0

## Inhalt und Build

- `content/ki-brandmauer/seite.json` enthält redaktionelle Texte und Originalfundstellen.
- `content/ki-brandmauer/systeme.json` führt sechs Plattformprofile mit geprüftem Dokumentationsstand.
- `content/ki-brandmauer/prompts/` enthält Kurz- und Langfassung. Der markierte Codex-Block entsteht aus der Langfassung.
- `content/ki-brandmauer/testfaelle.json` enthält zwölf synthetische Testfälle. Die Seite zeigt drei davon an.
- `npm run build:dsv-ki` rendert die Route und ihre Downloads aus den Quelldateien. `npm run test:dsv-ki` prüft Version, Vollständigkeit, Quellenmarker sowie Kopier- und Download-Gleichheit.
- Die Seite verwendet den vorhandenen Content-Renderer. Für diesen Aufruf wählt er den Footer ohne Newsletter und lädt den allgemeinen Website-Runtime nicht. Der Assistent lädt zwei lokale Skripte und begrenzt Netzwerkanfragen per Content Security Policy.
- `assets/data/navigation.json` und der Portal-Generator integrieren den Einstieg unter Praxis & Tools. Suchmetadaten und Canonical sind vorbereitet. Die unfreigegebene Vorschau hat `noindex, nofollow` und steht daher außerhalb des Suchindexes und der Sitemap.

## Quellen- und Testgrenzen

NewsGuard: Öffentliche Ergebnisdarstellung geöffnet. Der ausführliche Bericht verlangt eine Formularabgabe, daher keine weitergehenden Aussagen zur Methode. Der Preprint von Kurek et al. misst Quellenabruf in einem anderen Design. Die Web-Fassung vermeidet Schlüsse auf einen allgemeinen Fehleranteil, Modellübernahmen oder Wahleffekte.

Für die belgischen Redaktionsregeln gilt der Originalbeschluss des CDJ vom 7. Juli 2023, Prinzip 4 und Umsetzung 2 und 3.1. §- oder Gesetzesgeltung für Chatbots leitet die Seite daraus nicht ab. Die gesichteten Publikationen der Wirkungsökonomie bleiben unverändert.

Der Claude-Webpfad wurde im angemeldeten Konto geprüft. Für ChatGPT, Codex, Gemini und Grok sind die geltenden Hilfeseiten bzw. lokale Codex-Konfiguration die Grundlage. Diese Web-Fassung weist keinen vollständigen Funktionstest aller Konto-, Tarif- und Gerätevarianten aus. Grok verweist auf den Gesprächsprompt. Modellvergleiche mit und ohne öffentliche Konfiguration stehen aus.

## Release und Rückbau

Erst nach redaktioneller Freigabe den Vorschauhinweis und `noindex, nofollow` in der Quelle entfernen und neu generieren. Die bestehenden Such-, Sitemap-, Navigations- und Artefaktprüfungen der Website ausführen. Im freigegebenen Artefakt Langfassung und Codex-Markdown herunterladen und ihren Inhalt gegen die sichtbare Fassung verifizieren. Für diese beiden Versionstexte sind referenzgebundene Markdown-Downloads im bestehenden Artefakt-Pruner berücksichtigt.

Der öffentliche Rollout folgt dem bestehenden GitHub-Pages- und Privacy-Workflow. Nach Freigabe die Live-URL, Verlinkung aus Praxis & Tools, Auffindbarkeit und Downloads verifizieren. Für einen Rückbau den Feature-Commit gezielt revertieren und die gemeinsame Suche sowie das Artefakt neu generieren. Bereits bezogene Nutzeranweisungen müssen in den jeweiligen KI-Systemen getrennt entfernt werden.

## Changelog

- 0.1.0 · 14.12.2026. Eigenständige Seitenvorschau, sechs Einrichtungswege, lokale Downloads, Rückbau pro System, nachvollziehbare Quellen und zwölf synthetische Testfälle.
