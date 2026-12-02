import { annuity, automationCase, fundBudget, priceEffect } from "./model.js";
import { absolutePriceReversal } from "../woek-product-scenario.js";
import { capacityPressure, financingBridge, housingCredit, purchasingPower } from "./stability.js";

// A field specifies label, unit, example, minimum, maximum, step. Percentages
// are converted once at the model boundary.
const percent = (label, initial) => [label, "%", initial, 0, 100, 0.1];
const rate = (label, initial) => [label, "%", initial, 0, 25, 0.1];
const eur = (label, initial, min = 0, max = 10000000) => [label, "€", initial, min, max, 0.01];
const count = (label, initial, min = 0, max = 1000000, unit = "") => [label, unit, initial, min, max, 1];
const pct = (value) => value / 100;
const lines = (...rows) => rows;
export const labs = {
  produktsteuer: {
    title: "Absolute Preisumkehr und Fonds",
    intro: "Der gemeinsame T-Shirt-Lernfall von Film und Website. Verändere Absatz, Weitergabe, gesicherte Mittel und die Kosten des besser wirkenden Shirts. Die Umsatzsteuer folgt in beiden Fällen dem Regelsatz. Die Klassen bleiben Lehrannahmen.",
    fields: {
      unitsA:count("Verkäufe des schlechter wirkenden Shirts A",100),
      unitsB:count("Verkäufe des besser wirkenden Shirts B",100),
      pass:percent("Weitergabe der Zusatzsteuer",100),
      improvedCost:eur("Kosten je Shirt B",10),
      securedBudget:eur("Zusätzlich gesicherte Fondsmittel",0),
      commitments:eur("Verwaltung, Rücklagen und weitere Verpflichtungen",0)
    },
    formula: "Die unabhängige Wirkungssteuer fällt im Lernfall einmal an. Die Fondsleistung an den Verkäufer ist als preisbezogener Teil der Gegenleistung angesetzt. Das Budget deckt höchstens den Bedarf und wird auf ganze Cent je verkauftem Shirt verteilt. Der unverändert zusammengesetzte Warenkorb dient allein als Vergleich.",
    calculate(v, shirts) {
      const row = absolutePriceReversal(shirts, {unitsA:v.unitsA,unitsB:v.unitsB,passThrough:Math.round(v.pass),
        improvedCost:Math.round(v.improvedCost*100),securedBudget:Math.round(v.securedBudget*100),commitments:Math.round(v.commitments*100)});
      return lines(["Shirt A bisher", row.shirtA.base.gross/100,"€"],["Shirt A nach Wirkungssteuer",row.shirtA.gross/100,"€"],
        ["Shirt B ursprünglich",row.originalB.gross/100,"€"],["Shirt B vor Entlastung",row.shirtB.gross/100,"€"],
        ["Kundenzahlbetrag B nach gedeckter Entlastung",row.customerB/100,"€"],["Stücküberschuss B",row.shirtB.contribution/100,"€"],
        ["Wirkungssteueraufkommen",row.taxRevenue/100,"€"],["Entlastung für Zielpreis nötig",row.reliefNeed/100,"€"],
        ["Tatsächlich gedeckte Entlastung",row.reliefPaid/100,"€"],["Finanzierungslücke vor Cent-Rundung",row.budgetGap/100,"€"],
        ["Offene Zielentlastung nach Cent-Rundung",row.gap/100,"€"],
        ["Weitere nicht gedeckte Verpflichtungen",row.commitmentsGap/100,"€"],
        ["Rest im Fonds nach Entlastung",row.remaining/100,"€"],["Separater Umsatzsteuereffekt",row.vatChange/100,"€"],
        ["Kundenausgaben bei derselben Absatzmenge vorher",row.basketBefore/100,"€"],
        ["Kundenausgaben bei derselben Absatzmenge nachher",row.basketAfter/100,"€"],["Veränderung dieses Warenkorbs",row.basketChangePct,"%"]);
    }, sources: "mwst,wallons,ust12,wstg"
  },
  preisreaktion: {
    title:"Absatzreaktion und Steueraufkommen",
    intro:"Ein Produkt mit unabhängiger Bemessungsgrundlage. Wähle die Umsatzsteuer nach Produktkategorie und variiere Weitergabe und Preiselastizität.",
    fields:{net:eur("Nettopreis vor Einführung",12,0.01), unitCost:eur("Stückkosten",8),base:eur("Gesonderte Bemessungsgrundlage",12),
      tariff:rate("Beispieltarif der Produktwirkungssteuer",25),pass:percent("Weitergabe",100),
      vat:["Umsatzsteuer der Produktkategorie","%",19,7,19,1],volume:count("Absatz bisher",100),
      elasticity:["Betrag der Eigenpreiselastizität","",0.8,0,5,0.1]},
    formula:"Absatz = Ausgangsabsatz × (neuer Preis ÷ bisheriger Preis) hoch minus Elastizität. Der Absatz ist ein Erwartungswert. Ersatzkäufe, Marktstruktur und eine zusätzliche preisbezogene Fondsleistung bleiben hier offen.",
    calculate(v) {
      const row = priceEffect({...v, tariff:pct(v.tariff),pass:pct(v.pass),vat:pct(v.vat)});
      return lines(["Endpreis bisher",row.previous,"€"],["Endpreis im Modell",row.end,"€"],["Absatz nach Preisänderung",row.quantity,"Stück"],
        ["Stücküberschuss",row.unitMargin,"€"],["Wirkungssteueraufkommen",row.taxRevenue,"€"],
        ["Veränderung des Umsatzsteueraufkommens",row.vatDelta,"€"],["Veränderung des Überschusses aus Absatz",row.marginDelta,"€"]);
    }, sources:"mwst,ust12,wstg"
  },
  finanzierungsbruecke: {
    title:"Grunddividende rückwärts finanzieren",
    intro:"Die Rechnung startet mit dem historischen Vergleich von 2.000 Euro. Der Betrag ist frei wählbar. Jede Quelle ist als tatsächlich gesicherter jährlicher Nettozufluss zu belegen. Bestehende Ansprüche, nicht liquiditätswirksame Nutzen sowie bereits gebuchte Fondsmittel können die Lücke nicht schließen.",
    fields:{
      eligible:count("Anspruchspersonen",83500000,1,100000000), monthlyTarget:eur("Realer Monatsbetrag je Person",2000,0,5000),
      bonus:count("Wirkungsboni",0,0,3500,"Mrd. €"), additionalBenefits:count("Zusätzlich verbleibende oder neue Leistungen",0,0,3500,"Mrd. €"),
      transition:count("Verwaltung und Übergang",0,0,3500,"Mrd. €"), replaceable:count("Rechtlich und praktisch tatsächlich ersetzbare Leistungen",0,0,3500,"Mrd. €"),
      netTax:count("Zusätzlich sicher verfügbare Nettosteuern",0,0,3500,"Mrd. €"), machine:count("Tatsächliche Nettomittel aus Automatisierung",0,0,3500,"Mrd. €"),
      distributions:count("Ausschüttbare Nettoerträge",0,0,3500,"Mrd. €"), cashSavings:count("Nachweislich liquiditätswirksame Entlastung",0,0,3500,"Mrd. €")
    },
    formula:"Bruttobedarf = Anspruchspersonen × Monatsziel × 12. Vom Ziel plus Zusatzkosten gehen nur einzeln belegte, zusätzliche Mittel ab. Die erreichbare Auszahlung ergibt sich nach Abzug der anderen Verpflichtungen.",
    calculate(v) {
      const money = Object.fromEntries(Object.entries(v).map(([key,value])=>[key,["eligible","monthlyTarget"].includes(key)?value:value*1e9]));
      const f=financingBridge(money);
      return lines(["Bruttoauszahlungsbedarf",f.target/1e9,"Mrd. €"],["Zusatzverpflichtungen",f.extraCosts/1e9,"Mrd. €"],["Gesicherte Deckung",f.secured/1e9,"Mrd. €"],["Noch zu finanzieren",f.gap/1e9,"Mrd. €"],["Erreichbare Obergrenze je Monat",f.ceiling,"€"]);
    }, sources:"population,socialBudget"
  },
  kaufkraft: {
    title:"Kaufkraft und Nachfrageüberhang",
    intro:"Der Preisindex und die knappe Kapazität beantworten verschiedene Fragen. Setze einen Preisstand und teste die zusätzlichen Ausgaben bei unterschiedlichen Konsumneigungen der Empfänger und der Finanzierenden.",
    fields:{
      nominal:eur("Nominale Grunddividende",2000,0,30000),
      prices:["Preisänderung deines Warenkorbs seit dem Bezugsjahr","%",10,-50,150,0.1],
      transfer:count("Zusätzlich verfügbarer Transfer im Jahr",100,0,3000,"Mrd. €"),
      funding:count("Nachfrageentzug bei Finanzierenden",100,0,3000,"Mrd. €"),
      recipient:percent("Konsumanteil bei Empfängern",85),payer:percent("Konsumanteil bei Finanzierenden",55),
      capacity:count("Zusätzlich inländisch realisierbares Angebot im selben Zeitraum",25,0,3000,"Mrd. €")
    },
    formula:"Reale Kaufkraft = nominaler Betrag ÷ Preisindex. Zusätzliche Nachfrage = Auszahlung × Konsumneigung der Empfänger − Entzug × Konsumneigung der Finanzierenden. Der Vergleich mit zusätzlichem Angebot zeigt rechnerischen Druck, aus dem sich keine Inflationsrate ableitet.",
    calculate(v) {
      const p=purchasingPower(v.nominal,v.prices);
      const c=capacityPressure({transfers:v.transfer,financingWithdrawal:v.funding,recipientPropensity:pct(v.recipient),payerPropensity:pct(v.payer),capacity:v.capacity});
      return lines(["Kaufkraft in Preisen des Bezugsjahres",p.real,"€"],["Erforderlicher Betrag bei gleichem realem Ziel",p.equivalent,"€"],["Zusätzliche Konsumnachfrage netto",c.incrementalDemand,"Mrd. €"],["Rechnerischer Nachfrageüberhang",c.gap,"Mrd. €"]);
    },sources:"vpi"
  },
  wohnkredit: {
    title:"Wohnkosten und Wirkungskredit",
    intro:"Das Filmbeispiel unterstellt gleiche Tilgung. Die Anbieter geben einen Anteil des niedrigeren Zinsaufwands vertraglich gebunden weiter.",
    fields:{principal:eur("Ausstehendes Kreditkapital",200000),base:rate("Konventioneller Jahreszins",4),impact:rate("Modellzins im Wirkungskredit",3),
      pass:percent("Gebundene Weitergabe an Bewohner",90),costs:eur("Monatliche Wohnkosten bisher",1140),income:eur("Verfügbares Haushaltseinkommen",3000,0.01)},
    formula:"Finanzierungsvorteil im ersten Jahr = Kreditbetrag × Zinsdifferenz. Der gebundene Anteil senkt die jährlichen Wohnkosten. Ein negativer Betrag bleibt außerhalb des Modells.",
    calculate(v) {
      const x=housingCredit({principal:v.principal,interestBefore:pct(v.base),interestAfter:pct(v.impact),householdShare:pct(v.pass),monthlyBefore:v.costs,householdIncome:v.income});
      return lines(["Jährlicher Zinsvorteil",x.annualSaving,"€"],["Jährlicher Vorteil Haushalt",x.household,"€"],["Jährlicher Finanzierungsvorteil des Anbieters",x.provider,"€"],["Monatliche Wohnkosten nach Weitergabe",x.monthlyAfter,"€"],
        ["Wohnkostenquote vorher",x.burdenBefore*100,"%"],["Wohnkostenquote nachher",x.burdenAfter*100,"%"],
        ["Verfügbar nach Wohnkosten vorher",x.remainingBefore,"€"],["Verfügbar nach Wohnkosten nachher",x.remainingAfter,"€"]);
    },sources:"housing"
  },
  care: {
    title:"Care-Anerkennung und Betreuungskapazität",
    intro:"Eine Modellrechnung für ein freiwilliges, begrenztes Programm. Professionelle Versorgung hat einen eigenen Etat und eigene Kapazitätsgrenzen. Zahlen aus der Zeitverwendungserhebung beschreiben unbezahlte Arbeit in einem weiteren Sinn.",
    fields:{places:count("Förderfähige Plätze",1000,1),hours:count("Anerkannte Stunden pro Person und Monat",20,0,150),
      pay:eur("Modellzahlung je anerkanntem Zeitraum von einer Stunde",10),admin:eur("Zusätzliche jährliche Verwaltung",15000), professional:eur("Nachgewiesener jährlicher Aufwand für professionelle Ergänzung",250000),
      budget:eur("Gesicherter Jahresetat",2000000)},
    formula:"Bedarf = Plätze × Stunden × Satz × 12 + professionelle Ergänzung + Verwaltung. Nur der nach Versorgung und Verwaltung verfügbare Jahresetat trägt weitere förderfähige Plätze.",
    calculate(v) {
      const fixed=v.admin+v.professional;
      const annualUnit=v.hours*v.pay*12;
      return lines(["Jahresbedarf",v.places*annualUnit+fixed,"€"],["Vorgesehener Etat",v.budget,"€"],["Offener Finanzierungsbedarf",Math.max(0,v.places*annualUnit+fixed-v.budget),"€"],
        ["Finanzierbare Plätze bei unverändertem Modell",annualUnit?Math.floor(Math.max(0,v.budget-fixed)/annualUnit):null,"Plätze"]);
    },sources:"careGap,unpaidHours"
  },
  innovation: {
    title:"Realisierter Produktivitätsgewinn",
    intro:"Vergleiche Output je Stunde und tatsächlich frei gewordene Zeit. Ob daraus ein gesellschaftlicher Nutzen entsteht, hängt vom Einsatz der Zeit, der Qualität und von Nebenwirkungen ab.",
    fields:{outputBefore:count("Leistung vorher",4000,1),outputAfter:count("Vergleichbare Leistung nachher",4000,1),
      hoursBefore:count("Arbeitsstunden vorher",4000,1),hoursAfter:count("Arbeitsstunden nachher einschließlich zusätzlicher Prüfung",3200,1)},
    formula:"Produktivitätsänderung = (Leistung nachher ÷ Stunden nachher) ÷ (Leistung vorher ÷ Stunden vorher) − 1. Zeitersparnis bei vergleichbarer Leistung bewertet die gleiche Menge mit der alten Stundenproduktivität.",
    calculate(v) {
      const expected=v.outputAfter*v.hoursBefore/v.outputBefore;
      const saved=expected-v.hoursAfter;
      const gain=expected/v.hoursAfter-1;
      return lines(["Leistung je Stunde vorher",v.outputBefore/v.hoursBefore,"Einheiten"],["Leistung je Stunde nachher",v.outputAfter/v.hoursAfter,"Einheiten"],["Änderung der Produktivität",gain*100,"%"],["Zeitgewinn bei gleicher Vergleichsleistung",saved,"Stunden"],["Zeitgewinn relativ zum Vergleichsaufwand",saved/expected*100,"%"]);
    },sources:"hours"
  },
  rente: {
    title:"Wirkungsrente und geschützte Ansprüche",
    intro:"Die Grunddividende wird im Zielmodell lebenslang gedacht. Die Rechnung führt sie einmal auf. Bestehende Ansprüche und zusätzliche Leistungen haben eigene Finanzierungswege.",
    fields:{earned:eur("Monatlich geschützter erworbener Anspruch",1400),dividend:eur("Monatlich tatsächlich gedeckter Grunddividendenbetrag",0),
      complement:eur("Vorgesehene zusätzliche monatliche Leistung",150),tax:eur("Modellabzug Steuern und Beiträge",150),
      eligible:count("Empfangsberechtigte der zusätzlichen Leistung",1000000,1,100000000),available:count("Verfügbarer Kapitalertrag und sonstige gesicherte Mittel",1,0,500,"Mrd. € pro Jahr")},
    formula:"Die zusätzliche Leistung wird auf das vorhandene Jahresbudget begrenzt. Der alte Anspruch und die Grunddividende werden daneben nur als gesonderte Zahlungspositionen angezeigt. Verrechnung und Steuerrecht einer Reform sind gesondert zu klären.",
    calculate(v) {
      const fund=financingBridge({eligible:v.eligible,monthlyTarget:v.complement,distributions:v.available*1e9});
      const paid=fund.paid/v.eligible/12;
      return lines(["Geschützter erworbener Anspruch im Beispiel",v.earned,"€ / Monat"],["Grunddividende aus separater Finanzierung",v.dividend,"€ / Monat"],
        ["Gedeckte zusätzliche Leistung",paid,"€ / Monat"],["Illustrativer Betrag nach Modellabzug",v.earned+v.dividend+paid-v.tax,"€ / Monat"],["Fehlbetrag der zusätzlichen Leistung",fund.gap/1e9,"Mrd. €"]);
    },sources:"pension,population"
  },
  kapitalfonds: {
    title:"Wirkungsfonds und Ausschüttungsfähigkeit",
    intro:"Eine vereinfachte Jahresrechnung für einen Investitionsfonds. Einlagen, realisierte Zahlungsrückflüsse, offene Zusagen und Wertverluste haben unterschiedliche Folgen.",
    fields:{capital:count("Liquider Bestand am Jahresanfang",10,0,3500,"Mrd. €"),newMoney:count("Neu zugeflossene Einlagen",2,0,3500,"Mrd. €"),
      investments:count("Geplante Investitionsauszahlungen",6,0,3500,"Mrd. €"),committed:count("Gebundene Verpflichtungen und Rücklagen",3,0,3500,"Mrd. €"),
      cashReturn:count("Tatsächlich realisierte Ertragszahlungen",1,0,3500,"Mrd. €"),cost:count("Verwaltungskosten",0,0,3500,"Mrd. €"),
      valuationLoss:count("Wertverlust bestehender Anlagen ohne Auszahlung",2,0,3500,"Mrd. €")},
    formula:"Ausschüttbare Obergrenze ist das kleinere von realisiertem Nettoertrag und freier Liquidität nach Investitionen und Verpflichtungen. Ein buchhalterischer Wertverlust mindert das Vermögen, wird hier aber nicht ein zweites Mal als Auszahlung erfasst.",
    calculate(v) {
      const liquid=v.capital+v.newMoney+v.cashReturn-v.investments-v.cost;
      const maximum=Math.max(0,Math.min(v.cashReturn-v.cost,liquid-v.committed));
      return lines(["Liquidität vor Ausschüttung",liquid,"Mrd. €"],["Gebundene Verpflichtungen",v.committed,"Mrd. €"],["Obergrenze ausschüttbarer Erträge",maximum,"Mrd. €"],["Offener Liquiditätsbedarf",Math.max(0,v.committed-liquid),"Mrd. €"],["Separater Bewertungsverlust",v.valuationLoss,"Mrd. €"]);
    },sources:"investment,interest"
  },
  fonds: {
    title:"Wirkungseinkommen und Fonds", intro:"Rechnen Sie vom verfügbaren Geld zurück. Die bestehenden Leistungen bleiben ein Kontextposten. Zusätzliche Boni und Verwaltung haben Vorrang bei der Berechnung des verfügbaren Restbetrags.",
    fields:{eligible:count("Anspruchsberechtigte",83500000,1,100000000),target:eur("Gewünschte Grunddividende pro Monat",100),opening:count("Anfangsbestand",0,0,500,"Mrd. €"),
      receipts:count("Tatsächlich verfügbare Fonds-Einnahmen",15,0,500,"Mrd. €"),refund:count("Zusätzliche übrige steuerliche Rückflüsse an den Fonds",0,0,100,"Mrd. €"),
      legacy:count("Geschützte bestehende Leistungen außerhalb des Fonds",1431,0,3000,"Mrd. €"),bonus:count("Zusätzliche tätigkeitsbezogene Boni",1,0,300,"Mrd. €"),
      admin:count("Verwaltungskosten",1,0,100,"Mrd. €"),reserves:count("Gebundene Rücklage im Rechenjahr",1,0,100,"Mrd. €")},
    formula:"Verfügbar = Anfangsbestand + tatsächliche Einnahmen + zusätzliche Rückflüsse. Zahlbare Grunddividende = Minimum aus gewünschter Auszahlung und Rest nach Verpflichtungen. Hier wird die Rücklage für das Rechenjahr abgezogen.",
    calculate(v) {
      const x = fundBudget({opening:v.opening*1e9,receipts:(v.receipts+v.refund)*1e9,admin:v.admin*1e9,bonus:v.bonus*1e9,reserves:v.reserves*1e9,eligible:v.eligible,monthlyTarget:v.target});
      return lines(["Bruttobedarf",x.requested/1e9,"Mrd. €"],["Finanzierbare Auszahlung bei gesetztem Ziel",x.paid/1e9,"Mrd. €"],["Zielbezogene Auszahlung im Monat",x.monthly,"€"],
        ["Finanzierbare Obergrenze im Monat",x.ceiling,"€"],["Gesamte ungedeckte Verpflichtungen",x.gap/1e9,"Mrd. €"],["Rest nach Rücklage",x.closing/1e9,"Mrd. €"],["Geschützte bestehende Leistungen",v.legacy,"Mrd. €"]);
    },
    sources:"population,socialBudget,wstg"
  },
  automatisierung: {
    title:"KI und Automatisierung", intro:"Verteilen Sie den einmalig verfügbaren Nettomehrertrag eines Betriebs. Eine Erlössteigerung zählt erst nach Kosten und mit einem begründeten Gegenfaktum.",
    fields:{hours:count("Arbeitsstunden im Ausgangsjahr",20000,1,1e7),valuePerHour:eur("Wertschöpfung je Stunde",70,0.01,10000),
      productivity:percent("Produktivitätsgewinn",20),invest:eur("Investitionskosten im Rechenjahr",80000),running:eur("Laufende Kosten",40000),
      hoursShare:percent("Arbeitszeitverkürzung",20),wagesShare:percent("Löhne",20),pricesShare:percent("Preisweitergabe",15),
      investmentShare:percent("Wiederanlage",15),publicShare:percent("Gesellschaftlicher Beitrag",10)},
    formula:"Bruttomehrertrag = Arbeitsstunden × Wertschöpfung je Stunde × Produktivitätsänderung. Die Summe verteilbarer Anteile beträgt höchstens den Nettomehrertrag. Der Rest geht an das Unternehmen. Zeitäquivalent = Zeitanteil in Euro ÷ Wertschöpfung je Stunde.",
    calculate(v) {
      const x=automationCase({...v,productivity:pct(v.productivity),hoursShare:pct(v.hoursShare),wagesShare:pct(v.wagesShare),pricesShare:pct(v.pricesShare),investmentShare:pct(v.investmentShare),publicShare:pct(v.publicShare)});
      return lines(["Bruttomehrertrag",x.gross,"€"],["Netto nach Kosten",x.net,"€"],["Arbeitszeitäquivalent",x.timeHours,"Stunden"],["Lohnplus",x.wages,"€"],["Preisweitergabe",x.prices,"€"],["Investition",x.reinvestment,"€"],["Unternehmensrest",x.profit,"€"],["Möglicher gesellschaftlicher Zahlungsstrom",x.publicShare,"€"]);
    }, sources:"employment,hours,wages"
  },
  gesundheit: {
    title:"Prävention und Versorgung", intro:"Ein hypothetisches Programm. Kosten, Erkrankungen und Lebensqualität werden als eigene Größen ausgewiesen.",
    fields:{population:count("Teilnehmende",10000,1),risk:percent("Jährliches Erkrankungsrisiko im Vergleich",10),reduction:percent("Relative Risikominderung",10),
      attribution:percent("Zurechenbarer Anteil",75),cost:eur("Behandlungskosten je Fall",5000),cap:percent("Tatsächlich realisierbarer Anteil beim Träger",50),
      invest:eur("Anfangsinvestition",400000),running:eur("Jährliche Zusatzkosten",150000),lag:count("Verzögerung in Jahren",2,0,30),
      years:count("Laufzeit in Jahren",8,1,40),quality:["Gesundheitsgewinn pro vermiedenem Fall", "QALY", 0.3, 0, 20, 0.01],discount:rate("Realer Diskontsatz",2)},
    formula:"Zurechenbare Fälle pro Wirkungsjahr = Teilnahme × Risiko × relative Minderung × Attribution. Jährliche Kassenentlastung erfasst nur den realisierbaren Anteil. Die Modellrechnung verwendet eine jährlich vergleichbare Risikopopulation und zeigt keine individuelle Prognose.",
    calculate(v) {
      const avoided=v.population*pct(v.risk)*pct(v.reduction)*pct(v.attribution);
      const annual=avoided*v.cost*pct(v.cap);
      let pv=-v.invest;
      for(let t=1;t<=v.years;t+=1) pv+=((t>v.lag?annual:0)-v.running)/(1+pct(v.discount))**t;
      return lines(["Zurechenbare vermiedene Fälle je Wirkungsjahr",avoided,"Fälle"],["Gesundheitsgewinn mit angenommener Qualität",avoided*v.quality,"QALY je Wirkungsjahr"],["Realisierbare jährliche Kassenentlastung",annual,"€"],["Diskontierter Finanzierungseffekt beim Träger",pv,"€"]);
    },sources:"health,care"
  },
  wohnen: {
    title:"Wohnen und Sanierung",intro:"Ein Projekt aus Sicht von Mietenden, Vermietenden, Eigennutzung und öffentlicher Förderung. Die Monatswerte werden je Wohnung gerechnet.",
    fields:{land:eur("Grundstückskosten",150000),build:eur("Baukosten",360000),refurbish:eur("Sanierungskosten",40000),units:count("Wohnungen",3,1,500),
      equity:percent("Eigenkapitalanteil nach Förderung",30),interest:rate("Kreditzins",4),years:count("Laufzeit",30,1,80),aid:eur("Öffentliche einmalige Förderung",30000),
      rent:eur("Monatliche Kaltmiete je Einheit",1100),operating:eur("Monatliche umlegbare Betriebskosten",130),energy:eur("Monatliche Energiekosten",115),
      maintenance:eur("Monatliche Instandhaltung je Einheit",100),vacancy:percent("Leerstand",4)},
    formula:"Die Förderung mindert das investierte Kapital. Der Kredit kostet eine konstante Annuität. Die Vermietung erzielt befüllte Kaltmieten abzüglich Instandhaltung und Schuldendienst. Der Schuldendienst enthält Tilgung. Das Verhältnis ist eine laufende Eigenkapital-Cashflowquote.",
    calculate(v) {
      const capital=v.land+v.build+v.refurbish-v.aid;
      if(capital<=0) throw new RangeError("Die Förderung muss unter den Projektkosten liegen.");
      const equity=capital*pct(v.equity), loan=capital-equity, debtService=annuity(loan,pct(v.interest),v.years);
      const landlord=(v.rent*(1-pct(v.vacancy))-v.maintenance)*12*v.units-debtService;
      return lines(["Warmkosten der Mietenden",v.rent+v.operating+v.energy,"€ / Monat"],["Laufende Eigennutzerkosten inklusive Tilgung",debtService/v.units/12+v.operating+v.energy+v.maintenance,"€ / Monat"],["Jährlicher Vermieter-Cashflow vor Steuern",landlord,"€"],["Cashflow relativ zum Eigenkapital",equity?landlord/equity*100:null,"%"],["Einmalige Kommunal- oder Staatsausgabe",v.aid,"€"]);
    },sources:"housing,gvaConstruction"
  },
  energie: {
    title:"Stromsystem und Versorgung",intro:"Zwei statische Systemvarianten. Jahresmengen, sichere Leistung und vollständige Kosten werden getrennt erfasst. Wind, Solar, Geothermie, Speicher, Wasserstoff und Importe können als gebündelte Annahmen eingehen.",
    groups:["A","B"].map((key,i)=>["System "+key,Object.fromEntries(Object.entries({
      demand:count("Stromnachfrage",600,1,2000,"TWh"),supply:count("Inländische nutzbare Erzeugung",i?510:560,0,2000,"TWh"),imports:count("Gesicherte Nettoimportmenge in der Jahresbilanz",30,0,500,"TWh"),peak:count("Spitzenlast",100,1,500,"GW"),
      firm:count("Gesicherte Leistung einschließlich Flexibilität",i?98:109,0,500,"GW"),generation:count("Erzeugungskosten",i?43:48,0,200,"Mrd. € / Jahr"),
      grid:count("Netze",25,0,150,"Mrd. € / Jahr"),flex:count("Speicher und Lastmanagement",9,0,150,"Mrd. € / Jahr"),
      reserve:count("Reserve, Importe und Systemdienste",10,0,150,"Mrd. € / Jahr")
    }).map(([name,value])=>[name+key,value]))]),
    formula:"Systemkosten sind die Summe der vier Kostenarten. Die indikative Kostenrate nutzt die bediente Energie. Leistungs- und Energiedefizite werden getrennt ausgewiesen. Für Versorgungssicherheit braucht es stündliche Wetter- und Lastreihen.",
    calculate(v) {
      const values=(k)=>{
        const get=(name)=>v[name+k];
        const cost=get("generation")+get("grid")+get("flex")+get("reserve");
        const energy=get("supply")+get("imports");
        return [cost,energy ? cost*1000/Math.min(get("demand"),energy):null,Math.max(0,get("demand")-energy),get("firm")-get("peak")];
      };
      const a=values("A"),b=values("B");
      return [["Systemkosten",a[0],"Mrd. € / Jahr",b[0]],["Kosten je rechnerisch gedeckter MWh",a[1],"€ / MWh",b[1]],["Ungedeckte Jahresenergie",a[2],"TWh",b[2]],["Leistung über oder unter Spitzenlast",a[3],"GW",b[3]]];
    },columns:["System A","System B"],sources:"powerImports,emissions"
  },
  kommune: {
    title:"Kommunaler Wirkungshaushalt",intro:"Vergleichen Sie zwei Investitionen anhand desselben örtlichen Ziels. Schätzzahlen zu Erreichbarkeit bleiben offen, wenn die Datengrundlage fehlt. Harte Grenzen sperren eine positive Empfehlung.",
    groups:["A","B"].map((key,i)=>["Variante "+key,Object.fromEntries(Object.entries({
      invest:eur("Investitionsausgabe",i?1500000:1200000),annual:eur("Netto-Betriebsausgabe im Jahr",i?60000:100000,-1000000),people:count("Zusätzlich erreichte Menschen",i?800:600),
      protection:["Harte Schutzgrenze eingehalten (1 = belegt, 0 = offen/verletzt)","",i?0:1,0,1,1]
    }).map(([name,value])=>[name+key,value]))]),
    fields:{years:count("Laufzeit",20,1,60),discount:rate("Diskontsatz",2)},
    formula:"Barwert = Investition + diskontierte Betriebsausgaben. Kosten je zusätzlich erreichtem Menschen werden bei einem belegten Schutzstatus und positiver Zielgröße angezeigt. Der KWI ist eine eigenständige Methode.",
    calculate(v) {
      const cost=(key)=>v["invest"+key]+v["annual"+key]/annuity(1,pct(v.discount),v.years);
      const a=cost("A"),b=cost("B");
      return [["Lebenszyklus-Barwert",a,"€",b],["Zusätzlich erreichte Personen",v.peopleA,"Personen",v.peopleB],["Status",v.protectionA?"Schutzgrenze belegt":"Entscheidung offen","",""+(v.protectionB?"Schutzgrenze belegt":"Entscheidung offen")],
        ["Kosten je zusätzlich erreichter Person",v.protectionA&&v.peopleA?a/v.peopleA:null,"€",v.protectionB&&v.peopleB?b/v.peopleB:null]];
    },columns:["Variante A","Variante B"],sources:"bho"
  },
  unternehmen: {
    title:"Betriebliche Investition",intro:"Eine Investition in langlebigere Geräte. Der Verkaufspreis wird netto angegeben. Die betriebliche Gewinnsteuer ist ein illustrativer Satz auf positives Modellergebnis.",
    fields:{net:eur("Nettopreis je Stück",180,0.01),cost:eur("Variable Kosten je Stück",110),units:count("Absatz pro Jahr",3000),
      fixed:eur("Fixkosten pro Jahr",100000),investment:eur("Einmalige Investitionsausgabe",300000),workingCapital:eur("Zusätzliche Kapitalbindung",40000),
      years:count("Nutzungsdauer",8,1,50),profitTax:percent("Effektive Gewinnsteuer",30),interest:rate("Kalkulationszins",5)},
    formula:"Deckungsbeitrag = Absatz × (Preis − variable Kosten). Betriebsergebnis = Deckungsbeitrag − Fixkosten − lineare Abschreibung. Operativer Cashflow addiert Abschreibung und zieht vereinfachte Gewinnsteuer ab. Der Kapitalwert berücksichtigt gebundenes Kapital und Freisetzung am Ende.",
    calculate(v) {
      const margin=(v.net-v.cost)*v.units;
      const dep=v.investment/v.years, profit=margin-v.fixed-dep;
      const taxes=Math.max(profit,0)*pct(v.profitTax), cash=profit-taxes+dep;
      const npv=cash/annuity(1,pct(v.interest),v.years)+v.workingCapital/(1+pct(v.interest))**v.years-v.investment-v.workingCapital;
      return lines(["Deckungsbeitrag",margin,"€ / Jahr"],["Betriebsergebnis",profit,"€ / Jahr"],["Gewinnsteuer im Modell",taxes,"€ / Jahr"],["Operativer Cashflow nach Steuer",cash,"€ / Jahr"],["Kapitalwert",npv,"€"]);
    },sources:"gdp,investment"
  }
};

