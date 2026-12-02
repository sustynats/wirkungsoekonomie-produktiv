import fs from "node:fs";
import path from "node:path";
import { renderSiteHeader, renderSiteFooter } from "../lib/site-shell.mjs";
import { economy } from "../../assets/js/vision/model.mjs";
import { absolutePriceReversal } from "../../assets/js/woek-product-scenario.js";
import { consistency, filmBridge } from "../../content/vision/consistency.mjs";
import { fieldPages, routeLabels } from "../../content/vision/integration.mjs";
import { labs, householdInputs, households } from "../../assets/js/vision/labs.mjs";
import { topics, stages, economics } from "../../content/vision/topics.mjs";
import { legal, legalSources, roadmap, questions, research } from "../../content/vision/editorial.mjs";

const root = new URL("../../", import.meta.url);
const source = (name) => fs.readFileSync(new URL(name, root), "utf8");
const write = (name, value) => {
  const file = new URL(name, root);
  fs.mkdirSync(new URL("./", file), { recursive: true });
  fs.writeFileSync(file, value);
};
const data = JSON.parse(source("content/vision/data.json"));
const config = JSON.parse(source("content/vision/assumptions.json"));
const shirts = JSON.parse(source("content/examples/two-shirts-revision.json"));
const taxAudit = JSON.parse(source("content/vision/legacy-tax.json"));
const legalIndex = Object.fromEntries(legalSources.map(entry => [entry[0],entry]));
const domain = "https://wirkungsoekonomie.de";
const title = "Deutschland 2040 - Die neue Ordnung des Wohlstands";
const format = new Intl.NumberFormat("de-DE", {maximumFractionDigits:2});
const money = new Intl.NumberFormat("de-DE", {minimumFractionDigits:2,maximumFractionDigits:2});
const esc = (x) => String(x).replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");

const paths = {
  "/wirkungsfelder/wohnungsmarkt-und-stadtentwicklung/":"/wirkungsfelder/wohnen-stadt/",
  "/begriffe/nichtkompensation/":"/begriffe/nicht-kompensation/",
  "/begriffe/gegenfaktum/":"/vision/methodik/",
  "/parlament-info/":"https://parlament.wirkungsoekonomie.de/",
  "/folgencheck/":"/blog/folgencheck-statt-faktencheck-democracy-intelligence.html",
  "/begriffe/innovationsdividende/":"/referenz/innovationsdividende/",
  "/begriffe/gesellschaftliche-innovationsdividende/":"/referenz/innovationsdividende/"
};
const labelFor = {
  "https://parlament.wirkungsoekonomie.de/":"Parlamentsportal",
  "/bibliothek/woek-begriffsleitfaden-fuehrend/":"Führender Begriffsleitfaden",
  "/referenz/innovationsdividende/":"Innovationsdividende und gesellschaftliche Innovationsdividende",
  "/blog/folgencheck-statt-faktencheck-democracy-intelligence.html":"Folgencheck"
};
const external = (href) => {
  const route=paths[href] || href;
  const slug=route.split("/").filter(Boolean).at(-1).replace(/\.html$/,"").replace(/^kapitel-\d+-/,"").replaceAll("-"," ");
  return link(route,labelFor[route] || slug.charAt(0).toUpperCase()+slug.slice(1));
};
function link(href, label) { return `<a href="${esc(href)}">${esc(label)}</a>`; }
function section(title, content, id="") {
  return `<section class="v-section"${id?` id="${id}"`:""}><h2>${esc(title)}</h2>${content}</section>`;
}
function prose(text) { return `<p>${esc(text)}</p>`; }
function list(entries) { return `<ul>${entries.map(item=>`<li>${item}</li>`).join("")}</ul>`; }
function card(href, heading, body) {
  return `<a class="v-card" href="${esc(href)}"><h3>${esc(heading)} <span aria-hidden="true">↗</span></h3>${prose(body)}</a>`;
}
function readMore(heading, text) { return `<details class="v-details"><summary>${esc(heading)}</summary>${text}</details>`; }
function table(columns, rows) {
  const tag = (value) => `<td>${value}</td>`;
  return `<div class="v-scroll" tabindex="0" role="region" aria-label="Datentabelle"><table class="v-table"><thead><tr>${columns.map(item=>`<th scope="col">${esc(item)}</th>`).join("")}</tr></thead><tbody>${rows.map(([heading,...items])=>`<tr><th scope="row">${heading}</th>${items.map(tag).join("")}</tr>`).join("")}</tbody></table></div>`;
}
function sources(ids) {
  return list([...new Set(ids.split(",").filter(Boolean))].map(id=>{
    if(data[id]) return link("/vision/quellen/#"+id,data[id].label);
    if(legalIndex[id]) return link("/vision/quellen/#"+id,legalIndex[id][1]);
    throw new Error("Unbekannte Quelle "+id);
  }));
}
const shortcuts = [["/vision/","Vision"],["/vision/dein-leben/","Dein Leben"],["/vision/gesamtsystem/","Das System"],["/vision/simulator/","Labor"],["/vision/finanzierung/","Finanzierung"],["/vision/wissenschaft/","Wissenschaft"],["/vision/transformation/","Transformation"],["/vision/quellen/","Quellen"]];
const layers = [["/vision/","Erleben"],["/vision/#system","Verstehen"],["/vision/methodik/","Überprüfen"]];
const byPage = (items,route) => items.map(([url,label])=>`<a href="${url}"${url===route?' aria-current="page"':""}>${label}</a>`).join("");
const areaNav = (route) => `<nav class="v-nav" aria-label="Vision 2040">${byPage(shortcuts,route)}</nav><nav class="v-levels" aria-label="Vertiefung">${byPage(layers,route)}</nav>`;
function layout(slug, heading, description, body, scripts = false) {
  const route = "/vision/"+(slug?slug+"/":"");
  const social=domain+"/assets/img/vision/quartier.webp";
  const ogTitle = slug ? heading+" · Vision 2040" : title;
  const schema = JSON.stringify({"@context":"https://schema.org","@type":"WebPage",name:ogTitle,description,inLanguage:"de-DE",url:domain+route,
    isPartOf:{"@type":"WebSite",name:"Wirkungsökonomie",url:domain},image:social});
  const base = slug ? "../../" : "../";
  const shellHeader = renderSiteHeader(base);
  const shellFooter = renderSiteFooter(base);
  write(route.slice(1)+"index.html",`<!doctype html>
<html lang="de">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(ogTitle)}</title>
<meta name="description" content="${esc(description)}">
<meta name="search_title" content="${esc(ogTitle)}">
<meta name="search_description" content="${esc(description)}">
<meta name="search_section" content="Vision 2040">
<meta name="search_type" content="Szenariomodell">
<link rel="canonical" href="${domain+route}">
<meta property="og:type" content="website">
<meta property="og:locale" content="de_DE">
<meta property="og:title" content="${esc(ogTitle)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:image" content="${social}">
<meta property="og:image:alt" content="Illustriertes Stadtquartier mit Bäumen, Tram und Radwegen">
<meta property="og:url" content="${domain+route}">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="/assets/img/brand/favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="/assets/css/style.css">
<link rel="stylesheet" href="/assets/css/vision.css?v=${config.version}">
<script type="application/ld+json">${schema}</script>
</head>
<body>
${shellHeader}
<main id="vision-main" class="vision" data-search-content>
${slug?`${areaNav(route)}<header class="v-pagehead"><p class="v-kicker">Vision 2040 · Szenario</p><h1>${esc(heading)}</h1>${prose(description)}</header>`:""}
${body}
</main>
${shellFooter}
${scripts?'<script type="module" src="/assets/js/vision/main.mjs"></script>':""}
</body>
</html>
`);
}

