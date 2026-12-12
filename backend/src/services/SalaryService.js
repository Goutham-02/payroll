import Decimal from 'decimal.js';
import { ConflictError, NotFoundError, ValidationError } from '../models/errors.js';
import { EmployeeRepository } from '../repositories/EmployeeRepository.js';
import { SalaryRepository } from '../repositories/SalaryRepository.js';
import { AuditService } from './AuditService.js';

function subtractOneDay(isoDate) {
  const d = new Date(`${isoDate}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

export function computeGrossFromComponents(componentAmounts, componentById) {
  let gross = new Decimal(0);
  for (const item of componentAmounts) {
    const comp = componentById.get(item.componentId);
    if (comp && comp.type === 'EARNING') {
      gross = gross.plus(new Decimal(item.amount));
    }
  }
  return gross.toFixed(2);
}

export class SalaryService {
  constructor(
    salaryRepo = new SalaryRepository(),
    employeeRepo = new EmployeeRepository(),
    auditService = new AuditService(),
  ) {
    this.salaryRepo = salaryRepo;
    this.employeeRepo = employeeRepo;
    this.auditService = auditService;
  }

  async listComponents(auth, companyId) {
    return this.salaryRepo.listComponents(auth, companyId);
  }

  async createComponent(auth, companyId, input) {
    const created = await this.salaryRepo.createComponent(auth, companyId, input);
    await this.auditService.record({
      auth,
      companyId,
      action: 'SALARY_COMPONENT_CREATE',
      entityType: 'salary_component',
      entityId: created.id,
      newValue: { code: created.code, name: created.name, type: created.type },
    });
    return created;
  }

  async updateComponent(auth, companyId, componentId, input) {
    const existing = await this.salaryRepo.findComponentById(auth, companyId, componentId);
    if (!existing) {
      throw new NotFoundError('SalaryComponent');
    }
    const updated = await this.salaryRepo.updateComponent(auth, companyId, componentId, input);
    await this.auditService.record({
      auth,
      companyId,
      action: 'SALARY_COMPONENT_UPDATE',
      entityType: 'salary_component',
      entityId: componentId,
      oldValue: {
        name: existing.name,
        countsForEpfWage: existing.countsForEpfWage,
        countsForEsiWage: existing.countsForEsiWage,
      },
      newValue: {
        name: updated.name,
        countsForEpfWage: updated.countsForEpfWage,
        countsForEsiWage: updated.countsForEsiWage,
      },
    });
    return updated;
  }

  async listStructures(auth, companyId) {
    return this.salaryRepo.listStructures(auth, companyId);
  }

  async createStructure(auth, companyId, input) {
    const componentIds = input.components.map((c) => c.componentId);
    const valid = await this.salaryRepo.findComponentsByIds(auth, companyId, componentIds);
    if (valid.length !== new Set(componentIds).size) {
      throw new ValidationError('One or more salary components do not belong to this company');
    }

    const created = await this.salaryRepo.createStructure(auth, companyId, input);
    await this.auditService.record({
      auth,
      companyId,
      action: 'SALARY_STRUCTURE_CREATE',
      entityType: 'salary_structure',
      entityId: created.id,
      newValue: { name: created.name, componentCount: input.components.length },
    });
    return created;
  }

  async updateStructure(auth, companyId, structureId, input) {
    const existing = await this.salaryRepo.findStructureById(auth, companyId, structureId);
    if (!existing) {
      throw new NotFoundError('SalaryStructure');
    }
    if (input.components) {
      const componentIds = input.components.map((c) => c.componentId);
      const valid = await this.salaryRepo.findComponentsByIds(auth, companyId, componentIds);
      if (valid.length !== new Set(componentIds).size) {
        throw new ValidationError('One or more salary components do not belong to this company');
      }
    }

    const updated = await this.salaryRepo.updateStructure(auth, companyId, structureId, input);
    await this.auditService.record({
      auth,
      companyId,
      action: 'SALARY_STRUCTURE_UPDATE',
      entityType: 'salary_structure',
      entityId: structureId,
      oldValue: { name: existing.name, isActive: existing.isActive },
      newValue: { name: updated.name, isActive: updated.isActive },
    });
    return updated;
  }

  async listEmployeeSalaries(auth, companyId, employeeId) {
    const emp = await this.employeeRepo.findByIdScoped(auth, companyId, employeeId);
    if (!emp) {
      throw new NotFoundError('Employee');
    }
    return this.salaryRepo.listEmployeeSalaries(auth, companyId, employeeId);
  }

  async createSalaryRevision(auth, companyId, employeeId, input) {
    const emp = await this.employeeRepo.findByIdScoped(auth, companyId, employeeId);
    if (!emp) {
      throw new NotFoundError('Employee');
    }
    if (input.effectiveFrom < emp.doj) {
      throw new ValidationError('Salary effective date cannot be earlier than date of joining');
    }

    const componentIds = input.components.map((c) => c.componentId);
    const validComps = await this.salaryRepo.findComponentsByIds(auth, companyId, componentIds);
    if (validComps.length !== new Set(componentIds).size) {
      throw new ValidationError('One or more salary components do not belong to this company');
    }

    const existingRevisions = await this.salaryRepo.listEmployeeSalaries(auth, companyId, employeeId);
    if (existingRevisions.some((r) => r.effectiveFrom === input.effectiveFrom)) {
      throw new ConflictError(
        `A salary revision already exists with effective date ${input.effectiveFrom}`,
      );
    }

    // If inserting a backdated revision before an existing future revision, cap effectiveTo
    const nextRevision = [...existingRevisions]
      .filter((r) => r.effectiveFrom > input.effectiveFrom)
      .sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom))[0];

    const compMap = new Map(validComps.map((c) => [c.id, c]));
    const grossMonthly = computeGrossFromComponents(input.components, compMap);
    const ctcMonthly = input.ctcMonthly
      ? new Decimal(input.ctcMonthly).toFixed(2)
      : grossMonthly;

    const normalizedComponents = input.components.map((c) => ({
      componentId: c.componentId,
      amount: new Decimal(c.amount).toFixed(2),
    }));

    const created = await this.salaryRepo.createSalaryRevision(auth, companyId, employeeId, {
      structureId: input.structureId ?? null,
      effectiveFrom: input.effectiveFrom,
      effectiveTo: nextRevision ? subtractOneDay(nextRevision.effectiveFrom) : null,
      previousEffectiveTo: subtractOneDay(input.effectiveFrom),
      grossMonthly,
      ctcMonthly,
      revisionReason: input.revisionReason,
      components: normalizedComponents,
    });

    const latestBefore = existingRevisions[0] ?? null;
    await this.auditService.record({
      auth,
      companyId,
      action: 'SALARY_REVISION',
      entityType: 'employee_salary',
      entityId: created.id,
      oldValue: latestBefore
        ? {
            effectiveFrom: latestBefore.effectiveFrom,
            grossMonthly: latestBefore.grossMonthly,
            ctcMonthly: latestBefore.ctcMonthly,
          }
        : null,
      newValue: {
        employeeId,
        effectiveFrom: created.effectiveFrom,
        grossMonthly: created.grossMonthly,
        ctcMonthly: created.ctcMonthly,
      },
      reason: input.revisionReason || null,
    });

    return created;
  }
}
