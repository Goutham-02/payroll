import crypto from 'node:crypto';
import { ERROR_CODES } from '@payroll/shared';
import Decimal from 'decimal.js';
import { getReportGenerator } from '../generators/generatorRegistry.js';
import { PAYSHEET_WORKBOOK_CONFIG } from '../generators/reportFormats.config.js';
import { validateReportPreFlight } from '../generators/ReportPreFlightValidator.js';
import { AppError, NotFoundError } from '../models/errors.js';
import { CompanyRepository } from '../repositories/CompanyRepository.js';
import { EmployeeRepository, mapEmployeeToDTO } from '../repositories/EmployeeRepository.js';
import { PayrollRepository } from '../repositories/PayrollRepository.js';
import { ReportRepository } from '../repositories/ReportRepository.js';
import { AuditService } from './AuditService.js';
import { StatutoryService } from './StatutoryService.js';

function getLookbackStartIso(year, month, recentLeftMonths) {
  if (!recentLeftMonths || recentLeftMonths <= 0) return null;
  const d = new Date(Date.UTC(year, month - 1 - recentLeftMonths, 1));
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  return `${y}-${m}-01`;
}

export class ReportService {
  constructor(
    reportRepo = new ReportRepository(),
    payrollRepo = new PayrollRepository(),
    companyRepo = new CompanyRepository(),
    employeeRepo = new EmployeeRepository(),
    statutoryService = new StatutoryService(),
    auditService = new AuditService(),
  ) {
    this.reportRepo = reportRepo;
    this.payrollRepo = payrollRepo;
    this.companyRepo = companyRepo;
    this.employeeRepo = employeeRepo;
    this.statutoryService = statutoryService;
    this.auditService = auditService;
  }

  async listReports(auth, companyId, month, year) {
    if (month && year) {
      const run = await this.payrollRepo.findRun(auth, companyId, month, year);
      if (!run) {
        return { run: null, files: [] };
      }
      const files = await this.reportRepo.listReportsForRun(auth, companyId, run.id);
      return { run, files };
    }
    const [files, runs] = await Promise.all([
      this.reportRepo.listReportsForCompany(auth, companyId),
      this.payrollRepo.listRunsForCompany(auth, companyId),
    ]);
    return { runs, files };
  }

  async downloadReport(auth, companyId, reportId) {
    const file = await this.reportRepo.findReportById(auth, companyId, reportId);
    if (!file) {
      throw new NotFoundError('ReportFile');
    }
    return file;
  }