const groupCards=[
  ["Erlebe deine Zukunft","/vision/dein-leben/","So könnte sich dein Alltag im Jahr 2040 verändern."],
  ["Entdecke die neue Ordnung","/vision/wirtschaft/","Warum sich bessere Lösungen für Menschen und Unternehmen rechnen könnten."],
  ["Rechne selbst nach","/vision/simulator/","Teste die Annahmen und sieh, wie sie das Ergebnis verändern."],
  ["Dein Wirkungseinkommen","/vision/wirkungseinkommen/","Was die Grunddividende leisten soll und wie weit die Finanzierung trägt."],
  ["Verstehe das Gesamtsystem","/vision/gesamtsystem/","Wie Preise, Arbeit, Wohnen, Versorgung und Staat zusammenwirken."],
  ["Überprüfe die Wissenschaft","/vision/wissenschaft/","Prüfe Methoden, Daten und offene Fragen."],
  ["Der Weg nach 2040","/vision/transformation/","Welche Schritte bis 2040 tragfähig sein könnten."],
  ["Der Realitätscheck","/vision/realitaetscheck/","Was die Vision widerlegen könnte und wo eine Kurskorrektur nötig wäre."]
];
const map = [
  ["Wohlstand und Arbeit",["wirtschaft","unternehmen","wohlstand","produkte-preise","arbeit","wirkungseinkommen","wohnen","technologie","innovation","kapital","wirkungsfonds"]],
  ["Versorgung und Umwelt",["care","rente","gesundheit","pflege","bildung","wissenschaft","energie","mobilitaet","landwirtschaft","klima-natur"]],
  ["Staat und Gesellschaft",["demokratie","rechtsstaat","medien","kultur","integration","sicherheit","europa-welt","staat"]]
];
layout("",title,"Ein interaktives Szenario für Deutschland. Erleben, verstehen und nachrechnen, wie eine wirkungsökonomische Wirtschafts- und Gesellschaftsordnung 2040 aussehen könnte.",`
<section class="v-hero"><div class="v-hero-copy"><p class="v-kicker">Wirkungsökonomie | Vision 2040</p><h1>Was wäre, wenn unsere beste Zeit noch vor uns liegt?</h1>
<p class="v-lead">Eine Gesellschaft, in der sich Fortschritt wieder nach Fortschritt anfühlt. Eine Wirtschaft, in der es sich lohnt, die Welt besser zu machen.</p><p class="v-values">Für Mensch. Für Planet. Für Demokratie.</p>
<div class="v-actions"><a class="v-button" href="/vision/dein-leben/">Die Zukunft erleben</a><a class="v-button v-outline" href="/vision/simulator/">Das Modell prüfen</a></div>
<p class="v-edition">Deutschland 2040 · Angestrebtes Zukunftsszenario · Modell v${config.version}</p></div>
<img src="/assets/img/vision/quartier.webp" width="1536" height="1024" fetchpriority="high" alt="Mögliche Zukunft eines begrünten Stadtquartiers mit Familien, Radweg und Straßenbahn"></section>
${areaNav("/vision/")}
${section("Stell dir vor, dein Kind hat Lust auf die Zukunft.",`
<div class="v-story"><div><p class="v-teaser">Es ist das Jahr 2040.</p><p>Maschinen nehmen Routine ab. Dadurch könnte mehr Zeit zum Leben bleiben. Unternehmen finden Kundschaft, wenn sie Probleme im Alltag lösen. Wohnen, Gesundheit, Pflege und Bildung geben Menschen die Sicherheit, eigene Entscheidungen zu treffen.</p><p>Wohlstand wächst dort, wo Menschen tatsächlich mehr Möglichkeiten haben. Wie dieses Zukunftsbild erreichbar werden könnte, lässt sich an seinen Annahmen prüfen.</p></div>
<aside id="film"><h3>Der Visionsfilm</h3><p>Der Film zeigt den Alltag in diesem Zukunftsszenario. Die überarbeitete Filmfassung ist in Vorbereitung.</p><p><a href="/vision/methodik/#filmzuordnung">Fachliche Vertiefung zum Film</a></p></aside></div>`,"zukunft")}
${section("Entdecke die Vision",`<div class="v-cards">${groupCards.map(([name,href,body])=>card(href,name,body)).join("")}</div>`)}
${section("Wie das System zusammenhängt",`${prose("Eine Investition verändert Einkommen und Kapazitäten. Preise beeinflussen Verbrauch und Aufkommen. Haushalte, Unternehmen und Staat reagieren darauf. Der Vergleich untersucht direkte Folgen, Kaskaden und Schutzgrenzen.")}<div class="v-map">${map.map(([name,keys])=>`<div><h3>${name}</h3>${list(keys.map(key=>link("/vision/"+key+"/",(routeLabels[key] || topics[key][0]))))}</div>`).join("")}</div>`,"system")}
${section("Wenn eine Annahme sich als falsch erweist",`<div class="v-cards">${card("/vision/realitaetscheck/","Realitätscheck","Offene Forschungsfragen, mögliche Fehlanreize und Bedingungen für eine Kurskorrektur.")}${card("/vision/quellen/","Quellen und Daten","Amtliche Tabellen, Rechtsgrundlagen und Annahmen des Modells.")}${card("/vision/wirkungssteuer/","Wirkungssteuer","Eigenständiger Rahmen, unveränderte Umsatzsteuersätze und nachvollziehbare Preisrechnung.")}</div>`)}
${section("Zur Wirkungsökonomie",list([link("/","Wirkungsökonomie"),link("/wirkungswissenschaften/","Wirkungswissenschaften"),link("/institut/","Wirkungsinstitut"),link("/lernen/","Wirkungsakademie"),link("/wirkungsticker/","Wirkungsticker"),link("https://parlament.wirkungsoekonomie.de/","Parlamentsportal"),link("/erleben/kommunaler-wirkungsindex/","Kommunaler Wirkungsindex"),link("/wirkungsfelder/","Wirkungsfelder"),link("/fuer/unternehmen.html","Angebote für Unternehmen"),link("/glossar.html","Glossar"),link("/bibliothek/","Bibliothek"),link("/werkzeuge/","Werkzeuge"),link("/buch/","Das Buch")]))}
`);

