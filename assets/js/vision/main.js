import { economy, scenarioParameters, sectors } from "./model.js";
import { householdExample, householdInputs, households, labs } from "./labs.js";

import { resultWords } from "./result-words.js";

const settings = fetch("/vision/modell.json").then(response => {
  if (!response.ok) throw new Error("Die Modelldaten konnten nicht geladen werden.");
  return response.json();
});
const format = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 2 });
const read = (form) => Object.fromEntries([...new FormData(form)].map(([key, value]) => [key, Number(value)]));
const node = (tag, text, cls) => {
  const element = document.createElement(tag);
  if (text !== undefined) element.textContent = text;
  if (cls) element.className = cls;
  return element;
};
const formatValue = (value, unit = "") => {
  if (value === null) return "Offen";
  if (typeof value !== "number") return value;
  return format.format(value) + (unit ? " " + unit : "");
};
function linked(text, href) {
  const a = node("a", text);
  a.href = href;
  return a;
}
function table(columns, rows, links = {}, help = {}) {
  const wrap = node("div", undefined, "v-scroll");
  wrap.tabIndex = 0;
  wrap.setAttribute("role", "region");
  wrap.setAttribute("aria-label", "Rechenergebnisse als Tabelle");
  const element = node("table", undefined, "v-table");
  const head = element.createTHead().insertRow();
  for (const column of columns) {
    const th = node("th", column);
    th.scope = "col";
    head.append(th);
  }
  const body = element.createTBody();
  for (const [label, ...cells] of rows) {
    const row = body.insertRow();
    const th = node("th", label);
    if (links[label]) th.replaceChildren(linked(label, "/vision/quellen/#" + links[label]));
    th.scope = "row";
    if (help[label]) th.append(node("small",help[label],"v-explanation"));
    row.append(th);
    for (const cell of cells) row.insertCell().textContent = cell;
  }
  wrap.append(element);
  return wrap;
}
function error(out, problem) {
  out.replaceChildren(node("p", problem.message, "v-error"));
}
function connect(form, render, out) {
  function run() {
    try { render(); } catch (problem) { error(out, problem); }
  }
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    run();
  });
  run();
}

for (const select of document.querySelectorAll("select[name=scenario]")) {
  const help = select.closest("form").querySelector("[data-scenario-help]");
  if (help) select.addEventListener("change", () => { help.textContent = select.selectedOptions[0].dataset.help; });
}

for (const widget of document.querySelectorAll("[data-lab]")) {
  const form = widget.querySelector("form");
  const result = widget.querySelector("[data-result]");
  const lab = labs[widget.dataset.lab];
  settings.then(({shirts}) => connect(form, () => {
    const help = {};
    const rows = lab.calculate(read(form), shirts).map(([heading, a, unit, b]) => {
      const [label,meaning] = resultWords[heading] || [heading,""];
      help[label] = meaning;
      return [label, formatValue(a, unit), ...(b === undefined ? [] : [formatValue(b, unit)])];
    });
    result.replaceChildren(table(["Ergebnis", ...(lab.columns || ["Wert"])], rows, {}, help));
  }, result)).catch(problem => error(result, problem));
}

