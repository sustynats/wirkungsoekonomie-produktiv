# Vision 2040

Version 0.1.0 vom 2. Dezember 2026. Integriertes sektorales Szenariomodell mit amtlichem Ausgangsjahr und modellierten Annahmen.

- Mit `npm run build:vision` Seiten, Datenexporte, Sitemap-Einträge und historischen Steuerhinweis erzeugen.
- Mit `npm run test:vision` Preisrechnung, Fonds, Sektorsalden, Stresslauf, Haushalts- und Beispielrechner, Quellenanker und Routen prüfen.
- Daten im Modellregister enthalten die amtlichen Tupel und Abgrenzungen. Szenarioannahmen in `assumptions.json` sind selbst gesetzte Testwerte, mit Ausnahme der dort ausdrücklich referenzierten Konventionen.
- `legacy-tax.json` dokumentiert gesichtete öffentliche Fundstellen. Die alte Werkzeugadresse zeigt die aktuelle Erläuterung. Historische Veröffentlichungen erhalten Hinweise im Webrahmen, ohne Download-Dateien neu zu schreiben.
- Das Quartierbild ist eine generierte Illustration einer möglichen Zukunft, erstellt für dieses Projekt mit OpenAI ImageGen.
- Der Modellkern verwendet keine personenbezogenen Daten. Beispielprofile und Eingaben der Hausrechnung bleiben im Browser. Teilbare Links gehören ausschließlich zum nationalen Modell. Numerische Beispiele in den Fachseiten sind als Modellfälle gekennzeichnet.
- Die Szenarien modellieren aggregierte Kapazität. Branchen-, Energie-, Gesundheits- und Bildungsmodelle sind noch nicht empirisch gekoppelt. Buchhalterische Gegenbuchung allein ergibt keine vollständige nationale Sektorenrechnung. Verteilungs- und verhaltensbezogene Validierung, Rechtsgutachten zum konkreten Steuertatbestand, kausale NWI-/IOI-Anwendung für Gesamtdeutschland sowie Folgeerhebungen je Themengebiet bleiben offen.
- `Vision.html` und auf case-sensitiven Dateisystemen `Vision/index.html` verweisen auf die kanonische Kleinbuchstabenroute. Die Legacy-Auditdatei und Quelltexte liegen außerhalb der veröffentlichten Werkzeuge; `vision/modell.json` ist der öffentliche Export.
