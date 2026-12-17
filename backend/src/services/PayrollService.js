import { ERROR_CODES } from '@payroll/shared';
import Decimal from 'decimal.js';
import { getEsiContributionPeriod } from '../engine/esiPeriod.js';
import {
  calculateEmployeePayroll,
  computeAutomaticLopDays,
  computeNcpDays,
  getLopBasisDays,
} from '../engine/payrollEngine.js';
import { applyStatutoryRounding as applyDecimalStatutoryRounding } from '../engine/rounding.js';
import { AppError, ForbiddenError, NotFoundError, ValidationError } from '../models/errors.js';
import { AdjustmentRepository } from '../repositories/AdjustmentRepository.js';
import { AttendanceRepository } from '../repositories/AttendanceRepository.js';
import { CompanyRepository } from '../repositories/CompanyRepository.js';
import { EmployeeRepository } from '../repositories/EmployeeRepository.js';
import { PayrollRepository } from '../repositories/PayrollRepository.js';
import { ReportRepository } from '../repositories/ReportRepository.js';
import { getDaysInMonth, resolveAttendanceDays } from './AttendanceService.js';
import { AuditService } from './AuditService.js';
import { StatutoryService } from './StatutoryService.js';

export class PayrollService {
  constructor(
    payrollRepo = new PayrollRepository(),
    attendanceRepo = new AttendanceRepository(),
    adjustmentRepo = new AdjustmentRepository(),
    employeeRepo = new EmployeeRepository(),
    companyRepo = new CompanyRepository(),
    statutoryService = new StatutoryService(),
    auditService = new AuditService(),
    reportRepo = new ReportRepository(),
  ) {
    this.payrollRepo = payrollRepo;
    this.attendanceRepo = attendanceRepo;
    this.adjustmentRepo = adjustmentRepo;
    this.employeeRepo = employeeRepo;
    this.companyRepo = companyRepo;
    this.statutoryService = statutoryService;
    this.auditService = auditService;
    this.reportRepo = reportRepo;
  }

  async listHistory(auth, companyId) {
    const [runs, reports] = await Promise.all([
      this.payrollRepo.listRunsForCompany(auth, companyId),
      this.reportRepo.listReportsForCompany(auth, companyId),
    ]);

    const reportsByRun = new Map();
    for (const r of reports) {
      const list = reportsByRun.get(r.payrollRunId) ?? [];
      list.push(r);
      reportsByRun.set(r.payrollRunId, list);
    }

    return runs.map((run) => ({
      ...run,
      reports: reportsByRun.get(run.id) ?? [],
    }));
  }

  async getRunDetails(auth, companyId, month, year) {
    const run = await this.payrollRepo.findRun(auth, companyId, month, year);
    if (!run) {
      return {
        run: null,
        lines: [],
        month,
        year,
        daysInMonth: getDaysInMonth(month, year),
      };
    }
    const lines = await this.payrollRepo.listLinesForRun(auth, companyId, run.id);
    return { run, lines, month, year, daysInMonth: run.daysInMonth };
  }

  async getLineDetails(auth, companyId, lineId) {
    const line = await this.payrollRepo.findLineById(auth, companyId, lineId);
    if (!line) {
      throw new NotFoundError('PayrollLine');
    }
    return line;
  }