const household = document.querySelector("[data-household]");
if (household) {
  const form = household.querySelector("form");
  const output = household.querySelector("[data-household-output]");
  const hoursExplanation = household.querySelector("[data-household-hours]");
  const familyHours = hoursExplanation.textContent;
  form.elements.profile.addEventListener("change", () => {
    const [, ...values] = households[form.elements.profile.value];
    householdInputs.forEach(([name], index) => { form.elements[name].value = values[index] ?? 0; });
    form.requestSubmit();
  });
  form.elements.scenario.addEventListener("change", () => form.requestSubmit());
  settings.then(({ data, config }) => {
    connect(form, () => {
      const values = read(form);
      const rows = economy(data, config, form.elements.scenario.value);
      const outcome = rows.at(-1);
      const results = householdExample(values, rows[0], outcome);
      const renderTable = (entries, heading) => table(
        [heading,"Ausgangsjahr 2025","Beispiel für 2040"],
        entries.map(([title,a,unit,b])=>[title,formatValue(a,unit),formatValue(b,unit)]),
        {},
        Object.fromEntries(entries.map(([title,,,,help])=>[title,help]))
      );
      const perPerson = new Intl.NumberFormat("de-DE",{style:"currency",currency:"EUR"}).format(outcome.monthly);
      const fundNote = outcome.monthly > 0
        ? `Der Wirkungsfonds kann in diesem Szenario ${perPerson} pro Person und Monat finanzieren. Das ist der Betrag, den die Rechnung hier verwendet.`
        : "In diesem Szenario wird keine Grunddividende ausgezahlt. Dein Markteinkommen und bereits bestehende Leistungen werden trotzdem angezeigt.";
      const familyDefault = form.elements.profile.value === "familie" && values.people === 4 && values.children === 2 && values.hours === 65;
      hoursExplanation.textContent = familyDefault ? familyHours : "Der Rechner zeigt für die Arbeitszeit die Wochenstunden aller Erwachsenen im Haushalt zusammen.";
      const work = details("Arbeitszeit pro Woche",renderTable(results.work,"Arbeitszeit"));
      output.replaceChildren(node("h3","So viel Wirkungseinkommen zeigt dein Beispiel"),
        node("p",fundNote),renderTable(results.income,"Einkommen pro Monat"),
        node("h3","Was bleibt nach den Ausgaben?"),renderTable(results.budget,"Geld pro Monat"),
        details("Steuern, Beiträge und einzelne Ausgaben",renderTable(results.details,"Einzelbeträge pro Monat")),work);
    }, output);
  }).catch(problem => error(output, problem));
}

const svgNamespace = "http://www.w3.org/2000/svg";
function svg(tag, attributes, text = "") {
  const graphic = document.createElementNS(svgNamespace, tag);
  for (const [name, value] of Object.entries(attributes)) graphic.setAttribute(name, value);
  if (text) graphic.textContent = text;
  return graphic;
}
function trend(rows, baseline) {
  const figure = node("figure", undefined, "v-figure");
  figure.append(node("figcaption", "Staatlicher Finanzierungssaldo · Mrd. € in Preisen von 2025"));
  const drawing = svg("svg", { viewBox:"0 0 640 225", role:"img", "aria-label":"Jahresverlauf des staatlichen Finanzierungssaldos. Zahlen folgen in der Jahreswerttabelle." });
  const values = [...rows,...baseline].map(row => row.balance);
  const low = Math.min(0,...values), high = Math.max(0,...values)+1;
  const x = (index) => 70 + 532 * index / (rows.length-1);
  const y = (value) => 185 - (value-low)/(high-low)*161;
  [low,(low+high)/2,high].forEach(value => {
    drawing.append(svg("line",{x1:70,x2:602,y1:y(value),y2:y(value),class:"v-chart-rule"}),svg("text",{x:62,y:y(value)+4,"text-anchor":"end"},formatValue(Math.round(value))));
  });
  [0,5,10,15].forEach(index => {
    drawing.append(svg("text",{x:x(index),y:209,"text-anchor":"middle"},rows[index].year));
  });
  [baseline, rows].forEach((series,index) => {
    const points = series.map((row,i)=>x(i)+","+y(row.balance)).join(" ");
    drawing.append(svg("polyline",{points,fill:"none",class:index?"v-chart-scenario":"v-chart-reference"}));
  });
  figure.append(drawing,node("p","Durchgezogen · Szenario. Gestrichelt · Referenz bei gleichen externen Annahmen.","v-chart-note"));
  return figure;
}

