import Decimal from 'decimal.js';
import { computeProfessionalTaxFromSlabs } from '../services/StatutoryService.js';
import { evaluateEsiEligibility, getEsiContributionPeriod } from './esiPeriod.js';
import { applyStatutoryRounding, roundMoney2 } from './rounding.js';

function getConfigValue(statutoryConfig, key) {
  const entry = statutoryConfig?.[key];
  if (!entry || entry.value === undefined || entry.value === null) {
    throw new Error(`Missing required statutory configuration key: ${key}`);
  }
  return entry.value;
}

export function calculateAgeAtDate(dobIso, asOfIso) {
  const [dy, dm, dd] = dobIso.split('-').map(Number);
  const [ay, am, ad] = asOfIso.split('-').map(Number);
  let age = ay - dy;
  if (am < dm || (am === dm && ad < dd)) {
    age -= 1;
  }
  return age;
}

export function getLopBasisDays(lopBasis, daysInMonth) {
  switch (lopBasis) {
    case 'FIXED_26':
      return new Decimal(26);
    case 'FIXED_30':
      return new Decimal(30);
    case 'FIXED_31':
      return new Decimal(31);
    case 'CALENDAR_DAYS':
    default:
      return new Decimal(daysInMonth);
  }
}

export function computeAutomaticLopDays(payableDays, basisDays, daysInMonth) {
  const payable = new Decimal(payableDays);
  return payable.eq(daysInMonth)
    ? new Decimal(0)
    : Decimal.max(0, new Decimal(basisDays).minus(payable));
}

/**
 * Compute Non-Contributory Period (NCP) days.
 * If the employee has 0 (or <= 0) payable days (absent for the entire period),
 * NCP days equals the calendar days in that month; otherwise it is clamped to >= 0.
 */
export function computeNcpDays(payableDays, basisDays, daysInMonth) {
  const payable = new Decimal(payableDays ?? 0);
  const monthDays = new Decimal(daysInMonth);
  if (payable.lte(0)) {
    return monthDays;
  }
  return computeAutomaticLopDays(payable, basisDays ?? daysInMonth, monthDays);
}

/**
 * Pure payroll calculation engine (zero DB, zero I/O, Decimal.js only).
 * Every statutory rate, ceiling, cap, age cutoff, and rounding mode is read from `statutoryConfig` and `ptSlabs`.
 */