for (const [slug,[heading,summary,ids,links,sim,items]] of Object.entries(topics)) {
  const cards = [["Heute",0,2],["2040 im Szenario",2,4],["Mechanismus und Rechnung",4,9],["Risiko, Schutz und Wissen",9,13],["Erprobung und Erfolg",13,15]]
    .map(([name,from,to])=>section(name,items.slice(from,to).map((text,index)=>`<h3>${stages[from+index]}</h3>${prose(text)}`).join("")));
  const evidence = {
    medien: [link("https://www.apa.org/pubs/journals/features/xge-0000098.pdf#page=1","Fazio, Brashier, Payne und Marsh (2015). Experimentelle Studie zum Wahrheitseffekt.")],
    technologie: [link("https://danielle.li/assets/docs/GenerativeAIatWork.pdf#page=1","Brynjolfsson, Li und Raymond (2025). Feldstudie im Kundenservice.")],
    demokratie: [link("https://www.verwaltungsvorschriften-im-internet.de/bsvwvbund_21072009_O11313012.htm","Gemeinsame Geschäftsordnung der Bundesministerien, §§ 43 und 44")]
  };
  const filmHousing = section("Zwei Wohnkostenbeispiele aus dem Film",
    prose("Bei 200.000 Euro Kreditrest und einem Zinsrückgang von 4 auf 3 Prozent sinken die jährlichen Zinskosten zunächst um 2.000 Euro. Werden 90 Prozent weitergegeben, sinken die monatlichen Wohnkosten von 1.140 auf 990 Euro. Bei 3.000 Euro Nettoeinkommen fällt die Quote von 38 auf 33 Prozent. Gleiche Tilgung und gebundene Weitergabe sind Modellannahmen.")
    +prose("Im zweiten Beispiel kostet die Wohnung monatlich ursprünglich 800 Euro Kaltmiete, 250 Euro Energie und 150 Euro übrige Betriebskosten. Nach der Sanierung sind es 870, 100 und 150 Euro. Die Summe fällt von 1.200 auf 1.120 Euro. Sanierungskosten und zusätzliche Förderung sind separat zu prüfen.")
    +link("/vision/simulator/#wohnkredit","Wirkungskredit selbst nachrechnen"));
  const extra = {
    wirtschaft: () => section("Anschluss an ökonomische Schulen", economics.map(([h,t])=>readMore(h,prose(t))).join("")),
    wohnen: () => filmHousing,
    gesundheit: () => section("Was ein Prozent ausmachen würde",
      prose(`Die Gesundheitsausgaben lagen 2024 bei rund ${format.format(data.health.value)} Milliarden Euro. Eine nachweislich erreichte Nettoentlastung von einem Prozent entspräche rund ${new Intl.NumberFormat("de-DE",{maximumFractionDigits:3}).format(data.health.value/100)} Milliarden Euro. Das ist eine Sensitivität. Wer tatsächlich spart und welche Ausgaben dafür anfallen, muss je Träger ermittelt werden.`)
      +sources("health"))
  };
  const more = extra[slug]?.() || "";
  layout(slug,heading,summary,`${sim?`<p class="v-inline">${link("/vision/simulator/"+sim,"Zum passenden Simulator")}</p>`:""}${cards.join("")}${more}
    ${section("Fachliche Grundlagen und Daten",(ids?sources(ids):"")+list([...links.split(" ").map(external), ...(evidence[slug] || [])]))}`);
}

const routesByLab = { unternehmen:"unternehmen", care:"care", rente:"rente", innovation:"innovation",
  kapital:"wohnkredit", wirkungsfonds:"kapitalfonds", kaufkraft:"kaufkraft", wirkungseinkommen:"finanzierungsbruecke", gesamtsystem:"deutschland" };
const readable = new Map([...Object.entries(routeLabels).map(([key,label])=>["/vision/"+key+"/",label]),
  ...Object.entries(topics).map(([key,[label]])=>["/vision/"+key+"/",label])]);
for (const [slug, [heading, summary, chapters, references]] of Object.entries(fieldPages)) {
  const relevant = routesByLab[slug] ? link("/vision/simulator/#"+routesByLab[slug],"Das passende Modell öffnen") : "";
  const related = references.map(route=>link(route,readable.get(route) || external(route).replace(/<[^>]+>/g,"")));
  layout(slug,heading,summary,chapters.map(([name,body])=>section(name,prose(body))).join("")+section("Weiterführende Vertiefungen", relevant+list(related)));
}

const resultKeys = [
  ["gdp","Reales BIP","Mrd. € von 2025","gdp"],["nominalGdp","Nominales BIP","Mrd. €","gdp"],["balance","Staatlicher Finanzierungssaldo real","Mrd. € von 2025","revenue"],
  ["debt","Nominaler Schuldenstand","Mrd. €","debt"],["fundReceipts","Fondseinnahmen","Mrd. € von 2025","p-fundShare"],
  ["fundGap","Ungedeckter Fondsbedarf","Mrd. € von 2025","p-program"],["monthly","Gedeckte Grunddividende pro Person","€ / Monat von 2025","p-payoutCoverage"],
  ["realWagePerEmployee","Reallohn je erwerbstätiger Person","€ / Jahr von 2025","wages"],["hoursPerWorker","Arbeitszeit je erwerbstätiger Person","Stunden / Jahr","hours"],
  ["householdConsumption","Realer privater Konsum","Mrd. € von 2025","consumption"],["grossInvestment","Reale Bruttoinvestitionen","Mrd. € von 2025","investment"],
  ["employed","Erwerbstätige","Mio.","employment"],["investmentGap","Offener Investitionsbedarf","Mrd. € von 2025","p-capacity"],
  ["universalGross","Bruttobedarf des universellen 2.000-€-Ziels","Mrd. € von 2025","p-program"],
  ["universalGap","Ungedeckter Bedarf des universellen Ziels bei den Modellzuflüssen","Mrd. € von 2025","p-program"],
  ["extraDemand","Zusätzliche Konsumnachfrage netto im Sensitivitätstest","Mrd. € von 2025","p-recipientPropensity"],
  ["supplyGap","Rechnerischer Nachfrageüberhang im Sensitivitätstest","Mrd. € von 2025","p-supplyHeadroom"],
  ["cashSavings","Angenommene liquiditätswirksame Entlastung","Mrd. € von 2025","p-cashSavings"],
  ["energyImports","Strom-Nettoimporte","TWh","powerImports"],["emissions","Territoriale Treibhausgase","Mio. t CO₂e","emissions"]
];