export const households = {
  familie: ["Familie mit Kindern",4,4500,900,520,1200,180,180,600,0,65,620,2],
  alleinerziehend: ["Alleinerziehender Haushalt",2,2700,430,310,900,110,85,380,0,32,260,1],
  angestellt: ["Angestellte Person",1,3300,600,410,850,85,100,320,0,38,0],
  selbststaendig: ["Selbstständige Person",1,3900,750,530,850,90,150,360,0,42,0],
  unternehmen: ["Person mit Unternehmen",2,6500,1500,1050,1400,130,350,500,0,45,0],
  rente: ["Person in Rente",1,0,100,180,790,95,80,330,75,0,1750],
  studium: ["Studierende Person",1,500,0,85,510,60,55,250,0,12,510],
  ausbildung: ["Person in Ausbildung",1,1150,30,155,520,65,65,260,0,35,100],
  pflege: ["Pflegebedürftige Person",1,0,0,200,850,115,55,320,450,0,1950],
  unterstuetzung: ["Person mit Unterstützungsbedarf",1,720,0,130,700,105,45,290,160,14,850],
  arbeitssuche: ["Arbeitssuchende Person",1,0,0,110,650,80,65,280,0,0,1150],
  pflegende: ["Pflegende Angehörige",2,2400,290,330,980,110,85,390,160,25,350],
  neuorientierung: ["Person in beruflicher Neuorientierung",1,1600,130,220,780,95,80,310,0,20,280]
};

