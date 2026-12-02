import fs from "node:fs";
import path from "node:path";
import { renderSiteHeader, renderSiteFooter } from "../lib/site-shell.mjs";

const settings = JSON.parse(fs.readFileSync("content/publications/einkommensrevision/hinweise.json","utf8"));
const current = "/referenz/einkommensrevision/";
const clean = page=>page.replace(/\n?<!-- einkommensrevision-2026:start -->[\s\S]*?<!-- einkommensrevision-2026:end -->\n?/g,"");
const esc = value=>value.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");
const anchor = (href,label)=>`<a href="${esc(href)}">${esc(label)}</a>`;
const note = (text,label="Einkommensrevision vom 2. Dezember 2026",target=current)=>
  `\n<!-- einkommensrevision-2026:start -->\n<aside class="section" aria-label="Fachlicher Stand zum Wirkungseinkommen"><div class="callout"><p><strong>${label}</strong></p><p>${esc(text)}</p><p>${anchor(target,"Aktuellen Fachstand, Rechenwege und offene Fragen lesen")}</p></div></aside>\n<!-- einkommensrevision-2026:end -->\n`;
const precision = "Der individuelle Grundanspruch bleibt erhalten. Seine Höhe wird aus menschlichem Bedarf, gesicherter Finanzierung und realer Versorgung hergeleitet. Die früheren 2.000 Euro gehören zum historischen Vergleich.";
function addNote(file,text,historical=false,prepend=false, target=current) {
  if(!fs.existsSync(file)) throw new Error("Fehlender Pfad der Einkommensrevision: "+file);
  const old=fs.readFileSync(file,"utf8");
  const source=clean(old);
  const updated=historical
    ? source.replace(/[ \t]*<main\b/i,match=>note(text,"Historischer Fachstand",target)+match)
    : source.replace(prepend ? /<\/h1>/i : /<\/main>/i,match=>prepend ? match+note(text,undefined,target) : note(text,undefined,target)+match);
  if(!updated.includes("einkommensrevision-2026:start")) throw new Error("Einfügepunkt fehlt: "+file);
  if(updated!==old) fs.writeFileSync(file,updated);
}
for (const file of settings.active) addNote(file,precision,false,file !== "index.html");
for (const lecture of ["052","053","048"]) {
  addNote(`bibliothek/studienskripte/v4/woek-g-base-${lecture}/index.html`, "Diese zitierfähige Skriptfassung wird durch den neuen Fachstand ergänzt. Für die heutige Lehre gilt die dreiteilige Einkommensarchitektur. Im neuen Rechenbeispiel werden Bedarf, Finanzierung und Versorgung getrennt geprüft.",false,true,current+"#lehre");
}
for (const [file,description] of Object.entries(settings.specificText)) addNote(file,description,false,true);
for (const file of settings.archive) addNote(file,"Diese Fassung dokumentiert einen früheren Entwicklungsstand. "+precision,true);
for (const name of settings.archiveReaderPrefixes) {
  const root=path.join("bibliothek/eintraege",name);
  for(const entry of fs.readdirSync(root,{recursive:true,withFileTypes:true})) {
    if(entry.isFile() && entry.name==="index.html") {
      addNote(path.join(entry.parentPath,entry.name),"Die zitierfähige Fassung bildet einen früheren Entwicklungsstand ab. Die aktuellen Auszahlungsregeln, Finanzierungspfade und Schutzgrenzen sind im neuen Fachstand erläutert.",true);
    }
  }
}
for (const [chapter,text] of Object.entries(settings.chapterNotes)) {
  const relative = fs.readdirSync("referenz").find(name=>name.startsWith("kapitel-"+chapter+"-"));
  if(!relative) throw new Error("Buchkapitel fehlt: "+chapter);
  addNote(path.join("referenz",relative,"index.html"),text,false,true);
}
const fundingPortal="wirkungsfelder/finanzsystem-kapital/finanzierbarkeit-wirkungsfonds/index.html";
const fundingPage=fs.readFileSync(fundingPortal,"utf8");
const currentFundingPage=fundingPage
  .replace('<h3 class="card-title">Wirkungsumsatzsteuer</h3><p class="card-text">Koppelt Produktwirkung an Steuer- und Preisrückkopplung.</p>','<h3 class="card-title">Produktwirkungssteuer</h3><p class="card-text">Die eigenständige Produktwirkungssteuer wird getrennt von der geltenden Mehrwertsteuer gerechnet.</p>')
  .replace('href="../../../werkzeuge/wirkungsumsatzsteuer/">Methodik lesen</a>', 'href="/bibliothek/wirkungssteuer-wstg-3-0/">Entwurf lesen</a>');