const resultRows = Object.entries(config.scenarios).map(([id,item])=>[item.label,economy(data,config,id).at(-1)]);
const funded = absolutePriceReversal(shirts);
const stress = absolutePriceReversal(shirts,{unitsA:50,unitsB:150});
const innovation = absolutePriceReversal(shirts,{improvedCost:800});
const cents = value => money.format(value/100);
const priceRows=[
  ["Nettopreis",funded.shirtA.base.net,funded.originalB.net],
  ["Ursprünglicher Endpreis",funded.shirtA.base.gross,funded.originalB.gross],
  ["Einmalige Produktwirkungssteuer",funded.shirtA.levy,funded.shirtB.levy],
  ["Umsatzsteuerbemessungsgrundlage",funded.shirtA.taxable,funded.shirtB.taxable],
  ["Umsatzsteuer bei jeweils 19 %",funded.shirtA.vat,funded.shirtB.vat],
  ["Verkaufspreis vor Fondsleistung",funded.shirtA.gross,funded.shirtB.gross],
  ["Preisbezogene Fondsleistung an Verkäufer",0,funded.fundedPerUnit],
  ["Kundenzahlbetrag",funded.shirtA.gross,funded.customerB],
  ["Stücküberschuss",funded.shirtA.contribution,funded.shirtB.contribution]
].map(([label,a,b])=>[label,cents(a),cents(b)]);
const priceLesson = table(["Position in Euro","Shirt A","Shirt B"],priceRows)
  +prose("A und B erhalten zu Lehrzwecken die Klassen −3 und +2. Die Sätze aus der technischen Arbeitsstaffel werden für die separate Wirkungssteuer angesetzt. Die Umsatzsteuer bleibt für beide Shirts bei 19 Prozent. Der Anbieter von B erhält Kundenzahlung und unmittelbar preisbezogene Fondsleistung. Beide bilden im Lernfall gemeinsam die Gegenleistung. Die rechtliche Umsetzung ist offen.");
layout("produkte-preise","Wenn das bessere Shirt bezahlbar wird","Die bessere Alternative erreicht den bisherigen günstigeren Preis. Ob der Fonds diese Entlastung tragen kann, hängt von Absatz, Kosten und weiteren Mitteln ab.",
  section("Der gemeinsame Lernfall mit dem Film",priceLesson)
  +section("Die Mittel des Fonds",table(["Modellgröße","100 A, 100 B","50 A, 150 B"],[
    ["Produktwirkungssteuer",cents(funded.taxRevenue),cents(stress.taxRevenue)],
    ["Bedarf zur Preisumkehr",cents(funded.reliefNeed),cents(stress.reliefNeed)],
    ["Verbleibend im Fonds bei gedecktem Ziel",cents(funded.remaining),cents(stress.remaining)],
    ["Finanzierungslücke vor Cent-Rundung",cents(funded.budgetGap),cents(stress.budgetGap)],
    ["Tatsächlich ausgezahlt",cents(funded.reliefPaid),cents(stress.reliefPaid)],
    ["Zusätzliches Umsatzsteueraufkommen",cents(funded.vatChange),cents(stress.vatChange)],
  ])+prose("Im Stressfall reicht das Aufkommen für einen Zuschuss von 1 Euro je verkauftem Shirt B. Der Kundenzahlbetrag beträgt 15,66 Euro, und für den angestrebten Preis fehlen insgesamt 207 Euro. Umsatzsteuer und Fonds bleiben getrennt."))
  +section("Der Preischeck",prose(`Bei je 100 Verkäufen ändern sich die Ausgaben von ${cents(funded.basketBefore)} auf ${cents(funded.basketAfter)} Euro, also um ${format.format(funded.basketChangePct)} Prozent. Dieser Vergleich hält die Stückzahlen konstant. Das Preisniveau der Gesamtwirtschaft lässt sich daraus nicht ableiten.`)
    +prose(`Sinken die Kosten von B im Lernfall von 10 auf 8 Euro, kostet es bei gleichem Stücküberschuss ${cents(innovation.shirtB.gross)} Euro. Eine Fondsleistung entfällt. Die Kostensenkung um 20 Prozent ist eine zu erfüllende Modellbedingung.`)
    +list([link("/vision/simulator/#produktsteuer","Weitergabe, Absatz und Entlastung durchrechnen"),link("/vision/simulator/#preisreaktion","Preisreaktion und Aufkommen simulieren"),link("/verstehen/zwei-t-shirts/","Lieferketten und fachliche Ausgangsfassung"),link("/vision/kaufkraft/","Kaufkraft und gesamtwirtschaftlicher Preischeck"),link("/vision/wirkungssteuer/#recht","Rechtliche Voraussetzungen")])));

