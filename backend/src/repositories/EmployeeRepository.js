import { and, asc, eq, ilike, or } from 'drizzle-orm';
import {
  decryptSensitive,
  encryptSensitive,
  extractLast4,
  hashForLookup,
  maskWithLast4,
} from '../config/crypto.js';
import { employees } from '../db/schema/index.js';
import { ScopedRepository } from './ScopedRepository.js';

export function mapEmployeeToDTO(row, includeSensitiveUan = false) {
  return {
    id: row.id,
    companyId: row.companyId,
    branchId: row.branchId,
    employeeCode: row.employeeCode,
    name: row.name,
    fatherOrSpouseName: row.fatherOrSpouseName,
    gender: row.gender,
    dob: row.dob,
    doj: row.doj,
    doe: row.doe,
    exitReason: row.exitReason,
    uanMasked: maskWithLast4(row.uanLast4, 12),
    ...(includeSensitiveUan ? { uan: decryptSensitive(row.uanEncrypted) } : {}),
    esiIpNumber: row.esiIpNumber,
    bankName: row.bankName,
    bankIfsc: row.bankIfsc,
    bankAccountMasked: maskWithLast4(row.bankAccountLast4, 12),
    status: row.status,
    pfApplicable: row.pfApplicable,
    esiApplicable: row.esiApplicable,
    pfOnActualWages: row.pfOnActualWages,
    isInternationalWorker: row.isInternationalWorker,
    ptApplicable: row.ptApplicable,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export class EmployeeRepository extends ScopedRepository {
  constructor(db) {
    super(db);
  }

  async listScoped(auth, companyId, filter = {}) {
    this.assertCompanyAccess(auth, companyId);
    const conditions = [
      eq(employees.companyId, companyId),
      this.companyScope(auth, employees.companyId),
    ];

    if (filter.status) {
      conditions.push(eq(employees.status, filter.status));
    }
    if (filter.branchId) {
      conditions.push(eq(employees.branchId, filter.branchId));
    }
    if (filter.search) {
      const pattern = `%${filter.search}%`;
      const searchCond = or(
        ilike(employees.employeeCode, pattern),
        ilike(employees.name, pattern),
        ilike(employees.esiIpNumber, pattern),
      );
      if (searchCond) {
        conditions.push(searchCond);
      }
    }

    return this.db
      .select()
      .from(employees)
      .where(and(...conditions))
      .orderBy(asc(employees.employeeCode));
  }

  async findByIdScoped(auth, companyId, employeeId) {
    this.assertCompanyAccess(auth, companyId);
    const rows = await this.db
      .select()
      .from(employees)
      .where(
        and(
          eq(employees.id, employeeId),
          eq(employees.companyId, companyId),
          this.companyScope(auth, employees.companyId),
        ),
      )
      .limit(1);
    return rows[0] ?? null;
  }

  async findByCodeScoped(auth, companyId, employeeCode) {
    this.assertCompanyAccess(auth, companyId);
    const rows = await this.db
      .select()
      .from(employees)
      .where(
        and(
          eq(employees.companyId, companyId),
          eq(employees.employeeCode, employeeCode),
          this.companyScope(auth, employees.companyId),
        ),
      )
      .limit(1);
    return rows[0] ?? null;
  }

  async findByUanHashScoped(auth, companyId, uanHash) {
    this.assertCompanyAccess(auth, companyId);
    const rows = await this.db
      .select()
      .from(employees)
      .where(
        and(
          eq(employees.companyId, companyId),
          eq(employees.uanHash, uanHash),
          this.companyScope(auth, employees.companyId),
        ),
      )
      .limit(1);
    return rows[0] ?? null;
  }

  async listExistingIdentifiersScoped(auth, companyId) {
    this.assertCompanyAccess(auth, companyId);
    return this.db
      .select({
        employeeCode: employees.employeeCode,
        uanHash: employees.uanHash,
      })
      .from(employees)
      .where(and(eq(employees.companyId, companyId), this.companyScope(auth, employees.companyId)));
  }

  buildEmployeeValues(companyId, input) {
    const uan = input.uan ? input.uan.trim() : null;
    const bankAcc = input.bankAccountNumber ? input.bankAccountNumber.trim() : null;
    const aadhaar = input.aadhaar ? input.aadhaar.trim() : null;
    const pan = input.pan ? input.pan.trim().toUpperCase() : null;

    return {
      companyId,
      branchId: input.branchId,
      employeeCode: input.employeeCode,
      name: input.name,
      fatherOrSpouseName: input.fatherOrSpouseName || null,
      gender: input.gender,
      dob: input.dob,
      doj: input.doj,
      doe: input.doe ?? null,
      exitReason: input.exitReason ?? null,
      uanEncrypted: encryptSensitive(uan),
      uanHash: hashForLookup(uan),
      uanLast4: extractLast4(uan),
      esiIpNumber: input.esiIpNumber || null,
      bankName: input.bankName || null,
      bankIfsc: input.bankIfsc || null,
      bankAccountEncrypted: encryptSensitive(bankAcc),
      bankAccountLast4: extractLast4(bankAcc),
      aadhaarEncrypted: encryptSensitive(aadhaar),
      aadhaarHash: hashForLookup(aadhaar),
      panEncrypted: encryptSensitive(pan),
      status: input.status,
      pfApplicable: input.pfApplicable,
      esiApplicable: input.esiApplicable,
      pfOnActualWages: input.pfOnActualWages,
      isInternationalWorker: input.isInternationalWorker,
      ptApplicable: input.ptApplicable,
    };
  }

  async createEmployee(auth, companyId, input) {
    this.assertCompanyAccess(auth, companyId);

    const [created] = await this.db
      .insert(employees)
      .values(this.buildEmployeeValues(companyId, input))
      .returning();

    if (!created) {
      throw new Error('Failed to create employee');
    }
    return created;
  }

  async createEmployeesBulk(auth, companyId, inputs) {
    this.assertCompanyAccess(auth, companyId);
    if (inputs.length === 0) return [];
    return this.db
      .insert(employees)
      .values(inputs.map((input) => this.buildEmployeeValues(companyId, input)))
      .returning();
  }

  async updateEmployee(auth, companyId, employeeId, input) {
    this.assertCompanyAccess(auth, companyId);

    const payload = { updatedAt: new Date() };
    if (input.branchId !== undefined) payload.branchId = input.branchId;
    if (input.employeeCode !== undefined) payload.employeeCode = input.employeeCode;
    if (input.name !== undefined) payload.name = input.name;
    if (input.fatherOrSpouseName !== undefined) {
      payload.fatherOrSpouseName = input.fatherOrSpouseName || null;
    }
    if (input.gender !== undefined) payload.gender = input.gender;
    if (input.dob !== undefined) payload.dob = input.dob;
    if (input.doj !== undefined) payload.doj = input.doj;
    if (input.doe !== undefined) payload.doe = input.doe;
    if (input.exitReason !== undefined) payload.exitReason = input.exitReason;
    if (input.uan !== undefined) {
      const uan = input.uan ? input.uan.trim() : null;
      payload.uanEncrypted = encryptSensitive(uan);
      payload.uanHash = hashForLookup(uan);
      payload.uanLast4 = extractLast4(uan);
    }
    if (input.esiIpNumber !== undefined) payload.esiIpNumber = input.esiIpNumber || null;
    if (input.bankName !== undefined) payload.bankName = input.bankName || null;
    if (input.bankIfsc !== undefined) payload.bankIfsc = input.bankIfsc || null;
    if (input.bankAccountNumber !== undefined) {
      const bankAcc = input.bankAccountNumber ? input.bankAccountNumber.trim() : null;
      payload.bankAccountEncrypted = encryptSensitive(bankAcc);
      payload.bankAccountLast4 = extractLast4(bankAcc);
    }
    if (input.aadhaar !== undefined) {
      const aadhaar = input.aadhaar ? input.aadhaar.trim() : null;
      payload.aadhaarEncrypted = encryptSensitive(aadhaar);
      payload.aadhaarHash = hashForLookup(aadhaar);
    }
    if (input.pan !== undefined) {
      const pan = input.pan ? input.pan.trim().toUpperCase() : null;
      payload.panEncrypted = encryptSensitive(pan);
    }
    if (input.status !== undefined) payload.status = input.status;
    if (input.pfApplicable !== undefined) payload.pfApplicable = input.pfApplicable;
    if (input.esiApplicable !== undefined) payload.esiApplicable = input.esiApplicable;
    if (input.pfOnActualWages !== undefined) payload.pfOnActualWages = input.pfOnActualWages;
    if (input.isInternationalWorker !== undefined) {
      payload.isInternationalWorker = input.isInternationalWorker;
    }
    if (input.ptApplicable !== undefined) payload.ptApplicable = input.ptApplicable;

    const rows = await this.db
      .update(employees)
      .set(payload)
      .where(
        and(
          eq(employees.id, employeeId),
          eq(employees.companyId, companyId),
          this.companyScope(auth, employees.companyId),
        ),
      )
      .returning();

    return rows[0] ?? null;
  }
}
