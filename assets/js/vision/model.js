import { annualPayout, monthlyFromBudget } from "../woek-income-revision.js";
import { capacityPressure, financingBridge } from "./stability.js";

const roundMoney = (value) => Math.round((value + Number.EPSILON) * 100) / 100;
const sum = (values) => values.reduce((total, value) => total + value, 0);

// Price incidence under the assumption that the special tax enters the VAT base.
// A net price adjustment absorbs the unpassed portion. Separate transfers are
// outside consideration for this scenario only.
export function priceEffect({ net, base, tariff, pass, vat, transfer = 0, volume = 1, elasticity = 0, unitCost = 0, currency = true }) {
  const quantize = currency ? roundMoney : (value) => value;
  const tax = quantize(base * tariff);
  const absorbed = tax * (1 - pass);
  const sellerNet = quantize(net - absorbed);
  if (sellerNet < 0) throw new RangeError("Die angenommene Übernahme übersteigt den Nettopreis.");
  const vatBase = quantize(sellerNet + tax);
  const vatBefore = quantize(net * vat);
  const vatAmount = quantize(vatBase * vat);
  const previous = quantize(net + vatBefore);
  const end = quantize(vatBase + vatAmount);
  if (transfer > end) throw new RangeError("Die Entlastung darf den Endpreis in diesem Beispiel höchstens ausgleichen.");
  const effective = quantize(end - transfer);
  if (previous <= 0 || effective <= 0) throw new RangeError("Die Preiselastizität benötigt positive Vergleichspreise.");
  const quantity = volume * (effective / previous) ** -elasticity;
  return { tax, sellerNet, vatBase, vatAmount, previous, end, effective, quantity,
    taxRevenue: tax * quantity, vatDelta: vatAmount * quantity - vatBefore * volume,
    reliefCost: transfer * quantity, fiscalDelta: (tax + vatAmount - transfer) * quantity - vatBefore * volume,
    unitMargin: quantize(sellerNet - unitCost),
    marginDelta: (sellerNet - unitCost) * quantity - (net - unitCost) * volume };
}

export function fundBudget({ opening = 0, receipts, admin, bonus, reserves = 0, eligible, monthlyTarget }) {
  const available = opening + receipts;
  const obligations = admin + bonus + reserves;
  const distributable = Math.max(0, available - obligations);
  const requested = annualPayout({adults:eligible,children:0,adultMonthly:monthlyTarget,childMonthly:0});
  const paid = Math.min(requested, distributable);
  const coverageGap = Math.max(0, obligations - available);
  return { available, obligations, requested, paid, monthly: monthlyFromBudget({annualNet:paid,adults:eligible}) ?? 0,
    ceiling: monthlyFromBudget({annualNet:distributable,adults:eligible}) ?? 0, coverageGap, gap: requested - paid + coverageGap,
    closing: Math.max(0, available - obligations - paid) };
}

export function annuity(principal, interest, years) {
  return interest ? principal * interest / (1 - (1 + interest) ** -years) : principal / years;
}

export function automationCase({ hours, valuePerHour, productivity, invest, running, hoursShare, wagesShare, pricesShare, investmentShare, publicShare }) {
  const gross = hours * valuePerHour * productivity;
  const net = gross - invest - running;
  const shares = { freedTime: hoursShare, wages: wagesShare, prices: pricesShare, reinvestment: investmentShare, publicShare };
  const total = sum(Object.values(shares));
  if (total > 1 + 1e-10) throw new RangeError("Die Verteilungsanteile dürfen zusammen höchstens 100 Prozent betragen.");
  const allocated = Object.fromEntries(Object.entries(shares).map(([key, share]) => [key, Math.max(net, 0) * share]));
  return { gross, net, ...allocated, profit: net - sum(Object.values(allocated)), timeHours: allocated.freedTime / valuePerHour };
}

export const sectors = {
  household: "Private Haushalte", firms: "Nichtfinanzielle Unternehmen", banks: "Finanzunternehmen",
  state: "Gebietskörperschaften", insurance: "Sozialversicherungen", fund: "Wirkungsfonds",
  foreign: "Ausland", energy: "Energie- und Ressourcensystem"
};

