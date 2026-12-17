import { and, asc, eq, sql } from 'drizzle-orm';
import {
  branches,
  companies,
  companyRegistrations,
  payrollRuns,
  userCompanyAccess,
} from '../db/schema/index.js';
import { invalidateAuthCache } from '../middleware/auth.js';
import { ScopedRepository } from './ScopedRepository.js';

export class CompanyRepository extends ScopedRepository {
  constructor(db) {
    super(db);
  }

  async listScoped(auth) {
    return this.db
      .select()
      .from(companies)
      .where(this.companyScope(auth, companies.id))
      .orderBy(asc(companies.name));
  }

  async findByIdScoped(auth, companyId) {
    this.assertCompanyAccess(auth, companyId);
    const rows = await this.db
      .select()
      .from(companies)
      .where(and(eq(companies.id, companyId), this.companyScope(auth, companies.id)))
      .limit(1);
    return rows[0] ?? null;
  }

  async createCompany(auth, input) {
    return this.db.transaction(async (tx) => {
      const [created] = await tx
        .insert(companies)
        .values({
          name: input.name,
          legalName: input.legalName ?? null,
          pan: input.pan,
          tan: input.tan || null,
          address: input.address,
          city: input.city,
          state: input.state,
          pincode: input.pincode,
          payrollPolicy: input.payrollPolicy,
        })
        .returning();

      if (!created) {
        throw new Error('Failed to insert company');
      }

      await tx.insert(branches).values({
        companyId: created.id,
        code: 'HO',
        name: 'Head Office',
        address: input.address,
        state: input.state,
        isHeadOffice: true,
      });

      await tx
        .insert(userCompanyAccess)
        .values({ userId: auth.userId, companyId: created.id })
        .onConflictDoNothing();

      invalidateAuthCache();
      return created;
    });
  }

  async updateCompany(auth, companyId, input) {
    this.assertCompanyAccess(auth, companyId);
    const payload = { updatedAt: new Date() };
    if (input.name !== undefined) payload.name = input.name;
    if (input.legalName !== undefined) payload.legalName = input.legalName;
    if (input.pan !== undefined) payload.pan = input.pan;
    if (input.tan !== undefined) payload.tan = input.tan || null;
    if (input.address !== undefined) payload.address = input.address;
    if (input.city !== undefined) payload.city = input.city;
    if (input.state !== undefined) payload.state = input.state;
    if (input.pincode !== undefined) payload.pincode = input.pincode;
    if (input.payrollPolicy) {
      const { roundingDefaults, ...policy } = input.payrollPolicy;
      const merged = sql`${companies.payrollPolicy} || ${JSON.stringify(policy)}::jsonb`;
      payload.payrollPolicy = roundingDefaults
        ? sql`(${merged}) || jsonb_build_object('roundingDefaults',
            COALESCE(${companies.payrollPolicy}->'roundingDefaults', '{}'::jsonb)
            || ${JSON.stringify(roundingDefaults)}::jsonb)`
        : merged;
    }
    if (input.isActive !== undefined) payload.isActive = input.isActive;

    const rows = await this.db
      .update(companies)
      .set(payload)
      .where(and(eq(companies.id, companyId), this.companyScope(auth, companies.id)))
      .returning();

    return rows[0] ?? null;
  }

  async listBranches(auth, companyId) {
    this.assertCompanyAccess(auth, companyId);
    return this.db
      .select()
      .from(branches)
      .where(and(eq(branches.companyId, companyId), this.companyScope(auth, branches.companyId)))
      .orderBy(asc(branches.code));
  }

  async findBranchById(auth, companyId, branchId) {
    this.assertCompanyAccess(auth, companyId);
    const rows = await this.db
      .select()
      .from(branches)
      .where(
        and(
          eq(branches.id, branchId),
          eq(branches.companyId, companyId),
          this.companyScope(auth, branches.companyId),
        ),
      )
      .limit(1);
    return rows[0] ?? null;
  }