function moneyFlows(row) {
  const figure = node("figure", undefined, "v-figure");
  figure.append(node("figcaption","Wirkungsfonds " + row.year + " · Mrd. € in Preisen von 2025"));
  const routes = row.flows.filter(flow => flow.from === "fund" || flow.to === "fund");
  if (!routes.length) {
    figure.append(node("p","In diesem Szenario gibt es keine Zahlungen des Wirkungsfonds."));
    return figure;
  }
  const inflow = routes.filter(flow => flow.to === "fund");
  const outflow = routes.filter(flow => flow.from === "fund");
  const top = 29, lane = 109;
  const drawing = svg("svg",{viewBox:"0 0 740 270",role:"img","aria-label":"Sankey-Diagramm der gebuchten Ein- und Auszahlungen. Beträge und Gegenparteien stehen in der folgenden Tabelle."});
  const centerY = 138;
  const scale = 58 / Math.max(...routes.map(row => row.amount));
  for (const [collection, input] of [[inflow,true],[outflow,false]]) {
    collection.forEach((flow,index)=>{
      const y = top + index*lane + (collection.length===1 ? lane/2 : 0);
      const nodeX = input ? 164 : 549;
      const from = input ? nodeX : 351;
      const to = input ? 299 : nodeX;
      const fromY = input ? y : centerY + (index-(collection.length-1)/2)*29;
      const toY = input ? centerY + (index-(collection.length-1)/2)*32 : y;
      const width = Math.max(1,flow.amount*scale);
      drawing.append(svg("path",{d:`M${from} ${fromY} C325 ${fromY} 325 ${toY} ${to} ${toY}`,class:input?"v-flow-in":"v-flow-out","stroke-width":width,fill:"none"}));
      const sector = sectors[input?flow.from:flow.to];
      const side = input ? 154 : 559;
      drawing.append(svg("text",{x:side,y:y-10,"text-anchor":input?"end":"start",class:"v-flow-label"},sector),
        svg("text",{x:side,y:y+11,"text-anchor":input?"end":"start"},formatValue(flow.amount)));
    });
  }
  drawing.append(svg("rect",{x:299,y:85,width:52,height:106,rx:9,class:"v-flow-center"}),
    svg("text",{x:325,y:127,"text-anchor":"middle",class:"v-flow-center-label"},"Wirkungs-"),
    svg("text",{x:325,y:150,"text-anchor":"middle",class:"v-flow-center-label"},"fonds"));
  const transfers = table(["Zahlung","Von","An","Mrd. €"],routes.map(flow=>[flow.label,sectors[flow.from],sectors[flow.to],formatValue(flow.amount)]));
  figure.append(drawing,transfers);
  return figure;
}
function details(label, ...children) {
  const wrap = node("details",undefined,"v-details");
  wrap.append(node("summary", label), ...children);
  return wrap;
}
function download(text, mime, filename, label) {
  const a = linked(label, "#");
  a.className = "v-button v-outline";
  a.addEventListener("click", event => {
    event.preventDefault();
    const url = URL.createObjectURL(new Blob([text],{type:mime}));
    const button = linked(label,url);
    button.download = filename;
    document.body.append(button);
    button.click();
    button.remove();
    window.setTimeout(()=>URL.revokeObjectURL(url),1000);
  });
  return a;
}

