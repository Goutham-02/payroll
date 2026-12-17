import { and, asc, desc, eq, inArray, isNull, lte, or, sql } from 'drizzle-orm';
import {
  employeeSalaries,
  employeeSalaryComponents,
  esiContributionPeriods,
  payrollLines,
  payrollRuns,
  salaryComponents,
} from '../db/schema/index.js';
import { ScopedRepository } from './ScopedRepository.js';

export class PayrollRepository extends ScopedRepository {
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

  async findPreviousRun(auth, companyId, month, year) {
    this.assertCompanyAccess(auth, companyId);
    const runs = await this.db
      .select()
      .from(payrollRuns)
      .where(and(eq(payrollRuns.companyId, companyId), this.companyScope(auth, payrollRuns.companyId)))
      .orderBy(desc(payrollRuns.year), desc(payrollRuns.month));

    const targetPeriod = year * 12 + month;
    return runs.find((r) => r.year * 12 + r.month < targetPeriod) ?? null;
  }

  async listRunsForCompany(auth, companyId) {
    this.assertCompanyAccess(auth, companyId);
    return this.db
      .select()
      .from(payrollRuns)
      .where(and(eq(payrollRuns.companyId, companyId), this.companyScope(auth, payrollRuns.companyId)))
      .orderBy(desc(payrollRuns.year), desc(payrollRuns.month));
  }

  async listLinesForRun(auth, companyId, payrollRunId) {
    this.assertCompanyAccess(auth, companyId);
    return this.db
      .select()
      .from(payrollLines)
      .where(
        and(
          eq(payrollLines.companyId, companyId),
          eq(payrollLines.payrollRunId, payrollRunId),
          this.companyScope(auth, payrollLines.companyId),
        ),
      )
      .orderBy(asc(payrollLines.employeeCode));
  }

  async findLineById(auth, companyId, lineId) {
    this.assertCompanyAccess(auth, companyId);
    const rows = await this.db
      .select()
      .from(payrollLines)
      .where(
        and(
          eq(payrollLines.id, lineId),
          eq(payrollLines.companyId, companyId),
          this.companyScope(auth, payrollLines.companyId),
        ),
      )
      .limit(1);
    return rows[0] ?? null;
  }

  async listActiveSalariesAsOf(auth, companyId, asOfDate) {
    this.assertCompanyAccess(auth, companyId);
    const salaries = await this.db
      .select()
      .from(employeeSalaries)
      .where(
        and(
          eq(employeeSalaries.companyId, companyId),
          lte(employeeSalaries.effectiveFrom, asOfDate),
          or(isNull(employeeSalaries.effectiveTo), lte(asOfDate, employeeSalaries.effectiveTo)),
          this.companyScope(auth, employeeSalaries.companyId),
        ),
      )
      .orderBy(desc(employeeSalaries.effectiveFrom));

    if (salaries.length === 0) return new Map();

    // Pick most recent effective salary per employee
    const latestByEmp = new Map();
    for (const s of salaries) {
      if (!latestByEmp.has(s.employeeId)) {
        latestByEmp.set(s.employeeId, s);
      }
    }

    const salaryIds = [...latestByEmp.values()].map((s) => s.id);
    const compRows = await this.db
      .select({
        employeeSalaryId: employeeSalaryComponents.employeeSalaryId,
        componentId: employeeSalaryComponents.componentId,
        amount: employeeSalaryComponents.amount,
        code: salaryComponents.code,
        name: salaryComponents.name,
        type: salaryComponents.type,
        countsForEpfWage: salaryComponents.countsForEpfWage,
        countsForEsiWage: salaryComponents.countsForEsiWage,
        countsForPtWage: salaryComponents.countsForPtWage,
        isProRata: salaryComponents.isProRata,
      })
      .from(employeeSalaryComponents)
      .innerJoin(salaryComponents, eq(employeeSalaryComponents.componentId, salaryComponents.id))
      .where(
        and(
          eq(employeeSalaryComponents.companyId, companyId),
          inArray(employeeSalaryComponents.employeeSalaryId, salaryIds),
        ),
      )
      .orderBy(asc(salaryComponents.displayOrder));

    const compsBySalaryId = new Map();
    for (const row of compRows) {
      const list = compsBySalaryId.get(row.employeeSalaryId) ?? [];
      list.push(row);
      compsBySalaryId.set(row.employeeSalaryId, list);
    }

    const result = new Map();
    for (const [empId, sal] of latestByEmp.entries()) {
      result.set(empId, { ...sal, components: compsBySalaryId.get(sal.id) ?? [] });
    }
    return result;
  }

