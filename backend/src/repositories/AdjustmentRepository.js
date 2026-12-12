import { and, desc, eq } from 'drizzle-orm';
import { employees, monthlyAdjustments } from '../db/schema/index.js';
import { ScopedRepository } from './ScopedRepository.js';

export class AdjustmentRepository extends ScopedRepository {
  constructor(db) {
    super(db);
  }

  async listForRun(auth, companyId, payrollRunId) {
    this.assertCompanyAccess(auth, companyId);
    return this.db
      .select({
        id: monthlyAdjustments.id,
        companyId: monthlyAdjustments.companyId,
        payrollRunId: monthlyAdjustments.payrollRunId,
        employeeId: monthlyAdjustments.employeeId,
        employeeCode: employees.employeeCode,
        employeeName: employees.name,
        type: monthlyAdjustments.type,
        description: monthlyAdjustments.description,
        amount: monthlyAdjustments.amount,
        countsForEpf: monthlyAdjustments.countsForEpf,
        countsForEsi: monthlyAdjustments.countsForEsi,
        countsForPt: monthlyAdjustments.countsForPt,
        createdAt: monthlyAdjustments.createdAt,
      })
      .from(monthlyAdjustments)
      .innerJoin(employees, eq(monthlyAdjustments.employeeId, employees.id))
      .where(
        and(
          eq(monthlyAdjustments.companyId, companyId),
          eq(monthlyAdjustments.payrollRunId, payrollRunId),
          this.companyScope(auth, monthlyAdjustments.companyId),
        ),
      )
      .orderBy(desc(monthlyAdjustments.createdAt));
  }

  async findByIdScoped(auth, companyId, adjustmentId) {
    this.assertCompanyAccess(auth, companyId);
    const rows = await this.db
      .select()
      .from(monthlyAdjustments)
      .where(
        and(
          eq(monthlyAdjustments.id, adjustmentId),
          eq(monthlyAdjustments.companyId, companyId),
          this.companyScope(auth, monthlyAdjustments.companyId),
        ),
      )
      .limit(1);
    return rows[0] ?? null;
  }

  async createAdjustment(auth, companyId, input) {
    this.assertCompanyAccess(auth, companyId);
    const [created] = await this.db
      .insert(monthlyAdjustments)
      .values({
        companyId,
        payrollRunId: input.payrollRunId,
        employeeId: input.employeeId,
        type: input.type,
        description: input.description,
        amount: input.amount,
        countsForEpf: input.countsForEpf,
        countsForEsi: input.countsForEsi,
        countsForPt: input.countsForPt,
        createdBy: auth.userId,
      })
      .returning();
    return created;
  }

  async deleteAdjustment(auth, companyId, adjustmentId) {
    this.assertCompanyAccess(auth, companyId);
    const rows = await this.db
      .delete(monthlyAdjustments)
      .where(
        and(
          eq(monthlyAdjustments.id, adjustmentId),
          eq(monthlyAdjustments.companyId, companyId),
          this.companyScope(auth, monthlyAdjustments.companyId),
        ),
      )
      .returning();
    return rows[0] ?? null;
  }
}
