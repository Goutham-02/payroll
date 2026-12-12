import Decimal from 'decimal.js';

/**
 * ESIC Contribution Periods:
 * - April to September: APR_SEP (periodYear = calendar year)
 * - October to March: OCT_MAR (periodYear = October's calendar year)
 */
export function getEsiContributionPeriod(month, year) {
  if (month >= 4 && month <= 9) {
    return {
      periodType: 'APR_SEP',
      periodYear: year,
      periodStart: `${year}-04-01`,
      periodEnd: `${year}-09-30`,
    };
  }
  const startYear = month >= 10 ? year : year - 1;
  const endYear = startYear + 1;
  return {
    periodType: 'OCT_MAR',
    periodYear: startYear,
    periodStart: `${startYear}-10-01`,
    periodEnd: `${endYear}-03-31`,
  };
}

/**
 * Determines whether an employee is covered under ESIC for the month, respecting
 * the half-yearly contribution period lock-in rule.
 */
export function evaluateEsiEligibility({
  employee,
  fullMonthEsiWage,
  currentEsiWage,
  esiWageCeiling,
  esiPeriodRecord,
  month,
}) {
  if (!employee.esiApplicable) {
    return {
      covered: false,
      crossedCeilingThisMonth: false,
      reason: 'ESI not applicable for employee',
      periodUpdate: null,
    };
  }

  const ceiling = new Decimal(esiWageCeiling);
  const fullWage = new Decimal(fullMonthEsiWage);
  const earnedWage = new Decimal(currentEsiWage);

  if (esiPeriodRecord && esiPeriodRecord.isEligibleAtStart) {
    const crossed = earnedWage.gt(ceiling) || fullWage.gt(ceiling);
    return {
      covered: true,
      crossedCeilingThisMonth: crossed,
      reason: crossed
        ? 'Eligible at start of contribution period; remains covered despite crossing ceiling'
        : 'Covered within active contribution period',
      periodUpdate:
        crossed && !esiPeriodRecord.crossedCeilingInMonth
          ? { crossedCeilingInMonth: month }
          : null,
    };
  }

  const eligibleNow = fullWage.gt(0) && fullWage.lte(ceiling);
  if (!esiPeriodRecord) {
    return {
      covered: eligibleNow,
      crossedCeilingThisMonth: false,
      reason: eligibleNow
        ? 'Eligible at contribution period entry (wage <= ceiling)'
        : 'Full-month ESI wage exceeds statutory ceiling',
      periodUpdate: {
        isEligibleAtStart: eligibleNow,
        initialEsiWage: fullWage.toFixed(2),
        crossedCeilingInMonth: null,
      },
    };
  }

  // Existing period record had isEligibleAtStart = false
  return {
    covered: false,
    crossedCeilingThisMonth: false,
    reason: 'Ineligible at start of contribution period',
    periodUpdate: null,
  };
}
