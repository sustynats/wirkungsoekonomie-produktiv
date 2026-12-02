import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { annualPayout, financingWithFeedback, fundLedger, householdNeed, monthlyFromBudget, supplyCeiling } from "../../assets/js/woek-income-revision.js";

const data=JSON.parse(fs.readFileSync("api/v1/einkommen-revision.json","utf8"));
const close = (x,y)=>assert.ok(Math.abs(x-y)<1e-6,`${x} != ${y}`);

test("historical payout and age variants reproduce exact gross needs",()=>{
  assert.equal(annualPayout({...data.demography,adultMonthly:2000,childMonthly:2000}),2005851360000);
  assert.equal(annualPayout({...data.demography,adultMonthly:1000,childMonthly:500}),919075428000);
  const params={...data.demography,childRatio:.5,annualNet:120e9};
  const d=monthlyFromBudget(params);
  close(annualPayout({...data.demography,adultMonthly:d,childMonthly:d*.5})/1e9,120);
  assert.equal(monthlyFromBudget({annualNet:100,adults:0}),null);
});

test("reserves, funding limits, repeat claims and each paying sector reconcile",()=>{
  const keys=Object.keys(data.sectors);
  for(const s of Object.values(data.scenarios)) {
    assert.equal(s.years.length,16);
    for(const result of s.years) {
      const ledger=fundLedger({sectors:keys,flows:result.flows});
      close(Object.values(ledger.balances).reduce((a,b)=>a+b,0)/1e9,0);
      assert.ok(ledger.distributable <= Math.max(0,ledger.recurringNet));
      const ids=result.flows.map(flow=>flow.id);
      assert.equal(new Set(ids).size,ids.length);
      const n = id=>result.flows.find(flow=>flow.id===id).amount;
      assert.ok(n("product-net-assignment")+n("product-relief")<=n("product-tax")+1e-6);
      if(result.year===2025) assert.equal(result.historicalPayout,0);
    }
  }
  const last=data.scenarios.mittel.years.at(-1);
  close(last.historicalPayout,7.4019949130364315);
  assert.ok(data.scenarios.stress.years.at(-1).historicalPayout<last.historicalPayout);
  const flows=last.flows;
  assert.throws(()=>fundLedger({sectors:keys,flows:[...flows,flows[0]]}),/eindeutige ID/);
  const oneTime={id:"oneTime",from:"state",to:"fund",amount:1e6,recurrent:false};
  close(fundLedger({sectors:keys,flows:[...flows,oneTime]}).distributable,fundLedger({sectors:keys,flows}).distributable);
});

test("need, financing, supply and unconfirmed feedback remain distinct",()=>{
  const budget=householdNeed({items:[{id:"home",amount:800},{id:"food",amount:250}],priceChanges:{home:.2},income:800,reserve:100});
  assert.equal(budget.monthlyNeed,1310);
  assert.equal(budget.gap,510);
  assert.equal(supplyCeiling({adults:1000,children:0,childRatio:1,segments:[]}).monthly,null);
  const r=supplyCeiling({adults:1000,children:0,childRatio:1,segments:[
    {id:"home",recipientShare:.5,payerShare:.1,fundingWithdrawal:5000,headroom:5500},
    {id:"other",recipientShare:.25,payerShare:0,fundingWithdrawal:0,headroom:6000}
  ]});
  assert.equal(r.monthly,1);
  const fixed=financingWithFeedback({initialNet:12000,adults:1000,children:0,childRatio:1,feedbackRate:.5,feedbackLimit:12000});
  close(fixed.monthly,2);
  close(fixed.conditionalFeedback,12000);
  const low=financingWithFeedback({initialNet:12000,adults:1000,children:0,childRatio:1,feedbackRate:.5,feedbackLimit:12000,monthlyLimit:.5});
  close(low.monthly,.5);
});

test("statutory comparison and older workpapers do not supply automatic funding",()=>{
  const example=data.worksheetExample;
  assert.equal(example.childBands.reduce((total,row)=>total+row.people,0),data.demography.children);
  close((example.adultMonthly*data.demography.adults+example.childBands.reduce((total,row)=>total+row.people*row.monthly,0))*12/1e9,120);
  assert.equal(data.publicBenchmarks.socialBudget.rows.find(([id])=>id==="0")[2],1430950);
  const [balance,simple]=data.historicalWorkpapers;
  assert.equal(balance.sourcesBillions.reduce((total,[,amount])=>total+amount,0),1170);
  assert.equal(balance.proposedBasicBillions+balance.proposedBonusBillions[0]+balance.illustratedAdminBillions-balance.claimedInflowBillions,70);
  assert.equal(simple.annual,720e9);
  close(monthlyFromBudget({annualNet:simple.exampleExtraFundingBillions*1e9,adults:simple.quantity}),1000/6);
});

test("revision, current book, calculator and training entry use the same release",()=>{
  const reference=fs.readFileSync("referenz/einkommensrevision/index.html","utf8");
  assert.match(reference,/data-income-finance/);
  assert.match(reference,/data-income-needs/);
  assert.match(reference,/Historisches Buchszenario/);
  const manualGenerator=fs.readFileSync("tools/generate_fuer_pages.py","utf8");
  assert.doesNotMatch(manualGenerator,/income-dividend|pension-factor|Wirkungsfaktor/);
  assert.match(fs.readFileSync("fuer/rente.html","utf8"),/vision\/simulator\/#rente/);
  for(const name of ["fuer/rente.html","fuer/wirkungseinkommen.html"]) {
    const page=fs.readFileSync(name,"utf8");
    assert.match(page,/id="rechner"/);
    assert.match(page,/\/bibliothek\/woek-begriffsleitfaden-fuehrend\/">WÖk-Begriffsleitfaden führend v1\.8<\/a>/);
  }
  const ids = [...reference.matchAll(/\bid="(revision-[^"]+)"/g)].map(([,id])=>id);
  assert.equal(new Set(ids).size,ids.length);
  assert.match(fs.readFileSync("referenz/kapitel-057-wirkungseinkommen/index.html","utf8"),/einkommensrevision-2026:start/);
  assert.match(fs.readFileSync("erleben/automatisierungs-wirkungseinkommensrechner/index.html","utf8"),/referenz\/einkommensrevision\/#vergleich/);
  assert.match(fs.readFileSync("bibliothek/studienskripte/v4/woek-g-base-052/index.html","utf8"),/referenz\/einkommensrevision\/#lehre/);
});
