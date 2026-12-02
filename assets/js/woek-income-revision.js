const months = 12;
const sum = values => values.reduce((total,value) => total + value,0);

function nonnegative(value,name) {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    throw new RangeError(`${name} muss eine endliche, nicht negative Zahl sein.`);
  }
  return value;
}

function proportion(value,name) {
  nonnegative(value,name);
  if (value > 1) throw new RangeError(`${name} muss zwischen 0 und 100 Prozent liegen.`);
  return value;
}

export function annualPayout({adults,children,adultMonthly,childMonthly}) {
  for (const [label,value] of [["Erwachsene",adults],["Minderjährige",children],
    ["Monatsbetrag Erwachsene",adultMonthly],["Monatsbetrag Minderjährige",childMonthly]]) nonnegative(value,label);
  return months*(adults*adultMonthly+children*childMonthly);
}

export function monthlyFromBudget({annualNet,adults,children=0,childRatio=1}) {
  nonnegative(annualNet,"Jährliche Nettomittel");
  nonnegative(adults,"Erwachsene");
  nonnegative(children,"Minderjährige");
  nonnegative(childRatio,"Verhältnis Kinderbetrag");
  const weightedPeople = adults+children*childRatio;
  return weightedPeople ? annualNet/(months*weightedPeople) : null;
}

export function fundLedger({sectors,flows,opening=0,fund="fund"}) {
  if (!sectors.includes(fund)) throw new RangeError("Der Fonds fehlt als eigener Sektor.");
  const balances = Object.fromEntries(sectors.map(sector => [sector,0]));
  const ids = new Set();
  for (const flow of flows) {
    const {id,from,to,amount} = flow;
    if (!id || ids.has(id)) throw new RangeError("Jeder Zahlungsstrom braucht eine eindeutige ID.");
    if (!Object.hasOwn(balances,from) || !Object.hasOwn(balances,to) || from===to) {
      throw new RangeError("Zahler und Empfänger müssen verschiedene bekannte Sektoren sein.");
    }
    ids.add(id);
    nonnegative(amount,id);
    balances[from] -= amount;
    balances[to] += amount;
  }
  nonnegative(opening,"Liquider Anfangsbestand");
  const recurrent = flows.filter(({from,to,recurrent}) => (from===fund || to===fund) && recurrent);
  const receipts = sum(recurrent.filter(({to})=>to===fund).map(({amount})=>amount));
  const obligations = sum(recurrent.filter(({from})=>from===fund).map(({amount})=>amount));
  const cash = opening+balances[fund];
  return {balances, receipts, obligations, recurringNet:receipts-obligations, cash,
    distributable:Math.max(0,Math.min(cash,receipts-obligations))};
}

export function householdNeed({items,priceChanges={},income=0,reserve=0,support=0}) {
  nonnegative(income,"Verfügbares Geldeinkommen");
  nonnegative(reserve,"Rücklage");
  nonnegative(support,"Zusätzlicher persönlicher Bedarf");
  const amounts = items.map(({id,amount,priceFactor=1})=>{
    nonnegative(amount,id);
    nonnegative(priceFactor,id+" Preisbasis");
    const change=priceChanges[id] ?? 0;
    if (!Number.isFinite(change) || change < -1) throw new RangeError("Preisänderung außerhalb der Modellgrenzen.");
    const current=amount*priceFactor;
    return {id,current,scenario:current*(1+change)};
  });
  const monthlyNeed = sum(amounts.map(({scenario})=>scenario))+reserve+support;
  return {amounts,monthlyNeed,gap:Math.max(0,monthlyNeed-income)};
}