  async calculateRun(auth, companyId, month, year) {
    const daysInMonth = getDaysInMonth(month, year);
    const monthStartIso = `${year}-${String(month).padStart(2, '0')}-01`;
    const monthEndIso = `${year}-${String(month).padStart(2, '0')}-${String(daysInMonth).padStart(2, '0')}`;

    const [company, run] = await Promise.all([
      this.companyRepo.findByIdScoped(auth, companyId),
      this.attendanceRepo.ensureDraftRun(auth, companyId, month, year, daysInMonth),
    ]);
    if (!company) throw new NotFoundError('Company');
    if (run.status === 'LOCKED') {
      throw new AppError(
        409,
        ERROR_CODES.RUN_LOCKED,
        'Payroll run is LOCKED and immutable; unlock as ADMIN before recalculating',
      );
    }

    const isRecalculate = run.status !== 'DRAFT';
    const periodInfo = getEsiContributionPeriod(month, year);

    const [
      branches,
      employees,
      salariesMap,
      attendanceRows,
      adjustments,
      statutoryConfig,
      esiRecords,
    ] = await Promise.all([
      this.companyRepo.listBranches(auth, companyId),
      this.employeeRepo.listScoped(auth, companyId),
      this.payrollRepo.listActiveSalariesAsOf(auth, companyId, monthEndIso),
      this.attendanceRepo.listEntriesForRun(auth, companyId, run.id),
      this.adjustmentRepo.listForRun(auth, companyId, run.id),
      this.statutoryService.getEffectiveConfig(auth, companyId, monthEndIso),
      this.payrollRepo.listEsiPeriods(
        auth,
        companyId,
        periodInfo.periodType,
        periodInfo.periodYear,
      ),
    ]);

    const branchStateById = new Map(branches.map((b) => [b.id, b.state]));
    const attendanceByEmp = new Map(attendanceRows.map((a) => [a.employeeId, a]));

    const adjByEmp = new Map();
    for (const adj of adjustments) {
      const list = adjByEmp.get(adj.employeeId) ?? [];
      list.push(adj);
      adjByEmp.set(adj.employeeId, list);
    }

    const esiByEmp = new Map(esiRecords.map((r) => [r.employeeId, r]));

    // Cache resolved PT slabs per state in parallel
    const uniqueStates = [...new Set([company.state, ...branchStateById.values()])];
    const slabLists = await Promise.all(
      uniqueStates.map((state) =>
        this.statutoryService.getEffectivePtSlabs(auth, companyId, state, null, monthEndIso),
      ),
    );
    const ptSlabsByState = new Map(uniqueStates.map((state, i) => [state, slabLists[i]]));

    const computedLines = [];
    const esiPeriodUpserts = [];

    let totalGross = new Decimal(0);
    let totalDeductions = new Decimal(0);
    let totalNetPay = new Decimal(0);
    let totalEmployerCost = new Decimal(0);
    let totalEpfBaseWage = new Decimal(0);
    let totalEdliWage = new Decimal(0);
    let totalEsiWage = new Decimal(0);
    let totalEeEpf = new Decimal(0);
    let totalErEps = new Decimal(0);
    let totalErEpfDiff = new Decimal(0);
    let totalEdli = new Decimal(0);
    let totalPerEmpErEsi = new Decimal(0);

    const basisDays = getLopBasisDays(company.payrollPolicy?.lopBasis, daysInMonth);
    for (const emp of employees) {
      if (emp.doj > monthEndIso) continue;
      if (emp.status === 'EXITED' && emp.doe && emp.doe < monthStartIso) continue;
      if (emp.status === 'ON_HOLD') continue;

      const salary = salariesMap.get(emp.id);
      if (!salary) continue;

      let attendance = attendanceByEmp.get(emp.id);
      if (attendance) {
        attendance = resolveAttendanceDays(attendance, daysInMonth, basisDays);
      }
      if (!attendance) {
        // Default attendance bounded by mid-month joining/exit dates
        const effStart = emp.doj > monthStartIso ? Number(emp.doj.slice(8, 10)) : 1;
        const effEnd =
          emp.doe && emp.doe >= monthStartIso && emp.doe <= monthEndIso
            ? Number(emp.doe.slice(8, 10))
            : daysInMonth;
        const payable = Math.max(0, effEnd - effStart + 1);
        const lop = computeAutomaticLopDays(payable, basisDays, daysInMonth);
        const ncp = computeNcpDays(payable, basisDays, daysInMonth).toNumber();
        attendance = {
          daysInMonth: String(daysInMonth),
          payableDays: String(payable),
          lopDays: lop.toFixed(2),
          ncpDays: String(ncp),
          otHours: '0.00',
        };
      }

      const empState = branchStateById.get(emp.branchId) ?? company.state;
      const ptSlabs = ptSlabsByState.get(empState) ?? [];
      const esiRecord = esiByEmp.get(emp.id) ?? null;

      const result = calculateEmployeePayroll({
        employee: emp,
        salary,
        attendance,
        adjustments: adjByEmp.get(emp.id) ?? [],
        statutoryConfig,
        companyPolicy: company.payrollPolicy,
        ptSlabs,
        esiPeriodRecord: esiRecord,
        period: { month, year, daysInMonth },
      });

      const line = result.line;
      computedLines.push(line);

      if (result.esiPeriodUpdate) {
        esiPeriodUpserts.push({
          employeeId: emp.id,
          ...result.esiPeriodInfo,
          isEligibleAtStart:
            esiRecord?.isEligibleAtStart ?? result.esiPeriodUpdate.isEligibleAtStart,
          initialEsiWage: esiRecord?.initialEsiWage ?? result.esiPeriodUpdate.initialEsiWage,
          crossedCeilingInMonth:
            result.esiPeriodUpdate.crossedCeilingInMonth ??
            esiRecord?.crossedCeilingInMonth ??
            null,
        });
      }

      totalGross = totalGross.plus(line.earnedGross);
      totalDeductions = totalDeductions.plus(line.totalDeductions);
      totalNetPay = totalNetPay.plus(line.netPay);
      totalEpfBaseWage = totalEpfBaseWage.plus(line.formulaTrailJson?.epf?.epfBaseWage ?? 0);
      totalEdliWage = totalEdliWage.plus(line.edliWage);
      if (line.formulaTrailJson?.esi?.covered) {
        totalEsiWage = totalEsiWage.plus(line.esiWage);
      }
      totalEeEpf = totalEeEpf.plus(line.eeEpf);
      totalErEps = totalErEps.plus(line.erEps);
      totalErEpfDiff = totalErEpfDiff.plus(line.erEpfDiff);
      totalEdli = totalEdli.plus(line.edli);
      totalPerEmpErEsi = totalPerEmpErEsi.plus(line.erEsi);
    }

    const epfRounding = statutoryConfig.EPF_ROUNDING?.value ?? 'ROUND_HALF_UP';
    const epfAdminRate = new Decimal(statutoryConfig.EPF_ADMIN_RATE?.value ?? '0.005');
    const epfAdminMin = new Decimal(statutoryConfig.EPF_ADMIN_MIN_AMOUNT?.value ?? '500.00');
    const epfEdliRate = new Decimal(statutoryConfig.EPF_EDLI_RATE?.value ?? '0.005');
    const esiErRate = new Decimal(statutoryConfig.ESI_ER_RATE?.value ?? '0.0325');
    const esiRounding = statutoryConfig.ESI_ROUNDING?.value ?? 'ROUND_UP';
    const esiErRoundingLevel = company.payrollPolicy?.esiErRoundingLevel ?? 'TOTAL';

    const rawAdminAccount2 =
      computedLines.length > 0
        ? applyDecimalStatutoryRounding(totalEpfBaseWage.mul(epfAdminRate), epfRounding)
        : new Decimal(0);
    const adminChargesAccount2 =
      computedLines.length > 0 ? Decimal.max(epfAdminMin, rawAdminAccount2) : new Decimal(0);
    const edliAccount21 =
      computedLines.length > 0
        ? applyDecimalStatutoryRounding(totalEdliWage.mul(epfEdliRate), epfRounding)
        : new Decimal(0);

    const runLevelErEsi =
      esiErRoundingLevel === 'TOTAL'
        ? applyDecimalStatutoryRounding(totalEsiWage.mul(esiErRate), esiRounding)
        : totalPerEmpErEsi;

    totalEmployerCost = totalErEps
      .plus(totalErEpfDiff)
      .plus(edliAccount21)
      .plus(adminChargesAccount2)
      .plus(runLevelErEsi);

    const statutorySnapshotJson = {
      capturedAt: new Date().toISOString(),
      asOfDate: monthEndIso,
      config: statutoryConfig,
      companyPolicy: company.payrollPolicy ?? {},
      runSummary: {
        esiErRoundingLevel,
        totalEpfBaseWage: totalEpfBaseWage.toFixed(2),
        totalEdliWage: totalEdliWage.toFixed(2),
        totalEsiWage: totalEsiWage.toFixed(2),
        adminChargesAccount2: adminChargesAccount2.toFixed(2),
        edliAccount21: edliAccount21.toFixed(2),
        runLevelErEsi: runLevelErEsi.toFixed(2),
      },
      ptSlabsByState: Object.fromEntries(ptSlabsByState.entries()),
    };

    const saved = await this.payrollRepo.saveCalculatedRun(auth, companyId, run.id, {
      lines: computedLines,
      totals: {
        totalEmployees: computedLines.length,
        totalGross: totalGross.toFixed(2),
        totalDeductions: totalDeductions.toFixed(2),
        totalNetPay: totalNetPay.toFixed(2),
        totalEmployerCost: totalEmployerCost.toFixed(2),
      },
      statutorySnapshotJson,
      esiPeriodUpserts,
    });

    await this.auditService.record({
      auth,
      companyId,
      action: isRecalculate ? 'PAYROLL_RECALCULATE' : 'PAYROLL_CALCULATE',
      entityType: 'payroll_run',
      entityId: run.id,
      newValue: {
        month,
        year,
        totalEmployees: computedLines.length,
        totalGross: totalGross.toFixed(2),
        totalNetPay: totalNetPay.toFixed(2),
      },
    });

    return saved;
  }