export const householdInputs = [
  ["people","Personen im Haushalt","Personen",1,20,"Zähle alle Erwachsenen und Kinder, die zu deinem Haushalt gehören."],
  ["gross","Einkommen aus Arbeit oder Selbstständigkeit vor Abzügen","€ pro Monat",0,100000,"Hier trägst du Gehälter vor Abzügen oder Einkommen aus Selbstständigkeit ein. Die Rechnung nennt dies Markteinkommen."],
  ["tax","Einkommensteuer","€ pro Monat",0,100000,"Rechne die Steuern auf das eingegebene Einkommen zusammen."],
  ["social","Beiträge für die soziale Sicherung","€ pro Monat",0,100000,"Zum Beispiel deine Beiträge zur Kranken-, Pflege-, Arbeitslosen- und Rentenversicherung."],
  ["rent","Miete und Nebenkosten ohne Energie","€ pro Monat",0,100000,"Zum Beispiel Kaltmiete, Wasser und Müllabfuhr. Heizung und Strom erfasst du bei Energie."],
  ["energy","Heizung und Strom","€ pro Monat",0,100000,"Hier kommt zum Beispiel dein monatlicher Abschlag für Strom und Heizung hinein."],
  ["mobility","Wege im Alltag","€ pro Monat",0,100000,"Zum Beispiel Kosten für Bus, Bahn, Fahrrad oder Auto."],
  ["basket","Einkäufe und andere Alltagsausgaben","€ pro Monat",0,100000,"Zum Beispiel Lebensmittel und Kleidung. Bereits einzeln erfasste Kosten zählen hier nicht erneut."],
  ["care","Eigene Ausgaben für Pflege","€ pro Monat",0,100000,"Hier zählt nur der Teil, den euer Haushalt selbst bezahlt."],
  ["hours","Bezahlte Arbeitszeit aller Erwachsenen zusammen","Stunden pro Woche",0,336,"Bei zwei Erwachsenen können zum Beispiel 40 und 25 Stunden zusammen 65 Stunden ergeben. Lebst du allein, trägst du nur deine eigenen Stunden ein."],
  ["benefits","Renten und Leistungen, die ihr bereits bekommt","€ pro Monat",0,100000,"Zum Beispiel Rente oder Kindergeld. Diese Zahl wird getrennt vom Wirkungseinkommen ausgewiesen."],
  ["children","Davon Kinder","Personen",0,19,"Zähle hier nur die Kinder. Im Modell ist ihr Anteil an der Grunddividende für sie bestimmt."],
  ["bonus","Möglicher Wirkungsbonus im Jahr 2040","€ pro Monat",0,10000,"Lass hier 0 stehen, um ohne Bonus zu rechnen. Du kannst einen Betrag ausprobieren."],
  ["rentChange","Wie stark verändern sich Miete und Nebenkosten?","%",-90,150,"0 bedeutet gleich teuer in vergleichbarer Kaufkraft. Bei +10 kostet die Wohnung im Beispiel zehn Prozent mehr."],
  ["energyChange","Wie stark verändern sich Heiz- und Stromkosten?","%",-90,150,"Negative Zahlen gelten für sinkende Kosten. Bei −10 zahlst du real zehn Prozent weniger."],
  ["mobilityChange","Wie stark verändern sich die Kosten für eure Wege?","%",-90,150,"Hier kannst du zum Beispiel günstigere Fahrten mit Bus und Bahn ausprobieren."],
  ["basketChange","Wie stark verändern sich Einkäufe und andere Alltagsausgaben?","%",-90,150,"Hier änderst du zum Beispiel den Preis für Lebensmittel und Kleidung."],
  ["careChange","Wie stark verändern sich eure eigenen Pflegeausgaben?","%",-90,150,"Hier ändert sich nur der Betrag, den euer Haushalt für Pflege selbst bezahlt."]
];

