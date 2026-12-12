import { and, asc, desc, eq } from 'drizzle-orm';
import {
  attendanceEntries,
  attendanceImportTemplates,
  payrollRuns,
} from '../db/schema/index.js';
import { ScopedRepository } from './ScopedRepository.js';

export class AttendanceRepository extends ScopedRepository {
  constructor(db) {
    super(db);
  }

  async findRun(auth, companyId, month, year) {
    this.assertCompanyAccess(auth, companyId);
    const rows = await this.db
      .select()
      .from(payrollRuns)
      .where(
        and(
          eq(payrollRuns.companyId, companyId),
          eq(payrollRuns.month, month),
          eq(payrollRuns.year, year),
          this.companyScope(auth, payrollRuns.companyId),
        ),
      )
      .limit(1);
    return rows[0] ?? null;
  }

  async findRunById(auth, companyId, payrollRunId) {
    this.assertCompanyAccess(auth, companyId);
    const rows = await this.db
      .select()
      .from(payrollRuns)
      .where(
        and(
          eq(payrollRuns.id, payrollRunId),
          eq(payrollRuns.companyId, companyId),
          this.companyScope(auth, payrollRuns.companyId),
        ),
      )
      .limit(1);
    return rows[0] ?? null;
  }

  async ensureDraftRun(auth, companyId, month, year, daysInMonth) {
    this.assertCompanyAccess(auth, companyId);
    const existing = await this.findRun(auth, companyId, month, year);
    if (existing) {
      return existing;
    }
    const [created] = await this.db
      .insert(payrollRuns)
      .values({
        companyId,
        month,
        year,
        status: 'DRAFT',
        daysInMonth,
      })
      .returning();
    return created;
  }

  async listEntriesForRun(auth, companyId, payrollRunId) {
    this.assertCompanyAccess(auth, companyId);
    return this.db
      .select()
      .from(attendanceEntries)
      .where(
        and(
          eq(attendanceEntries.companyId, companyId),
          eq(attendanceEntries.payrollRunId, payrollRunId),
          this.companyScope(auth, attendanceEntries.companyId),
        ),
      );
  }

  async upsertEntries(auth, companyId, payrollRunId, entries) {
    this.assertCompanyAccess(auth, companyId);
    if (entries.length === 0) return [];

    return this.db.transaction(async (tx) => {
      const results = [];
      for (const entry of entries) {
        const [saved] = await tx
          .insert(attendanceEntries)
          .values({
            companyId,
            payrollRunId,
            employeeId: entry.employeeId,
            daysInMonth: entry.daysInMonth,
            presentDays: entry.presentDays,
            paidLeaveDays: entry.paidLeaveDays,
            weeklyOffDays: entry.weeklyOffDays,
            holidayDays: entry.holidayDays,
            lopDays: entry.lopDays,
            otHours: entry.otHours,
            ncpDays: entry.ncpDays,
            payableDays: entry.payableDays,
            esiZeroWageReasonCode: entry.esiZeroWageReasonCode ?? null,
            source: entry.source,
          })
          .onConflictDoUpdate({
            target: [attendanceEntries.payrollRunId, attendanceEntries.employeeId],
            set: {
              daysInMonth: entry.daysInMonth,
              presentDays: entry.presentDays,
              paidLeaveDays: entry.paidLeaveDays,
              weeklyOffDays: entry.weeklyOffDays,
              holidayDays: entry.holidayDays,
              lopDays: entry.lopDays,
              otHours: entry.otHours,
              ncpDays: entry.ncpDays,
              payableDays: entry.payableDays,
              esiZeroWageReasonCode: entry.esiZeroWageReasonCode ?? null,
              source: entry.source,
              updatedAt: new Date(),
            },
          })
          .returning();
        results.push(saved);
      }
      return results;
    });
  }

  async listTemplates(auth, companyId) {
    this.assertCompanyAccess(auth, companyId);
    return this.db
      .select()
      .from(attendanceImportTemplates)
      .where(
        and(
          eq(attendanceImportTemplates.companyId, companyId),
          this.companyScope(auth, attendanceImportTemplates.companyId),
        ),
      )
      .orderBy(desc(attendanceImportTemplates.isDefault), asc(attendanceImportTemplates.name));
  }

  async saveTemplate(auth, companyId, { name, columnMapping, headerRowIndex, isDefault }) {
    this.assertCompanyAccess(auth, companyId);
    return this.db.transaction(async (tx) => {
      if (isDefault) {
        await tx
          .update(attendanceImportTemplates)
          .set({ isDefault: false, updatedAt: new Date() })
          .where(eq(attendanceImportTemplates.companyId, companyId));
      }

      const [saved] = await tx
        .insert(attendanceImportTemplates)
        .values({
          companyId,
          name,
          columnMapping,
          headerRowIndex,
          isDefault,
        })
        .onConflictDoUpdate({
          target: [attendanceImportTemplates.companyId, attendanceImportTemplates.name],
          set: {
            columnMapping,
            headerRowIndex,
            isDefault,
            updatedAt: new Date(),
          },
        })
        .returning();
      return saved;
    });
  }
}
