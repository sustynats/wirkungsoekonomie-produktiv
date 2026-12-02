import { annuity, automationCase, fundBudget, priceEffect } from "./model.mjs";

// A field specifies label, unit, example, minimum, maximum, step. Percentages
// are converted once at the model boundary.
const percent = (label, initial) => [label, "%", initial, 0, 100, 0.1];
const rate = (label, initial) => [label, "%", initial, 0, 25, 0.1];
const eur = (label, initial, min = 0, max = 10000000) => [label, "€", initial, min, max, 0.01];
const count = (label, initial, min = 0, max = 1000000, unit = "") => [label, unit, initial, min, max, 1];
const pct = (value) => value / 100;
const lines = (...rows) => rows;
const productFields = (suffix, values) => Object.fromEntries([
  ["net", eur("Nettopreis", values[0], 0.01)], ["base", eur("Wirkungssteuerbasis", values[1])],
  ["tariff", rate("Wirkungssteuertarif", values[2])], ["pass", percent("Weitergabequote", 100)],
  ["transfer", eur("Separat gewährte Verbraucherentlastung", values[3])],
  ["unitCost", eur("Variable Stückkosten", values[4])], ["volume", count("Ausgangsabsatz", 1000)],
  ["elasticity", ["Betrag der Eigenpreiselastizität", "", 0.8, 0, 5, 0.1]]
].map(([key, field]) => [key + suffix, field]));
const product = (v, suffix) => priceEffect({
  net:v["net"+suffix], base:v["base"+suffix], tariff:pct(v["tariff"+suffix]),
  pass:pct(v["pass"+suffix]), vat:pct(v["vat"+suffix]), transfer:v["transfer"+suffix],
  unitCost:v["unitCost"+suffix], volume:v["volume"+suffix], elasticity:v["elasticity"+suffix]
});