layout("wirkungssteuer","Wirkungssteuer und Preise","Die Mehrwertsteuersätze gelten weiter nach Produktkategorie. Ein eigenes gesetzliches Modul kann für geeignete Produkte eine wirkungsbezogene Steuer und eine Verbraucherentlastung vorsehen.",
  section("Vom Befund zur Rechtsfolge",
    `<ol class="v-process">${["Wissenschaftlich Wirkung ermitteln","Wirkungsprofil und Klasse begründen","Harte Schutzgrenzen mit Nichtkompensation und Reverse Merit Order prüfen","Tarif demokratisch beschließen","Gesonderte Bemessungsgrundlage gesetzlich definieren","Einmal beim festgelegten Tatbestand erheben","Preise, Margen und Absatz beobachten","Aufkommen, Mittelverwendung und Entlastung prüfen"].map(heading=>`<li>${heading}</li>`).join("")}</ol>
    <p>Der WStG-Entwurf 3.0 liefert die modulare Architektur. Die Vision entwickelt den eigenständigen Produktsteuerpfad als Szenario. Frühere Mehrwertsteuer-Simulationen und eine im Entwurf von 2026 diskutierte langfristige EU-Option ändern die Vorgabe dieser Vision nicht. Die Skala von −3 bis +3 beschreibt eine fachliche Klassifizierung. Die historische Staffel besitzt für dieses Modell keine Tarifwirkung.</p>`)
  +section("Absolute Preisumkehr im T-Shirt-Lernfall",priceLesson
    +link("/vision/produkte-preise/","Fondsrechnung, Preisniveau und Belastungstest"),"preisumkehr")
  +section("Rechtsprüfung des Entwurfs",legal.map(([heading,status,body,refs])=>readMore(heading,`<p class="v-kicker">${status}</p>${prose(body)}${sources(refs.join(","))}`)).join("")
    +prose("Die Prüfung ist ein rechtsquellengebundener Arbeitsstand. Sie kann erst anhand eines konkreten Moduls mit Produktkreis, Bemessungsgrundlage, Zahlungswegen und Gesetzesfassung abschließend vertieft werden."),"recht")
  +section("Frühere Steuerdarstellungen und Standhinweise",
    table(["Fundstelle","Einordnung","Früherer Stand","Bearbeitung"],taxAudit.map(([route,role,old,action])=>[link("/"+route,role),esc(role),esc(old),esc(action)])),"audit"));

layout("finanzierung","Wie sich die Transformation finanzieren könnte","Eine Jahresrechnung verbindet die volkswirtschaftliche Ausgangsbasis, öffentliche Haushalte, Sozialversicherungen, Unternehmen und den Wirkungsfonds.",
  section("Was verfügbar ist",`
    <div class="v-metrics">${["gdp","revenue","socialBudget","debt"].map(id=>`<a href="/vision/quellen/#${id}"><strong>${format.format(data[id].value)}</strong><span>${data[id].unit} · ${data[id].year} · ${data[id].label}</span></a>`).join("")}</div>
    <p>Das Sozialbudget weist bestehende Leistungen aus. Im Szenario bleibt es außerhalb der addierten Haushaltsblöcke. Der konsolidierte Staat enthält die Sozialversicherungen. Ein Fondsbeitrag aus staatlichem Aufkommen ist im Staat eine Ausgabe und im Fonds eine Einnahme.</p>`)
  +section("Fünf Jahrespfade",table(["Szenario 2040","Reales BIP (Mrd. € von 2025)","Staatssaldo (Mrd. € von 2025)","Fondslücke (Mrd. € von 2025)","Grunddividende (€/Monat)"],
    resultRows.map(([name,row])=>[name,...["gdp","balance","fundGap","monthly"].map(key=>link("/vision/simulator/#deutschland",format.format(row[key])))]))
    +prose("Der Stresslauf ändert ausdrücklich externe Parameter wie Produktivität, Demografie und Zins. Für die isolierte Gegenrechnung bei identischen externen Bedingungen gibt es im Labor eine angepasste Referenz.")
    +link("/vision/simulator/#deutschland","Szenarien, Jahreswerte und Zahlungsströme öffnen"))
  +section("Pilotbetrag und Zielmodell im Buch",prose("Das Buch nennt 2.000 Euro monatlich als universellen, kaufkraftgesicherten Sockelbetrag. Die voreingestellten Szenariobeträge testen einen stufenweisen Einstieg. Der volle Buchbetrag ist als Belastungsprobe einstellbar. Bei 83,5 Millionen Anspruchsberechtigten ergibt er rechnerisch einen jährlichen Bruttobedarf von 2.004 Milliarden Euro. Die Jahresrechnung zeigt eine zweite, universelle Zielrechnung mit verfügbaren Modellzuflüssen. Rücklagen aus dem Vorjahr stehen dabei als Bestandsentnahme separat zur Verfügung. Bestehende Leistungen und Kasseneinsparungen bleiben außerhalb dieser Deckung. Die offene Lücke kann im Labor mit einzeln ausgewiesenen gesicherten Mitteln geprüft werden.")
    +list([link("/referenz/kapitel-057-wirkungseinkommen/","Buch, Band II, §§ 57.2, 57.3 und 57.8"),link("/vision/quellen/#population","Bevölkerung der Ausgangsbasis"),link("/vision/simulator/#deutschland","Belastungsprobe einstellen"),link("/vision/simulator/#finanzierungsbruecke","Gesicherte Deckung rückwärts berechnen")]))
  +section("Ressourcen und Zeit",prose("Der Engpass für zusätzliche Investitionen steht als eigener realer Bedarf neben dem Haushaltssaldo. Ein angenommener Preisaufschlag reagiert auf die Differenz. Der Fonds verteilt nur verfügbare Mittel und zieht Verwaltungsaufwand und Boni ab. Eine Gutschrift der Präventionsentlastung erfolgt verzögert bei der Sozialversicherung. Lebensqualität, Zeitgewinne, Klimafolgen und ausgelagerte Schäden benötigen getrennte Erhebungen.")
    +link("/vision/methodik/","Formeln, Preisbasis und Grenzen des Modells")));

