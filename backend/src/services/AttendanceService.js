import { ERROR_CODES } from '@payroll/shared';
import Decimal from 'decimal.js';
import Papa from 'papaparse';
import * as XLSX from 'xlsx';
import {
  computeAutomaticLopDays,
  computeNcpDays,
  getLopBasisDays,
} from '../engine/payrollEngine.js';
import { AppError, NotFoundError, ValidationError } from '../models/errors.js';
import { AttendanceRepository } from '../repositories/AttendanceRepository.js';
import { CompanyRepository } from '../repositories/CompanyRepository.js';
import { EmployeeRepository } from '../repositories/EmployeeRepository.js';
import { AuditService } from './AuditService.js';

export function getDaysInMonth(month, year) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/**
 * Pure attendance day-calculation helper using Decimal.js.
 * Enforces non-negative bounds and caps against daysInMonth.
 */
export function computeAttendanceMetrics(
  raw,
  daysInMonth,
  weeklyOffPolicy = 'PAID',
  basisDays = daysInMonth,
) {
  const maxDays = new Decimal(daysInMonth);
  const present = new Decimal(raw.presentDays ?? 0);
  const paidLeave = new Decimal(raw.paidLeaveDays ?? 0);
  const weeklyOff = new Decimal(raw.weeklyOffDays ?? 0);
  const holiday = new Decimal(raw.holidayDays ?? 0);
  const otHours = new Decimal(raw.otHours ?? 0);

  if (
    present.isNegative() ||
    paidLeave.isNegative() ||
    weeklyOff.isNegative() ||
    holiday.isNegative() ||
    otHours.isNegative()
  ) {
    return { error: 'Attendance values cannot be negative' };
  }

  const paidWeeklyOff = weeklyOffPolicy === 'UNPAID' ? new Decimal(0) : weeklyOff;
  const totalAccounted = present.plus(paidLeave).plus(weeklyOff).plus(holiday);
  if (totalAccounted.gt(maxDays)) {
    return {
      error: `Total days (${totalAccounted.toFixed(2)}) exceed days in month (${daysInMonth})`,
    };
  }

  const payable = present.plus(paidLeave).plus(paidWeeklyOff).plus(holiday);
  let lop;
  let ncp;
  const lopIsExplicit = raw.lopDays !== undefined && raw.lopDays !== null && raw.lopDays !== '';
  if (lopIsExplicit) {
    lop = new Decimal(raw.lopDays);
    if (lop.isNegative()) {
      return { error: 'LOP days cannot be negative' };
    }
    if (payable.plus(lop).gt(maxDays)) {
      return {
        error: `Payable (${payable.toFixed(2)}) + LOP (${lop.toFixed(2)}) exceeds ${daysInMonth} days`,
      };
    }
    ncp = payable.lte(0) ? maxDays : lop;
  } else {
    lop = computeAutomaticLopDays(payable, basisDays, daysInMonth);
    ncp = computeNcpDays(payable, basisDays, daysInMonth);
  }

  return {
    daysInMonth: maxDays.toFixed(2),
    presentDays: present.toFixed(2),
    paidLeaveDays: paidLeave.toFixed(2),
    weeklyOffDays: weeklyOff.toFixed(2),
    holidayDays: holiday.toFixed(2),
    lopDays: lop.toFixed(2),
    lopIsExplicit,
    otHours: otHours.toFixed(2),
    ncpDays: ncp.toFixed(2),
    payableDays: payable.toFixed(2),
  };
}

export function resolveAttendanceDays(entry, daysInMonth, basisDays) {
  if (entry.lopIsExplicit === true) return entry;
  if (entry.lopIsExplicit == null) {
    if (entry.source !== 'MANUAL') return entry;
    const oldAutoLop = Decimal.max(0, new Decimal(daysInMonth).minus(entry.payableDays));
    if (!new Decimal(entry.lopDays).eq(oldAutoLop) || !new Decimal(entry.ncpDays).eq(oldAutoLop)) {
      return entry;
    }
  }
  const lop = computeAutomaticLopDays(entry.payableDays, basisDays, daysInMonth).toFixed(2);
  const ncp = computeNcpDays(entry.payableDays, basisDays, daysInMonth).toFixed(2);
  return { ...entry, lopDays: lop, ncpDays: ncp };
}

