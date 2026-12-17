import { and, asc, desc, eq, inArray, isNull, lte, or } from 'drizzle-orm';
import {
  employeeSalaries,
  employeeSalaryComponents,
  salaryComponents,
  salaryStructureComponents,
  salaryStructures,
} from '../db/schema/index.js';
import { ScopedRepository } from './ScopedRepository.js';

export class SalaryRepository extends ScopedRepository {
  constructor(db) {
    super(db);
  }

  async listComponents(auth, companyId) {
    this.assertCompanyAccess(auth, companyId);
    return this.db
      .select()
      .from(salaryComponents)
      .where(
        and(
          eq(salaryComponents.companyId, companyId),
          this.companyScope(auth, salaryComponents.companyId),
        ),
      )
      .orderBy(asc(salaryComponents.displayOrder), asc(salaryComponents.code));
  }

  async findComponentsByIds(auth, companyId, componentIds) {
    this.assertCompanyAccess(auth, companyId);
    if (componentIds.length === 0) return [];
    return this.db
      .select()
      .from(salaryComponents)
      .where(
        and(
          eq(salaryComponents.companyId, companyId),
          inArray(salaryComponents.id, componentIds),
          this.companyScope(auth, salaryComponents.companyId),
        ),
      );
  }

  async findComponentById(auth, companyId, componentId) {
    this.assertCompanyAccess(auth, companyId);
    const rows = await this.db
      .select()
      .from(salaryComponents)
      .where(
        and(
          eq(salaryComponents.id, componentId),
          eq(salaryComponents.companyId, companyId),
          this.companyScope(auth, salaryComponents.companyId),
        ),
      )
      .limit(1);
    return rows[0] ?? null;
  }

  async createComponent(auth, companyId, input) {
    this.assertCompanyAccess(auth, companyId);
    const [created] = await this.db
      .insert(salaryComponents)
      .values({
        companyId,
        code: input.code,
        name: input.name,
        type: input.type,
        countsForEpfWage: input.countsForEpfWage,
        countsForEsiWage: input.countsForEsiWage,
        countsForPtWage: input.countsForPtWage,
        isFixed: input.isFixed,
        isProRata: input.isProRata,
        formulaType: input.formulaType,
        formulaValue: input.formulaValue ?? null,
        displayOrder: input.displayOrder,
      })
      .returning();
    return created;
  }

  async updateComponent(auth, companyId, componentId, input) {
    this.assertCompanyAccess(auth, companyId);
    const payload = { updatedAt: new Date() };
    if (input.code !== undefined) payload.code = input.code;
    if (input.name !== undefined) payload.name = input.name;
    if (input.type !== undefined) payload.type = input.type;
    if (input.countsForEpfWage !== undefined) payload.countsForEpfWage = input.countsForEpfWage;
    if (input.countsForEsiWage !== undefined) payload.countsForEsiWage = input.countsForEsiWage;
    if (input.countsForPtWage !== undefined) payload.countsForPtWage = input.countsForPtWage;
    if (input.isFixed !== undefined) payload.isFixed = input.isFixed;
    if (input.isProRata !== undefined) payload.isProRata = input.isProRata;
    if (input.formulaType !== undefined) payload.formulaType = input.formulaType;
    if (input.formulaValue !== undefined) payload.formulaValue = input.formulaValue;
    if (input.displayOrder !== undefined) payload.displayOrder = input.displayOrder;
    if (input.isActive !== undefined) payload.isActive = input.isActive;

    const rows = await this.db
      .update(salaryComponents)
      .set(payload)
      .where(
        and(
          eq(salaryComponents.id, componentId),
          eq(salaryComponents.companyId, companyId),
          this.companyScope(auth, salaryComponents.companyId),
        ),
      )
      .returning();
    return rows[0] ?? null;
  }

  async listStructures(auth, companyId) {
    this.assertCompanyAccess(auth, companyId);
    const structures = await this.db
      .select()
      .from(salaryStructures)
      .where(
        and(
          eq(salaryStructures.companyId, companyId),
          this.companyScope(auth, salaryStructures.companyId),
        ),
      )
      .orderBy(asc(salaryStructures.name));

    if (structures.length === 0) return [];

    const items = await this.db
      .select({
        id: salaryStructureComponents.id,
        structureId: salaryStructureComponents.structureId,
        componentId: salaryStructureComponents.componentId,
        defaultAmount: salaryStructureComponents.defaultAmount,
        formulaType: salaryStructureComponents.formulaType,
        formulaValue: salaryStructureComponents.formulaValue,
        componentCode: salaryComponents.code,
        componentName: salaryComponents.name,
        componentType: salaryComponents.type,
      })
      .from(salaryStructureComponents)
      .innerJoin(salaryComponents, eq(salaryStructureComponents.componentId, salaryComponents.id))
      .where(
        and(
          eq(salaryStructureComponents.companyId, companyId),
          this.companyScope(auth, salaryStructureComponents.companyId),
        ),
      )
      .orderBy(asc(salaryComponents.displayOrder));

    const byStruct = new Map();
    for (const item of items) {
      const list = byStruct.get(item.structureId) ?? [];
      list.push(item);
      byStruct.set(item.structureId, list);
    }

    return structures.map((s) => ({
      ...s,
      components: byStruct.get(s.id) ?? [],
    }));
  }

  async findStructureById(auth, companyId, structureId) {
    this.assertCompanyAccess(auth, companyId);
    const rows = await this.db
      .select()
      .from(salaryStructures)
      .where(
        and(
          eq(salaryStructures.id, structureId),
          eq(salaryStructures.companyId, companyId),
          this.companyScope(auth, salaryStructures.companyId),
        ),
      )
      .limit(1);
    return rows[0] ?? null;
  }

