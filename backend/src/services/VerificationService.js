import { evaluateRunVerification } from '../engine/verificationEngine.js';
import { NotFoundError, ValidationError } from '../models/errors.js';
import { CompanyRepository } from '../repositories/CompanyRepository.js';
import { EmployeeRepository, mapEmployeeToDTO } from '../repositories/EmployeeRepository.js';
import { PayrollRepository } from '../repositories/PayrollRepository.js';
import { VerificationRepository } from '../repositories/VerificationRepository.js';
import { AuditService } from './AuditService.js';

export class VerificationService {
  constructor(
    verificationRepo = new VerificationRepository(),
    payrollRepo = new PayrollRepository(),
    companyRepo = new CompanyRepository(),
    employeeRepo = new EmployeeRepository(),
    auditService = new AuditService(),
  ) {
    this.verificationRepo = verificationRepo;
    this.payrollRepo = payrollRepo;
    this.companyRepo = companyRepo;
    this.employeeRepo = employeeRepo;
    this.auditService = auditService;
  }

  async getVerificationForMonth(auth, companyId, month, year) {
    const run = await this.payrollRepo.findRun(auth, companyId, month, year);
    if (!run) {
      return { run: null, issues: [] };
    }
    let issues = await this.verificationRepo.listForRun(auth, companyId, run.id);
    const needsChecks =
      issues.length === 0 ||
      issues.some((issue) => new Date(issue.createdAt) < new Date(run.calculatedAt));
    if (needsChecks && run.status !== 'DRAFT') {
      issues = await this.runVerification(auth, companyId, month, year, { recordAudit: false });
    }
    return { run, issues };
  }

  async runVerification(auth, companyId, month, year, opts = { recordAudit: true }) {
    const [company, run] = await Promise.all([
      this.companyRepo.findByIdScoped(auth, companyId),
      this.payrollRepo.findRun(auth, companyId, month, year),
    ]);
    if (!company) throw new NotFoundError('Company');
    if (!run) throw new NotFoundError('PayrollRun');

    const [lines, rawEmployees, previousRun] = await Promise.all([
      this.payrollRepo.listLinesForRun(auth, companyId, run.id),
      this.employeeRepo.listScoped(auth, companyId),
      this.payrollRepo.findPreviousRun(auth, companyId, month, year),
    ]);

    const previousLines = previousRun
      ? await this.payrollRepo.listLinesForRun(auth, companyId, previousRun.id)
      : [];

    const employeesById = new Map();
    for (const raw of rawEmployees) {
      const dto = mapEmployeeToDTO(raw, true);
      employeesById.set(dto.id, dto);
    }

    const thresholdPct =
      run.statutorySnapshotJson?.companyPolicy?.grossVarianceThresholdPct ??
      company.payrollPolicy?.grossVarianceThresholdPct ??
      '25.00';
    const epsAgeLimit = Number(run.statutorySnapshotJson?.config?.EPS_AGE_LIMIT?.value ?? 58);

    const detected = evaluateRunVerification({
      run,
      lines,
      employeesById,
      previousLines,
      grossVarianceThresholdPct: thresholdPct,
      epsAgeLimit,
    });

    const saved = await this.verificationRepo.replaceForRun(auth, companyId, run.id, detected);

    if (opts.recordAudit) {
      await this.auditService.record({
        auth,
        companyId,
        action: 'VERIFICATION_RUN',
        entityType: 'payroll_run',
        entityId: run.id,
        newValue: {
          month,
          year,
          totalIssues: saved.length,
          errors: saved.filter((i) => i.severity === 'BLOCKING').length,
          warnings: saved.filter((i) => i.severity === 'WARNING').length,
        },
      });
    }

    return saved;
  }

  async acknowledgeIssue(auth, companyId, issueId) {
    const existing = await this.verificationRepo.findById(auth, companyId, issueId);
    if (!existing) throw new NotFoundError('VerificationIssue');

    if (existing.severity === 'BLOCKING') {
      throw new ValidationError('Blocking issues must be resolved in data and cannot be dismissed');
    }

    const updated = await this.verificationRepo.acknowledgeIssue(
      auth,
      companyId,
      issueId,
      auth.userId,
    );

    await this.auditService.record({
      auth,
      companyId,
      action: 'VERIFICATION_ISSUE_ACK',
      entityType: 'verification_issue',
      entityId: issueId,
      oldValue: { isAcknowledged: existing.isAcknowledged },
      newValue: { isAcknowledged: true, issueCode: existing.issueCode },
    });

    return updated;
  }
}