const fieldsMarkup = (fields) => Object.entries(fields).map(([key,[label,unit,value,min,max,step]]) => {
  const input = key.startsWith("vat")
    ? `<select name="${key}"><option value="19">Regelsatz (19 %)</option><option value="7">Ermäßigter Satz (7 %)</option></select>`
    : `<input name="${key}" type="number" value="${value}" min="${min}" max="${max}" step="any" inputmode="${step===1?"numeric":"decimal"}" required>`;
  return `<label class="v-field"><span>${esc(label)}${unit && !key.startsWith("vat")?" ("+esc(unit)+")":""}</span>${input}</label>`;
}).join("");
const options = Object.entries(config.scenarios).map(([key,item])=>`<option value="${key}"${key==="mittel"?" selected":""}>${item.label}</option>`).join("");
const prominentParameters = ["productivity","capacity","taxRate","program","interest","cashSavings","passThrough","elasticity"];
const formParameters = keys => Object.fromEntries(keys.map(key=>{
  const [label,unit,low,mid,high]=config.parameters[key];
  return [key,[label,unit,mid,low,high,0.01]];
}));
const macro = `<noscript><p>Für eigene Berechnungen benötigt das Labor JavaScript. <a href="/vision/szenarien.csv">Standardpfade als CSV herunterladen</a>.</p></noscript><div class="v-workbench" data-macro><form autocomplete="off" class="v-panel"><div class="v-fields">
<label class="v-field"><span>Szenario</span><select name="scenario">${options}</select></label>
${fieldsMarkup(formParameters(prominentParameters))}
</div><details class="v-details"><summary>Weitere Annahmen bearbeiten</summary><div class="v-fields">${fieldsMarkup(formParameters(Object.keys(config.parameters).filter(key=>!prominentParameters.includes(key))))}</div>
<p>Im Referenzlauf werden die zusätzlichen WÖk-Instrumente nicht aktiviert. Im Labor folgt die angepasste Referenz denselben externen Einstellungen.</p></details>
<div class="v-actions"><button class="v-button" type="submit">Berechnen</button><button type="button" class="v-button v-outline" data-share>Szenario-Link erzeugen</button></div><p data-share-result role="status"></p></form>
<div data-macro-output aria-live="polite"></div></div>`;
const simBody=section("Deutschland 2025 bis 2040",prose("Integriertes sektorales Szenariomodell. Ausgangswert 2025, danach bedingte Rechenpfade. Die Vergleichsreferenz im Labor übernimmt die exogenen Einstellungen des gewählten Szenarios.")+macro,"deutschland")+
  Object.entries(labs).map(([id,lab])=>section(lab.title,prose(lab.intro)+`<div class="v-workbench" data-lab="${id}"><form class="v-panel" autocomplete="off">${(lab.groups || []).map(([title,fields])=>`<fieldset><legend>${title}</legend><div class="v-fields">${fieldsMarkup(fields)}</div></fieldset>`).join("")}
  ${lab.fields?`<div class="v-fields">${fieldsMarkup(lab.fields)}</div>`:""}<button type="submit" class="v-button">Berechnen</button></form><div class="v-lab-result" data-result aria-live="polite"></div></div>`+readMore("Rechenweg und Grundlagen",prose(lab.formula)+sources(lab.sources)),id)).join("")+
  section("Kanonische Wirkungsmethoden",prose("Die Methoden verwenden verschiedene Bilanzgrenzen und Größen. Der nichtmonetäre WÖk-Netto-Wirkungsindex bleibt in Punkten. IOI und T-SROI verlangen ihren eigenen Evidenz- und Rechenstandard. Die gemeinsame WÖk-Anwendung berechnet alle drei Kennzahlen mit Schutz-Gates, Gegenfaktum, Attribution und Datenqualität. Sie verwendet einen getrennten Investitionsfall. Ein Deutschlandwert für diese Kennzahlen ist mit den vorliegenden Daten offen.")
  +list([link("/fuer/investoren/impact-controlling/#rechner","WÖk-Netto-Wirkungsindex, IOI und T-SROI im Rechner vergleichen"),link("/werkzeuge/t-sroi/","Kanonischen T-SROI-Rechner und Rechenstandard öffnen"),link("/werkzeuge/impact-controlling/dossiers/nwi/","WÖk-Netto-Wirkungsindex und Scorecards"),link("/begriffe/impact-of-investment/","Impact of Investment"),link("/erleben/kommunaler-wirkungsindex/","Kommunaler Wirkungsindex")]),"kennzahlen");
layout("simulator","Das Wirkungsökonomie-Labor","Rechne selbst nach. Vom Produktpreis über die Grunddividende und betriebliche Investition bis zum Deutschland-Szenario.",section("Zu den Rechnern",list([link("#deutschland","Deutschland 2040"),...Object.entries(labs).map(([id,lab])=>link("#"+id,lab.title)),link("#kennzahlen","Kanonische Wirkungsmethoden")]))+simBody,true);

const householdFields = Object.fromEntries(householdInputs.map(([key,label,unit,min,max],index)=>
  [key,[label,unit,households.familie[index+1] ?? 0,min,max,1]]));
layout("dein-leben","Dein Leben im Jahr 2040","Was würde sich im Alltag ändern, wenn Preise, Arbeit und öffentliche Dienste anders zusammenspielen? Wähle eine Lebenslage und prüfe eine eigene Beispielrechnung.",
  section("Ein Nachmittag im Quartier",prose("Du kommst aus einer Wohnung, in der es unter dem Dach auch im Sommer erträglich bleibt. Die Tram fährt im Takt. Deine nächste Fortbildung findet in deiner Arbeitszeit statt. Für jede dieser Veränderungen müssten Menschen vor Ort konkrete Entscheidungen treffen und die Folgen überprüfen."))
  +section("Dein Haushaltsvergleich",
    prose("Freiwillige Werte bleiben im Formular und werden im Browser berechnet. Die Eingaben werden weder gespeichert noch in einen Szenario-Link übernommen. Bestehende Leistungen bleiben im Beispiel real konstant. Für Ausgaben kannst du eigene reale Preis- oder Kostenänderungen eingeben. Steuern und Beiträge werden proportional fortgeschrieben. Die Rechnung unterstellt Anspruchsberechtigung. Die Dividende der Kinder bleibt als geschützter Anteil getrennt. Der Wirkungsbonus ist eine persönliche Testannahme und erhöht den nationalen Modellbetrag nicht.")
    +`<div class="v-workbench" data-household><form class="v-panel" autocomplete="off"><div class="v-fields">
    <label class="v-field"><span>Lebenslage</span><select name="profile">${Object.entries(households).map(([key,[label]])=>`<option value="${key}">${label}</option>`).join("")}</select></label>
    <label class="v-field"><span>Szenario 2040</span><select name="scenario">${options}</select></label>${fieldsMarkup(householdFields)}</div><button type="submit" class="v-button">Berechnen</button></form><div data-household-output aria-live="polite"></div></div>`,"haushalt"),true);

layout("transformation","Von 2026 nach 2040","Ein möglicher demokratischer Lern- und Umsetzungspfad. Wann ein Modul weitergeht, hängt von seiner Beweislage und seinen Folgen ab.",
  section("Fünf Etappen der Transformation",`<ol class="v-timeline">${roadmap.map(([date,heading,goal,budget,gate])=>`<li><strong class="v-kicker">${date}</strong><h3>${heading}</h3>${[goal,budget,gate].map(prose).join("")}</li>`).join("")}</ol>`)
  +section("Anschluss an den Umsetzungspfad",prose("Band II und die bestehende Transformationsarchitektur liefern die Basis für Lernphasen, Erprobung und institutionelle Verankerung. Die Jahresfenster hier sind zusätzliche Szenarioannahmen.")
    +list([link("/referenz/kapitel-097-der-umsetzungspfad/","Kanonischer Umsetzungspfad"),link("/portale/transformation-uebergaenge-implementierung/umsetzungspfad/","Transformationsarchitektur"),link("/vision/realitaetscheck/","Abbruch- und Anpassungskriterien")])));