export const labs = {
  produktsteuer: {
    title: "Produktwirkungssteuer und Preise",
    intro: "Zwei Produkte, ein unveränderter Umsatzsteuersatz je Produktkategorie. Die Wirkungsklasse dient der Dokumentation. Der Tarif stammt aus einer hypothetischen separaten Tarifentscheidung. Beide Produkte müssen vergleichbar sein.",
    groups: [
      ["Produkt A · bessere Wirkung", {classA:["Wirkungsklasse A", "", 2, -3, 3, 1],vatA:["Umsatzsteuer nach Produktkategorie A", "%", 19, 7, 19, 12], ...productFields("A", [100, 100, 0, 11.9, 75])}],
      ["Produkt B · schlechtere Wirkung", {classB:["Wirkungsklasse B", "", -2, -3, 3, 1],vatB:["Umsatzsteuer nach Produktkategorie B", "%", 19, 7, 19, 12], ...productFields("B", [90, 100, 20, 0, 65])}]
    ],
    formula: "Steuer = separate Bemessungsgrundlage × Tarif. Umsatzsteuerbasis = Nettopreis − nicht weitergegebener Anteil + Produktsteuer. Aufwand = Endpreis − separater Transfer. Absatz = Ausgangsabsatz × (neuer effektiver Preis ÷ alter Preis) ^ −Elastizität. Die getrennten Eigenpreisreaktionen erfassen keinen Wechsel zwischen den Produkten.",
    calculate(v) {
      const a = product(v, "A"), b = product(v, "B");
      const labels = [
        ["Bisheriger Endpreis", "previous", "€"], ["Produktwirkungssteuer", "tax", "€"], ["Umsatzsteuerbasis", "vatBase", "€"],
        ["Umsatzsteuer", "vatAmount", "€"], ["Endpreis vor Entlastung", "end", "€"], ["Tatsächlicher Aufwand", "effective", "€"],
        ["Deckungsbeitrag je Stück", "unitMargin", "€"], ["Reagierender Absatz", "quantity", "Stück"],
        ["Aufkommen Produktsteuer", "taxRevenue", "€"], ["Änderung Umsatzsteueraufkommen", "vatDelta", "€"],
        ["Kosten Verbraucherentlastung", "reliefCost", "€"], ["Fiskalischer Nettoeffekt", "fiscalDelta", "€"], ["Änderung Deckungsbeitrag in Summe", "marginDelta", "€"]
      ];
      return labels.map(([label, key, unit]) => [label, a[key], unit, b[key]]);
    },
    columns: ["Produkt A", "Produkt B"], sources: "mwst,ust12,wstg"
  },
  fonds: {
    title:"Wirkungseinkommen und Fonds", intro:"Rechnen Sie vom verfügbaren Geld zurück. Die bestehenden Leistungen bleiben ein Kontextposten. Zusätzliche Boni und Verwaltung haben Vorrang bei der Berechnung des verfügbaren Restbetrags.",
    fields:{eligible:count("Anspruchsberechtigte",83500000,1,100000000),target:eur("Gewünschte Grunddividende pro Monat",100),opening:count("Anfangsbestand",0,0,500,"Mrd. €"),
      receipts:count("Tatsächlich verfügbare Fonds-Einnahmen",15,0,500,"Mrd. €"),refund:count("Zusätzliche übrige steuerliche Rückflüsse an den Fonds",0,0,100,"Mrd. €"),
      legacy:count("Geschützte bestehende Leistungen außerhalb des Fonds",1431,0,3000,"Mrd. €"),bonus:count("Zusätzliche tätigkeitsbezogene Boni",1,0,300,"Mrd. €"),
      systemBonus:count("Optionaler historischer Systembonus als Verpflichtung",0,0,100,"Mrd. €"),admin:count("Verwaltungskosten",1,0,100,"Mrd. €"),reserves:count("Gebundene Rücklage im Rechenjahr",1,0,100,"Mrd. €")},
    formula:"Verfügbar = Anfangsbestand + tatsächliche Einnahmen + zusätzliche Rückflüsse. Zahlbare Grunddividende = Minimum aus gewünschter Auszahlung und Rest nach Verpflichtungen. Hier wird die Rücklage für das Rechenjahr abgezogen.",
    calculate(v) {
      const x = fundBudget({opening:v.opening*1e9,receipts:(v.receipts+v.refund)*1e9,admin:v.admin*1e9,bonus:(v.bonus+v.systemBonus)*1e9,reserves:v.reserves*1e9,eligible:v.eligible,monthlyTarget:v.target});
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
  familie: ["Familie mit Kindern",4,4500,900,520,1200,180,180,600,0,65,620],
  alleinerziehend: ["Alleinerziehender Haushalt",2,2700,430,310,900,110,85,380,0,32,260],
  angestellt: ["Angestellte Person",1,3300,600,410,850,85,100,320,0,38,0],
  selbststaendig: ["Selbstständige Person",1,3900,750,530,850,90,150,360,0,42,0],
  unternehmen: ["Person mit Unternehmen",2,6500,1500,1050,1400,130,350,500,0,45,0],
  rente: ["Person in Rente",1,0,100,180,790,95,80,330,75,0,1750],
  studium: ["Studierende Person",1,500,0,85,510,60,55,250,0,12,510],
  ausbildung: ["Person in Ausbildung",1,1150,30,155,520,65,65,260,0,35,100],
  pflege: ["Pflegebedürftige Person",1,0,0,200,850,115,55,320,450,0,1950],
  unterstuetzung: ["Person mit Unterstützungsbedarf",1,720,0,130,700,105,45,290,160,14,850],
  arbeitssuche: ["Arbeitssuchende Person",1,0,0,110,650,80,65,280,0,0,1150]
};

export function householdExample(v, base, outcome) {
  const wageFactor = outcome.realWagePerEmployee / base.realWagePerEmployee;
  const fixedCosts = v.rent+v.energy+v.mobility+v.basket+v.care;
  const disposable = v.gross-v.tax-v.social+v.benefits;
  const projectedGross = v.gross*wageFactor;
  const projectedContribution = v.social*wageFactor;
  const projectedTax = v.tax*wageFactor;
  const pilot = outcome.monthly*v.people;
  const projected = projectedGross-projectedTax-projectedContribution+v.benefits+pilot;
  const futureHours=v.hours*outcome.hoursPerWorker/base.hoursPerWorker;
  return [
    ["Markteinkommen",v.gross,"€",projectedGross],["Steuern",v.tax,"€",projectedTax],["Abgaben",v.social,"€",projectedContribution],
    ["Bestandsleistungen",v.benefits,"€",v.benefits],["Modell-Grunddividende",0,"€",pilot],["Verfügbares Realeinkommen",disposable,"€",projected],
    ["Kaltmiete und Betrieb",v.rent,"€",v.rent],["Energie",v.energy,"€",v.energy],["Mobilität",v.mobility,"€",v.mobility],["Warenkorb",v.basket,"€",v.basket],["Pflegeaufwand",v.care,"€",v.care],
    ["Realer Rest nach diesen Ausgaben",disposable-fixedCosts,"€",projected-fixedCosts],["Wöchentliche Erwerbsarbeitszeit",v.hours,"Stunden",futureHours],
    ["Wöchentlicher Zeitgewinn aus Arbeit gegenüber Basis",0,"Stunden",v.hours-futureHours]
  ];
}