export function parseAttendanceSheet(buffer, fileName, headerRowIndex = 1) {
  const lower = fileName.toLowerCase();
  let matrix;

  if (lower.endsWith('.csv')) {
    const parsed = Papa.parse(buffer.toString('utf8'), { skipEmptyLines: true });
    matrix = parsed.data;
  } else {
    const wb = XLSX.read(buffer, { type: 'buffer' });
    const firstSheet = wb.SheetNames[0];
    if (!firstSheet) {
      throw new ValidationError('Uploaded workbook has no sheets');
    }
    matrix = XLSX.utils.sheet_to_json(wb.Sheets[firstSheet], { header: 1, defval: '' });
  }

  const headerIdx = Math.max(0, headerRowIndex - 1);
  if (matrix.length <= headerIdx) {
    throw new ValidationError('Uploaded file has no header row at the specified index');
  }

  const headers = (matrix[headerIdx] ?? []).map((h) => String(h ?? '').trim()).filter(Boolean);
  const rawHeaderRow = matrix[headerIdx] ?? [];

  const rows = [];
  for (let r = headerIdx + 1; r < matrix.length; r++) {
    const cells = matrix[r] ?? [];
    if (cells.every((c) => String(c ?? '').trim() === '')) continue;
    const obj = {};
    for (let c = 0; c < rawHeaderRow.length; c++) {
      const colName = String(rawHeaderRow[c] ?? '').trim();
      if (colName) {
        obj[colName] = cells[c] ?? '';
      }
    }
    rows.push({ rowNumber: r + 1, data: obj });
  }

  return { headers, rows };
}

export class AttendanceService {
  constructor(
    attendanceRepo = new AttendanceRepository(),
    employeeRepo = new EmployeeRepository(),
    companyRepo = new CompanyRepository(),
    auditService = new AuditService(),
  ) {
    this.attendanceRepo = attendanceRepo;
    this.employeeRepo = employeeRepo;
    this.companyRepo = companyRepo;
    this.auditService = auditService;
  }

  async getAttendanceGrid(auth, companyId, month, year) {
    const [company, run, templates, employees] = await Promise.all([
      this.companyRepo.findByIdScoped(auth, companyId),
      this.attendanceRepo.findRun(auth, companyId, month, year),
      this.attendanceRepo.listTemplates(auth, companyId),
      this.employeeRepo.listScoped(auth, companyId, { status: 'ACTIVE' }),
    ]);
    if (!company) throw new NotFoundError('Company');

    const daysInMonth = getDaysInMonth(month, year);
    const policy =
      run?.status === 'LOCKED'
        ? (run.statutorySnapshotJson?.companyPolicy ?? company.payrollPolicy)
        : company.payrollPolicy;
    const basisDays = getLopBasisDays(policy?.lopBasis, daysInMonth).toNumber();

    const existingEntries = run
      ? await this.attendanceRepo.listEntriesForRun(auth, companyId, run.id)
      : [];
    const entryByEmp = new Map(existingEntries.map((e) => [e.employeeId, e]));

    const rows = employees.map((emp) => {
      const entry = entryByEmp.get(emp.id);
      const saved =
        entry && run?.status !== 'LOCKED'
          ? resolveAttendanceDays(entry, daysInMonth, basisDays)
          : entry;
      return {
        isSaved: Boolean(entry),
        employeeId: emp.id,
        employeeCode: emp.employeeCode,
        employeeName: emp.name,
        daysInMonth: saved?.daysInMonth ?? String(daysInMonth),
        presentDays: saved?.presentDays ?? String(daysInMonth),
        paidLeaveDays: saved?.paidLeaveDays ?? '0.00',
        weeklyOffDays: saved?.weeklyOffDays ?? '0.00',
        holidayDays: saved?.holidayDays ?? '0.00',
        lopDays: saved?.lopDays ?? '0.00',
        lopIsExplicit: saved?.lopIsExplicit ?? saved?.source === 'IMPORT',
        otHours: saved?.otHours ?? '0.00',
        ncpDays: saved?.ncpDays ?? '0.00',
        payableDays: saved?.payableDays ?? String(daysInMonth),
        esiZeroWageReasonCode: saved?.esiZeroWageReasonCode ?? '',
        source: saved?.source ?? 'MANUAL',
      };
    });

    return {
      month,
      year,
      daysInMonth,
      basisDays,
      weeklyOffPolicy: policy?.weeklyOffPolicy ?? 'PAID',
      hasSavedAttendance: existingEntries.length > 0,
      runStatus: run?.status ?? 'DRAFT',
      defaultTemplate: templates.find((t) => t.isDefault) ?? templates[0] ?? null,
      templates,
      rows,
    };
  }

