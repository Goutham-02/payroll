import { OVERRIDABLE_STATUTORY_KEYS } from '@payroll/shared';
import Decimal from 'decimal.js';
import { ValidationError } from '../models/errors.js';
import { StatutoryRepository } from '../repositories/StatutoryRepository.js';
import { AuditService } from './AuditService.js';

function isEffectiveOn(row, asOfDate) {
  return (
    row.effectiveFrom <= asOfDate && (row.effectiveTo === null || row.effectiveTo >= asOfDate)
  );
}

/**
 * Pure resolver: merges global statutory rules (companyId = null) with legally
 * permitted company overrides (companyId = targetCompanyId) effective on asOfDate.
 */
export function resolveEffectiveConfigRows(rows, companyId, asOfDate) {
  const active = rows.filter((r) => isEffectiveOn(r, asOfDate));
  const resolved = {};

  // Pass 1: Global baseline (companyId === null)
  for (const row of active) {
    if (row.companyId === null) {
      resolved[row.key] = {
        id: row.id,
        key: row.key,
        value: row.value,
        valueType: row.valueType,
        isCompanyOverridable: row.isCompanyOverridable,
        effectiveFrom: row.effectiveFrom,
        effectiveTo: row.effectiveTo,
        source: 'GLOBAL',
      };
    }
  }

  // Pass 2: Company-specific overrides (restricted to OVERRIDABLE_STATUTORY_KEYS)
  for (const row of active) {
    if (
      row.companyId === companyId &&
      OVERRIDABLE_STATUTORY_KEYS.includes(row.key)
    ) {
      resolved[row.key] = {
        id: row.id,
        key: row.key,
        value: row.value,
        valueType: row.valueType,
        isCompanyOverridable: true,
        effectiveFrom: row.effectiveFrom,
        effectiveTo: row.effectiveTo,
        source: 'COMPANY_OVERRIDE',
      };
    }
  }

  return resolved;
}

/**
 * Pure PT slab resolver with precedence:
 * company override > global, jurisdiction-specific > state-wide,
 * month override > default month, gender-specific > gender-neutral.
 */
export function resolveEffectivePtSlabs(rows, { companyId, state, jurisdiction, asOfDate }) {
  const normalizedState = state.trim().toLowerCase();
  const normalizedJurisdiction = jurisdiction ? jurisdiction.trim().toLowerCase() : null;

  const active = rows.filter(
    (r) => r.state.trim().toLowerCase() === normalizedState && isEffectiveOn(r, asOfDate),
  );

  // Determine company vs global precedence for target scope
  const hasCompanyJurisdiction =
    normalizedJurisdiction !== null &&
    active.some(
      (r) =>
        r.companyId === companyId &&
        r.jurisdiction &&
        r.jurisdiction.trim().toLowerCase() === normalizedJurisdiction,
    );
  const hasCompanyStateWide = active.some(
    (r) => r.companyId === companyId && r.jurisdiction === null,
  );

  let scoped = active;
  if (hasCompanyJurisdiction) {
    scoped = active.filter(
      (r) =>
        r.companyId === companyId &&
        r.jurisdiction &&
        r.jurisdiction.trim().toLowerCase() === normalizedJurisdiction,
    );
  } else if (hasCompanyStateWide) {
    scoped = active.filter((r) => r.companyId === companyId && r.jurisdiction === null);
  } else {
    const hasGlobalJurisdiction =
      normalizedJurisdiction !== null &&
      active.some(
        (r) =>
          r.companyId === null &&
          r.jurisdiction &&
          r.jurisdiction.trim().toLowerCase() === normalizedJurisdiction,
      );
    scoped = hasGlobalJurisdiction
      ? active.filter(
          (r) =>
            r.companyId === null &&
            r.jurisdiction &&
            r.jurisdiction.trim().toLowerCase() === normalizedJurisdiction,
        )
      : active.filter((r) => r.companyId === null && r.jurisdiction === null);
  }

  return scoped.sort((a, b) => new Decimal(a.fromAmount).comparedTo(new Decimal(b.fromAmount)));
}

