import { createEmployeeSchema } from '@payroll/shared';
import Papa from 'papaparse';
import * as XLSX from 'xlsx';
import { hashForLookup } from '../config/crypto.js';
import { ConflictError, NotFoundError, ValidationError } from '../models/errors.js';
import { CompanyRepository } from '../repositories/CompanyRepository.js';
import { EmployeeRepository, mapEmployeeToDTO } from '../repositories/EmployeeRepository.js';
import { AuditService } from './AuditService.js';

function normalizeBoolean(raw, fallback) {
  if (typeof raw === 'boolean') return raw;
  if (typeof raw === 'string') {
    const v = raw.trim().toLowerCase();
    if (['true', 'yes', 'y', '1'].includes(v)) return true;
    if (['false', 'no', 'n', '0'].includes(v)) return false;
  }
  if (typeof raw === 'number') return raw === 1;
  return fallback;
}

function normalizeDateCell(raw) {
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
    const ddmmyyyy = /^(\d{2})[-/](\d{2})[-/](\d{4})$/.exec(trimmed);
    if (ddmmyyyy) {
      return `${ddmmyyyy[3]}-${ddmmyyyy[2]}-${ddmmyyyy[1]}`;
    }
    return trimmed;
  }
  if (typeof raw === 'number') {
    const parsed = XLSX.SSF.parse_date_code(raw);
    if (parsed && parsed.y && parsed.m && parsed.d) {
      const m = String(parsed.m).padStart(2, '0');
      const d = String(parsed.d).padStart(2, '0');
      return `${parsed.y}-${m}-${d}`;
    }
  }
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    return raw.toISOString().slice(0, 10);
  }
  return '';
}

function parseSpreadsheetRows(buffer, fileName) {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.csv')) {
    const text = buffer.toString('utf8');
    const result = Papa.parse(text, {
      header: true,
      skipEmptyLines: true,
      transformHeader: (h) => h.trim(),
    });
    if (result.errors.length > 0 && result.data.length === 0) {
      throw new ValidationError('Failed to parse CSV file', result.errors);
    }
    return result.data;
  }

  const workbook = XLSX.read(buffer, { type: 'buffer', cellDates: false });
  const firstSheet = workbook.SheetNames[0];
  if (!firstSheet) {
    throw new ValidationError('Uploaded workbook contains no sheets');
  }
  const sheet = workbook.Sheets[firstSheet];
  if (!sheet) {
    throw new ValidationError('Worksheet could not be read');
  }
  return XLSX.utils.sheet_to_json(sheet, { defval: '' });
}

export class EmployeeService {
  constructor(
    employeeRepo = new EmployeeRepository(),
    companyRepo = new CompanyRepository(),
    auditService = new AuditService(),
  ) {
    this.employeeRepo = employeeRepo;
    this.companyRepo = companyRepo;
    this.auditService = auditService;
  }

  async listEmployees(auth, companyId, filter = {}) {
    const rows = await this.employeeRepo.listScoped(auth, companyId, filter);
    return rows.map((r) => mapEmployeeToDTO(r, false));
  }

  async getEmployee(auth, companyId, employeeId) {
    const row = await this.employeeRepo.findByIdScoped(auth, companyId, employeeId);
    if (!row) {
      throw new NotFoundError('Employee');
    }
    const canViewUan = auth.role === 'ADMIN' || auth.role === 'CONSULTANT';
    return mapEmployeeToDTO(row, canViewUan);
  }

  async createEmployee(auth, companyId, input) {
    const branch = await this.companyRepo.findBranchById(auth, companyId, input.branchId);
    if (!branch) {
      throw new ValidationError('Branch does not belong to this company');
    }

    const existingCode = await this.employeeRepo.findByCodeScoped(
      auth,
      companyId,
      input.employeeCode,
    );
    if (existingCode) {
      throw new ConflictError(`Employee code "${input.employeeCode}" already exists`);
    }

    if (input.uan) {
      const uanHash = hashForLookup(input.uan);
      if (uanHash) {
        const existingUan = await this.employeeRepo.findByUanHashScoped(auth, companyId, uanHash);
        if (existingUan) {
          throw new ConflictError('An employee with this UAN already exists in this company');
        }
      }
    }

    const created = await this.employeeRepo.createEmployee(auth, companyId, input);

    await this.auditService.record({
      auth,
      companyId,
      action: 'EMPLOYEE_CREATE',
      entityType: 'employee',
      entityId: created.id,
      newValue: {
        employeeCode: created.employeeCode,
        name: created.name,
        branchId: created.branchId,
        status: created.status,
      },
    });

    return mapEmployeeToDTO(created, false);
  }

