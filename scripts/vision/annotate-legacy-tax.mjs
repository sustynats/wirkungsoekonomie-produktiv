import fs from "node:fs";
import { renderSiteHeader, renderSiteFooter } from "../lib/site-shell.mjs";

const root = new URL("../../", import.meta.url);
const audit = JSON.parse(fs.readFileSync(new URL("content/vision/legacy-tax.json",root)));
const intro = "Standhinweis vom 2. Dezember 2026. Die Vision belässt die Mehrwertsteuersätze bei den geltenden Produktkategorien. Eine eigenständige Produktwirkungssteuer würde gesetzlich eingeführt und grundsätzlich einmal erhoben. Fachliche Klassifizierung und gesetzliche Tarifsetzung sind getrennt.";
const currentLink = '<a href="/vision/wirkungssteuer/">Aktuelle Wirkungssteuerarchitektur und Rechtsprüfung</a>';

for (const [route,role] of audit) {
  if (role === "Bestehender Prüfpfad" || role === "Einstiegsseite") continue;
  const url = new URL(route.endsWith("/") ? route+"index.html" : route,root);
  if (!fs.existsSync(url)) continue;
  const before = fs.readFileSync(url,"utf8");
  const journal = route.startsWith("blog/");
  if (!journal && before.includes("data-vision-tax-note")) continue;
  const type = role === "Themenportal" ? "Die verlinkten älteren Produktsteuerkonzepte dokumentieren die Entwicklung der WÖk."
    : role === "Referenzentwurf WStG 3.0" ? "Der Entwurf von 2026 dokumentiert auch eine damals diskutierte langfristige EU-Option. Die Vision verwendet den eigenständigen Produktsteuerpfad."
    : "Diese Fassung dokumentiert einen früheren Entwicklungsstand.";
  const notice = `<aside class="section" data-vision-tax-note aria-label="Standhinweis zur Produktwirkungssteuer"><div class="callout"><p><strong>Wirkungssteuer in Vision 2040</strong></p><p>${type} ${intro}</p><p>${currentLink}</p></div></aside>`;
  // A dated Journal PDF uses <main> as its source. The online edition notice
  // is publication context and sits before the original, versioned article.
  const after = journal
    ? before.replace(/<aside class="section" data-vision-tax-note[\s\S]*?<\/aside>/i,"").replace(/<main\b/i,notice+"<main")
    : before.replace(/(<\/h1>[\s\S]*?<\/section>)/i,"$1"+notice);
  if (before !== after) fs.writeFileSync(url,after);
}

const pensionHub = "wirkungsfelder/rente-soziale-sicherung/";
const pensionPages = [pensionHub+"index.html", ...[
  "konzept", "dossier", "dossiers", "detailkonzepte", "lebenswirkungs-konto", "lebenswirkungs-faktor",
  "basisrente-wuerdesicherung", "wirkungsrente-generationenvertrag", "renten-impact-fonds", "care-bildung-ehrenamt",
  "recht-datenschutz-korrektur", "politische-umsetzung", "automatisierung-sozialabgaben", "betriebliche-private-vorsorge"
].map(slug=>pensionHub+slug+"/index.html"), "fuer/rente.html", "erleben/wirkungsrenten-rechner/index.html"];
for (const relative of pensionPages) {
  const file = new URL(relative,root);
  const old = fs.readFileSync(file,"utf8");
  const historic = relative !== pensionHub+"index.html";
  const passage = historic ? "Die hier erläuterten persönlichen Faktoren, Konten und Rechenformeln dokumentieren einen früheren Entwicklungsstand. " : "";
  const notice = `<aside class="section" data-vision-pension-note aria-label="Standhinweis zur Wirkungsrente"><div class="callout"><p><strong>Wirkungsrente in Vision 2040</strong></p><p>${passage}Die Grunddividende bleibt im Zielmodell lebenslang bestehen. Die Wirkungsrente ergänzt erworbene Ansprüche und die Grunddividende. Sie setzt tätigkeitsbezogene, rechtlich überprüfbare Kriterien voraus. Historische persönliche Wirkungsfaktoren und individuelle Wirkungskonten gehören nicht zu diesem Modell.</p><p><a href="/vision/rente/">Aktuelles Modell und offene Rechtsfragen zur Wirkungsrente</a> · <a href="/vision/simulator/#rente">Aktueller Szenariorechner</a></p></div></aside>`;
  let updated = old.replace(/<aside class="section" data-vision-pension-note[\s\S]*?<\/aside>/i,"");
  updated = updated.replace(/(<\/h1>[\s\S]*?<\/section>)/i,"$1"+notice);
  if (!updated.includes("data-vision-pension-note")) throw new Error("Einfügepunkt für Rentenhinweis fehlt: "+relative);
  if (relative === "fuer/rente.html") {
    updated = updated.replace("Diese Seite erklärt die aktuelle Systematik der Wirkungsökonomie.", "Diese Fassung dokumentiert einen früheren Entwicklungsstand der Wirkungsrente.")
      .replace("Wirkungsrente als Modellrechnung</h2>", "Historische Modellrechnung</h2>")
      .replace("Arbeitsformel nach Master: keine Leistungszusage, keine finale gesetzliche oder fiskalische Bewertung.", `Diese frühere Berechnung bleibt zur Einordnung dokumentiert. <a href="/vision/simulator/#rente">Das aktuelle Szenario zur Wirkungsrente durchrechnen</a>.`);
  }
  if (relative.startsWith("erleben/")) {
    updated = updated.replace(/<title>[^<]+<\/title>/i,"<title>Historischer Wirkungsrenten-Rechner | Wirkungsökonomie</title>")
      .replace(/<h1>Wirkungsrenten-Rechner<\/h1>/i,"<h1>Historischer Wirkungsrenten-Rechner</h1>");
  }
  if (updated !== old) fs.writeFileSync(file,updated);
}