if(currentFundingPage!==fundingPage) fs.writeFileSync(fundingPortal,currentFundingPage);
const calculators = {
  einkommen:[current+"#rechner","Grunddividende und verfügbare Finanzierung berechnen","/vision/dein-leben/#haushalt","Wirkungseinkommen und Ausgaben für einen Haushalt vergleichen"],
  automatisierung:[current+"#vergleich","Sektorale Modellrechnung und tatsächliche Fondsflüsse prüfen","/vision/simulator/#automatisierung","Nettoertrag aus Automatisierung und Verwendung durchrechnen"],
  rente:[current+"#recht","Bestehende Ansprüche und Finanzierungsfragen verstehen","/vision/simulator/#rente","Erworbene Ansprüche und Ergänzungen im Rentenrechner vergleichen"],
  fonds:[current+"#rechner","Nettomittel und Entlastung zusammen berechnen","/vision/simulator/#kapitalfonds","Erträge, Rücklagen und freie Auszahlung im Fonds vergleichen"]
};
for (const [file,title,id] of settings.routedCalculators) {
  const old=fs.readFileSync(file,"utf8");
  const [tool,toolLabel,additional,additionalLabel] = calculators[id];
  const summary=id==="rente"?"Die Grunddividende ist im Modell ein lebenslanger Anspruch. Eine mögliche Ergänzung im Alter wird getrennt von erworbenen Ansprüchen und notwendiger Unterstützung geprüft.":precision;
  const body=`<main data-search-content>
      <section class="hero compact-hero"><h1>${esc(title)}</h1><p class="hero-subtitle">Aktueller Einstieg nach der Einkommensrevision vom 2. Dezember 2026.</p></section>
      <section class="section" id="rechner"><h2>Was der Rechner zeigt</h2><p>${esc(summary)}</p>
      <p>${anchor(tool,toolLabel)}</p><p>${anchor(additional,additionalLabel)}</p></section>
      <section class="section"><h2>Fachliche Grundlagen</h2><p>${anchor("/bibliothek/woek-begriffsleitfaden-fuehrend/","WÖk-Begriffsleitfaden führend v1.8")}</p></section>
      <section class="section"><h2>Früherer Rechenstand</h2><p>Die älteren fachlichen Konzepte und Modellbeispiele bleiben in der Bibliothek und im Fachverlauf zitierbar.</p><p>${id==="rente"?anchor("/bibliothek/wp-rente/","Früheres Arbeitspapier zur Wirkungsrente"):anchor("/bibliothek/wp-einkommen/","Früheres Arbeitspapier zum Wirkungseinkommen")}</p></section>
    </main>`;
  const base=file.startsWith("fuer/")?"../":"../../";
  const updated=old.replace(/<main\b[^>]*>[\s\S]*?<\/main>/i,body)
    .replace(/(<meta (?:name|property)="(?:description|search_description|og:description|twitter:description)" content=")[^"]*(")/g,(_match,start,end)=>start+esc(summary)+end)
    .replace(/<header class="site-header"[\s\S]*?<\/header>/u,renderSiteHeader(base))
    .replace(/<footer class="footer"[\s\S]*?<\/footer>/u,renderSiteFooter(base).split("</footer>")[0]+"</footer>");
  if(!updated.includes(anchor(tool,toolLabel))) throw new Error("Rechnereinstieg fehlt: "+file);
  if(updated!==old) fs.writeFileSync(file,updated);
}
console.log("Standhinweise und aktive Rechnereinstiege für die Einkommensrevision erzeugt.");