  async updateEmployee(auth, companyId, employeeId, input) {
    const existing = await this.employeeRepo.findByIdScoped(auth, companyId, employeeId);
    if (!existing) {
      throw new NotFoundError('Employee');
    }

    if (input.branchId) {
      const branch = await this.companyRepo.findBranchById(auth, companyId, input.branchId);
      if (!branch) {
        throw new ValidationError('Branch does not belong to this company');
      }
    }

    const updated = await this.employeeRepo.updateEmployee(auth, companyId, employeeId, input);
    if (!updated) {
      throw new NotFoundError('Employee');
    }

    await this.auditService.record({
      auth,
      companyId,
      action: 'EMPLOYEE_UPDATE',
      entityType: 'employee',
      entityId: employeeId,
      oldValue: {
        name: existing.name,
        branchId: existing.branchId,
        status: existing.status,
        pfApplicable: existing.pfApplicable,
        esiApplicable: existing.esiApplicable,
      },
      newValue: {
        name: updated.name,
        branchId: updated.branchId,
        status: updated.status,
        pfApplicable: updated.pfApplicable,
        esiApplicable: updated.esiApplicable,
      },
    });

    return mapEmployeeToDTO(updated, false);
  }

  async processExit(auth, companyId, employeeId, input) {
    const existing = await this.employeeRepo.findByIdScoped(auth, companyId, employeeId);
    if (!existing) {
      throw new NotFoundError('Employee');
    }
    if (input.doe < existing.doj) {
      throw new ValidationError('Date of exit cannot be earlier than date of joining');
    }

    const updated = await this.employeeRepo.updateEmployee(auth, companyId, employeeId, {
      status: 'EXITED',
      doe: input.doe,
      exitReason: input.exitReason,
    });

    if (!updated) {
      throw new NotFoundError('Employee');
    }

    await this.auditService.record({
      auth,
      companyId,
      action: 'EMPLOYEE_EXIT',
      entityType: 'employee',
      entityId: employeeId,
      oldValue: { status: existing.status, doe: existing.doe },
      newValue: { status: updated.status, doe: updated.doe, exitReason: updated.exitReason },
      reason: input.exitReason,
    });

    return mapEmployeeToDTO(updated, false);
  }