// The demand response is a linear scenario sensitivity in each supply segment.
// The assumed response is not an empirically estimated inflation equation.
export function supplyCeiling({adults,children,childRatio,segments}) {
  const people = adults+childRatio*children;
  if (!people || !segments.length) return {monthly:null,limits:[]};
  const limits = segments.map(({id,recipientShare,payerShare,fundingWithdrawal,headroom})=>{
    proportion(recipientShare,id+" Nachfrageanteil");
    proportion(payerShare,id+" Konsumanteil der Finanzierenden");
    nonnegative(fundingWithdrawal,id+" Finanzierung");
    nonnegative(headroom,id+" Angebot");
    const annualDemandForOneEuro = months*people*recipientShare;
    return {id,monthly:annualDemandForOneEuro ? (headroom+fundingWithdrawal*payerShare)/annualDemandForOneEuro : null};
  });
  const finiteLimits = limits.filter(({monthly})=>monthly!==null).map(({monthly})=>monthly);
  return {monthly:finiteLimits.length ? Math.min(...finiteLimits) : null,limits};
}

// A bounded affine feedback scenario. A coefficient below one ensures a
// unique crossing for each continuous segment. Coefficients are assumptions.
export function financingWithFeedback({initialNet,adults,children,childRatio,feedbackRate=0,feedbackLimit=0,monthlyLimit}) {
  nonnegative(initialNet,"Gesicherte Ausgangsmittel");
  proportion(feedbackRate,"Rückflussquote");
  if (feedbackRate === 1) throw new RangeError("Die Rückflussquote muss kleiner als 100 Prozent sein.");
  nonnegative(feedbackLimit,"Obergrenze Rückfluss");
  const fixed = monthlyFromBudget({annualNet:initialNet,adults,children,childRatio});
  if (fixed === null) return {monthly:null,payout:0,conditionalFeedback:0};
  const weighted = annualPayout({adults,children,adultMonthly:1,childMonthly:childRatio});
  let lo=0;
  let hi=Math.min(monthlyLimit ?? Infinity,(initialNet+feedbackLimit)/weighted);
  const projectedResources = monthly => initialNet+Math.min(weighted*monthly*feedbackRate,feedbackLimit);
  for (let step=0;step<64;step+=1) {
    const mid=(lo+hi)/2;
    if (weighted*mid <= projectedResources(mid)) lo=mid;
    else hi=mid;
  }
  const payout=weighted*lo;
  return {monthly:lo,payout,conditionalFeedback:Math.min(payout*feedbackRate,feedbackLimit)};
}

export function revisionFlows(row,{incomeTax=0,socialReplacement=0,netReturns=0,cashSavings=0,transition=0,reserve=0}={}) {
  const scale = 1e9;
  if (row.relief+row.stateToFund > row.taxRevenue+1e-12) {
    throw new RangeError("Entlastung und Fondszuweisung überschreiten das Produktsteueraufkommen.");
  }
  return [
    {id:"product-tax",from:"firms",to:"state",amount:row.taxRevenue*scale,recurrent:true},
    {id:"product-relief",from:"state",to:"household",amount:row.relief*scale,recurrent:true},
    {id:"product-net-assignment",from:"state",to:"fund",amount:row.stateToFund*scale,recurrent:true},
    {id:"machine-net",from:"firms",to:"fund",amount:row.machineRevenue*scale,recurrent:true},
    {id:"westg-extra-net",from:"state",to:"fund",amount:incomeTax,recurrent:true},
    {id:"social-replacement-net",from:"insurance",to:"fund",amount:socialReplacement,recurrent:true},
    {id:"capital-net",from:"finance",to:"fund",amount:netReturns,recurrent:true},
    {id:"additional-cash-savings",from:"state",to:"fund",amount:cashSavings,recurrent:true},
    {id:"admin",from:"fund",to:"firms",amount:row.fundAdmin*scale,recurrent:true},
    {id:"bonuses",from:"fund",to:"household",amount:row.fundBonuses*scale,recurrent:true},
    {id:"transition",from:"fund",to:"firms",amount:transition,recurrent:true},
    {id:"bound-reserves",from:"fund",to:"finance",amount:reserve,recurrent:true}
  ];
}
