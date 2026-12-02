import { annualPayout, monthlyFromBudget } from "../woek-income-revision.js";

// Inputs are in one real price basis. Only secured incremental funds may
// cover incremental obligations. Unmodelled positions remain open.
export function financingBridge({ eligible, monthlyTarget, bonus = 0, additionalBenefits = 0, transition = 0,
  opening = 0, replaceable = 0, netTax = 0, machine = 0, distributions = 0, cashSavings = 0, children = 0, childMonthly = 0 }) {
  const target = annualPayout({adults:eligible,children,adultMonthly:monthlyTarget,childMonthly});
  const extraCosts = bonus + additionalBenefits + transition;
  const secured = opening + replaceable + netTax + machine + distributions + cashSavings;
  const capacity = Math.max(0, secured - extraCosts);
  const paid = Math.min(capacity, target);
  return { target, extraCosts, secured, paid, ceiling: monthlyFromBudget({annualNet:capacity,adults:eligible,children,childRatio:monthlyTarget ? childMonthly/monthlyTarget : 0}) ?? 0,
    gap: Math.max(0, target + extraCosts - secured), otherGap: Math.max(0, extraCosts - secured) };
}

export function purchasingPower(nominal, percentage) {
  const index = 1 + percentage / 100;
  return { index, real: nominal / index, equivalent: nominal * index };
}

// Stylized real-demand comparison. Both sides are euro-equivalent on the
// same price basis. The excess is a diagnostic input, not an inflation forecast.
export function capacityPressure({ transfers, financingWithdrawal, recipientPropensity, payerPropensity, capacity }) {
  const incrementalDemand = transfers * recipientPropensity - financingWithdrawal * payerPropensity;
  return { incrementalDemand, gap: Math.max(0, incrementalDemand - capacity), unused: Math.max(0, capacity - incrementalDemand) };
}

export function housingCredit({ principal, interestBefore, interestAfter, householdShare, monthlyBefore, householdIncome }) {
  const annualSaving = principal * (interestBefore - interestAfter);
  if (annualSaving < 0) throw new RangeError("Der Modellfall setzt eine günstigere Finanzierung voraus.");
  const household = annualSaving * householdShare;
  const monthlyAfter = monthlyBefore - household / 12;
  if (monthlyAfter < 0) throw new RangeError("Weitergabe ist höher als die Wohnkosten.");
  return { annualSaving, household, monthlyAfter, provider: annualSaving - household, burdenBefore: monthlyBefore / householdIncome,
    burdenAfter: monthlyAfter / householdIncome, remainingBefore: householdIncome - monthlyBefore, remainingAfter: householdIncome - monthlyAfter };
}
