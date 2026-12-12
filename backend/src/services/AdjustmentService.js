import { ADJUSTMENT_TYPES, ERROR_CODES } from '@payroll/shared';
import Decimal from 'decimal.js';
import { AppError, NotFoundError, ValidationError } from '../models/errors.js';
import { AdjustmentRepository } from '../repositories/AdjustmentRepository.js';
import { AttendanceRepository } from '../repositories/AttendanceRepository.js';
import { EmployeeRepository } from '../repositories/EmployeeRepository.js';
import { getDaysInMonth, parseAttendanceSheet } from './AttendanceService.js';
import { AuditService } from './AuditService.js';

function toBool(raw, fallback = false) {
  if (typeof raw === 'boolean') return raw;
  if (typeof raw === 'number') return raw === 1;
  if (typeof raw === 'string') {
    const v = raw.trim().toLowerCase();
    if (['true', 'yes', 'y', '1'].includes(v)) return true;
    if (['false', 'no', 'n', '0'].includes(v)) return false;
  }
  return fallback;
}

export class AdjustmentService {
  constructor(
    adjustmentRepo = new AdjustmentRepository(),
    attendanceRepo = new AttendanceRepository(),
    employeeRepo = new EmployeeRepository(),
    auditService = new AuditService(),
  ) {
    this.adjustmentRepo = adjustmentRepo;
    this.attendanceRepo = attendanceRepo;
    this.employeeRepo = employeeRepo;
    this.auditService = auditService;
  }

  async listAdjustments(auth, companyId, month, year) {
    const run = await this.attendanceRepo.findRun(auth, companyId, month, year);
    if (!run) {
      return { month, year, runStatus: 'DRAFT', adjustments: [] };
    }
    const adjustments = await this.adjustmentRepo.listForRun(auth, companyId, run.id);
    return { month, year, runStatus: run.status, payrollRunId: run.id, adjustments };
  }

  async createAdjustment(auth, companyId, input) {
    const emp = await this.employeeRepo.findByIdScoped(auth, companyId, input.employeeId);
    if (!emp) {
      throw new NotFoundError('Employee');
    }

    const daysInMonth = getDaysInMonth(input.month, input.year);
    const run = await this.attendanceRepo.ensureDraftRun(
      auth,
      companyId,
      input.month,
      input.year,
      daysInMonth,
    );
    if (run.status === 'LOCKED') {
      throw new AppError(409, ERROR_CODES.RUN_LOCKED, 'Payroll run is LOCKED; adjustments cannot be added');
    }

    const amountStr = new Decimal(input.amount).toFixed(2);
    const created = await this.adjustmentRepo.createAdjustment(auth, companyId, {
      payrollRunId: run.id,
      employeeId: emp.id,
      type: input.type,
      description: input.description,
      amount: amountStr,
      countsForEpf: input.countsForEpf,
      countsForEsi: input.countsForEsi,
      countsForPt: input.countsForPt,
    });

    await this.auditService.record({
      auth,
      companyId,
      action: 'ADJUSTMENT_CREATE',
      entityType: 'monthly_adjustment',
      entityId: created.id,
      newValue: {
        payrollRunId: run.id,
        employeeId: emp.id,
        type: created.type,
        amount: created.amount,
      },
    });

    return created;
  }

  async deleteAdjustment(auth, companyId, adjustmentId) {
    const existing = await this.adjustmentRepo.findByIdScoped(auth, companyId, adjustmentId);
    if (!existing) {
      throw new NotFoundError('MonthlyAdjustment');
    }
    const run = await this.attendanceRepo.findRunById(auth, companyId, existing.payrollRunId);
    if (run?.status === 'LOCKED') {
      throw new AppError(
        409,
        ERROR_CODES.RUN_LOCKED,
        'Payroll run is LOCKED; adjustments cannot be deleted',
      );
    }
    const deleted = await this.adjustmentRepo.deleteAdjustment(auth, companyId, adjustmentId);
    if (!deleted) {
      throw new NotFoundError('MonthlyAdjustment');
    }

    await this.auditService.record({
      auth,
      companyId,
      action: 'ADJUSTMENT_DELETE',
      entityType: 'monthly_adjustment',
      entityId: adjustmentId,
      oldValue: {
        type: existing.type,
        amount: existing.amount,
        description: existing.description,
      },
    });
    return deleted;
  }