  async createStructure(auth, companyId, input) {
    this.assertCompanyAccess(auth, companyId);
    return this.db.transaction(async (tx) => {
      const [created] = await tx
        .insert(salaryStructures)
        .values({
          companyId,
          name: input.name,
          description: input.description || null,
        })
        .returning();

      await tx.insert(salaryStructureComponents).values(
        input.components.map((c) => ({
          companyId,
          structureId: created.id,
          componentId: c.componentId,
          defaultAmount: c.defaultAmount,
          formulaType: c.formulaType,
          formulaValue: c.formulaValue ?? null,
        })),
      );

      return created;
    });
  }

  async updateStructure(auth, companyId, structureId, input) {
    this.assertCompanyAccess(auth, companyId);
    return this.db.transaction(async (tx) => {
      const payload = { updatedAt: new Date() };
      if (input.name !== undefined) payload.name = input.name;
      if (input.description !== undefined) payload.description = input.description || null;
      if (input.isActive !== undefined) payload.isActive = input.isActive;

      const [updated] = await tx
        .update(salaryStructures)
        .set(payload)
        .where(
          and(
            eq(salaryStructures.id, structureId),
            eq(salaryStructures.companyId, companyId),
            this.companyScope(auth, salaryStructures.companyId),
          ),
        )
        .returning();

      if (!updated) return null;

      if (input.components !== undefined) {
        await tx
          .delete(salaryStructureComponents)
          .where(
            and(
              eq(salaryStructureComponents.structureId, structureId),
              eq(salaryStructureComponents.companyId, companyId),
            ),
          );
        await tx.insert(salaryStructureComponents).values(
          input.components.map((c) => ({
            companyId,
            structureId,
            componentId: c.componentId,
            defaultAmount: c.defaultAmount,
            formulaType: c.formulaType,
            formulaValue: c.formulaValue ?? null,
          })),
        );
      }

      return updated;
    });
  }

  async listEmployeeSalaries(auth, companyId, employeeId) {
    this.assertCompanyAccess(auth, companyId);
    const revisions = await this.db
      .select()
      .from(employeeSalaries)
      .where(
        and(
          eq(employeeSalaries.companyId, companyId),
          eq(employeeSalaries.employeeId, employeeId),
          this.companyScope(auth, employeeSalaries.companyId),
        ),
      )
      .orderBy(desc(employeeSalaries.effectiveFrom));

    if (revisions.length === 0) return [];

    const revisionIds = revisions.map((r) => r.id);
    const compRows = await this.db
      .select({
        id: employeeSalaryComponents.id,
        employeeSalaryId: employeeSalaryComponents.employeeSalaryId,
        componentId: employeeSalaryComponents.componentId,
        amount: employeeSalaryComponents.amount,
        code: salaryComponents.code,
        name: salaryComponents.name,
        type: salaryComponents.type,
        countsForEpfWage: salaryComponents.countsForEpfWage,
        countsForEsiWage: salaryComponents.countsForEsiWage,
        isProRata: salaryComponents.isProRata,
      })
      .from(employeeSalaryComponents)
      .innerJoin(salaryComponents, eq(employeeSalaryComponents.componentId, salaryComponents.id))
      .where(
        and(
          eq(employeeSalaryComponents.companyId, companyId),
          inArray(employeeSalaryComponents.employeeSalaryId, revisionIds),
        ),
      )
      .orderBy(asc(salaryComponents.displayOrder));

    const byRev = new Map();
    for (const row of compRows) {
      const list = byRev.get(row.employeeSalaryId) ?? [];
      list.push(row);
      byRev.set(row.employeeSalaryId, list);
    }

    return revisions.map((rev) => ({
      ...rev,
      components: byRev.get(rev.id) ?? [],
    }));
  }

  async createSalaryRevision(auth, companyId, employeeId, revisionInput) {
    this.assertCompanyAccess(auth, companyId);

    return this.db.transaction(async (tx) => {
      // Close any existing open-ended or overlapping revision whose effectiveFrom < new effectiveFrom
      const priorRevisions = await tx
        .select()
        .from(employeeSalaries)
        .where(
          and(
            eq(employeeSalaries.companyId, companyId),
            eq(employeeSalaries.employeeId, employeeId),
            lte(employeeSalaries.effectiveFrom, revisionInput.effectiveFrom),
            or(
              isNull(employeeSalaries.effectiveTo),
              lte(revisionInput.effectiveFrom, employeeSalaries.effectiveTo),
            ),
          ),
        );

      const priorIdsToClose = priorRevisions
        .filter((prior) => prior.effectiveFrom !== revisionInput.effectiveFrom)
        .map((prior) => prior.id);
      if (priorIdsToClose.length > 0) {
        await tx
          .update(employeeSalaries)
          .set({ effectiveTo: revisionInput.previousEffectiveTo, updatedAt: new Date() })
          .where(inArray(employeeSalaries.id, priorIdsToClose));
      }

      const [created] = await tx
        .insert(employeeSalaries)
        .values({
          companyId,
          employeeId,
          structureId: revisionInput.structureId ?? null,
          effectiveFrom: revisionInput.effectiveFrom,
          effectiveTo: revisionInput.effectiveTo ?? null,
          ctcMonthly: revisionInput.ctcMonthly,
          grossMonthly: revisionInput.grossMonthly,
          revisionReason: revisionInput.revisionReason || null,
          createdBy: auth.userId,
        })
        .returning();

      await tx.insert(employeeSalaryComponents).values(
        revisionInput.components.map((c) => ({
          companyId,
          employeeSalaryId: created.id,
          componentId: c.componentId,
          amount: c.amount,
        })),
      );

      return created;
    });
  }
}