  async listEsiPeriods(auth, companyId, periodType, periodYear) {
    this.assertCompanyAccess(auth, companyId);
    return this.db
      .select()
      .from(esiContributionPeriods)
      .where(
        and(
          eq(esiContributionPeriods.companyId, companyId),
          eq(esiContributionPeriods.periodType, periodType),
          eq(esiContributionPeriods.periodYear, periodYear),
          this.companyScope(auth, esiContributionPeriods.companyId),
        ),
      );
  }

  async saveCalculatedRun(
    auth,
    companyId,
    payrollRunId,
    { lines, totals, statutorySnapshotJson, esiPeriodUpserts },
  ) {
    this.assertCompanyAccess(auth, companyId);

    return this.db.transaction(async (tx) => {
      await tx
        .delete(payrollLines)
        .where(
          and(
            eq(payrollLines.companyId, companyId),
            eq(payrollLines.payrollRunId, payrollRunId),
          ),
        );

      let insertedLines = [];
      if (lines.length > 0) {
        insertedLines = await tx
          .insert(payrollLines)
          .values(
            lines.map((l) => ({
              companyId,
              payrollRunId,
              ...l,
            })),
          )
          .returning();
      }

      if (esiPeriodUpserts.length > 0) {
        await tx
          .insert(esiContributionPeriods)
          .values(
            esiPeriodUpserts.map((ep) => ({
              companyId,
              employeeId: ep.employeeId,
              periodType: ep.periodType,
              periodYear: ep.periodYear,
              periodStart: ep.periodStart,
              periodEnd: ep.periodEnd,
              isEligibleAtStart: ep.isEligibleAtStart,
              initialEsiWage: ep.initialEsiWage,
              crossedCeilingInMonth: ep.crossedCeilingInMonth,
            })),
          )
          .onConflictDoUpdate({
            target: [
              esiContributionPeriods.companyId,
              esiContributionPeriods.employeeId,
              esiContributionPeriods.periodType,
              esiContributionPeriods.periodYear,
            ],
            set: {
              crossedCeilingInMonth: sql`excluded.crossed_ceiling_in_month`,
              updatedAt: new Date(),
            },
          });
      }

      const [updatedRun] = await tx
        .update(payrollRuns)
        .set({
          status: 'CALCULATED',
          totalEmployees: totals.totalEmployees,
          totalGross: totals.totalGross,
          totalDeductions: totals.totalDeductions,
          totalNetPay: totals.totalNetPay,
          totalEmployerCost: totals.totalEmployerCost,
          statutorySnapshotJson,
          calculatedAt: new Date(),
          calculatedBy: auth.userId,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(payrollRuns.id, payrollRunId),
            eq(payrollRuns.companyId, companyId),
            this.companyScope(auth, payrollRuns.companyId),
          ),
        )
        .returning();

      return { run: updatedRun, lines: insertedLines };
    });
  }

  async updateRunStatus(auth, companyId, payrollRunId, setFields) {
    this.assertCompanyAccess(auth, companyId);
    const [updated] = await txOrDbUpdate(this.db, auth, this.companyScope.bind(this), companyId, payrollRunId, setFields);
    return updated ?? null;
  }
}

async function txOrDbUpdate(db, auth, companyScope, companyId, payrollRunId, setFields) {
  return db
    .update(payrollRuns)
    .set({ ...setFields, updatedAt: new Date() })
    .where(
      and(
        eq(payrollRuns.id, payrollRunId),
        eq(payrollRuns.companyId, companyId),
        companyScope(auth, payrollRuns.companyId),
      ),
    )
    .returning();
}