  async previewFile(auth, companyId, fileBuffer, fileName, headerRowIndex = 1) {
    const parsed = parseAttendanceSheet(fileBuffer, fileName, headerRowIndex);
    const templates = await this.attendanceRepo.listTemplates(auth, companyId);
    return {
      headers: parsed.headers,
      sampleRows: parsed.rows.slice(0, 5),
      totalDataRows: parsed.rows.length,
      defaultTemplate: templates.find((t) => t.isDefault) ?? templates[0] ?? null,
      templates,
    };
  }

  async importAttendance(
    auth,
    companyId,
    { fileBuffer, fileName, month, year, columnMapping, headerRowIndex = 1, saveTemplateName },
  ) {
    const company = await this.companyRepo.findByIdScoped(auth, companyId);
    if (!company) throw new NotFoundError('Company');

    const daysInMonth = getDaysInMonth(month, year);
    const run = await this.attendanceRepo.ensureDraftRun(auth, companyId, month, year, daysInMonth);
    if (run.status === 'LOCKED') {
      throw new AppError(
        409,
        ERROR_CODES.RUN_LOCKED,
        'Payroll run is LOCKED; attendance cannot be modified',
      );
    }

    const parsed = parseAttendanceSheet(fileBuffer, fileName, headerRowIndex);
    const employees = await this.employeeRepo.listScoped(auth, companyId);
    const empByCode = new Map(employees.map((e) => [e.employeeCode.trim().toUpperCase(), e]));

    const seenCodes = new Set();
    const errors = [];
    const validEntries = [];
    const weeklyOffPolicy = company.payrollPolicy?.weeklyOffPolicy ?? 'PAID';
    const basisDays = getLopBasisDays(company.payrollPolicy?.lopBasis, daysInMonth);

    for (const row of parsed.rows) {
      const empCode = String(row.data[columnMapping.employeeCode] ?? '').trim();
      const normalizedCode = empCode.toUpperCase();

      if (!normalizedCode) {
        errors.push({ rowNumber: row.rowNumber, errors: ['Missing employee code'] });
        continue;
      }

      if (seenCodes.has(normalizedCode)) {
        errors.push({
          rowNumber: row.rowNumber,
          employeeCode: empCode,
          errors: [`Duplicate employee code "${empCode}" in uploaded file`],
        });
        continue;
      }
      seenCodes.add(normalizedCode);

      const emp = empByCode.get(normalizedCode);
      if (!emp) {
        errors.push({
          rowNumber: row.rowNumber,
          employeeCode: empCode,
          errors: [`Unknown employee code "${empCode}"`],
        });
        continue;
      }

      const numOrZero = (col) => {
        if (!col) return 0;
        const val = row.data[col];
        if (val === undefined || val === null || String(val).trim() === '') return 0;
        const n = Number(val);
        return Number.isNaN(n) ? NaN : n;
      };

      const rawMetrics = {
        presentDays: numOrZero(columnMapping.presentDays),
        paidLeaveDays: numOrZero(columnMapping.paidLeaveDays),
        weeklyOffDays: numOrZero(columnMapping.weeklyOffDays),
        holidayDays: numOrZero(columnMapping.holidayDays),
        lopDays:
          columnMapping.lopDays && String(row.data[columnMapping.lopDays] ?? '').trim() !== ''
            ? numOrZero(columnMapping.lopDays)
            : undefined,
        otHours: numOrZero(columnMapping.otHours),
      };

      if (Object.values(rawMetrics).some((v) => v !== undefined && Number.isNaN(v))) {
        errors.push({
          rowNumber: row.rowNumber,
          employeeCode: empCode,
          errors: ['Non-numeric value in attendance day/hour columns'],
        });
        continue;
      }

      const computed = computeAttendanceMetrics(
        rawMetrics,
        daysInMonth,
        weeklyOffPolicy,
        basisDays,
      );
      if (computed.error) {
        errors.push({
          rowNumber: row.rowNumber,
          employeeCode: empCode,
          errors: [computed.error],
        });
        continue;
      }

      const reasonRaw = columnMapping.esiZeroWageReasonCode
        ? String(row.data[columnMapping.esiZeroWageReasonCode] ?? '').trim()
        : '';

      validEntries.push({
        employeeId: emp.id,
        ...computed,
        esiZeroWageReasonCode: reasonRaw || null,
        source: 'IMPORT',
      });
    }

    if (validEntries.length > 0) {
      await this.attendanceRepo.upsertEntries(auth, companyId, run.id, validEntries);
    }

    if (saveTemplateName) {
      await this.attendanceRepo.saveTemplate(auth, companyId, {
        name: saveTemplateName,
        columnMapping,
        headerRowIndex,
        isDefault: true,
      });
    }

    await this.auditService.record({
      auth,
      companyId,
      action: 'ATTENDANCE_IMPORT',
      entityType: 'payroll_run',
      entityId: run.id,
      newValue: {
        month,
        year,
        fileName,
        totalRows: parsed.rows.length,
        importedCount: validEntries.length,
        errorCount: errors.length,
      },
    });

    return {
      payrollRunId: run.id,
      totalRows: parsed.rows.length,
      importedCount: validEntries.length,
      skippedCount: errors.length,
      errors,
    };
  }

