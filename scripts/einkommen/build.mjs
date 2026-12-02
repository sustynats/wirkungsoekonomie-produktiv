import fs from "node:fs";
import path from "node:path";
import { renderSiteHeader, renderSiteFooter } from "../lib/site-shell.mjs";
import { economy } from "../../assets/js/vision/model.js";
import { annualPayout, fundLedger, householdNeed, monthlyFromBudget, revisionFlows } from "../../assets/js/woek-income-revision.js";

const route = "/referenz/einkommensrevision/";
const root = new URL("../../",import.meta.url);
const read = file=>fs.readFileSync(new URL(file,root),"utf8");
const json = file=>JSON.parse(read(file));
const write = (file,value)=>{
  const url = new URL(file,root);
  fs.mkdirSync(path.dirname(url.pathname),{recursive:true});
  if (!fs.existsSync(url) || fs.readFileSync(url,"utf8")!==value) fs.writeFileSync(url,value);
};
const model = json("content/publications/einkommensrevision/model.json");
const data = json("content/vision/data.json");
const config = json("content/vision/assumptions.json");
const esc = value=>String(value).replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");
const money = new Intl.NumberFormat("de-DE",{maximumFractionDigits:2});
const fmt = n=>money.format(n);
const billion = 1e9;
const people = model.demography;
const scenarios = Object.fromEntries(Object.entries(config.scenarios).map(([id,item])=>[id,{
  label:item.label,
  years:economy(data,config,id).map(row=>{
    const flows=revisionFlows(row);
    const fund=fundLedger({sectors:Object.keys(model.sectors),flows,opening:0});
    return {
      year:row.year, population:row.population, employment:row.employed, householdConsumption:row.householdConsumption,
      nationalInvestment:row.grossInvestment, publicBalance:row.balance, energyImports:row.energyImports,
      sources:{fundProduct:row.stateToFund,machine:row.machineRevenue}, liabilities:{admin:row.fundAdmin,bonus:row.fundBonuses},
      cashSavingsAtInsurer:row.cashSavings,
      historicalPayout:row.monthly, historicalFundNeed:row.fundGap, historicalFundPaid:row.fundPaid,
      historicalExtraDemand:row.extraDemand, historicalSupplyGap:row.supplyGap, recurringDistributable:fund.distributable/billion,
      flows, balances:fund.balances
    };
  })
}]));
const variants = model.variants.map(item=>({...item,annual:annualPayout({...people,adultMonthly:item.adult,childMonthly:item.child})}));
const {ruleNeeds,rent,socialBudget}=model.publicBenchmarks;
const dynamicComparison = Object.entries(ruleNeeds.childBands).map(([age,monthly])=>({age,people:people.childBands[age],ruleNeed:monthly,ratio:monthly/ruleNeeds.adultSingle}));
const weightedRuleRatio = dynamicComparison.reduce((total,row)=>total+row.people*row.ratio,0)/people.children;
const worksheetExample = {annualNet:120e9,adultMonthly:monthlyFromBudget({...people,annualNet:120e9,childRatio:weightedRuleRatio}),childRatio:weightedRuleRatio};
worksheetExample.childBands=dynamicComparison.map(row=>({...row,monthly:worksheetExample.adultMonthly*row.ratio}));
function basketFor(type) {
  return model.basket.map(([id,label,oldIndex,newIndex],index)=>({
    id,label,amount:type.amounts[index],priceFactor:newIndex/oldIndex
  }));
}
const basketTable = model.householdTypes.map(type=>[type.label,fmt(type.publishedTotal)+" €",
  fmt(householdNeed({items:basketFor(type)}).monthlyNeed)+" €"]);