  async loadReportContext(auth, companyId, month, year, reportType) {
    const [company, run] = await Promise.all([
      this.companyRepo.findByIdScoped(auth, companyId),
      this.payrollRepo.findRun(auth, companyId, month, year),
    ]);
    if (!company) {
      throw new NotFoundError('Company');
    }

    if (!reportType && (!run || run.status === 'DRAFT')) return null;

    const [lines, branches, rawEmployees, previousRun] = await Promise.all([
      run ? this.payrollRepo.listLinesForRun(auth, companyId, run.id) : Promise.resolve([]),
      this.companyRepo.listBranches(auth, companyId),
      this.employeeRepo.listScoped(auth, companyId),
      this.payrollRepo.findPreviousRun(auth, companyId, month, year),
    ]);

    if (!reportType && !lines.length) return null;

    const employeesById = new Map();
    for (const raw of rawEmployees) {
      const dto = mapEmployeeToDTO(raw, true);
      employeesById.set(dto.id, dto);
    }

    if (reportType) {
      const preFlight = validateReportPreFlight(reportType, { run, lines, employeesById });
      if (!preFlight.valid) {
        throw new AppError(
          422,
          ERROR_CODES.VALIDATION_ERROR,
          `Pre-flight validation failed for ${reportType}`,
          { blockingIssues: preFlight.blockingIssues },
        );
      }
    }

    const branchesById = new Map(branches.map((b) => [b.id, b]));
    const monthStartIso = `${year}-${String(month).padStart(2, '0')}-01`;
    const monthEndIso = `${year}-${String(month).padStart(2, '0')}-${String(run.daysInMonth).padStart(2, '0')}`;

    const statutoryConfig =
      run.statutorySnapshotJson?.config ??
      (await this.statutoryService.getEffectiveConfig(auth, companyId, monthEndIso));

    const companyPolicy = run.statutorySnapshotJson?.companyPolicy ?? company.payrollPolicy ?? {};
    const recentLeftMonths = Number(
      companyPolicy.recentLeftMonths ?? PAYSHEET_WORKBOOK_CONFIG.defaultRecentLeftMonths,
    );

    const prevMonthEndDate = new Date(Date.UTC(year, month - 1, 0));
    const prevMonthStartIso = `${prevMonthEndDate.getUTCFullYear()}-${String(prevMonthEndDate.getUTCMonth() + 1).padStart(2, '0')}-01`;
    const prevMonthEndIso = `${prevMonthEndDate.getUTCFullYear()}-${String(prevMonthEndDate.getUTCMonth() + 1).padStart(2, '0')}-${String(prevMonthEndDate.getUTCDate()).padStart(2, '0')}`;

    const exitedPrevMonth = rawEmployees.filter(
      (e) => e.status === 'EXITED' && e.doe && e.doe >= prevMonthStartIso && e.doe <= prevMonthEndIso,
    ).length;
    const joinedThisMonth = rawEmployees.filter(
      (e) => e.doj && e.doj >= monthStartIso && e.doj <= monthEndIso,
    ).length;

    const headcount = {
      lastMonthBalance: previousRun?.totalEmployees ?? lines.length,
      leftEmployeesCount: exitedPrevMonth,
      addNewCount: joinedThisMonth,
    };

    const lookbackStartIso = getLookbackStartIso(year, month, recentLeftMonths);
    const recentLeftEmployees = [];
    if (lookbackStartIso) {
      const activeIds = new Set(lines.map((l) => l.employeeId));
      const exitedRecent = rawEmployees
        .map((r, i) => ({ raw: r, idx: i + 1 }))
        .filter(
          ({ raw: e }) =>
            e.status === 'EXITED' &&
            e.doe &&
            e.doe >= lookbackStartIso &&
            e.doe <= monthEndIso &&
            !activeIds.has(e.id),
        );

      const uniqueDoes = [...new Set(exitedRecent.map(({ raw: e }) => e.doe))];
      const salMaps = await Promise.all(
        uniqueDoes.map((doe) => this.payrollRepo.listActiveSalariesAsOf(auth, companyId, doe)),
      );
      const salMapByDoe = new Map(uniqueDoes.map((doe, i) => [doe, salMaps[i]]));

      for (const { raw: e, idx } of exitedRecent) {
        const dto = employeesById.get(e.id);
        const salMap = salMapByDoe.get(e.doe);
        const sal = salMap?.get(e.id);
        let basicRate = 0;
        let hraRate = 0;
        for (const comp of sal?.components ?? []) {
          if (comp.type !== 'EARNING') continue;
          if (comp.code === 'BASIC') {
            basicRate += Number(new Decimal(comp.amount).toFixed(0));
          } else {
            hraRate += Number(new Decimal(comp.amount).toFixed(0));
          }
        }
        recentLeftEmployees.push({
          serialNo: idx,
          uan: dto?.uan ?? '',
          esiIpNumber: dto?.esiIpNumber ?? '',
          name: e.name,
          basicRate,
          hraRate,
          doe: e.doe,
        });
      }
    }

    return {
      company,
      run,
      lines,
      branchesById,
      employeesById,
      statutoryConfig,
      headcount,
      recentLeftEmployees,
    };
  }

  async previewWorkbook(auth, companyId, month, year) {
    const context = await this.loadReportContext(auth, companyId, month, year);
    return context ? getReportGenerator('PAYSHEET_XLSX').preview(context) : null;
  }

  async generateReport(auth, companyId, month, year, reportType) {
    const context = await this.loadReportContext(auth, companyId, month, year, reportType);
    const { run } = context;
    const { buffer, fileName, mimeType } = await getReportGenerator(reportType).generate(context);

    const checksumSha256 = crypto.createHash('sha256').update(buffer).digest('hex');

    const saved = await this.reportRepo.createReportFile(auth, companyId, {
      payrollRunId: run.id,
      reportType,
      fileName,
      mimeType,
      fileSizeBytes: buffer.length,
      checksumSha256,
      fileContent: buffer,
      generatedBy: auth.userId,
    });

    await this.auditService.record({
      auth,
      companyId,
      action: 'REPORT_GENERATE',
      entityType: 'report_file',
      entityId: saved.id,
      newValue: {
        reportType,
        month,
        year,
        runId: run.id,
        runStatus: run.status,
        fileName,
        fileSizeBytes: buffer.length,
        checksumSha256,
      },
    });

    return {
      report: saved,
      buffer,
    };
  }
}