  async bulkImport(auth, companyId, fileBuffer, fileName) {
    const companyBranches = await this.companyRepo.listBranches(auth, companyId);
    const branchByCode = new Map(companyBranches.map((b) => [b.code.toUpperCase(), b.id]));
    const defaultBranchId =
      companyBranches.find((b) => b.isHeadOffice)?.id ?? companyBranches[0]?.id;

    if (!defaultBranchId) {
      throw new ValidationError('Company has no branches configured');
    }

    const rawRows = parseSpreadsheetRows(fileBuffer, fileName);
    const errors = [];
    let importedCount = 0;

    for (let i = 0; i < rawRows.length; i++) {
      const rowNum = i + 2;
      const raw = rawRows[i] ?? {};

      const pick = (...keys) => {
        for (const k of keys) {
          if (raw[k] !== undefined && raw[k] !== '') return raw[k];
          const foundKey = Object.keys(raw).find(
            (rk) => rk.trim().toLowerCase() === k.toLowerCase(),
          );
          if (foundKey && raw[foundKey] !== undefined && raw[foundKey] !== '') {
            return raw[foundKey];
          }
        }
        return undefined;
      };

      const employeeCode = String(pick('employee_code', 'employeeCode', 'Emp Code') ?? '').trim();
      const branchCode = String(pick('branch_code', 'branchCode', 'Branch') ?? '')
        .trim()
        .toUpperCase();
      const resolvedBranchId = branchCode ? branchByCode.get(branchCode) : defaultBranchId;

      if (!resolvedBranchId) {
        errors.push({
          rowNumber: rowNum,
          employeeCode: employeeCode || undefined,
          errors: [`Unknown branch code "${branchCode}"`],
        });
        continue;
      }

      const candidate = {
        branchId: resolvedBranchId,
        employeeCode,
        name: String(pick('name', 'Employee Name', 'full_name') ?? '').trim(),
        fatherOrSpouseName: String(
          pick('father_or_spouse_name', 'fatherOrSpouseName', 'Father/Spouse Name') ?? '',
        ).trim(),
        gender: String(pick('gender', 'Gender') ?? 'MALE')
          .trim()
          .toUpperCase(),
        dob: normalizeDateCell(pick('dob', 'DOB', 'Date of Birth')),
        doj: normalizeDateCell(pick('doj', 'DOJ', 'Date of Joining')),
        uan: String(pick('uan', 'UAN') ?? '').trim(),
        esiIpNumber: String(pick('esi_ip_number', 'esiIpNumber', 'IP Number') ?? '').trim(),
        bankName: String(pick('bank_name', 'bankName', 'Bank Name') ?? '').trim(),
        bankIfsc: String(pick('bank_ifsc', 'bankIfsc', 'IFSC') ?? '')
          .trim()
          .toUpperCase(),
        bankAccountNumber: String(
          pick('bank_account_number', 'bankAccountNumber', 'Account No') ?? '',
        ).trim(),
        pfApplicable: normalizeBoolean(pick('pf_applicable', 'pfApplicable', 'PF'), true),
        esiApplicable: normalizeBoolean(pick('esi_applicable', 'esiApplicable', 'ESI'), false),
        pfOnActualWages: normalizeBoolean(
          pick('pf_on_actual_wages', 'pfOnActualWages'),
          false,
        ),
        isInternationalWorker: normalizeBoolean(
          pick('is_international_worker', 'isInternationalWorker'),
          false,
        ),
        ptApplicable: normalizeBoolean(pick('pt_applicable', 'ptApplicable', 'PT'), true),
      };

      const parsed = createEmployeeSchema.safeParse(candidate);
      if (!parsed.success) {
        errors.push({
          rowNumber: rowNum,
          employeeCode: employeeCode || undefined,
          errors: parsed.error.issues.map((iss) => `${iss.path.join('.')}: ${iss.message}`),
        });
        continue;
      }

      try {
        const existingCode = await this.employeeRepo.findByCodeScoped(
          auth,
          companyId,
          parsed.data.employeeCode,
        );
        if (existingCode) {
          errors.push({
            rowNumber: rowNum,
            employeeCode: parsed.data.employeeCode,
            errors: [`Duplicate employee code "${parsed.data.employeeCode}"`],
          });
          continue;
        }

        if (parsed.data.uan) {
          const uanHash = hashForLookup(parsed.data.uan);
          if (uanHash) {
            const dupUan = await this.employeeRepo.findByUanHashScoped(auth, companyId, uanHash);
            if (dupUan) {
              errors.push({
                rowNumber: rowNum,
                employeeCode: parsed.data.employeeCode,
                errors: ['Duplicate UAN already registered in this company'],
              });
              continue;
            }
          }
        }

        await this.employeeRepo.createEmployee(auth, companyId, parsed.data);
        importedCount++;
      } catch (err) {
        errors.push({
          rowNumber: rowNum,
          employeeCode: parsed.data.employeeCode,
          errors: [err instanceof Error ? err.message : 'Unexpected import error'],
        });
      }
    }

    await this.auditService.record({
      auth,
      companyId,
      action: 'EMPLOYEE_BULK_IMPORT',
      entityType: 'employee',
      entityId: companyId,
      newValue: {
        fileName,
        totalRows: rawRows.length,
        importedCount,
        skippedCount: errors.length,
      },
    });

    return {
      totalRows: rawRows.length,
      importedCount,
      skippedCount: errors.length,
      errors,
    };
  }
}
