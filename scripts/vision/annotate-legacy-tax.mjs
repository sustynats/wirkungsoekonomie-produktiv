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
  if (before.includes("data-vision-tax-note")) continue;
  const type = role === "Themenportal" ? "Die verlinkten älteren Produktsteuerkonzepte dokumentieren die Entwicklung der WÖk."
    : role === "Referenzentwurf WStG 3.0" ? "Der Entwurf von 2026 dokumentiert auch eine damals diskutierte langfristige EU-Option. Die Vision verwendet den eigenständigen Produktsteuerpfad."
    : "Diese Fassung dokumentiert einen früheren Entwicklungsstand.";
  const notice = `<aside class="section" data-vision-tax-note aria-label="Standhinweis zur Produktwirkungssteuer"><div class="callout"><p><strong>Wirkungssteuer in Vision 2040</strong></p><p>${type} ${intro}</p><p>${currentLink}</p></div></aside>`;
  const after = route.startsWith("blog/")
    ? before.replace(/(<section class="article-page"><div class="article-body">)/i,"$1"+notice)
    : before.replace(/(<\/h1>[\s\S]*?<\/section>)/i,"$1"+notice);
  if (before !== after) fs.writeFileSync(url,after);
}

const pensionHub = "wirkungsfelder/rente-soziale-sicherung/";
for (const suffix of ["","lebenswirkungs-konto/","lebenswirkungs-faktor/","basisrente-wuerdesicherung/"]) {
  const file = new URL(pensionHub+suffix+"index.html",root);
  const old = fs.readFileSync(file,"utf8");
  if (old.includes("data-vision-pension-note")) continue;
  const legacy = suffix ? "Diese Fassung dokumentiert einen früheren Entwicklungsstand. " : "";
  const notice = `<aside class="section" data-vision-pension-note aria-label="Standhinweis zur Wirkungsrente"><div class="callout"><p><strong>Wirkungsrente in Vision 2040</strong></p><p>${legacy}Die Grunddividende bleibt im Zielmodell lebenslang bestehen. Die Wirkungsrente ergänzt erworbene Ansprüche und die Grunddividende. Sie setzt tätigkeitsbezogene, rechtlich überprüfbare Kriterien voraus. Historische persönliche Wirkungsfaktoren und individuelle Wirkungskonten gehören nicht zu diesem Modell.</p><p><a href="/vision/rente/">Aktuelles Modell und offene Rechtsfragen zur Wirkungsrente</a></p></div></aside>`;
  const updated = old.replace(/(<\/h1>[\s\S]*?<\/section>)/i,"$1"+notice);
  if (updated === old) throw new Error("Einfügepunkt für Rentenhinweis fehlt: "+suffix);
  fs.writeFileSync(file,updated);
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
