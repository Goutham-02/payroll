import Decimal from 'decimal.js';

/**
 * Pure payroll verification engine (zero DB, zero I/O, Decimal.js only).
 * Inspects calculated payroll lines against employee records, statutory config,
 * company policy thresholds, and previous month lines.
 */
export function evaluateRunVerification({
  run,
  lines = [],
  employeesById = new Map(),
  previousLines = [],
  grossVarianceThresholdPct = '25.00',
  epsAgeLimit = 58,
}) {
  if (!run || lines.length === 0) {
    return [];
  }

  const issues = [];
  const monthStartIso = `${run.year}-${String(run.month).padStart(2, '0')}-01`;
  const monthEndIso = `${run.year}-${String(run.month).padStart(2, '0')}-${String(run.daysInMonth).padStart(2, '0')}`;
  const thresholdPct = new Decimal(grossVarianceThresholdPct ?? '25.00');

  const prevByEmpId = new Map(previousLines.map((l) => [l.employeeId, l]));

  // Detect duplicate UAN / ESIC IP numbers across employees in the run
  const uanMap = new Map();
  const ipMap = new Map();

  for (const line of lines) {
    const emp = employeesById.get(line.employeeId) ?? {};
    const uan = (emp.uan ?? '').trim();
    const ip = (emp.esiIpNumber ?? '').trim();

    if (uan) {
      const list = uanMap.get(uan) ?? [];
      list.push(line);
      uanMap.set(uan, list);
    }
    if (ip) {
      const list = ipMap.get(ip) ?? [];
      list.push(line);
      ipMap.set(ip, list);
    }
  }

  for (const [uan, group] of uanMap.entries()) {
    if (group.length > 1) {
      const codes = group.map((g) => g.employeeCode).join(', ');
      for (const line of group) {
        issues.push({
          employeeId: line.employeeId,
          issueCode: 'DUPLICATE_UAN',
          severity: 'BLOCKING',
          message: `Duplicate UAN ${uan} shared across employees (${codes})`,
          detailsJson: { employeeCode: line.employeeCode, sharedWith: codes },
        });
      }
    }
  }

  for (const [ip, group] of ipMap.entries()) {
    if (group.length > 1) {
      const codes = group.map((g) => g.employeeCode).join(', ');
      for (const line of group) {
        issues.push({
          employeeId: line.employeeId,
          issueCode: 'DUPLICATE_IP_NUMBER',
          severity: 'BLOCKING',
          message: `Duplicate ESIC IP Number ${ip} shared across employees (${codes})`,
          detailsJson: { employeeCode: line.employeeCode, sharedWith: codes },
        });
      }
    }
  }

  for (const line of lines) {
    const emp = employeesById.get(line.employeeId) ?? {};
    const trail = line.formulaTrailJson ?? {};

    const payableDays = new Decimal(line.payableDays ?? 0);
    const earnedGross = new Decimal(line.earnedGross ?? 0);
    const netPay = new Decimal(line.netPay ?? 0);
    const erEps = new Decimal(line.erEps ?? 0);

    const pfApplicable = Boolean(
      trail.epf?.applicable ??
        (emp.pfApplicable || new Decimal(line.epfWage).gt(0) || new Decimal(line.eeEpf).gt(0)),
    );
    const esiEligible = Boolean(
      trail.esi?.covered ??
        (emp.esiApplicable || new Decimal(line.esiWage).gt(0) || new Decimal(line.eeEsi).gt(0)),
    );

    // 1. Missing / Invalid UAN
    const uan = (emp.uan ?? '').trim();
    if (pfApplicable && !uan) {
      issues.push({
        employeeId: line.employeeId,
        issueCode: 'MISSING_UAN',
        severity: 'WARNING',
        message: `PF-applicable employee ${line.employeeCode} (${line.employeeName}) is missing a 12-digit UAN`,
        detailsJson: { employeeCode: line.employeeCode },
      });
    } else if (uan && !/^\d{12}$/.test(uan)) {
      issues.push({
        employeeId: line.employeeId,
        issueCode: 'INVALID_UAN_FORMAT',
        severity: 'BLOCKING',
        message: `Employee ${line.employeeCode} (${line.employeeName}) has an invalid UAN format (must be 12 digits)`,
        detailsJson: { employeeCode: line.employeeCode },
      });
    }

    // 2. ESI eligible but no IP number
    const ip = (emp.esiIpNumber ?? '').trim();
    if (esiEligible && !ip) {
      issues.push({
        employeeId: line.employeeId,
        issueCode: 'ESI_ELIGIBLE_NO_IP',
        severity: 'WARNING',
        message: `ESI-covered employee ${line.employeeCode} (${line.employeeName}) has no ESIC IP number`,
        detailsJson: { employeeCode: line.employeeCode },
      });
    }

    // 3. Zero attendance
    if (payableDays.lte(0)) {
      issues.push({
        employeeId: line.employeeId,
        issueCode: 'ZERO_ATTENDANCE',
        severity: 'WARNING',
        message: `${line.employeeCode} (${line.employeeName}) has 0 payable days in this run`,
        detailsJson: { payableDays: payableDays.toFixed(2) },
      });
    }

    // 4. Negative net pay
    if (netPay.isNegative()) {
      issues.push({
        employeeId: line.employeeId,
        issueCode: 'NEGATIVE_NET_PAY',
        severity: 'BLOCKING',
        message: `${line.employeeCode} (${line.employeeName}) has negative net pay (₹${netPay.toFixed(2)})`,
        detailsJson: { netPay: netPay.toFixed(2) },
      });
    }

    // 5. EPS-age check (no EPS contribution after 58)
    const ageAtMonthEnd = trail.epf?.ageAtMonthEnd;
    if (pfApplicable && ageAtMonthEnd !== undefined && Number(ageAtMonthEnd) >= Number(epsAgeLimit)) {
      if (erEps.gt(0)) {
        issues.push({
          employeeId: line.employeeId,
          issueCode: 'EPS_AGE_CHECK',
          severity: 'BLOCKING',
          message: `${line.employeeCode} (${line.employeeName}) is aged ${ageAtMonthEnd} (>= ${epsAgeLimit}) but has non-zero EPS (₹${erEps.toFixed(2)})`,
          detailsJson: { ageAtMonthEnd, epsAgeLimit, erEps: erEps.toFixed(2) },
        });
      } else {
        issues.push({
          employeeId: line.employeeId,
          issueCode: 'EPS_AGE_CHECK',
          severity: 'WARNING',
          message: `${line.employeeCode} (${line.employeeName}) is aged ${ageAtMonthEnd} (>= ${epsAgeLimit}); EPS is ₹0.00 and full ER share routed to EPF`,
          detailsJson: { ageAtMonthEnd, epsAgeLimit },
        });
      }
    }

    // 6. Exited before month start but paid
    if (emp.status === 'EXITED' && emp.doe && emp.doe < monthStartIso && earnedGross.gt(0)) {
      issues.push({
        employeeId: line.employeeId,
        issueCode: 'EXITED_BUT_PAID',
        severity: 'BLOCKING',
        message: `${line.employeeCode} (${line.employeeName}) exited on ${emp.doe} prior to month start but was paid ₹${earnedGross.toFixed(2)}`,
        detailsJson: { doe: emp.doe, earnedGross: earnedGross.toFixed(2) },
      });
    }

    // 7. Joined after month end
    if (emp.doj && emp.doj > monthEndIso && earnedGross.gt(0)) {
      issues.push({
        employeeId: line.employeeId,
        issueCode: 'JOINED_AFTER_MONTH_END',
        severity: 'BLOCKING',
        message: `${line.employeeCode} (${line.employeeName}) has DOJ ${emp.doj} after ${monthEndIso} yet is included in payroll`,
        detailsJson: { doj: emp.doj, earnedGross: earnedGross.toFixed(2) },
      });
    }

    // 8. Gross variance vs previous month above configurable threshold %
    const prevLine = prevByEmpId.get(line.employeeId);
    if (prevLine) {
      const prevGross = new Decimal(prevLine.earnedGross ?? 0);
      if (prevGross.gt(0)) {
        const diffPct = earnedGross
          .minus(prevGross)
          .abs()
          .div(prevGross)
          .mul(100)
          .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
        if (diffPct.gt(thresholdPct)) {
          issues.push({
            employeeId: line.employeeId,
            issueCode: 'GROSS_VARIANCE_HIGH',
            severity: 'WARNING',
            message: `${line.employeeCode} (${line.employeeName}) earned gross varied by ${diffPct.toFixed(2)}% (₹${prevGross.toFixed(2)} -> ₹${earnedGross.toFixed(2)}), exceeding ${thresholdPct.toFixed(2)}% threshold`,
            detailsJson: {
              previousGross: prevGross.toFixed(2),
              currentGross: earnedGross.toFixed(2),
              variancePct: diffPct.toFixed(2),
              thresholdPct: thresholdPct.toFixed(2),
            },
          });
        }
      }
    }
  }

  return issues;
}