  async createBranch(auth, companyId, input) {
    this.assertCompanyAccess(auth, companyId);
    const [created] = await this.db
      .insert(branches)
      .values({
        companyId,
        code: input.code,
        name: input.name,
        address: input.address ?? null,
        state: input.state,
        isHeadOffice: input.isHeadOffice,
      })
      .returning();
    return created;
  }

  async updateBranch(auth, companyId, branchId, input) {
    this.assertCompanyAccess(auth, companyId);
    const payload = { updatedAt: new Date() };
    if (input.code !== undefined) payload.code = input.code;
    if (input.name !== undefined) payload.name = input.name;
    if (input.address !== undefined) payload.address = input.address;
    if (input.state !== undefined) payload.state = input.state;
    if (input.isHeadOffice !== undefined) payload.isHeadOffice = input.isHeadOffice;

    const rows = await this.db
      .update(branches)
      .set(payload)
      .where(
        and(
          eq(branches.id, branchId),
          eq(branches.companyId, companyId),
          this.companyScope(auth, branches.companyId),
        ),
      )
      .returning();
    return rows[0] ?? null;
  }

  async listRegistrations(auth, companyId) {
    this.assertCompanyAccess(auth, companyId);
    return this.db
      .select()
      .from(companyRegistrations)
      .where(
        and(
          eq(companyRegistrations.companyId, companyId),
          this.companyScope(auth, companyRegistrations.companyId),
        ),
      )
      .orderBy(asc(companyRegistrations.type));
  }

  async createRegistration(auth, companyId, input) {
    this.assertCompanyAccess(auth, companyId);
    const [created] = await this.db
      .insert(companyRegistrations)
      .values({
        companyId,
        branchId: input.branchId ?? null,
        type: input.type,
        registrationCode: input.registrationCode,
        state: input.state,
        effectiveFrom: input.effectiveFrom,
        effectiveTo: input.effectiveTo ?? null,
      })
      .returning();
    return created;
  }

  async updateRegistration(auth, companyId, registrationId, input) {
    this.assertCompanyAccess(auth, companyId);
    const payload = { updatedAt: new Date() };
    if (input.branchId !== undefined) payload.branchId = input.branchId;
    if (input.type !== undefined) payload.type = input.type;
    if (input.registrationCode !== undefined) payload.registrationCode = input.registrationCode;
    if (input.state !== undefined) payload.state = input.state;
    if (input.effectiveFrom !== undefined) payload.effectiveFrom = input.effectiveFrom;
    if (input.effectiveTo !== undefined) payload.effectiveTo = input.effectiveTo;

    const rows = await this.db
      .update(companyRegistrations)
      .set(payload)
      .where(
        and(
          eq(companyRegistrations.id, registrationId),
          eq(companyRegistrations.companyId, companyId),
          this.companyScope(auth, companyRegistrations.companyId),
        ),
      )
      .returning();
    return rows[0] ?? null;
  }

  async listPendingPayrollForMonth(auth, month, year) {
    const firms = await this.db
      .select({
        id: companies.id,
        name: companies.name,
        state: companies.state,
        pan: companies.pan,
        isActive: companies.isActive,
        runStatus: payrollRuns.status,
        hasRun: sql`coalesce(${payrollRuns.status} <> 'DRAFT', false)`,
      })
      .from(companies)
      .leftJoin(
        payrollRuns,
        and(
          eq(payrollRuns.companyId, companies.id),
          eq(payrollRuns.month, month),
          eq(payrollRuns.year, year),
        ),
      )
      .where(this.companyScope(auth, companies.id))
      .orderBy(asc(companies.name));

    return {
      totalCompanies: firms.length,
      month,
      year,
      firms,
      pendingCompanies: firms
        .filter((firm) => firm.isActive && !firm.hasRun)
        .map(({ id, name, state, pan }) => ({ id, name, state, pan })),
    };
  }
}
