import { annualPayout, financingWithFeedback, fundLedger, householdNeed, monthlyFromBudget, supplyCeiling } from "./woek-income-revision.js";

const billion = 1e9;
const format = new Intl.NumberFormat("de-DE",{maximumFractionDigits:2});
const money = value=>value === null ? "offen" : format.format(value)+" €";
const bn = value=>format.format(value/billion)+" Mrd. €";
const state = fetch("/api/v1/einkommen-revision.json").then(response=>{
  if (!response.ok) throw new Error("Die Rechendaten konnten nicht geladen werden.");
  return response.json();
});

function node(tag,text) {
  const element=document.createElement(tag);
  if(text!==undefined) element.textContent=text;
  return element;
}

function resultTable(rows) {
  const table=node("table");
  table.className="v-table";
  const header=table.createTHead().insertRow();
  for (const label of ["Rechenwert","Ergebnis"]) {
    const cell=node("th",label);
    cell.scope="col";
    header.append(cell);
  }
  const body=table.createTBody();
  for(const [label,value] of rows){
    const row=body.insertRow(), head=node("th",label);
    head.scope="row";
    row.append(head,node("td",value));
  }
  const wrap=node("div");
  wrap.className="v-scroll";
  wrap.append(table);
  return wrap;
}

function showError(output,error) {
  output.replaceChildren(node("p",error.message));
}
function attach(form,output,render) {
  function run(event) {
    event?.preventDefault();
    try { render(new FormData(form)); } catch(error) { showError(output,error); }
  }
  form.addEventListener("submit",run);
  run();
}

const finance=document.querySelector("[data-income-finance]");
const needs=document.querySelector("[data-income-needs]");
state.then(model=>{
  if(finance){
    const out=document.querySelector("[data-income-finance-result]");
    attach(finance,out,values=>{
      const n = key=>Number(values.get(key));
      const scenario=model.scenarios[values.get("scenario")];
      const year=scenario.years.find(result=>result.year===n("year"));
      const extras = new Set(["westg-extra-net","social-replacement-net","capital-net","additional-cash-savings","transition","bound-reserves"]);
      const inputKeys = {"westg-extra-net":"incomeTax","social-replacement-net":"socialReplacement","capital-net":"netReturns",
        "additional-cash-savings":"cashSavings","transition":"transition","bound-reserves":"reserve"};
      const flows=year.flows.map(flow=>extras.has(flow.id)?{...flow,amount:n(inputKeys[flow.id])*billion}:flow);
      const ledger=fundLedger({sectors:Object.keys(model.sectors),flows});
      const {adults,children}=model.demography;
      const childRatio=n("q")/100;
      const funded=monthlyFromBudget({annualNet:ledger.distributable,adults,children,childRatio});
      const cost=annualPayout({adults,children,adultMonthly:n("whatAdult"),childMonthly:n("whatAdult")*childRatio});
      const sectors=values.has("supply")?[{id:values.get("segment"),recipientShare:n("demandShare")/100,
        payerShare:n("withdrawalShare")/100,fundingWithdrawal:n("withdrawal")*billion,headroom:n("headroom")*billion}]:[];
      const ceiling=supplyCeiling({adults,children,childRatio,segments:sectors}).monthly;
      const feedback=financingWithFeedback({initialNet:ledger.distributable,adults,children,childRatio,
        feedbackRate:n("feedbackRate")/100,feedbackLimit:n("feedbackLimit")*billion,monthlyLimit:ceiling ?? undefined});
      const affordableAndCovered=ceiling===null?null:Math.min(funded,ceiling);
      out.replaceChildren(node("h3","Bedarf, Geld und Versorgung getrennt"),
        resultTable([
          [`Älterer Pilotwert ${year.year} je Person und Monat`,money(year.historicalPayout)],
          ["Wiederkehrende Mittel nach Verpflichtungen",bn(ledger.recurringNet)],
          ["Erwachsenenbetrag aus den verfügbaren Mitteln",money(funded)],
          ["Entsprechender Kinderbetrag",money(funded*childRatio)],
          ["Bruttokosten des gewählten Testbetrags pro Jahr",bn(cost)],
          ["Noch fehlende Mittel für den Testbetrag",bn(Math.max(0,cost-ledger.distributable))],
          ["Obergrenze im getesteten Versorgungsbereich",money(ceiling)],
          ["Bei gesicherten Mitteln und getesteter Versorgung erreichbar",money(affordableAndCovered)],
          ["Bedingter Betrag mit angenommenen Rückflüssen",money(feedback.monthly)]
        ]),
        node("p","Die Rückrechnung verwendet die amtliche Vergleichspopulation von Januar 2025. Der Pilotwert verwendet die frühere Bevölkerungsannahme für das gewählte Jahr. Die angebotene Kapazitätsprüfung umfasst jeweils einen Bereich und sagt keine Inflationsrate voraus."),
        node("p","Zusätzlich eingegebene Mittel und Rückflüsse gelten als Annahmen. Den rechtlichen Anspruch oder den notwendigen Bedarf bestimmt diese Rechnung nicht."));
    });
  }
  if(needs){
    const out=document.querySelector("[data-income-need-result]");
    attach(needs,out,values=>{
      const type=model.householdTypes.find(({id})=>id===values.get("household"));
      const n=key=>Number(values.get(key));
      const items=model.basket.map(([id,label,oldIndex,newIndex],index)=>({id,label,amount:type.amounts[index],priceFactor:newIndex/oldIndex}));
      const result=householdNeed({items,priceChanges:{home:n("housingChange")/100,transport:n("mobilityChange")/100,food:n("foodChange")/100},
        income:n("monthlyIncome"),reserve:n("householdReserve"),support:n("support")});
      const labels=Object.fromEntries(items.map(({id,label})=>[id,label]));
      out.replaceChildren(node("h3","Monatlicher Haushaltsbedarf im Vergleich"),
        resultTable([["Ausgaben und hinzugefügte Bedarfe insgesamt",money(result.monthlyNeed)],
          ["Lücke nach dem angegebenen verfügbaren Einkommen",money(result.gap)],
          ...result.amounts.map(({id,scenario})=>[labels[id],money(scenario)])]),
        node("p","Dieser Vergleich verwendet beobachtete durchschnittliche Ausgaben. Eine bedarfsgerechte Auszahlung folgt daraus erst nach Prüfung notwendiger Ausgaben, öffentlicher Dienste und des individuellen Bedarfs."));
    });
  }
}).catch(error=>{
  for(const element of document.querySelectorAll("[data-income-finance-result],[data-income-need-result]")) showError(element,error);
});