const macro = document.querySelector("[data-macro]");
if (macro) {
  const form = macro.querySelector("form");
  const output = macro.querySelector("[data-macro-output]");
  const share = macro.querySelector("[data-share-result]");
  settings.then(({ data, config, resultKeys }) => {
    const select = form.elements.scenario;
    const keys = [...new FormData(form).keys()].filter(name => name !== "scenario");
    const query = new URLSearchParams(location.search);
    if (query.get("v") === config.version && Object.hasOwn(config.scenarios, query.get("s"))) select.value = query.get("s");
    const scenarioHelp = form.querySelector("[data-scenario-help]");
    if (scenarioHelp) scenarioHelp.textContent = select.selectedOptions[0].dataset.help;
    function resetFields() {
      const defaults = scenarioParameters(config,select.value);
      for (const key of keys) {
        const supplied = query.get(key);
        const row = config.parameters[key];
        const value = Number(supplied);
        form.elements[key].value = query.get("v") === config.version && supplied !== null
          && Number.isFinite(value) && value>=row[2] && value<=row[4] ? value : defaults[key];
      }
    }
    resetFields();
    select.addEventListener("change", () => {
      keys.forEach(key=>query.delete(key));
      resetFields();
      form.requestSubmit();
    });
    function overrides() {
      const user = read(form);
      return Object.fromEntries(keys.map(key=>[key,user[key]]));
    }
    function render() {
      share.replaceChildren();
      const p = overrides();
      const rows = economy(data,config,select.value,p);
      const compare = Object.fromEntries(["productivity","population","participation","inflation","interest","agePressure","annualCarbon"]
        .map(key=>[key,scenarioParameters(config,select.value,p)[key]]));
      const baseline = economy(data, config, "referenz",compare);
      const row = rows.at(-1);
      const end = baseline.at(-1);
      const panel = node("div",undefined,"v-metrics");
      for (const [key,label,unit,source] of resultKeys.filter(([key])=>["gdp","balance","monthly","fundGap"].includes(key))) {
        const a=linked("","/vision/quellen/#"+source);
        a.append(node("strong",formatValue(row[key])),node("span",label+" · "+unit));
        panel.append(a);
      }
      const sources = Object.fromEntries(resultKeys.map(([,label,,source])=>[label,source]));
      const scenarioTable = table(["Größe 2040","Gewähltes Szenario","Angepasste Referenz"],resultKeys.map(([key,label,unit])=>
        [label,formatValue(row[key],unit),formatValue(end[key],unit)]),sources);
      const annualKeys = ["year","gdp","nominalGdp","taxes","contributions","socialCash","socialKind","taxRevenue","vatDelta","relief","stateToFund","machineRevenue","cashSavings","fundReceipts","fundPaid","fundAdmin","fundBonuses","fundGap","universalGross","universalGap","extraDemand","supplyGap","publicInvestment","investmentGap","interest","revenue","expenditure","balance","nominalBalance","debt","realDebt","pvPolicyCost"];
      const annualHead = ["Jahr","Reales BIP","Nominales BIP","Steuern","Beiträge","Sozialgeldleistungen","Soziale Sachleistungen","Produktsteuer","MwSt.-Differenz","Entlastung","Zuweisung Fonds","Maschinenwertschöpfung","Kasseneinsparung","Fonds-Einnahmen","Grunddividende gesamt","Fondsverwaltung","Boni","Fondslücke","Bruttobedarf Ziel","Offener Bedarf Ziel","Nettonachfrage","Nachfrageüberhang","Öffentliche Investition","Investitionslücke","Zins","Staatseinnahmen","Staatsausgaben","Realer Saldo","Nominaler Saldo","Nominale Schulden","Reale Schulden","Barwert direkte Maßnahmenkosten"];
      const annual = table(annualHead, rows.map(entry=>annualKeys.map(key=>formatValue(entry[key]))));
      const ledger=table(["Zahlungsstrom","Von","An","Mrd. € von 2025"],row.flows.map(flow=>[flow.label,sectors[flow.from],sectors[flow.to],formatValue(flow.amount)]));
      const csv = [annualKeys.join(","),...rows.map(entry=>annualKeys.map(key=>entry[key]).join(","))].join("\n");
      const actions = node("div",undefined,"v-actions");
      actions.append(download(csv,"text/csv","vision-2040-"+select.value+".csv","Diese Jahreswerte als CSV"),
        download(JSON.stringify({version:config.version,scenario:select.value,parameters:scenarioParameters(config,select.value,p)},null,2),
          "application/json","vision-2040-annahmen.json","Diese Annahmen als JSON"));
      output.replaceChildren(node("h3",config.scenarios[select.value].label+" · Ergebnis 2040"),panel,trend(rows,baseline),scenarioTable,moneyFlows(row),
        details("Jahreswerte und öffentliche Finanzierung",node("p","Mrd. € in Preisen von 2025, außer bei ausdrücklich nominalen Größen."),annual),
        details("Zahlungsströme und Sektorsalden 2040",ledger,table(["Sektor","Saldo der ausgewiesenen Ströme"],Object.entries(row.sectorBalances).map(([key,value])=>[sectors[key],formatValue(value,"Mrd. €")]))),actions);
    }
    connect(form,render,output);
    macro.querySelector("[data-share]").addEventListener("click", () => {
      if (!form.reportValidity()) return;
      const params = new URLSearchParams({v:config.version,s:select.value});
      for (const [key,value] of Object.entries(overrides())) params.set(key,String(value));
      share.replaceChildren(linked("Teilbarer Link zu diesem Deutschland-Szenario",location.pathname+"?"+params.toString()+"#deutschland"));
    });
  }).catch(problem=>error(output,problem));
}