  async bulkImport(auth, companyId, { fileBuffer, fileName, month, year }) {
    const daysInMonth = getDaysInMonth(month, year);
    const run = await this.attendanceRepo.ensureDraftRun(auth, companyId, month, year, daysInMonth);
    if (run.status === 'LOCKED') {
      throw new AppError(409, ERROR_CODES.RUN_LOCKED, 'Payroll run is LOCKED; adjustments cannot be imported');
    }

    const parsed = parseAttendanceSheet(fileBuffer, fileName, 1);
    const employees = await this.employeeRepo.listScoped(auth, companyId);
    const empByCode = new Map(employees.map((e) => [e.employeeCode.trim().toUpperCase(), e]));

    const errors = [];
    let importedCount = 0;

    for (const row of parsed.rows) {
      const pick = (...keys) => {
        for (const k of keys) {
          const match = Object.keys(row.data).find(
            (col) => col.trim().toLowerCase() === k.toLowerCase(),
          );
          if (match && String(row.data[match] ?? '').trim() !== '') {
            return row.data[match];
          }
        }
        return undefined;
      };

      const empCode = String(pick('employee_code', 'employeeCode', 'Emp Code') ?? '').trim();
      const emp = empByCode.get(empCode.toUpperCase());
      if (!emp) {
        errors.push({
          rowNumber: row.rowNumber,
          employeeCode: empCode || undefined,
          errors: [`Unknown employee code "${empCode}"`],
        });
        continue;
      }

      const type = String(pick('type', 'Adjustment Type') ?? '')
        .trim()
        .toUpperCase();
      if (!ADJUSTMENT_TYPES.includes(type)) {
        errors.push({
          rowNumber: row.rowNumber,
          employeeCode: empCode,
          errors: [`Invalid adjustment type "${type}"`],
        });
        continue;
      }

      const rawAmount = String(pick('amount', 'Amount') ?? '').trim();
      let amountDecimal;
      try {
        amountDecimal = new Decimal(rawAmount);
      } catch {
        errors.push({
          rowNumber: row.rowNumber,
          employeeCode: empCode,
          errors: ['Amount must be a valid decimal number'],
        });
        continue;
      }
      if (amountDecimal.isNegative()) {
        errors.push({
          rowNumber: row.rowNumber,
          employeeCode: empCode,
          errors: ['Amount cannot be negative'],
        });
        continue;
      }

      const description = String(pick('description', 'Remarks', 'Description') ?? type).trim();
      if (!description) {
        throw new ValidationError('Description is required');
      }

      await this.adjustmentRepo.createAdjustment(auth, companyId, {
        payrollRunId: run.id,
        employeeId: emp.id,
        type,
        description,
        amount: amountDecimal.toFixed(2),
        countsForEpf: toBool(pick('counts_for_epf', 'countsForEpf', 'EPF'), false),
        countsForEsi: toBool(pick('counts_for_esi', 'countsForEsi', 'ESI'), false),
        countsForPt: toBool(pick('counts_for_pt', 'countsForPt', 'PT'), false),
      });
      importedCount++;
    }

    await this.auditService.record({
      auth,
      companyId,
      action: 'ADJUSTMENT_BULK_IMPORT',
      entityType: 'payroll_run',
      entityId: run.id,
      newValue: {
        month,
        year,
        fileName,
        totalRows: parsed.rows.length,
        importedCount,
        skippedCount: errors.length,
      },
    });

    return {
      payrollRunId: run.id,
      totalRows: parsed.rows.length,
      importedCount,
      skippedCount: errors.length,
      errors,
    };
  }
}