export function calculateEmployeePayroll({
  employee,
  salary,
  attendance,
  adjustments = [],
  statutoryConfig,
  companyPolicy,
  ptSlabs = [],
  esiPeriodRecord = null,
  period,
}) {
  const { month, year, daysInMonth } = period;
  const monthEndIso = `${year}-${String(month).padStart(2, '0')}-${String(daysInMonth).padStart(2, '0')}`;

  const basisDays = getLopBasisDays(companyPolicy?.lopBasis ?? 'CALENDAR_DAYS', daysInMonth);
  const payableDays = new Decimal(attendance?.payableDays ?? daysInMonth);
  const lopDays = new Decimal(attendance?.lopDays ?? 0);
  const ncpDays = new Decimal(
    attendance?.ncpDays ?? computeNcpDays(payableDays, basisDays, daysInMonth),
  );
  const otHours = new Decimal(attendance?.otHours ?? 0);

  const earnedWageRounding =
    companyPolicy?.earnedWageRounding ??
    companyPolicy?.roundingDefaults?.earnings ??
    statutoryConfig?.EARNED_WAGE_ROUNDING?.value ??
    'ROUND_HALF_UP';

  const earnings = {};
  const earningsRates = {};
  const deductions = {};

  let fullMonthGross = new Decimal(0);
  let fullMonthEpfWage = new Decimal(0);
  let fullMonthEsiWage = new Decimal(0);

  let earnedGross = new Decimal(0);
  let epfWage = new Decimal(0);
  let esiWage = new Decimal(0);
  let ptWage = new Decimal(0);
  let fullMonthDeductions = new Decimal(0);

  const isFullMonth = payableDays.eq(daysInMonth);
  const ratio = payableDays.lte(0)
    ? new Decimal(0)
    : isFullMonth
      ? new Decimal(1)
      : Decimal.min(new Decimal(1), payableDays.div(basisDays));

  for (const comp of salary?.components ?? []) {
    const baseAmt = new Decimal(comp.amount);
    if (comp.type === 'EARNING') {
      earningsRates[comp.code] = baseAmt.toFixed(2);
      fullMonthGross = fullMonthGross.plus(baseAmt);
      if (comp.countsForEpfWage) fullMonthEpfWage = fullMonthEpfWage.plus(baseAmt);
      if (comp.countsForEsiWage) fullMonthEsiWage = fullMonthEsiWage.plus(baseAmt);

      let earnedAmt;
      if (payableDays.lte(0)) {
        earnedAmt = new Decimal(0);
      } else if (comp.isProRata === false) {
        earnedAmt =
          earnedWageRounding === 'NONE'
            ? roundMoney2(baseAmt)
            : applyStatutoryRounding(baseAmt, earnedWageRounding);
      } else {
        const rawEarned = baseAmt.mul(ratio);
        earnedAmt =
          earnedWageRounding === 'NONE'
            ? roundMoney2(rawEarned)
            : applyStatutoryRounding(rawEarned, earnedWageRounding);
      }

      earnings[comp.code] = earnedAmt.toFixed(2);
      earnedGross = earnedGross.plus(earnedAmt);
      if (comp.countsForEpfWage) epfWage = epfWage.plus(earnedAmt);
      if (comp.countsForEsiWage) esiWage = esiWage.plus(earnedAmt);
      if (comp.countsForPtWage !== false) ptWage = ptWage.plus(earnedAmt);
    } else if (comp.type === 'DEDUCTION') {
      const dedAmt = payableDays.lte(0) ? new Decimal(0) : roundMoney2(baseAmt);
      deductions[comp.code] = dedAmt.toFixed(2);
      fullMonthDeductions = fullMonthDeductions.plus(dedAmt);
    }
  }

  // Overtime pay from attendance.otHours * hourly rate * otMultiplier
  let otPay = new Decimal(0);
  if (otHours.gt(0) && fullMonthGross.gt(0)) {
    const otMultiplier = new Decimal(companyPolicy?.otMultiplier ?? '2.00');
    const hourlyRate = fullMonthGross.div(basisDays).div(8);
    otPay = roundMoney2(hourlyRate.mul(otMultiplier).mul(otHours));
    if (otPay.gt(0)) {
      earnings.OVERTIME = otPay.toFixed(2);
      earnedGross = earnedGross.plus(otPay);
      esiWage = esiWage.plus(otPay);
      ptWage = ptWage.plus(otPay);
    }
  }

  // Monthly adjustments
  let refundOfAdvances = new Decimal(0);
  let earningAdjTotal = new Decimal(0);
  let deductionAdjTotal = new Decimal(0);

  for (const adj of adjustments) {
    const amt = roundMoney2(adj.amount);
    if (['BONUS', 'INCENTIVE', 'OT', 'ARREAR', 'OTHER_EARNING'].includes(adj.type)) {
      const key = `ADJ_${adj.type}`;
      const prev = new Decimal(earnings[key] ?? '0.00');
      earnings[key] = prev.plus(amt).toFixed(2);
      earnedGross = earnedGross.plus(amt);
      earningAdjTotal = earningAdjTotal.plus(amt);

      if (adj.countsForEpf) epfWage = epfWage.plus(amt);
      if (adj.countsForEsi) esiWage = esiWage.plus(amt);
      if (adj.countsForPt) ptWage = ptWage.plus(amt);
    } else {
      const key = `ADJ_${adj.type}`;
      const prev = new Decimal(deductions[key] ?? '0.00');
      deductions[key] = prev.plus(amt).toFixed(2);
      deductionAdjTotal = deductionAdjTotal.plus(amt);
      if (adj.type === 'ADVANCE' || adj.type === 'LOAN_RECOVERY') {
        refundOfAdvances = refundOfAdvances.plus(amt);
      }
    }
  }

  // EPF / EPS / EDLI / Admin Charges (driven entirely by statutoryConfig)
  const epfEeRate = new Decimal(getConfigValue(statutoryConfig, 'EPF_EE_RATE'));
  const epfEpsRate = new Decimal(getConfigValue(statutoryConfig, 'EPF_EPS_RATE'));
  const epfCeiling = new Decimal(getConfigValue(statutoryConfig, 'EPF_WAGE_CEILING'));
  const epfEpsMaxCap = new Decimal(getConfigValue(statutoryConfig, 'EPF_EPS_MAX_CAP'));
  const epfEdliRate = new Decimal(getConfigValue(statutoryConfig, 'EPF_EDLI_RATE'));
  const epfAdminRate = new Decimal(getConfigValue(statutoryConfig, 'EPF_ADMIN_RATE'));
  const epsAgeLimit = Number(getConfigValue(statutoryConfig, 'EPS_AGE_LIMIT'));
  const epfRounding = getConfigValue(statutoryConfig, 'EPF_ROUNDING');
  const allowHigherPf =
    String(getConfigValue(statutoryConfig, 'EPF_ALLOW_VOLUNTARY_HIGHER_WAGE')) === 'true';

  const ageAtMonthEnd = calculateAgeAtDate(employee.dob, monthEndIso);

  let epsWage = new Decimal(0);
  let edliWage = new Decimal(0);
  let eeEpf = new Decimal(0);
  let erEps = new Decimal(0);
  let erEpfDiff = new Decimal(0);
  let edli = new Decimal(0);
  let adminCharges = new Decimal(0);
  let epfBaseWage = new Decimal(0);

  if (employee.pfApplicable && epfWage.gt(0)) {
    const useActual = Boolean(employee.pfOnActualWages) && allowHigherPf;
    epfBaseWage = useActual ? epfWage : Decimal.min(epfWage, epfCeiling);
    eeEpf = applyStatutoryRounding(epfBaseWage.mul(epfEeRate), epfRounding);

    if (ageAtMonthEnd >= epsAgeLimit) {
      // Members aged >= 58: no EPS contribution; full ER share goes to EPF
      epsWage = new Decimal(0);
      erEps = new Decimal(0);
      erEpfDiff = eeEpf;
    } else {
      epsWage = Decimal.min(epfWage, epfCeiling);
      const rawEps = applyStatutoryRounding(epsWage.mul(epfEpsRate), epfRounding);
      erEps = Decimal.min(rawEps, epfEpsMaxCap);
      erEpfDiff = Decimal.max(new Decimal(0), eeEpf.minus(erEps));
    }

    edliWage = Decimal.min(epfWage, epfCeiling);
    edli = applyStatutoryRounding(edliWage.mul(epfEdliRate), epfRounding);
    adminCharges = applyStatutoryRounding(epfBaseWage.mul(epfAdminRate), epfRounding);
  }

  // ESI (driven by statutoryConfig + contribution period tracking)
  const esiEeRate = new Decimal(getConfigValue(statutoryConfig, 'ESI_EE_RATE'));
  const esiErRate = new Decimal(getConfigValue(statutoryConfig, 'ESI_ER_RATE'));
  const esiCeiling = new Decimal(getConfigValue(statutoryConfig, 'ESI_WAGE_CEILING'));
  const esiRounding = getConfigValue(statutoryConfig, 'ESI_ROUNDING');

  const periodInfo = getEsiContributionPeriod(month, year);
  const esiCheck = evaluateEsiEligibility({
    employee,
    fullMonthEsiWage: fullMonthEsiWage.plus(earningAdjTotal),
    currentEsiWage: esiWage,
    esiWageCeiling: esiCeiling,
    esiPeriodRecord,
    month,
  });

  let eeEsi = new Decimal(0);
  let erEsi = new Decimal(0);
  if (esiCheck.covered && esiWage.gt(0)) {
    eeEsi = applyStatutoryRounding(esiWage.mul(esiEeRate), esiRounding);
    erEsi = applyStatutoryRounding(esiWage.mul(esiErRate), esiRounding);
  }

  // Professional Tax
  const ptRounding = getConfigValue(statutoryConfig, 'PT_ROUNDING');
  let pt = new Decimal(0);
  if (employee.ptApplicable && ptWage.gt(0)) {
    const rawPt = computeProfessionalTaxFromSlabs(ptSlabs, {
      ptWage: ptWage.toFixed(2),
      gender: employee.gender,
      month,
    });
    pt = applyStatutoryRounding(rawPt, ptRounding);
  }

  // Totals & Net Pay
  const netPayRounding = getConfigValue(statutoryConfig, 'NET_PAY_ROUNDING');
  const totalDeductions = eeEpf
    .plus(eeEsi)
    .plus(pt)
    .plus(fullMonthDeductions)
    .plus(deductionAdjTotal);

  const rawNetPay = earnedGross.minus(totalDeductions);
  const netPay = applyStatutoryRounding(rawNetPay, netPayRounding);

  const esiZeroWageReasonCode =
    esiCheck.covered && esiWage.lte(0)
      ? attendance?.esiZeroWageReasonCode || (lopDays.gt(0) ? '1' : '0')
      : null;

  const formulaTrailJson = {
    period: { month, year, daysInMonth, basisDays: basisDays.toFixed(2) },
    earningsRates,
    earnedWageRounding,
    attendance: {
      payableDays: payableDays.toFixed(2),
      lopDays: lopDays.toFixed(2),
      lopIsExplicit: attendance?.lopIsExplicit ?? attendance?.source === 'IMPORT',
      ncpDays: ncpDays.toFixed(2),
      otHours: otHours.toFixed(2),
      prorationRatio: ratio.toFixed(6),
    },
    epf: {
      applicable: Boolean(employee.pfApplicable),
      pfOnActualWages: Boolean(employee.pfOnActualWages),
      ageAtMonthEnd,
      epsAgeLimit,
      epfWage: epfWage.toFixed(2),
      epfBaseWage: epfBaseWage.toFixed(2),
      epsWage: epsWage.toFixed(2),
      edliWage: edliWage.toFixed(2),
      eeRate: epfEeRate.toString(),
      epsRate: epfEpsRate.toString(),
      edliRate: epfEdliRate.toString(),
      adminRate: epfAdminRate.toString(),
      adminMinAmount: String(statutoryConfig?.EPF_ADMIN_MIN_AMOUNT?.value ?? '500.00'),
      ceiling: epfCeiling.toFixed(2),
      rounding: epfRounding,
      eeEpf: eeEpf.toFixed(2),
      erEps: erEps.toFixed(2),
      erEpfDiff: erEpfDiff.toFixed(2),
      edli: edli.toFixed(2),
      adminCharges: adminCharges.toFixed(2),
    },
    esi: {
      applicable: Boolean(employee.esiApplicable),
      covered: esiCheck.covered,
      reason: esiCheck.reason,
      periodType: periodInfo.periodType,
      periodYear: periodInfo.periodYear,
      crossedCeilingThisMonth: esiCheck.crossedCeilingThisMonth,
      esiWage: esiWage.toFixed(2),
      ceiling: esiCeiling.toFixed(2),
      eeRate: esiEeRate.toString(),
      erRate: esiErRate.toString(),
      rounding: esiRounding,
      eeEsi: eeEsi.toFixed(2),
      erEsi: erEsi.toFixed(2),
    },
    pt: {
      applicable: Boolean(employee.ptApplicable),
      ptWage: ptWage.toFixed(2),
      rounding: ptRounding,
      pt: pt.toFixed(2),
    },
  };

  return {
    line: {
      employeeId: employee.id,
      employeeCode: employee.employeeCode,
      employeeName: employee.name,
      branchId: employee.branchId,
      payableDays: payableDays.toFixed(2),
      lopDays: lopDays.toFixed(2),
      ncpDays: ncpDays.toFixed(2),
      earningsJson: earnings,
      deductionsJson: deductions,
      grossWages: fullMonthGross.toFixed(2),
      earnedGross: earnedGross.toFixed(2),
      epfWage: epfWage.toFixed(2),
      epsWage: epsWage.toFixed(2),
      edliWage: edliWage.toFixed(2),
      eeEpf: eeEpf.toFixed(2),
      erEps: erEps.toFixed(2),
      erEpfDiff: erEpfDiff.toFixed(2),
      edli: edli.toFixed(2),
      adminCharges: adminCharges.toFixed(2),
      esiWage: esiWage.toFixed(2),
      eeEsi: eeEsi.toFixed(2),
      erEsi: erEsi.toFixed(2),
      pt: pt.toFixed(2),
      totalDeductions: totalDeductions.toFixed(2),
      netPay: netPay.toFixed(2),
      refundOfAdvances: refundOfAdvances.toFixed(2),
      esiZeroWageReasonCode,
      formulaTrailJson,
    },
    esiPeriodInfo: periodInfo,
    esiPeriodUpdate: esiCheck.periodUpdate,
  };
}