layout("realitaetscheck","Der wissenschaftliche Realitätscheck","Welche Ergebnisse könnten die Annahmen widerlegen? Welche Rechtsfragen und Forschungslücken bleiben?",
  section("Fragen an das Modell",questions.map(([heading,text])=>readMore(heading,prose(text))).join(""))
  +section("Forschungsregister",research.map(([heading,design,rule])=>readMore(heading,prose(design)+prose(rule))).join(""))
  +section("Politische Maßnahmen im selben Prüfrahmen",prose("Für ein Wahlprogramm unterscheiden wir Originalforderung, Umsetzbarkeit, erwartete Folgen und beobachtete Wirkung. Deutschland 2040 besteht denselben Test. Im Parlamentsportal lassen sich konkrete Maßnahmen an ihren Originalquellen prüfen.")
    +list([link("https://parlament.wirkungsoekonomie.de/","Parlamentsportal und Wahlprogramme"),link("/vision/energie/","Systemkosten und Energieabhängigkeit"),link("/vision/rechtsstaat/","Grundrechte und Rechtsstaat")])));

const relatedVision = (routes) => list(routes.map(route=>link("/vision/"+route+"/",readable.get("/vision/"+route+"/") || ({
  "dein-leben":"Dein Leben",methodik:"Methodik",simulator:"Labor",finanzierung:"Finanzierung",transformation:"Transformation",
  "realitaetscheck":"Realitätscheck","produkte-preise":"Produkte und Preise",wirkungssteuer:"Wirkungssteuer",quellen:"Quellen"
})[route] || route)));
layout("methodik","So kannst du das Modell überprüfen","Formeln, Bilanzgrenzen, Abhängigkeiten, wissenschaftliche Methoden und Entscheidungen für die Version "+config.version+".",
  section("Wirkung prüfen",prose("Wirkung bezeichnet die tatsächliche Veränderung eines Zustands. Ex ante untersuchen wir Wirkungspotenziale und Wirkungsrisiken. Die Kette Auslöser → Mechanismus → Zustandsänderung → Referenz führt über direkte, mittelbare und systemische Folgen. Beobachtung, Gegenfaktum, Attribution und Bewertung bleiben nachvollziehbar. Mensch, Planet und Demokratie bilden den Bewertungsraum. Harte Grenzen und Reverse Merit Order begrenzen die Aggregation.")
   +list([link("/bibliothek/woek-begriffsleitfaden-fuehrend/","Führender Begriffsleitfaden"),link("/bibliothek/woek-master-items-register/","Master-Items und WÖk-IDs"),link("/verstehen/sdgs-sdgplus/","SDGs und SDG+"),link("/werkzeuge/t-sroi/","T-SROI-Rechner und Rechenweg")]))
  +section("Jahresrechnung 2025–2040",[
    ["BIP und Arbeitsvolumen","Reales BIP = Beschäftigte × Arbeitsstunden pro Person × Produktivität pro Stunde. Beschäftigung folgt Bevölkerung und relativer Erwerbstätigkeit. Produktivität folgt exogenem Trend und langsam hochlaufender Automation. Die Angebotsrechnung begrenzt C + G + I + X − M. Zusatzinvestition beansprucht im Modell dieselbe reale Menge aus dem privaten Konsum. VGR-Wirtschaftszweige werden proportional fortgeschrieben."],
    ["Preise und Kapazität","Realisierte Investition = kleinerer Wert aus Bedarf und Kapazität. Übersteigender Bedarf bleibt als Lücke sichtbar und übt modellhaften Preisdruck aus. Reale Größen stehen in Euro von 2025. Nominalwerte werden mit dem Preisindex multipliziert. Der zusätzliche Nachfragetest erfasst reale Auszahlungen einschließlich Entlastung und Boni, die Gegenwirkung verfügbarer Finanzierung und einen separat editierbaren Angebotsspielraum. Der Nachfrageüberhang verändert den Preisindex im Modell nicht. Empirische Gleichungen für Preisreaktionen nach Märkten und Engpässe in Pflege, Wohnungsbau, Energie und Bildung stehen aus."],
    ["Aufkommen und Fonds","Die Steuerbasis verändert sich mit Produktionsniveau, Einführungsgrad, Erosion und Preiselastizität. Der Staat zahlt die separate Entlastung und überweist einen Anteil des verbleibenden Aufkommens an den Fonds. Der Maschinenwertschöpfungsbeitrag kommt von den Unternehmen, aus verbleibendem modelliertem Mehrertrag. Auszahlungen gehen höchstens bis zum verfügbaren Rest nach Verwaltung und Boni."],
    ["Staat und Sozialversicherung","Steuern wachsen mit dem BIP, Nettobeiträge mit der Lohnsumme. Sozialleistungen folgen zusätzlich einem demografischen Druckparameter. Die angenommenen Kassenersparnisse gehen zeitverzögert ausschließlich an die Sozialversicherung. Staatsinterne Transfers fallen in der konsolidierten Summe heraus."],
    ["Saldo und Verschuldung","Saldo = Einnahmen minus Ausgaben. Nominaler Schuldenstand = Vorjahresstand minus nominaler Saldo, begrenzt bei null. Zinsen knüpfen an den Vorjahresstand an. Bestands-Strom-Anpassungen, Umschuldungen und Nettovermögen bleiben außerhalb des Modells. Die diskontierten direkten Kosten des Maßnahmenpakets werden getrennt vom Gesamtstaatssaldo gezeigt."],
    ["Grenzen der Sektorenrechnung","Die Buchungstabelle gleicht jeden ausgewiesenen Strom mit einer Gegenbuchung ab. Der Zahlungsstromrahmen bildet ausgewählte Transaktionen ab und vereinfacht Gegenparteien unter anderem bei Löhnen, Unternehmenssteuern und staatlichen Zinsen. Finanzunternehmen und Energie sind Teilkonten, keine vollständigen Vermögensrechnungen. Investitionen zwischen Unternehmen desselben Sektors sind in der Verwendungsrechnung enthalten und heben sich als interner Sektorstrom in der Zahlungsrechnung auf."],
    ["Vergleich und Bericht","Alle regulären Szenarien starten in derselben amtlichen Basis. Stress ändert dokumentierte exogene Werte. Die Gegenrechnung mit angepasster Referenz isoliert diese Unterschiede. Die Ergebnisse können Einzelfragen und Pilotdesigns strukturieren. Für eine gesamtwirtschaftliche Wohlfahrtszahl fehlen unter anderem Wirkungsdaten, kausale Beiträge, Verteilungs-, Markt- und Kapazitätsmodelle."]
  ].map(([head,text])=>readMore(head,prose(text))).join(""))
  +section("Vom Film zur fachlichen Vertiefung",prose("Die Zuordnung folgt dem Sprechertext und dem fachlichen Produktionsanhang. Der Webstand verwendet die gemeinsame Preis-, Finanzierungs- und Modelllogik. Eine Filmfassung wird erst nach redaktioneller Freigabe und Abgleich mit dem veröffentlichten Stand eingebunden.")
    +table(["Passage","Gemeinsame Aussage","Vertiefung"],filmBridge.map(([passage,statement,routes])=>[esc(passage),esc(statement),relatedVision(routes)])),"filmzuordnung")
  +section("Konsistenzprüfung der Wirkungsökonomie",prose("Die Prüfung dokumentiert fachliche Änderungen und offene Fragen, die beim Zusammenführen der Modelle für die Vision sichtbar geworden sind. Die Tabelle enthält die betroffenen Themen. Die Fachquellen werden auf den jeweiligen Seiten aufgeschlüsselt.")
    +table(["Kategorie","Bereich","Befund und Bearbeitung","Vertiefung"],consistency.map(([code,area,finding,routes])=>[code,esc(area),esc(finding),relatedVision(routes)]))
    +list([link("/referenz/kapitel-057-wirkungseinkommen/","Online-Buch, Kapitel 57"),link("/referenz/kapitel-058-wirkungsrente/","Online-Buch, Kapitel 58"),link("/referenz/innovationsdividende/","Fachliches Addendum zur Innovationsdividende"),link("/vision/wirkungssteuer/#audit","Dokumentierte historische Steuerdarstellungen"),link("/fuer/rente.html#rechner","Historische Rentenformel mit Standhinweis"),link("/erleben/wirkungsrenten-rechner/","Historischer Wirkungsrenten-Rechner")]),"konsistenz")
  +section("Reproduzierbare Ergebnisse",list([link("/vision/modell.json","Modellregister und Annahmen als JSON"),link("/vision/szenarien.csv","Jahreswerte der fünf Standardszenarien als CSV"),link("/assets/js/vision/model.mjs","Berechnungsfunktionen"),link("/vision/simulator/#deutschland","Parameter ändern und Szenario teilen")])));