export function householdExample(v, base, outcome) {
  const children = v.children ?? 0;
  if (!Number.isInteger(v.people) || !Number.isInteger(children) || children >= v.people) {
    throw new RangeError("Zähle zuerst alle Personen im Haushalt. Darunter muss mindestens eine erwachsene Person sein.");
  }
  const wageFactor = outcome.realWagePerEmployee / base.realWagePerEmployee;
  const expenseItems = [
    ["Miete und Nebenkosten ohne Energie","rent","Wohnung und laufende Kosten wie Wasser oder Müllabfuhr."],
    ["Heizung und Strom","energy","Deine Ausgaben für Wärme und Strom."],
    ["Wege im Alltag","mobility","Zum Beispiel Bus, Bahn, Fahrrad oder Auto."],
    ["Einkäufe und andere Alltagsausgaben","basket","Zum Beispiel Lebensmittel, Kleidung und andere Dienste."],
    ["Eigene Ausgaben für Pflege","care","Was euer Haushalt selbst für Pflege bezahlt."]
  ];
  const expenses = expenseItems.map(([label,key,help])=>
    [label,v[key],"€",v[key]*(1+pct(v[key+"Change"] ?? 0)),help]);
  const fixedCosts = expenses.reduce((sum,row)=>sum+row[1],0);
  const projectedCosts = expenses.reduce((sum,row)=>sum+row[3],0);
  const disposable = v.gross-v.tax-v.social+v.benefits;
  const projectedGross = v.gross*wageFactor;
  const projectedContribution = v.social*wageFactor;
  const projectedTax = v.tax*wageFactor;
  const pilot = outcome.monthly*(v.people-children);
  const bonus = v.bonus ?? 0;
  const impactIncome = projectedGross+pilot+bonus;
  const projected = impactIncome-projectedTax-projectedContribution+v.benefits;
  const futureHours = v.hours*outcome.hoursPerWorker/base.hoursPerWorker;
  return {
    income: [
      ["Wirkungseinkommen vor Abzügen",v.gross,"€",impactIncome,"Die Summe aus Markteinkommen, Grunddividende der Erwachsenen und einem möglichen Bonus."],
      ["Markteinkommen",v.gross,"€",projectedGross,"Was die Erwachsenen durch Arbeit oder Selbstständigkeit vor Steuern und Beiträgen verdienen."],
      ["Grunddividende der Erwachsenen",0,"€",pilot,"Der monatliche Grundbetrag, den der Wirkungsfonds im gewählten Beispiel für die Erwachsenen finanzieren kann."],
      ["Wirkungsbonus",0,"€",bonus,"Eine mögliche zusätzliche Zahlung für Tätigkeiten, die anderen nutzen. Hier steht der von dir eingetragene Betrag."],
      ["Eigener Anteil der Kinder",0,"€",outcome.monthly*children,"Die Grunddividende der Kinder gehört ihnen. Sie steht hier getrennt vom Geld der Erwachsenen."]
    ],
    budget: [
      ["Geld nach Steuern und Beiträgen",disposable,"€",projected,"So viel steht dem Haushalt vor den unten gezeigten Ausgaben zur Verfügung. Bestehende Renten und Leistungen zählen hier mit."],
      ["Ausgaben für Wohnen und Alltag",fixedCosts,"€",projectedCosts,"Die Summe aus Miete, Energie, Wegen, Einkäufen und eigenen Pflegeausgaben."],
      ["Was nach diesen Ausgaben übrig bleibt",disposable-fixedCosts,"€",projected-projectedCosts,"Das Geld nach den eingetragenen Ausgaben. Weitere Ausgaben kannst du ergänzen."]
    ],
    details: [
      ["Einkommensteuer",v.tax,"€",projectedTax,"Die eingegebene Steuer entwickelt sich in der Rechnung im gleichen Verhältnis wie das Einkommen."],
      ["Beiträge für die soziale Sicherung",v.social,"€",projectedContribution,"Dazu gehören zum Beispiel deine Beiträge für Krankenversicherung und Rente. Das Modell rechnet sie vereinfacht fort."],
      ["Renten und Leistungen, die ihr bereits bekommt",v.benefits,"€",v.benefits,"Zum Beispiel Kindergeld oder Rente. Für den Vergleich setzt die Rechnung denselben Betrag in vergleichbarer Kaufkraft an."],
      ...expenses
    ],
    work: [
      ["Bezahlte Arbeitszeit aller Erwachsenen zusammen",v.hours,"Stunden",futureHours,"Die Summe der bezahlten Arbeitsstunden im Haushalt pro Woche."],
      ["Mögliche Zeitersparnis pro Woche",0,"Stunden",v.hours-futureHours,"Vergleich mit der Arbeitszeit im Ausgangsjahr. Ein Minus bedeutet, dass der Haushalt mehr Stunden arbeitet."]
    ]
  };
}