  async transitionStatus(auth, companyId, month, year, action, reason = null) {
    const run = await this.payrollRepo.findRun(auth, companyId, month, year);
    if (!run) {
      throw new NotFoundError('PayrollRun');
    }

    const transitions = {
      VERIFY: { from: ['CALCULATED'], to: 'VERIFIED', audit: 'PAYROLL_VERIFY' },
      APPROVE: { from: ['VERIFIED'], to: 'APPROVED', audit: 'PAYROLL_APPROVE' },
      LOCK: { from: ['APPROVED'], to: 'LOCKED', audit: 'PAYROLL_LOCK' },
      UNLOCK: { from: ['LOCKED'], to: 'APPROVED', audit: 'PAYROLL_UNLOCK' },
    };

    const spec = transitions[action];
    if (!spec || !spec.from.includes(run.status)) {
      throw new ValidationError(
        `Cannot ${action.toLowerCase()} payroll run from status "${run.status}"`,
      );
    }

    if (action === 'UNLOCK') {
      if (auth.role !== 'ADMIN') {
        throw new ForbiddenError('Only ADMIN can unlock a locked payroll run');
      }
      if (!reason || !reason.trim()) {
        throw new ValidationError('Mandatory unlock reason is required');
      }
    }

    const setFields = { status: spec.to };
    if (action === 'VERIFY') {
      setFields.verifiedAt = new Date();
      setFields.verifiedBy = auth.userId;
    } else if (action === 'APPROVE') {
      setFields.approvedAt = new Date();
      setFields.approvedBy = auth.userId;
    } else if (action === 'LOCK') {
      setFields.lockedAt = new Date();
      setFields.lockedBy = auth.userId;
    } else if (action === 'UNLOCK') {
      setFields.unlockReason = reason.trim();
    }

    const updated = await this.payrollRepo.updateRunStatus(auth, companyId, run.id, setFields);

    await this.auditService.record({
      auth,
      companyId,
      action: spec.audit,
      entityType: 'payroll_run',
      entityId: run.id,
      oldValue: { status: run.status },
      newValue: { status: updated.status },
      reason: reason ?? null,
    });

    return updated;
  }
}