const route = "werkzeuge/wirkungsumsatzsteuer/";
const url = new URL(route+"index.html",root);
const existing = fs.readFileSync(url,"utf8");
const canonical = 'https://wirkungsoekonomie.de/'+route;
const updated = existing
  .replace(/<title>[^<]+<\/title>/u,"<title>Produktwirkungssteuer | Wirkungsökonomie</title>")
  .replace(/<meta name="description" content="[^"]*">/u,'<meta name="description" content="Eigenständige Produktwirkungssteuer als Modell. Die Mehrwertsteuersätze gelten je Produktkategorie weiter.">')
  .replace(/(<meta name="search_title" content=")[^"]*/u,"$1Produktwirkungssteuer")
  .replace(/(<meta (?:name|property)="(?:og:title|twitter:title)" content=")[^"]*/gu,"$1Produktwirkungssteuer")
  .replace(/(<meta (?:name|property)="(?:search_description|og:description|twitter:description)" content=")[^"]*/gu,"$1Eigenständige Produktwirkungssteuer, Wirkungsermittlung, Rechtsrahmen und Preisrechnung.")
  .replace(/<main\b[^>]*>[\s\S]*?<\/main>/u,`<main data-search-content>
      <section class="hero compact-hero"><nav class="breadcrumb" aria-label="Brotkrumennavigation"><a href="../../werkzeuge/">Praxis &amp; Tools</a><span aria-hidden="true"> / </span><span>Produktwirkungssteuer</span></nav>
      <h1>Produktwirkungssteuer</h1><p class="hero-subtitle">Eigenständiges steuerliches Instrument im Entwurf. Die Umsatzsteuersätze gelten weiter nach Produktkategorie.</p></section>
      <section class="section"><h2>Vom Wirkungsnachweis zum Preis</h2><p>Produktscorecards, WÖk-IDs und die Reverse Merit Order dokumentieren Wirkung und Schutzgrenzen. Erst ein gesetzliches Modul regelt Steuergegenstand, Bemessungsgrundlage, Tarif, Erhebung und Rechtsbehelfe. Das Produktsteuerszenario unterstellt die einmalige Erhebung beim definierten Inverkehrbringen. Eine separate Verbraucherentlastung kann den tatsächlichen Aufwand wirksam senken.</p>
      <p>${currentLink}</p><p><a href="/vision/simulator/#produktsteuer">Preise, Weitergabe und Aufkommen simulieren</a></p></section>
      <section class="section" data-vision-tax-note><h2>Historischer Modellstand</h2><p>Die Bezeichnung Wirkungsumsatzsteuer, eine wirkungsabhängige Mehrwertsteuer und Wirkungsvorsteuer beschreiben frühere Modellstände. Originalfassungen und der Referenzentwurf bleiben zitierbar.</p><p><a href="/werkstatt/leitlinien/wustg/">Historische WUStG-Leitlinien</a> · <a href="/bibliothek/wirkungssteuer-wstg-3-0/">WStG 3.0</a></p></section>
    </main>`)
  .replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/gu,`<script type="application/ld+json">${JSON.stringify({"@context":"https://schema.org","@type":"WebPage",name:"Produktwirkungssteuer",url:canonical})}</script>`);
const result = updated.replace(/<header class="site-header"[\s\S]*?<\/header>/u,renderSiteHeader("../../"))
  .replace(/<footer class="footer"[\s\S]*?<\/footer>/u,renderSiteFooter("../../").split("</footer>")[0]+"</footer>");
if (result !== existing) fs.writeFileSync(url,result);
