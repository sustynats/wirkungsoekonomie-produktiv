import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { annuity, automationCase, economy, fundBudget, priceEffect, sectors } from "../../assets/js/vision/model.js";
import { absolutePriceReversal } from "../../assets/js/woek-product-scenario.js";
import { capacityPressure, financingBridge, housingCredit, purchasingPower } from "../../assets/js/vision/stability.js";
import { householdExample, householdInputs, households, labs } from "../../assets/js/vision/labs.js";

const shirts = JSON.parse(fs.readFileSync("content/examples/two-shirts-revision.json"));
const config = JSON.parse(fs.readFileSync("content/vision/assumptions.json"));
const data = JSON.parse(fs.readFileSync("content/vision/data.json"));
const close = (actual,expected,tolerance=1e-8) => assert.ok(Math.abs(actual-expected)<tolerance,`${actual} ≠ ${expected}`);

test("price reversal with unchanged VAT rate and a separate household transfer",()=>{
  const a=priceEffect({net:100,base:100,tariff:0,pass:1,vat:0.19,transfer:11.90});
  const b=priceEffect({net:90,base:100,tariff:0.2,pass:1,vat:0.19});
  assert.equal(a.previous,119);
  assert.equal(a.effective,107.1);
  assert.equal(b.previous,107.1);
  assert.equal(b.tax,20);
  assert.equal(b.vatBase,110);
  assert.equal(b.vatAmount,20.9);
  assert.equal(b.end,130.9);
  assert.equal(a.reliefCost,11.9);
});
test("partial and zero pass-through keep VAT and seller margin consistent",()=>{
  const base={net:90,base:100,tariff:0.2,pass:0.5,vat:0.19,volume:100,elasticity:1,unitCost:50};
  const b=priceEffect(base);
  assert.equal(b.vatBase,100);
  assert.equal(b.end,119);
  assert.equal(b.unitMargin,30);
  assert.ok(b.quantity<100);
  const c=priceEffect({...base,pass:0,vat:0.07});
  assert.equal(c.quantity,100);
  assert.equal(c.vatBase,90);
  assert.equal(c.vatAmount,6.3);
  assert.equal(c.unitMargin,20);
  assert.throws(()=>priceEffect({...base,transfer:200}),RangeError);
});
test("the film and site share the funded T-shirt calculation and the stress case",()=>{
  const base=absolutePriceReversal(shirts);
  assert.deepEqual([base.shirtA.base.gross,base.shirtA.gross,base.shirtA.taxable,base.shirtA.vat],[1428,1785,1500,285]);
  assert.deepEqual([base.originalB.gross,base.shirtB.gross,base.customerB,base.shirtB.contribution],[1666,1666,1428,400]);
  assert.deepEqual([base.taxRevenue,base.reliefPaid,base.remaining,base.vatChange],[30000,23800,6200,5700]);
  assert.deepEqual([base.basketBefore,base.basketAfter],[309400,321300]);
  close(base.basketChangePct,3.846153846153846);
  const stress=absolutePriceReversal(shirts,{unitsA:50,unitsB:150});
  assert.deepEqual([stress.taxRevenue,stress.reliefNeed,stress.budgetGap,stress.reliefPaid,stress.gap],[15000,35700,20700,15000,20700]);
  const rounded=absolutePriceReversal(shirts,{unitsA:50,unitsB:150,commitments:1});
  assert.deepEqual([rounded.reliefPaid,rounded.remaining,rounded.budgetGap,rounded.gap],[14850,149,20701,20850]);
  const allB=absolutePriceReversal(shirts,{unitsA:0,unitsB:200});
  assert.deepEqual([allB.taxRevenue,allB.reliefPaid,allB.customerB],[0,0,1666]);
  const lowerCost=absolutePriceReversal(shirts,{unitsA:0,improvedCost:800});
  assert.deepEqual([lowerCost.customerB,lowerCost.reliefNeed],[1428,0]);
  assert.equal(absolutePriceReversal(shirts,{passThrough:0}).shirtA.gross,1428);
});
test("target funding, the purchasing-power check and the rent calculation reconcile",()=>{
  const bridge=financingBridge({eligible:83_500_000,monthlyTarget:2000,bonus:3e9,transition:2e9,netTax:100e9,cashSavings:1e9});
  assert.deepEqual([bridge.target,bridge.secured,bridge.paid,bridge.gap],[2004e9,101e9,96e9,1908e9]);
  const purchase=purchasingPower(2000,10);
  close(purchase.real,1818.181818181818);
  close(purchase.equivalent,2200);
  close(capacityPressure({transfers:100,financingWithdrawal:100,recipientPropensity:0.85,payerPropensity:0.55,capacity:25}).gap,5);
  const rent=housingCredit({principal:200_000,interestBefore:0.04,interestAfter:0.03,householdShare:0.9,monthlyBefore:1140,householdIncome:3000});
  close(rent.annualSaving,2000);
  close(rent.monthlyAfter,990);
  close(rent.burdenAfter,0.33);
  close(rent.provider,200);
});
test("fund never distributes promises above cash available",()=>{
  const funds=fundBudget({opening:2,receipts:10,admin:1,bonus:3,reserves:2,eligible:1,monthlyTarget:100});
  assert.equal(funds.paid,6);
  assert.equal(funds.closing,0);
  assert.equal(funds.ceiling,0.5);
  assert.equal(funds.gap,1194);
  const stressed=fundBudget({receipts:10,admin:11,bonus:3,eligible:0,monthlyTarget:100});
  assert.equal(stressed.paid,0);
  assert.equal(stressed.coverageGap,4);
});
test("automation distributes a single net surplus",()=>{
  const common={ hours:100,valuePerHour:10,productivity:0.3,invest:10,running:20,hoursShare:0.2,wagesShare:0.3,pricesShare:0.1,investmentShare:0.2,publicShare:0.2 };
  const x = automationCase(common);
  close(x.freedTime+x.wages+x.prices+x.reinvestment+x.publicShare+x.profit,270);
  assert.throws(()=>automationCase({...common,publicShare:1}),RangeError);
  const stressed=automationCase({...common,invest:400});
  assert.ok(stressed.profit<0);
  assert.equal(stressed.publicShare,0);
  assert.equal(annuity(100,0,10),10);
});
test("all scenarios match observed ESVG baseline and reconcile annually",()=>{
  for(const id of Object.keys(config.scenarios)){
    const rows=economy(data,config,id);
    assert.deepEqual(rows.map(row=>row.year),Array.from({length:16},(_,i)=>2025+i));
    const first=rows[0];
    close(first.gdp,data.gdp.value);
    close(first.revenue,data.revenue.value);
    close(first.expenditure,data.expenditure.value);
    close(first.debt,data.debt.value);
    close(first.sectorBalances.insurance,data.insuranceRevenue.value-data.insuranceExpenditure.value);
    for(const [i,row] of rows.entries()){
      const ledger=row.sectorBalances;
      assert.deepEqual(Object.keys(ledger),Object.keys(sectors));
      close(Object.values(ledger).reduce((a,b)=>a+b,0),0);
      close(row.balance,ledger.state+ledger.insurance);
      close(row.finalDemand,row.gdp);
      const gva = Object.values(row.sectorValueAdded).reduce((a,b)=>a+b,0);
      close(gva,(data.gdp.value-data.productTaxes.value)*row.gdp/data.gdp.value,0.01);
      close(row.nominalBalance,row.balance*row.deflator);
      close(row.nominalGdp,row.gdp*row.deflator);
      close(row.debt/row.deflator,row.realDebt);
      assert.ok(row.fundPaid+row.fundAdmin+row.fundBonuses <= row.fundReceipts+(i?rows[i-1].fundStock:0)+1e-8);
      close(row.fundReceipts,row.machineRevenue+row.stateToFund);
      close(row.universalGross,Math.round(row.population*1e6)*config.fixed.bookMonthlyTarget*12/1e9);
      assert.ok(row.universalGap>=row.fundGap-1e-8 && row.supplyGap>=0);
      if(i){
        close(row.debt,rows[i-1].debt-row.nominalBalance);
        const opening=rows[i-1].fundStock*rows[i-1].deflator/row.deflator;
        close(row.fundStock-opening,ledger.fund);
      }
    }
  }
});
test("reference, stress and shrinking special tax base give distinct outcomes",()=>{
  const reference=economy(data,config,"referenz").at(-1);
  assert.deepEqual([reference.taxRevenue,reference.fundPaid,reference.fundGap,reference.cashSavings,reference.investment],[0,0,0,0,0]);
  const middle=economy(data,config,"mittel").at(-1);
  const stress=economy(data,config,"stress").at(-1);
  assert.ok(stress.gdp<middle.gdp);
  assert.ok(stress.investmentGap>middle.investmentGap);
  assert.ok(stress.fundGap>0);
  assert.ok(stress.balance<middle.balance);
  assert.ok(economy(data,config,"mittel",{erosion:7}).at(-1).taxRevenue<middle.taxRevenue);
  const bookTarget = economy(data,config,"mittel",{program:2000}).at(-1);
  assert.equal(bookTarget.targetMonthly,2000);
  assert.ok(bookTarget.fundGap>1500);
  close(bookTarget.monthly,middle.monthly);
  assert.throws(()=>economy(data,config,"mittel",{capacity:0}),RangeError);
});
test("every lab renders a finite run and household calculations do not affect national data",()=>{
  for(const lab of Object.values(labs)){
    const fields=Object.assign({},lab.fields,...(lab.groups || []).map(([,row])=>row));
    const inputs=Object.fromEntries(Object.entries(fields).map(([field,rule])=>[field,rule[2]]));
    const results=lab.calculate(inputs,shirts);
    assert.ok(results.length>=4);
    for(const [,a,,b] of results) {
      if(typeof a==="number") assert.ok(Number.isFinite(a));
      if(typeof b==="number") assert.ok(Number.isFinite(b));
    }
  }
  assert.equal(Object.keys(households).length,13);
  const rows=economy(data,config,"mittel");
  const x=householdExample({gross:3100,tax:300,social:320,benefits:800,people:1,hours:30,rent:900,energy:100,mobility:20,basket:320,care:0},rows[0],rows.at(-1));
  assert.equal(x.budget[0][1],3280);
  const family=householdExample({gross:3100,tax:300,social:320,benefits:800,people:3,children:2,hours:30,rent:900,energy:100,mobility:20,basket:320,care:0,rentChange:10,bonus:45},rows[0],{...rows[0],monthly:10});
  assert.equal(family.income[0][3],3155);
  assert.equal(family.income.find(row=>row[0]==="Eigener Anteil der Kinder")[3],20);
  assert.equal(family.budget[0][3],3335);
  close(family.details.find(row=>row[0]==="Miete und Nebenkosten ohne Energie")[3],990);
  for (const [label,,, ,explanation] of Object.values(family).flat()) assert.ok(explanation,label);
  const html = fs.readFileSync("vision/dein-leben/index.html","utf8");
  assert.match(html,/zwei Erwachsene zusammen 65 Stunden pro Woche/);
  assert.match(html,/Was ist das Wirkungseinkommen\?/);
  for (const [key] of householdInputs) assert.ok(html.includes(`aria-describedby="household-${key}-help"`),key);
});
test("publishable routes, source anchors, canonical URLs and exports",()=>{
  const pages=fs.readdirSync("vision",{recursive:true}).filter(value=>value.endsWith("index.html"));
  assert.equal(pages.length,43);
  for(const page of pages){
    const file=path.join("vision",page);
    const html=fs.readFileSync(file,"utf8");
    const route="/"+file.replace(/index\.html$/,"");
    assert.ok(html.includes(`<link rel="canonical" href="https://wirkungsoekonomie.de${route}">`));
    assert.ok(html.includes('id="einfach-erklaert"'),route);
    if (route!=="/vision/dein-leben/") assert.ok(html.includes('Begriffe auf dieser Seite'),route);
    // Published runtime modules must survive the Pages artifact source-file filter.
    assert.doesNotMatch(html, /\/assets\/js\/vision\/[^"]+\.mjs/);
    for (const [,url] of html.matchAll(/(?:href|src)="(\/[^"]+)"/g)) {
      const parsed=new URL(url,"https://wirkungsoekonomie.de");
      const target=parsed.pathname.slice(1)+(parsed.pathname.endsWith("/")?"index.html":"");
      assert.ok(fs.existsSync(target),file+" → "+url);
      if(parsed.hash && parsed.pathname.startsWith("/vision/")){
        assert.ok(fs.readFileSync(target,"utf8").includes(`id="${parsed.hash.slice(1)}"`),file+" → "+url);
      }
    }
  }
  assert.match(fs.readFileSync("index.html","utf8"),/href="\/vision\/">Vision 2040 erleben/);
  const journal=fs.readFileSync("blog/zwei-t-shirts-true-cost-wirkungssteuer.html","utf8");
  assert.match(journal,/data-vision-tax-note[\s\S]*?<main\b/);
  assert.doesNotMatch(journal.match(/<main\b[\s\S]*?<\/main>/)[0],/data-vision-tax-note/);
  for (const file of ["erleben/wirkungsrenten-rechner/index.html","fuer/rente.html","wirkungsfelder/rente-soziale-sicherung/lebenswirkungs-faktor/index.html"]) {
    const historical=fs.readFileSync(file,"utf8");
    assert.equal([...historical.matchAll(/data-vision-pension-note/g)].length,1);
    assert.match(historical,/href="\/vision\/simulator\/#rente"/);
  }
  const csv=fs.readFileSync("vision/szenarien.csv","utf8");
  assert.equal(csv.trim().split("\n").length,81);
  assert.equal(new Set(Object.values(data).map(row=>row.id)).size,Object.keys(data).length);
  assert.ok(fs.readFileSync("Vision.html","utf8").includes('content="0;url=/vision/"'));
});