  async saveGrid(auth, companyId, { month, year, entries }) {
    const company = await this.companyRepo.findByIdScoped(auth, companyId);
    if (!company) throw new NotFoundError('Company');

    const daysInMonth = getDaysInMonth(month, year);
    const run = await this.attendanceRepo.ensureDraftRun(auth, companyId, month, year, daysInMonth);
    if (run.status === 'LOCKED') {
      throw new AppError(
        409,
        ERROR_CODES.RUN_LOCKED,
        'Payroll run is LOCKED; attendance cannot be edited',
      );
    }

    const weeklyOffPolicy = company.payrollPolicy?.weeklyOffPolicy ?? 'PAID';
    const basisDays = getLopBasisDays(company.payrollPolicy?.lopBasis, daysInMonth);
    const normalized = [];
    const rowErrors = [];

    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i];
      const computed = computeAttendanceMetrics(entry, daysInMonth, weeklyOffPolicy, basisDays);
      if (computed.error) {
        rowErrors.push({ index: i, employeeId: entry.employeeId, error: computed.error });
        continue;
      }
      normalized.push({
        employeeId: entry.employeeId,
        ...computed,
        esiZeroWageReasonCode: entry.esiZeroWageReasonCode || null,
        source: 'MANUAL',
      });
    }

    if (rowErrors.length > 0) {
      throw new ValidationError('One or more attendance rows failed validation', rowErrors);
    }

    const saved = await this.attendanceRepo.upsertEntries(auth, companyId, run.id, normalized);

    await this.auditService.record({
      auth,
      companyId,
      action: 'ATTENDANCE_UPDATE',
      entityType: 'payroll_run',
      entityId: run.id,
      newValue: { month, year, updatedCount: saved.length },
    });

    return { payrollRunId: run.id, savedCount: saved.length, entries: saved };
  }
}
