import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { annuity, automationCase, economy, fundBudget, priceEffect, sectors } from "../../assets/js/vision/model.mjs";
import { householdExample, households, labs } from "../../assets/js/vision/labs.mjs";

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
      close(row.nominalBalance,row.balance*row.deflator);
      close(row.nominalGdp,row.gdp*row.deflator);
      close(row.debt/row.deflator,row.realDebt);
      assert.ok(row.fundPaid+row.fundAdmin+row.fundBonuses <= row.fundReceipts+(i?rows[i-1].fundStock:0)+1e-8);
      close(row.fundReceipts,row.machineRevenue+row.stateToFund);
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
    const results=lab.calculate(inputs);
    assert.ok(results.length>=4);
    for(const [,a,,b] of results) {
      if(typeof a==="number") assert.ok(Number.isFinite(a));
      if(typeof b==="number") assert.ok(Number.isFinite(b));
    }
  }
  assert.equal(Object.keys(households).length,11);
  const rows=economy(data,config,"mittel");
  const x=householdExample({gross:3100,tax:300,social:320,benefits:800,people:1,hours:30,rent:900,energy:100,mobility:20,basket:320,care:0},rows[0],rows.at(-1));
  assert.equal(x.find(row=>row[0]==="Verfügbares Realeinkommen")[1],3280);
});
test("publishable routes, source anchors, canonical URLs and exports",()=>{
  const pages=fs.readdirSync("vision",{recursive:true}).filter(value=>value.endsWith("index.html"));
  assert.equal(pages.length,26);
  for(const page of pages){
    const file=path.join("vision",page);
    const html=fs.readFileSync(file,"utf8");
    const route="/"+file.replace(/index\.html$/,"");
    assert.ok(html.includes(`<link rel="canonical" href="https://wirkungsoekonomie.de${route}">`));
    for (const [,url] of html.matchAll(/(?:href|src)="(\/[^"]+)"/g)) {
      const parsed=new URL(url,"https://wirkungsoekonomie.de");
      const target=parsed.pathname.slice(1)+(parsed.pathname.endsWith("/")?"index.html":"");
      assert.ok(fs.existsSync(target),file+" → "+url);
      if(parsed.hash && parsed.pathname.startsWith("/vision/")){
        assert.ok(fs.readFileSync(target,"utf8").includes(`id="${parsed.hash.slice(1)}"`),file+" → "+url);
      }
    }
  }
  const csv=fs.readFileSync("vision/szenarien.csv","utf8");
  assert.equal(csv.trim().split("\n").length,81);
  assert.equal(new Set(Object.values(data).map(row=>row.id)).size,Object.keys(data).length);
  assert.ok(fs.readFileSync("Vision.html","utf8").includes('content="0;url=/vision/"'));
});