const parameterRows=Object.entries(config.parameters).map(([id,[label,unit,low,mid,high,note,dependencies]])=>[`<span id="p-${id}">${esc(label)}</span>`,esc(unit),[low,mid,high].map(value=>format.format(value)).join(" / "),esc(note+" Abhängig von "+dependencies+".")]);
layout("quellen","Daten, Quellen und Annahmen","Die Zahlen haben einen Ursprung, eine Einheit, einen Berichtsstand und eine Gültigkeitsgrenze. Das Register enthält die Daten und Rechenannahmen der Version "+config.version+".",
  section("Amtliche Ausgangsdaten",Object.values(data).map(row=>`<article id="${row.id}" class="v-source"><h3>${esc(row.label)}</h3><p><strong>${format.format(row.value)} ${esc(row.unit)}</strong> · ${row.geography} · ${row.year} · ${row.priceBasis}</p>${prose(row.method)}
  <p>${esc(row.quality)} · ${esc(row.uncertainty)}</p><p>${link(row.url,row.source+" · "+row.reference)} · Stand ${row.published} · Abruf ${row.retrieved} · Modell v${row.version}</p></article>`).join(""))
  +section("Szenarioannahmen",prose("Alle niedrigen, mittleren und hohen Werte sind bewusst gesetzte Testbandbreiten. Ein kausal geschätzter Parameterstatus ist hier nicht belegt. Feste Konventionen und Abhängigkeiten sind im maschinenlesbaren Register erfasst.")
    +table(["Parameter","Einheit","Niedrig / Mitte / Hoch","Begründung und Abhängigkeit"],parameterRows),"annahmen")
  +section("Recht und fachliche Referenzen",`<ul>${legalSources.map(([id,label,href])=>`<li id="${id}">${link(href,label)}</li>`).join("")}</ul>`)
  +section("Offene Datenverbindungen",prose("Altersstruktur und Vorausberechnung, wohnortbezogene Wohnkosten, Energieausgaben für alle Energieträger, Vermögens- und Gewinnkonten, private und öffentliche Investitionsbedarfe sowie Verbrauchs- und Lieferkettenemissionen fehlen zum Teil in der konsistenten Modellbasis. Der Entwicklungsstand dieser Daten begrenzt die Aussagekraft.")
   +list([link("https://www.destatis.de/DE/Themen/Querschnitt/Demografischer-Wandel/Aspekte/demografie-bevoelkerungsentwicklung.html","16. koordinierte Bevölkerungsvorausberechnung"),link("/vision/modell.json","Daten und Annahmen herunterladen"),link("/vision/szenarien.csv","Jahreswerte herunterladen")])));

write("vision/modell.json",JSON.stringify({data,config,resultKeys,shirts},null,2)+"\n");
const csvRows = Object.keys(config.scenarios).flatMap(id=>economy(data,config,id).map(row=>[id,row.year,...resultKeys.map(([key])=>row[key])]));
write("vision/szenarien.csv",["Szenario,Jahr,"+resultKeys.map(([key])=>key).join(","),...csvRows.map(row=>row.join(","))].join("\n")+"\n");
const redirect=`<!doctype html><html lang="de"><head><meta charset="utf-8"><title>Vision 2040</title><link rel="canonical" href="${domain}/vision/"><meta name="robots" content="noindex"><meta http-equiv="refresh" content="0;url=/vision/"></head><body><p><a href="/vision/">Zur Vision 2040</a></p></body></html>\n`;
write("Vision.html",redirect);
const sitemap = source("sitemap.xml");
const routes = ["", ...Object.keys(topics), ...Object.keys(fieldPages), "produkte-preise", "wirkungssteuer", "finanzierung", "simulator", "dein-leben", "transformation", "realitaetscheck", "methodik", "quellen"];
const additions = routes.map(slug => domain+"/vision/"+(slug?slug+"/":""))
  .filter(url=>!sitemap.includes("<loc>"+url+"</loc>"))
  .map(url=>`  <url><loc>${url}</loc><lastmod>2026-12-02</lastmod></url>
`).join("");
if (additions) write("sitemap.xml",sitemap.replace("</urlset>",additions+"</urlset>"));
const lowercase = fs.realpathSync(new URL("vision/",root));
const lowerStat = fs.statSync(lowercase);
const uppercase = path.join(path.dirname(lowercase),"Vision");
if (!fs.existsSync(uppercase) || fs.statSync(uppercase).ino !== lowerStat.ino) write("Vision/index.html",redirect);
