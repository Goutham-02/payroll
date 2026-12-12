import Decimal from 'decimal.js';
import { ECR_CONFIG } from './reportFormats.config.js';

/**
 * Pre-flight validator executed before any report generator runs.
 * Refuses generation when blocking compliance or data integrity issues exist.
 */
export function validateReportPreFlight(reportType, { run, lines, employeesById }) {
  const blockingIssues = [];

  if (!run || run.status === 'DRAFT' || !lines || lines.length === 0) {
    blockingIssues.push({
      code: 'RUN_NOT_CALCULATED',
      employeeCode: null,
      employeeName: null,
      message: 'Payroll must be calculated (with at least 1 payroll line) before generating reports',
    });
    return { valid: false, blockingIssues };
  }

  for (const line of lines) {
    if (new Decimal(line.netPay).isNegative()) {
      blockingIssues.push({
        code: 'NEGATIVE_NET_PAY',
        employeeCode: line.employeeCode,
        employeeName: line.employeeName,
        message: `Employee ${line.employeeCode} (${line.employeeName}) has negative net pay (₹${line.netPay})`,
      });
    }
  }

  if (reportType === 'EPFO_ECR_TXT' || reportType === 'EPF_CALC_XLSX') {
    const seenUans = new Map();

    for (const line of lines) {
      const emp = employeesById.get(line.employeeId);
      const isPfMember =
        emp?.pfApplicable ||
        new Decimal(line.epfWage).gt(0) ||
        new Decimal(line.eeEpf).gt(0);
      if (!isPfMember) continue;

      const uan = (emp?.uan ?? '').trim();
      if (!uan) {
        blockingIssues.push({
          code: 'MISSING_UAN',
          employeeCode: line.employeeCode,
          employeeName: line.employeeName,
          message: `Missing 12-digit UAN for PF member ${line.employeeCode} (${line.employeeName})`,
        });
        continue;
      }

      if (!/^\d{12}$/.test(uan)) {
        blockingIssues.push({
          code: 'INVALID_UAN',
          employeeCode: line.employeeCode,
          employeeName: line.employeeName,
          message: `Invalid UAN format for ${line.employeeCode} (must be 12 digits)`,
        });
      }

      if (seenUans.has(uan)) {
        blockingIssues.push({
          code: 'DUPLICATE_UAN',
          employeeCode: line.employeeCode,
          employeeName: line.employeeName,
          message: `Duplicate UAN detected on ${line.employeeCode} and ${seenUans.get(uan)}`,
        });
      } else {
        seenUans.set(uan, line.employeeCode);
      }

      if (reportType === 'EPFO_ECR_TXT') {
        const memberName = (line.employeeName ?? '').trim();
        if (!memberName || !ECR_CONFIG.allowedNameRegex.test(memberName)) {
          blockingIssues.push({
            code: 'INVALID_ECR_NAME',
            employeeCode: line.employeeCode,
            employeeName: line.employeeName,
            message: `Member name "${memberName}" contains characters outside ECR allowed character set`,
          });
        }
      }
    }
  }

  if (reportType === 'ESIC_XLS' || reportType === 'ESI_CALC_XLSX') {
    const seenIps = new Map();

    for (const line of lines) {
      const emp = employeesById.get(line.employeeId);
      const esiTrail = line.formulaTrailJson?.esi;
      const isEsiMember =
        esiTrail?.covered === true ||
        new Decimal(line.esiWage).gt(0) ||
        new Decimal(line.eeEsi).gt(0);
      if (!isEsiMember) continue;

      const ip = (emp?.esiIpNumber ?? '').trim();
      if (!ip) {
        blockingIssues.push({
          code: 'MISSING_ESIC_IP',
          employeeCode: line.employeeCode,
          employeeName: line.employeeName,
          message: `Missing ESIC IP Number for ESI-covered employee ${line.employeeCode} (${line.employeeName})`,
        });
      } else if (seenIps.has(ip)) {
        blockingIssues.push({
          code: 'DUPLICATE_ESIC_IP',
          employeeCode: line.employeeCode,
          employeeName: line.employeeName,
          message: `Duplicate ESIC IP Number ${ip} on ${line.employeeCode} and ${seenIps.get(ip)}`,
        });
      } else {
        seenIps.set(ip, line.employeeCode);
      }

      const zeroWages = new Decimal(line.esiWage).lte(0) || new Decimal(line.payableDays).lte(0);
      if (zeroWages) {
        const reason = String(line.esiZeroWageReasonCode ?? '').trim();
        if (!/^\d+$/.test(reason)) {
          blockingIssues.push({
            code: 'MISSING_ESI_ZERO_WAGE_REASON',
            employeeCode: line.employeeCode,
            employeeName: line.employeeName,
            message: `Zero ESI wages/days on ${line.employeeCode} requires a numeric ESIC reason code`,
          });
        }
      }
    }
  }

  return {
    valid: blockingIssues.length === 0,
    blockingIssues,
  };
}