export function computeProfessionalTaxFromSlabs(slabs, { ptWage, gender, month }) {
  const wage = new Decimal(ptWage);
  const candidates = slabs.filter((s) => {
    const inRange =
      wage.gte(new Decimal(s.fromAmount)) &&
      (s.toAmount === null || wage.lte(new Decimal(s.toAmount)));
    if (!inRange) return false;
    if (s.gender !== null && s.gender !== gender) return false;
    if (s.monthOverride !== null && s.monthOverride !== month) return false;
    return true;
  });

  if (candidates.length === 0) {
    return '0.00';
  }

  // Prefer monthOverride + gender-specific match over generic match
  candidates.sort((a, b) => {
    const scoreA = (a.monthOverride !== null ? 2 : 0) + (a.gender !== null ? 1 : 0);
    const scoreB = (b.monthOverride !== null ? 2 : 0) + (b.gender !== null ? 1 : 0);
    return scoreB - scoreA;
  });

  return new Decimal(candidates[0].taxAmount).toFixed(2);
}

export class StatutoryService {
  constructor(statutoryRepo = new StatutoryRepository(), auditService = new AuditService()) {
    this.statutoryRepo = statutoryRepo;
    this.auditService = auditService;
  }

  async listConfigs(auth, filter) {
    return this.statutoryRepo.listConfigs(auth, filter);
  }

  async getEffectiveConfig(auth, companyId, asOfDate) {
    const rows = await this.statutoryRepo.findActiveConfigsAsOf(auth, companyId, asOfDate);
    return resolveEffectiveConfigRows(rows, companyId, asOfDate);
  }

  async createConfig(auth, input) {
    if (input.effectiveTo && input.effectiveTo < input.effectiveFrom) {
      throw new ValidationError('effectiveTo cannot be earlier than effectiveFrom');
    }
    const created = await this.statutoryRepo.createConfig(auth, input);
    await this.auditService.record({
      auth,
      companyId: input.companyId,
      action: 'STATUTORY_CONFIG_CREATE',
      entityType: 'statutory_config',
      entityId: created.id,
      newValue: {
        companyId: created.companyId,
        key: created.key,
        value: created.value,
        effectiveFrom: created.effectiveFrom,
        effectiveTo: created.effectiveTo,
      },
    });
    return created;
  }

  async listPtSlabs(auth, filter) {
    return this.statutoryRepo.listPtSlabs(auth, filter);
  }

  async getEffectivePtSlabs(auth, companyId, state, jurisdiction, asOfDate) {
    const rows = await this.statutoryRepo.findActivePtSlabsAsOf(auth, companyId, state, asOfDate);
    return resolveEffectivePtSlabs(rows, { companyId, state, jurisdiction, asOfDate });
  }

  async createPtSlab(auth, input) {
    if (input.effectiveTo && input.effectiveTo < input.effectiveFrom) {
      throw new ValidationError('effectiveTo cannot be earlier than effectiveFrom');
    }
    if (input.toAmount && new Decimal(input.toAmount).lt(new Decimal(input.fromAmount))) {
      throw new ValidationError('toAmount cannot be less than fromAmount');
    }
    const created = await this.statutoryRepo.createPtSlab(auth, input);
    await this.auditService.record({
      auth,
      companyId: input.companyId,
      action: 'PT_SLAB_CREATE',
      entityType: 'pt_slab',
      entityId: created.id,
      newValue: {
        companyId: created.companyId,
        state: created.state,
        jurisdiction: created.jurisdiction,
        fromAmount: created.fromAmount,
        toAmount: created.toAmount,
        taxAmount: created.taxAmount,
        effectiveFrom: created.effectiveFrom,
      },
    });
    return created;
  }
}