export function scenarioParameters(config, id, overrides = {}) {
  const preset = config.scenarios[id];
  if (!preset) throw new RangeError("Unbekanntes Szenario.");
  return Object.fromEntries(Object.entries(config.parameters).map(([key, row]) => {
    const value = overrides[key] ?? preset.values[key] ?? row[3];
    if (!Number.isFinite(value) || value < row[2] || value > row[4]) throw new RangeError(`Parameter außerhalb der Bandbreite: ${row[0]}`);
    return [key, value];
  }));
}

export function economy(records, config, id, overrides = {}) {
  const p = scenarioParameters(config, id, overrides);
  const f = config.fixed;
  const d = Object.fromEntries(Object.values(records).map((row) => [row.id, row.value]));
  const taxes0 = d.taxProduction + d.taxIncome + d.taxCapital;
  const ageFactor = (t) => (1 + p.agePressure / 100) ** t;
  const scale = (value, factor) => value * factor;
  const baseInterest = d.interest / d.debt;
  const apply = (value, percent) => value * percent / 100;
  const policyActive = id !== "referenz";
  let debt = d.debt;
  let deflator = 1;
  let fundStock = 0;
  let automationIndex = 1;
  let pvPolicyCost = 0;
  const rows = [];

  for (let year = config.baseYear; year <= config.endYear; year += 1) {
    const t = year - config.baseYear;
    const transition = policyActive ? Math.min(1, t / f.rolloutYears) : 0;
    const population = d.population * (1 + p.population / 100) ** t;
    const employed = d.employment * population / d.population * (1 + p.participation / 100) ** t;
    const hours = d.hours * employed / d.employment * (1 + apply(t / (config.endYear - config.baseYear), policyActive ? p.hours : 0));
    const baseProductivity = d.gdp / d.hours * (1 + p.productivity / 100) ** t;
    automationIndex *= 1 + apply(transition, p.automation);
    const productivity = baseProductivity * automationIndex;
    const gdp = hours * productivity;
    const activity = gdp / d.gdp;
    const automationGain = hours * (productivity - baseProductivity);
    const wantedInvestment = p.investment * transition;
    const investment = Math.min(wantedInvestment, p.capacity);
    const investmentGap = wantedInvestment - investment;
    if (t) deflator *= 1 + (p.inflation + f.capacityInflationFactor * (investmentGap / p.capacity)) / 100;
    const stateInvestment = investment * f.publicInvestmentShare;
    const businessInvestment = investment - stateInvestment;
    const wageTotal = d.wages * hours / d.hours * (baseProductivity / (d.gdp / d.hours)) + f.wageShareAutomation * automationGain;
    const machineBase = Math.max(0, automationGain * (1 - f.wageShareAutomation) - businessInvestment);
    const machineRevenue = apply(machineBase, p.machineShare);
    const taxBase = p.taxBase * transition * activity * (1 - p.erosion / 100) ** t;
    const market = priceEffect({ net: 100, base: 100, tariff: p.taxRate / 100, pass: p.passThrough / 100,
      vat: f.priceBasisVatRate, volume: taxBase / 100, elasticity: p.elasticity, currency: false });
    const relief = apply(market.taxRevenue, p.relief);
    const stateToFund = apply(market.taxRevenue - relief, p.fundShare);
    const fundReceipts = stateToFund + machineRevenue;
    const elapsed = Math.max(0, t - p.lag);
    const realizedInvestmentRatio = wantedInvestment ? investment / wantedInvestment : 0;
    const cashSavings = p.cashSavings * Math.min(elapsed / f.rolloutYears, transition) * realizedInvestmentRatio;
    const eligible = apply(population, p.payoutCoverage) * 1e6;
    const opening = fundStock / deflator;
    const plannedAdmin = fundReceipts * f.fundAdministrationShare;
    const plannedBonus = fundReceipts * f.bonusShare;
    const program = fundBudget({ opening: opening * 1e9, receipts: fundReceipts * 1e9,
      admin: plannedAdmin * 1e9, bonus: plannedBonus * 1e9, eligible, monthlyTarget: p.program * transition });
    const fundPaid = program.paid / 1e9;
    const universalTarget = financingBridge({eligible:Math.round(population * 1e6), monthlyTarget:f.bookMonthlyTarget,
      bonus:plannedBonus * 1e9, transition:plannedAdmin * 1e9, opening:opening * 1e9, netTax:stateToFund * 1e9, machine:machineRevenue * 1e9});
    const pressure = capacityPressure({transfers:fundPaid + plannedBonus + relief, financingWithdrawal:market.taxRevenue + market.vatDelta + machineRevenue,
      recipientPropensity:p.recipientPropensity / 100, payerPropensity:p.payerPropensity / 100, capacity:p.supplyHeadroom});
    fundStock = program.closing / 1e9 * deflator;

    const taxes = taxes0 * activity;
    const contributions = d.contributions * wageTotal / d.wages;
    const insuranceContributions = d.insuranceContributions * wageTotal / d.wages;
    const socialCash = d.socialCash * activity * ageFactor(t);
    const socialKind = d.socialKind * activity * ageFactor(t);
    const insuranceCash = d.insuranceCash * activity * ageFactor(t);
    const insuranceKind = d.insuranceKind * activity * ageFactor(t);
    const insuranceIn = d.insuranceTransfersIn * activity * ageFactor(t);
    const insuranceOut = d.insuranceTransfersOut * activity;
    const effectiveInterest = baseInterest + (p.interest / 100 - baseInterest) * Math.min(t / 8, 1);
    const interest = t ? debt * effectiveInterest / deflator : d.interest;
    const baselineRevenue = taxes + contributions + (d.revenue - taxes0 - d.contributions) * activity;
    const baselineExpenditure = socialCash + socialKind + interest + (d.expenditure - d.socialCash - d.socialKind - d.interest) * activity;
    const policyCost = relief + stateToFund + stateInvestment - market.taxRevenue - market.vatDelta - cashSavings;
    const revenue = baselineRevenue + market.taxRevenue + market.vatDelta;
    const expenditure = baselineExpenditure + relief + stateToFund + stateInvestment - cashSavings;
    const balance = revenue - expenditure;
    if (t) debt = Math.max(0, debt - balance * deflator);
    pvPolicyCost += policyCost / (1 + p.discount / 100) ** t;

    const insuranceOtherRevenue = (d.insuranceRevenue - d.insuranceContributions - d.insuranceTransfersIn) * activity;
    const insuranceOtherExpenditure = (d.insuranceExpenditure - d.insuranceCash - d.insuranceKind - d.insuranceTransfersOut) * activity;
    const flows = [];
    function transfer(from, to, label, amount) {
      if (amount < 0) { flows.push({ from: to, to: from, label, amount: -amount }); return; }
      if (amount > 0) flows.push({ from, to, label, amount });
    }
    const householdConsumption = d.consumption * activity - investment;
    const exports = d.exports * activity;
    const imports = d.imports * activity;
    const energyImports = d.powerImports * activity * (1 - apply(transition * realizedInvestmentRatio, p.importReduction));
    const energyCost = energyImports * 0.08; // TWh × 80 €/MWh → Mrd. €, stylized price.
    transfer("household", "firms", "Privater Konsum, übrige Güter", Math.max(0, householdConsumption - energyCost));
    transfer("household", "energy", "Modellanteil für Strom-Nettoimporte", energyCost);
    transfer("energy", "foreign", "Modellbewertung Strom-Nettoimporte", energyCost);
    transfer("firms", "household", "Bruttolohn (vereinfachte Zahlung)", wageTotal);
    transfer("foreign", "firms", "Exporte", exports);
    transfer("firms", "foreign", "Importe ohne Modellanteil Strom", imports - energyCost);
    transfer("firms", "insurance", "Nettosozialbeiträge (vereinfachte Gegenseite)", insuranceContributions);
    transfer("firms", "state", "Übrige Sozialbeiträge", contributions - insuranceContributions);
    transfer("household", "state", "Einkommensteuern Haushalte", d.taxHouseholds * activity);
    transfer("firms", "state", "Übrige bestehende Steuern", taxes - d.taxHouseholds * activity);
    transfer("firms", "state", "Übrige Staatseinnahmen (modellierte Gegenseite)", baselineRevenue - taxes - contributions - insuranceOtherRevenue);
    transfer("firms", "insurance", "Übrige Versicherungseinnahmen", insuranceOtherRevenue);
    transfer("state", "insurance", "Laufende Transfers an Sozialversicherung", insuranceIn);
    transfer("insurance", "state", "Laufende Rücktransfers", insuranceOut);
    transfer("state", "household", "Monetäre Sozialleistungen außerhalb Sozialversicherung", socialCash - insuranceCash);
    transfer("insurance", "household", "Monetäre Sozialleistungen", insuranceCash);
    transfer("insurance", "firms", "Sachleistungen nach Kasseneinsparung", insuranceKind - cashSavings);
    transfer("insurance", "firms", "Übrige Ausgaben der Sozialversicherungen", insuranceOtherExpenditure);
    transfer("state", "firms", "Konsolidierte übrige Staatsausgaben einschließlich Sachleistungen", baselineExpenditure - socialCash - interest - insuranceKind - insuranceOtherExpenditure);
    transfer("state", "banks", "Zinsen (modellierter Gläubiger)", interest);
    transfer("household", "firms", "Weitergegebene Produktwirkungssteuer", market.taxRevenue * p.passThrough / 100);
    transfer("firms", "state", "Produktwirkungssteuer", market.taxRevenue);
    transfer("household", "state", "Zusätzliches Umsatzsteueraufkommen im Modellmarkt", market.vatDelta);
    transfer("state", "household", "Separate Verbraucherentlastung", relief);
    transfer("state", "firms", "Zusatzinvestitionen des Staats", stateInvestment);
    transfer("firms", "fund", "Maschinenwertschöpfungsbeitrag", machineRevenue);
    transfer("state", "fund", "Beschlossene Modellzuweisung aus Produktwirkungssteuer", stateToFund);
    transfer("fund", "firms", "Fondsverwaltung", plannedAdmin);
    transfer("fund", "household", "Grunddividende und tätigkeitsbezogene Boni", fundPaid + plannedBonus);

    const sectorBalances = Object.fromEntries(Object.keys(sectors).map((key) => [key, 0]));
    for (const { from, to, amount } of flows) {
      sectorBalances[from] -= amount;
      sectorBalances[to] += amount;
    }
    const grossInvestment = d.investment * activity + investment;
    const finalDemand = householdConsumption + d.govConsumption * activity + grossInvestment + exports - imports;
    const emissions = d.emissions * (1 - p.annualCarbon / 100) ** t * (1 - apply(transition * realizedInvestmentRatio, p.emissionsReduction));
    rows.push({ year, gdp, nominalGdp: gdp * deflator, wages: wageTotal, realWagePerEmployee: wageTotal / employed * 1000,
      population, employed, hours, hoursPerWorker: hours / employed * 1000, productivity,
      deflator, taxes, taxesByType: { productionAndImports: d.taxProduction * activity, vat: d.vat * activity, currentIncomeAndWealth: d.taxIncome * activity, capital: d.taxCapital * activity },
      contributions, socialCash, socialKind, publicInvestment: d.publicInvestment * activity + stateInvestment,
      grossInvestment, householdConsumption, governmentConsumption: d.govConsumption * activity, exports, imports, finalDemand,
      sectorValueAdded: Object.fromEntries(Object.keys(d).filter((key) => key.startsWith("gva")).map((key) => [key, scale(d[key], activity)])),
      revenue, expenditure, balance, nominalBalance: balance * deflator, debt, realDebt: debt / deflator, debtRatio: debt / (gdp * deflator),
      interest, fundReceipts, fundPaid, fundAdmin: plannedAdmin, fundBonuses: plannedBonus, fundStock: fundStock / deflator,
      fundGap: program.gap / 1e9, universalGross: universalTarget.target / 1e9, universalGap: universalTarget.gap / 1e9,
      extraDemand: pressure.incrementalDemand, supplyGap: pressure.gap, monthly: program.monthly, targetMonthly: p.program * transition,
      taxRevenue: market.taxRevenue, vatDelta: market.vatDelta, relief, stateToFund, machineRevenue,
      cashSavings, policyCost, pvPolicyCost, investment, investmentGap, energyImports, emissions, sectorBalances, flows });
  }
  return rows;
}
