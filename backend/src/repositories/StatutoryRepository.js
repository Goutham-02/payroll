import { and, asc, desc, eq, isNull, lte, or } from 'drizzle-orm';
import { ptSlabs, statutoryConfig } from '../db/schema/index.js';
import { ScopedRepository } from './ScopedRepository.js';

export class StatutoryRepository extends ScopedRepository {
  constructor(db) {
    super(db);
  }

  async listConfigs(auth, filter = {}) {
    const conditions = [this.statutoryReadScope(auth, statutoryConfig.companyId)];

    if (filter.companyId) {
      this.assertCompanyAccess(auth, filter.companyId);
      conditions.push(
        or(isNull(statutoryConfig.companyId), eq(statutoryConfig.companyId, filter.companyId)),
      );
    }
    if (filter.key) {
      conditions.push(eq(statutoryConfig.key, filter.key));
    }

    return this.db
      .select()
      .from(statutoryConfig)
      .where(and(...conditions))
      .orderBy(asc(statutoryConfig.key), desc(statutoryConfig.effectiveFrom));
  }

  async findActiveConfigsAsOf(auth, companyId, asOfDate) {
    this.assertCompanyAccess(auth, companyId);
    return this.db
      .select()
      .from(statutoryConfig)
      .where(
        and(
          or(isNull(statutoryConfig.companyId), eq(statutoryConfig.companyId, companyId)),
          lte(statutoryConfig.effectiveFrom, asOfDate),
          or(isNull(statutoryConfig.effectiveTo), lte(asOfDate, statutoryConfig.effectiveTo)),
        ),
      )
      .orderBy(asc(statutoryConfig.key), desc(statutoryConfig.effectiveFrom));
  }

  async createConfig(auth, input) {
    this.assertStatutoryWriteAccess(auth, input.companyId, input.key);

    const [created] = await this.db
      .insert(statutoryConfig)
      .values({
        companyId: input.companyId,
        key: input.key,
        value: input.value,
        valueType: input.valueType,
        isCompanyOverridable: input.companyId === null ? input.isCompanyOverridable : true,
        description: input.description || null,
        effectiveFrom: input.effectiveFrom,
        effectiveTo: input.effectiveTo ?? null,
      })
      .returning();

    return created;
  }

  async listPtSlabs(auth, filter = {}) {
    const conditions = [this.statutoryReadScope(auth, ptSlabs.companyId)];

    if (filter.companyId) {
      this.assertCompanyAccess(auth, filter.companyId);
      conditions.push(or(isNull(ptSlabs.companyId), eq(ptSlabs.companyId, filter.companyId)));
    }
    if (filter.state) {
      conditions.push(eq(ptSlabs.state, filter.state));
    }

    return this.db
      .select()
      .from(ptSlabs)
      .where(and(...conditions))
      .orderBy(
        asc(ptSlabs.state),
        asc(ptSlabs.jurisdiction),
        desc(ptSlabs.effectiveFrom),
        asc(ptSlabs.fromAmount),
      );
  }

  async findActivePtSlabsAsOf(auth, companyId, state, asOfDate) {
    this.assertCompanyAccess(auth, companyId);
    return this.db
      .select()
      .from(ptSlabs)
      .where(
        and(
          or(isNull(ptSlabs.companyId), eq(ptSlabs.companyId, companyId)),
          eq(ptSlabs.state, state),
          lte(ptSlabs.effectiveFrom, asOfDate),
          or(isNull(ptSlabs.effectiveTo), lte(asOfDate, ptSlabs.effectiveTo)),
        ),
      )
      .orderBy(desc(ptSlabs.effectiveFrom), asc(ptSlabs.fromAmount));
  }

  async createPtSlab(auth, input) {
    this.assertStatutoryWriteAccess(auth, input.companyId);

    const [created] = await this.db
      .insert(ptSlabs)
      .values({
        companyId: input.companyId,
        state: input.state,
        jurisdiction: input.jurisdiction || null,
        gender: input.gender ?? null,
        fromAmount: input.fromAmount,
        toAmount: input.toAmount ?? null,
        taxAmount: input.taxAmount,
        monthOverride: input.monthOverride ?? null,
        effectiveFrom: input.effectiveFrom,
        effectiveTo: input.effectiveTo ?? null,
      })
      .returning();

    return created;
  }
}