const historicalWorkpapers=model.historicalWorkpapers.map(item=>({...item,
  annual:annualPayout({adults:item.quantity,children:0,adultMonthly:item.monthly,childMonthly:0})
}));
const [earlyBalance,earlySimple]=historicalWorkpapers;
const earlyMonthly=monthlyFromBudget({annualNet:earlySimple.exampleExtraFundingBillions*billion,adults:earlySimple.quantity});
const targetStatic = scenarios.mittel.years.at(-1);
const title = "Wirkungseinkommen aus Bedarf, Finanzierung und Versorgung herleiten";
const desc = "Die Revision prüft, was Menschen zum Leben brauchen, welche Mittel wirklich bereitstehen und wie die Versorgung mit Gütern und Diensten gesichert werden kann.";
const link = (href,label)=>`<a href="${esc(href)}">${esc(label)}</a>`;
const p = value=>`<p>${esc(value)}</p>`;
const h2 = value=>`<h2>${esc(value)}</h2>`;
const section = (id,head,body)=>`<section class="v-section" id="${id}">${h2(head)}${body}</section>`;
const table = (heads,rows)=>`<div class="v-scroll" role="region" aria-label="Ergebnisse" tabindex="0"><table class="v-table"><thead><tr>${heads.map(x=>`<th scope="col">${esc(x)}</th>`).join("")}</tr></thead><tbody>${rows.map(([head,...rest])=>`<tr><th scope="row">${esc(head)}</th>${rest.map(x=>`<td>${esc(x)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
const number = (id,label,value,explanation,min=0,max=1000000,step="any")=>
  `<div class="v-field"><label class="v-field"><span>${esc(label)}</span><input type="number" name="${id}" min="${min}" max="${max}" step="${step}" value="${value}" required aria-describedby="revision-${id}"></label><small class="v-explanation" id="revision-${id}">${esc(explanation)}</small></div>`;
const options = rows=>rows.map(([id,label])=>`<option value="${id}">${esc(label)}</option>`).join("");
const details = (summary,contents)=>`<details class="v-details"><summary>${esc(summary)}</summary>${contents}</details>`;
const amounts = table(["Variante","Erwachsene / Monat","Minderjährige / Monat","Auszahlungen pro Jahr"],
  variants.map(item=>[item.label,fmt(item.adult)+" €",fmt(item.child)+" €",fmt(item.annual/billion)+" Mrd. €"]));
const history = table(["Szenario 2040","Netto an Erwachsene und Kinder im Pilotmodell","Monatlich pro Person","Zusätzlich zur Pilotzahlung fehlend"],
  Object.values(scenarios).map(({label,years})=>{
    const r=years.at(-1);
    return [label,fmt(r.historicalFundPaid)+" Mrd. €",fmt(r.historicalPayout)+" €",fmt(r.historicalFundNeed)+" Mrd. €"];
  }));
const capital = [ ["incomeTax","Zusätzlicher Nettozufluss aus Einkommensteuer (Mrd. €)",0,"Nur ein tatsächlich zusätzlich verfügbarer Zufluss. Wirkung auf Steuern, Beiträge und Erwerbsanreize getrennt prüfen."],
  ["socialReplacement","Tatsächlich ersetzbare Leistungen (Mrd. €)",0,"Nur einzeln gesetzlich und finanziell nachgewiesene Beträge. Das gesamte Sozialbudget steht nicht zur Verfügung."],
  ["netReturns","Ausschüttbare Kapitalerträge (Mrd. €)",0,"Erst nach Verlustvorsorge, Kosten und Reinvestitionen. Kreditrückzahlungen und gebundenes Kapital zählen nicht."],
  ["cashSavings","Weitere haushaltswirksame Entlastung (Mrd. €)",0,"Nur mit benanntem Kostenträger, Zeitpunkt und rechtlich verfügbarer Rückführung. Vorhandene Kasseneinsparungen bleiben sonst bei der Kasse."],
  ["transition","Einführungs- und Übergangskosten (Mrd. €)",0,"Zusätzliche Verpflichtungen außerhalb bereits angesetzter Fondsverwaltung und Boni."],
  ["reserve","Noch zu bindende Rücklagen (Mrd. €)",0,"Mittel, die zur Absicherung gebraucht werden und nicht ausgeschüttet werden können."]
];
const financeForm = `<form class="v-panel" data-income-finance>
  <div class="v-fields">
  <label class="v-field">Szenario für Deutschland<select name="scenario">${Object.entries(scenarios).map(([id,{label}])=>`<option value="${id}"${id==="mittel"?" selected":""}>${esc(label)}</option>`).join("")}</select></label>
  <label class="v-field">Jahr im Szenario<select name="year">${scenarios.mittel.years.map(({year})=>`<option value="${year}"${year===2040?" selected":""}>${year}</option>`).join("")}</select></label>
  ${number("q","Kinderbetrag in Prozent des Erwachsenenbetrags",100,"Der Startwert 100 übernimmt nur die Vergleichslogik des früheren Modells.",0,300)}
  ${number("whatAdult","Testbetrag Erwachsene (€ je Monat)",1000,"Dieser Betrag dient zur Rückwärtsrechnung für die Kosten. Er ist ein Beispiel.")}
  </div>
  ${details("Gesicherte zusätzliche Geldflüsse oder neue Ausgaben eintragen",`<div class="v-fields">${capital.map(item=>number(...item)).join("")}</div>`)}
  ${details("Versorgung: einen eigenen Engpass prüfen",`<p>Füge einen Wohnungs-, Energie- oder Pflegeengpass modellhaft hinzu. Ohne Kapazitätswert bleibt die reale Obergrenze offen. Der Vergleich lässt sich für jeden Bereich getrennt durchführen.</p>
    <div class="v-fields"><label class="v-field">Versorgungsbereich<select name="segment">${options([["home","Wohnen"],["health","Gesundheit und Pflege"],["energy","Energie"],["food","Ernährung"],["other","Sonstige Grundversorgung"]])}</select></label>
    ${number("headroom","Zusätzlich verfügbares Angebot (Mrd. €)",0,"Eigene Annahme in Preisen von 2025. Null bedeutet im aktivierten Test: kein zusätzliches Angebot.")}
    ${number("demandShare","Konsumanteil in diesem Bereich (%)",45,"Eigene Annahme: Anteil der zusätzlichen Auszahlung, der in diesem Bereich nachgefragt wird.",0,100)}
    ${number("withdrawal","Finanzierungsbedingter Nachfrageentzug (Mrd. €)",0,"Verfügbare Mittel der Finanzierenden, die der Finanzierung dienen.")}
    ${number("withdrawalShare","Anteil des Entzugs in diesem Bereich (%)",0,"Welcher Teil dieses Betrags früher für Ausgaben im betrachteten Bereich verwendet worden wäre.",0,100)}
    <label class="v-field"><span>Versorgungstest verwenden</span><input type="checkbox" name="supply"></label></div>`)}
  ${details("Abhängige Einnahmen als Sensitivität testen",`<p>Diese Arbeitsrechnung behandelt zusätzliche, von der Auszahlung abhängige Rückflüsse als Reaktion. Solche Mittel gelten bis zum Nachweis als ungesichert.</p>
    <div class="v-fields">${number("feedbackRate","Möglicher Rückfluss (% der Auszahlung)",0,"Eigene Testannahme. Ein Teil der Ausgabe könnte in den Fonds zurückfließen.",0,95)}
    ${number("feedbackLimit","Höchstens verfügbarer Rückfluss (Mrd. € pro Jahr)",0,"Die Summe zusätzlicher Rückflüsse ist auf diesen Betrag begrenzt.")}</div>`)}
  <button class="v-button" type="submit">Rechnung aktualisieren</button>
  </form><div data-income-finance-result aria-live="polite">
    ${p("Ohne zusätzliche Quellen trägt der mittlere veröffentlichte Pfad rechnerisch "+fmt(targetStatic.historicalPayout)+" Euro je Person und Monat. Der Betrag dient zur Reproduktion des Vergleichspfads.")}</div>`;
const needsForm = `<form class="v-panel" data-income-needs><div class="v-fields">
    <label class="v-field">Haushaltstyp<select name="household">${options(model.householdTypes.map(item=>[item.id,item.label]))}</select></label>
    ${number("monthlyIncome","Verfügbares Monatsgeld vor der Grunddividende (€)",0,"Was der Haushalt nach Steuern einschließlich sicherer Leistungen zur Verfügung hat.")}
    ${number("householdReserve","Zusätzliche Monatsrücklage (€)",0,"Was für unregelmäßige notwendige Anschaffungen oder unvorhergesehene Ausgaben eingeplant werden soll.")}
    ${number("support","Zusätzlicher persönlicher Unterstützungsbedarf (€)",0,"Zusätzlicher Bedarf, soweit er in den anderen Posten noch nicht enthalten und nicht separat gesichert ist.")}
    ${number("housingChange","Veränderung der Wohn- und Energiekosten (%)",0,"Reale Abweichung vom beobachteten Vergleich. Ein Minus setzt niedrigere Kosten voraus.",-100,300)}
    ${number("mobilityChange","Veränderung der Mobilitätskosten (%)",0,"Eigene Annahme über reale Änderungen gegenüber dem Vergleich.",-100,300)}
    ${number("foodChange","Veränderung der Ausgaben für Ernährung und Getränke (%)",0,"Eigene Annahme über reale Änderungen gegenüber dem Vergleich.",-100,300)}
    </div><button class="v-button" type="submit">Haushalt vergleichen</button></form>
    <div data-income-need-result aria-live="polite"></div>`;
const body =
  section("modellstand","Drei Fragen vor jeder Festlegung",p("Ein sicherer Alltag braucht genug Geld und tatsächlich verfügbare Wohnungen, Lebensmittel, Energie, Gesundheit und Pflege. Die Grunddividende ist ein Mittel dafür. Wirkungswohlstand meint hier den Gewinn an tatsächlicher Freiheit, Sicherheit und Lebensqualität. Ihre künftige Höhe und eine mögliche Altersstaffelung werden weder aus dem früheren Buchbetrag noch aus einer optimistischen Wachstumsannahme übernommen.")
    +table(["Prüfung","Entscheidende Frage"],[
      ["Bedarf","Was fehlt nach Einkommen, gesicherten Leistungen und dem Zugang zu öffentlichen Diensten?"],
      ["Finanzierung","Welche Mittel stehen regelmäßig, netto und für diesen Zweck zur Verfügung?"],
      ["Reale Versorgung","Kann die Nachfrage nach Wohnung, Energie, Personal und Diensten tatsächlich gedeckt werden?"]
    ])) +
  section("anspruch","Woraus sich das Wirkungseinkommen zusammensetzt",
    p("Wirkungseinkommen = Grunddividende + Markteinkommen + Wirkungsbonus. Der individuelle Grundanspruch ist im Zielmodell lebenslang, ohne Bedürftigkeitsprüfung und ohne unmittelbare Kürzung wegen zusätzlichen Markteinkommens. Bestehende Rentenansprüche und notwendige besondere Leistungen sind gesondert geschützt. Kinder haben eigene geschützte Ansprüche. Eine regional unterschiedliche Versorgungslücke kann zusätzliche Unterstützung erfordern.")
    +p("Ein steuerlicher Rückfluss ist von der Grunddividende getrennt zu buchen. Für einen Wirkungsbonus zählen geeignete, nachweisbare Tätigkeiten. Eine Personenbewertung findet dabei keinen Platz. Anerkennung von Erziehung, Betreuung, Angehörigenpflege und Gemeinwesenarbeit erfordert eigene Mittel, Datenschutz, Wahlfreiheit und professionelle Versorgung. Die Finanzierung des Bonus geht vom Fondsbudget vor Ermittlung der Grunddividende ab.")) +
  section("varianten","Die bisherigen 2.000 Euro im Vergleich",
    p(`Referenzpopulation: ${fmt(people.adults)} Erwachsene und ${fmt(people.children)} Minderjährige nach Eurostat am 1. Januar 2025. Das ist eine Stichtagsbevölkerung für den Variantenvergleich. Das Vision-Modell verwendet gesonderte gerundete Bevölkerungsdaten und eine Fortschreibung.`)
    +amounts+p("Die Varianten zeigen Bruttoauszahlungen für zwölf Monate. Verwaltung, Übergangskosten, Wirkungsboni, Steuerwirkungen sowie geschützte Leistungen werden gesondert betrachtet. Die Altersstaffeln sind Testfälle. Aus den unterschiedlichen Bedarfen und Rechten von Kindern folgt daraus noch kein bestimmtes Verhältnis.")) +
  section("haushalt","Was kostet ein gutes Leben?",
    p("Die amtliche Einkommens- und Verbrauchsstichprobe zeigt, was vergleichbare Haushalte im Durchschnitt tatsächlich ausgegeben haben. Beobachtete Ausgaben sind kein menschenwürdiger Mindestbedarf. Unterschiede bei Wohnort, Familiengröße, Alter, verfügbarer Ausstattung, Zugang zu Gesundheitsleistungen und besonderem Unterstützungsbedarf müssen zusätzlich untersucht werden.")
    +basketTableHtml()+p("Die Werte für 2025 entstehen durch Preisfortschreibung der einzelnen Ausgabengruppen. Für zusammengefasste Lebensmittel, Getränke und Tabak sowie Versicherungs- und Finanzdienste kommt ersatzweise der Gesamtindex zum Einsatz. Die gerundeten Einzelwerte können geringfügig von der veröffentlichten Gesamtsumme abweichen. Die Tabelle erfasst nur private Geldbeträge. Öffentliche Leistungen werden separat untersucht. Erwartete Einsparungen aus besserem Wohnen, Mobilität oder Versorgung können als Annahme getestet werden.")
    +needsForm
    +details("Was heutige Regelbedarfe über Alter und Haushalte zeigen",p(`In der geltenden Vergleichstabelle für 2025 stehen ${fmt(ruleNeeds.adultSingle)} Euro für die erste Regelbedarfsstufe und jeweils ${fmt(ruleNeeds.adultPartner)} Euro für erwachsene Partner mit Regelbedarfsstufe 2. Die Stufen enthalten keine individuelle Warmmiete. Für einen dynamischen Test werden die geltenden Zahlen nur als Verhältnis zum ersten Erwachsenenbetrag eingesetzt. Verfügbares Jahresbudget in dieser Übung sind angenommene ${fmt(worksheetExample.annualNet/billion)} Milliarden Euro. Erwachsenenbetrag im Test sind ${fmt(worksheetExample.adultMonthly)} Euro im Monat.`)
      +table(["Altersgruppe","Menschen zum Vergleichsstichtag","Heutiger Regelbedarf je Monat","Betrag im dynamischen Test"],worksheetExample.childBands.map(row=>[row.age+" Jahre",fmt(row.people),fmt(row.ruleNeed)+" €",fmt(row.monthly)+" €"]))
      +p("Heutige Regelbedarfe sind weder eine automatisch richtige Kinderquote noch eine vollständige Grundbedarfsrechnung. Eine neue Staffelung braucht aktuelle Ausgabedaten, geschützte Kinderansprüche und die Prüfung individueller und regionaler Bedarfe."))
    +details("Wohnen macht einen großen Unterschied",p("Die folgenden Werte zeigen Nettokaltmieten im Jahr 2025. Die Beispielgröße von 60 m² dient nur dazu, den Preisunterschied vergleichbar zu machen. Heiz- und Nebenkosten sowie die Verfügbarkeit sind separat zu prüfen.")
      +table(["Wohnsituation","Euro je m²","60 m² im Rechenbeispiel"],Object.entries(rent.observed).map(([type,price])=>[type,fmt(price)+" €",fmt(price*60)+" €"])))) +
  section("rechner","Wie viel wäre mit welchen Mitteln möglich?",
    p("Die Rückwärtsrechnung teilt die jährlich verfügbaren Mittel durch zwölf Monate und die gewichtete Zahl der Empfänger. Je höher die zusätzlichen Verpflichtungen, desto weniger bleibt für die Grunddividende. Hintergrund sind die mit der Vision veröffentlichten Jahrespfade für Haushalte, Unternehmen, Staat, Sozialversicherung, Finanzsektor, Fonds und Ausland. Die Rechnung übernimmt ihre Annahmen als Vergleich und bucht die zusätzlichen Einkommensströme mit Gegenpartei.")
    +financeForm) +
  section("vergleich","Warum kommt die Vision bisher auf niedrige Beträge?",
    history+p("Im mittleren Pfad fließen in 2040 rund 1,23 Milliarden Euro aus dem verbleibenden Aufkommen der Produktsteuer und 7,62 Milliarden Euro aus dem modellierten Maschinenwertschöpfungsbeitrag an den Fonds. Nach Verwaltung und Boni stehen rund 7,25 Milliarden Euro für die Grunddividende bereit. Kostensenkungen der Sozialversicherung werden bei ihr verbucht. WEstG-Mehrerträge, tatsächlicher Ersatz geschützter Leistungen und nachhaltig ausschüttbare Kapitalerträge wurden im bisherigen Piloten nicht mitgerechnet. Für diese Kanäle stehen Modellfelder bereit, die bis zum Nachweis bei null beginnen.")
    +details("Was frühere Finanzierungsrechnungen angesetzt haben",p(`Eine frühere Arbeitsfassung zum sozialen Gleichgewicht kam bei ${fmt(earlyBalance.quantity/1e6)} Millionen Menschen und ${fmt(earlyBalance.monthly)} Euro pro Monat auf ${fmt(earlyBalance.annual/billion)} Milliarden Euro jährlich. Sie setzte ${fmt(earlyBalance.claimedInflowBillions)} Milliarden Euro an möglichen Fondsquellen an.`)
      +table(["Früherer Finanzierungsansatz","Angesetzte Mrd. € pro Jahr"],earlyBalance.sourcesBillions)
      +p("Die volle Übertragung geschützter Sozialleistungen, die damalige Änderung der Mehrwertsteuersätze und automatisch verfügbare Einsparungen sind keine heutigen Finanzierungspfade. Selbst die alte Vergleichssumme deckt die dort genannten 1.000 Milliarden Euro Grunddividende, 150 bis 200 Milliarden Euro Boni und 90 Milliarden Euro Verwaltung zusammengenommen nicht. Es fehlen dann 70 bis 120 Milliarden Euro.")
      +p(`In einer anderen Arbeitsfassung sollten ${fmt(earlySimple.exampleExtraFundingBillions)} Milliarden Euro für ${fmt(earlySimple.quantity/1e6)} Millionen Erwachsene zusätzlich ${fmt(earlySimple.claimedExtraMonthly)} Euro im Monat ergeben. Mit denselben Eingaben sind es rund ${fmt(earlyMonthly)} Euro. Für 200 Euro wären 120 Milliarden Euro nötig, noch vor Zusatzaufgaben. Die Herkunft aus früheren Arbeitsfassungen ist belegt. Ihre genaue Entstehungszeit ist offen.`))
    +p("Sektorale Zahlungsströme und reale Größen werden getrennt geführt. Die Finanzierung enthält keine pauschalen Wachstumsgewinne. Eine ausgerechnete Rückflussquote ist eine Sensitivität. Wird sie im Modell aktiviert, wird der Zusammenhang zwischen Auszahlung und zusätzlichen Nettomitteln iterativ gelöst. Belastbare Rückflüsse müssten anhand von Daten zu Steuern, Verdrängung, Arbeitsangebot und Konsum geschätzt werden.")) +
  section("recht","Gesetz, Fonds und Schutz der Ansprüche",
    p("Die Mehrwertsteuersätze gelten weiter. Die eigenständige Produktwirkungssteuer kann nach Abzug der Verbraucherentlastung und weiterer Bindungen einen gesetzlich verfügbaren Nettozufluss liefern. Die Finanzierung der absoluten Preisumkehr und der Grunddividende darf denselben Euro nicht zweimal beanspruchen. Im WStG-Entwurf bezeichnet WEstG das Einkommensteuermodul. Die Produktwirkungssteuer und die steuerliche Behandlung von Einkommen werden getrennt geprüft. Zusätzliche Erträge aus Automatisierung dürfen nach Kosten und Reinvestitionen nur einmal in die Rechnung eingehen.")
    +details("Sozialbudget und geschützte Leistungen",p("Das Sozialbudget weist bestehende Leistungen und Verpflichtungen aus. Der Bruttohaushalt steht der Grunddividende nicht zur Verfügung. In der Modellbasis ist kein Leistungstransfer freigegeben. Die Zeilen zeigen Institutionen und sind wegen der Abgrenzung des konsolidierten Gesamtwertes nicht zu einer eigenen Gesamtsumme zu addieren.")
      +table(["Leistungsbereich","2025, vorläufig","Prüfregel"],socialBudget.rows.map(([,label,million,assessment])=>[label,fmt(million/1000)+" Mrd. €",assessment])))
    +p("Offen sind die rechtliche Ausgestaltung des WEstG, die steuerliche Behandlung des Grundbetrags, die Verwendung des Aufkommens, Datenschutz und Durchsetzung geschützter Kinderansprüche. Der Prüfauftrag umfasst insbesondere Gleichbehandlung, Sozialstaatsprinzip, Finanzverfassung, Europarecht und Rechtsschutz. Eine Auszahlung kann weder bestehende individuell erforderliche Hilfe noch das verfassungsrechtlich geschützte Existenzminimum nach unten begrenzen.")) +
  section("einfuhrung","Wann eine weitere Stufe vertretbar wäre",
    p("Die Ausweitung braucht dauerhaft gesicherte Nettozuflüsse, eine belastbare Angebotsreaktion und tragfähige Versorgung. Prüfe Miet- und Unterkunftskosten, Wartezeiten, offene Stellen und Arbeitsangebot, Lieferfähigkeit, Preisentwicklung, Zugänge für Menschen mit Unterstützungsbedarf und Wirkung auf die Einkommensverteilung. Auslösende Grenzen sind anhand von Vergleichsdaten und Pilotbefunden zu bestimmen. Bei einer Verschlechterung werden weitere Stufen angepasst oder zurückgestellt. Erworbene Ansprüche und notwendiger Schutz werden gesondert gesichert.")
    +p("Ein einmaliger Preissprung wird von anhaltender Inflation getrennt. Auch eine ausgeglichene Finanzierung kann Nachfrage zu knappen Gütern verschieben. Wohnungsbau, Wettbewerb, Energieeffizienz und schrittweise Einführung sind deshalb getrennt zu modellieren. Die unabhängige Geldpolitik bleibt zu berücksichtigen. Ergebnisse konventioneller Grundeinkommensstudien dienen als Vergleich, weil sie eine andere Finanzierungs- und Wirtschaftsordnung testen.")) +
  section("lehre","Übung der WÖk-Akademie zum Skript 52",
    p("Für die Übung stehen 120 Milliarden Euro pro Jahr zur Verfügung, nachdem Verwaltung, Rücklagen und Wirkungsboni berücksichtigt sind. Setze zum Vergleich eine Kinderquote von 50 Prozent und die Eurostat-Bevölkerung von Januar 2025 an. Das Budget und die Kinderquote sind Übungsannahmen. Die Bevölkerungszahlen sind amtlich.")
    +`<ol><li>Berechne den Monatsbetrag für Erwachsene und Kinder und erkläre, welche Annahme die Altersstaffelung bestimmt.</li><li>Bestimme den Zahlungsbedarf für eine von dir gewählte andere Kinderquote. Erläutere, was gleich bleibt, wenn die Gesamtauszahlung weiterhin auf das Fondsbudget beschränkt ist.</li><li>Wähle ein Beispiel mit knappem Wohnraum und unterscheide dabei den Finanzierungsbedarf, die persönliche Bedarfslücke und die tatsächlich verfügbare Versorgung.</li></ol><details class="v-details"><summary>Rechenweg und Musterlösung</summary>${p("120 Milliarden Euro geteilt durch 12 × (69.602.098 + 0,5 × 13.975.042) ergeben rund 130,57 Euro im Monat für Erwachsene und 65,28 Euro für Kinder. Die Kinderquote wird erst als letzter Schritt mit ungerundeten Beträgen angewendet. Wird der Anspruchskreis bei gleichem Budget größer, fällt der Betrag je gewichteten Anspruch. Eine höhere Nachfrage nach knappen Wohnungen kann zunächst Preise erhöhen oder die Wartezeit verlängern. Die Auszahlung allein zeigt daher keinen gesicherten Zugang.")}</details><p>${link("/bibliothek/studienskripte/v4/woek-g-base-052/","Zitierfähige V4-Fassung von Skript 52")}</p>`) +
  section("quellen","Quellen, Formeln und historische Stände",
    `<ul>${Object.values(model.sources).map(source=>`<li>${link(source.url,source.name)}</li>`).join("")}</ul>`
    +p("Beträge sind Vergleichswerte und bilden keinen neuen festgelegten Auszahlungsbetrag. Bedarf, Finanzierung und Versorgung bleiben getrennt sichtbar. Untersuchungen zu regionalen Warenkörben, besonderen individuellen Bedarfen und bundesweiten Kapazitätsgrenzen sind offen.")
    +`<p>${link("/api/v1/einkommen-revision.json","Quellen, Varianten und jährliche Zahlungsströme als JSON")} · ${link("/referenz/einkommensrevision/varianten.csv","Historische und alternative Beträge als CSV")}</p>`);

function basketTableHtml() {
  return table(["Haushaltstyp","Beobachtete Konsumausgaben 2023","Rechnung in Preisen von 2025"],basketTable);
}
const shell = (heading,description,content)=>`<!doctype html>
<html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(heading)} | Wirkungsökonomie</title><link rel="canonical" href="https://wirkungsoekonomie.de${route}">
<meta name="description" content="${esc(description)}"><meta name="search_title" content="${esc(heading)}">
<meta name="search_description" content="${esc(description)}"><meta name="search_section" content="Wirkungseinkommen">
<link rel="icon" href="/assets/img/brand/favicon.svg" type="image/svg+xml"><link rel="stylesheet" href="/assets/css/style.css"><link rel="stylesheet" href="/assets/css/vision.css"></head><body>
${renderSiteHeader("../../")}
<main class="vision" data-search-content><header class="v-pagehead"><p class="v-kicker">Fachstand ${model.edition} · Rechenstand mit offenen Prüfungen</p><h1>${esc(heading)}</h1>${p(description)}</header>${content}</main>
${renderSiteFooter("../../")}
<script type="module" src="/assets/js/woek-income-revision-ui.js"></script>
</body></html>\n`;
write("referenz/einkommensrevision/index.html",shell(title,desc,body));
write("referenz/einkommensrevision/varianten.csv",["Variante,Erwachsene_EUR_Monat,Minderjaehrige_EUR_Monat,Brutto_EUR_Jahr",...variants.map(({label,adult,child,annual})=>[label,adult,child,annual].join(","))].join("\n")+"\n");
write("api/v1/einkommen-revision.json",JSON.stringify({...model,variants,worksheetExample,historicalWorkpapers,scenarios},null,2)+"\n");
console.log(`Einkommensrevision ${model.edition}: ${variants.length} Varianten und ${Object.keys(scenarios).length} Zahlungsstrom-Szenarien.`);
