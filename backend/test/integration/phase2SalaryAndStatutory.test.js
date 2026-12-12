import crypto from 'node:crypto';
import { OVERRIDABLE_STATUTORY_KEYS } from '@payroll/shared';
import bcrypt from 'bcrypt';
import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import {
  ForbiddenError,
  StatutoryOverrideError,
  TenantAccessDeniedError,
} from '../../src/models/errors.js';
import { AuditService } from '../../src/services/AuditService.js';
import { AuthService } from '../../src/services/AuthService.js';
import { CompanyService } from '../../src/services/CompanyService.js';
import { EmployeeService } from '../../src/services/EmployeeService.js';
import { SalaryService } from '../../src/services/SalaryService.js';
import { StatutoryService } from '../../src/services/StatutoryService.js';
import { UserService } from '../../src/services/UserService.js';

const COMPANY_A_ID = '11111111-1111-4111-8111-111111111111';
const COMPANY_B_ID = '22222222-2222-4222-8222-222222222222';
const BRANCH_A_ID = '33333333-3333-4333-8333-333333333333';
const EMP_A_ID = '66666666-6666-4666-8666-666666666666';

function buildPhase2TestApp(store) {
  const assertScope = (auth, companyId) => {
    if (!auth.allowedCompanyIds.includes(companyId)) {
      throw new TenantAccessDeniedError(companyId);
    }
  };

  const userRepo = {
    async findByEmail(email) {
      return store.users.find((u) => u.email === email.toLowerCase()) ?? null;
    },
    async findById(id) {
      return store.users.find((u) => u.id === id) ?? null;
    },
    async getAllowedCompanyIds(userId, roleName) {
      if (roleName === 'ADMIN') return store.companies.map((c) => c.id);
      return store.companyAccess.get(userId) ?? [];
    },
    async recordLastLogin() {},
    async createRefreshToken() {},
  };

  const auditService = new AuditService({
    async append(entry) {
      store.auditLogs.push(entry);
    },
  });

  const employeeRepo = {
    async findByIdScoped(auth, companyId, employeeId) {
      assertScope(auth, companyId);
      return store.employees.find((e) => e.companyId === companyId && e.id === employeeId) ?? null;
    },
  };

  const salaryRepo = {
    async listComponents(auth, companyId) {
      assertScope(auth, companyId);
      return store.components.filter((c) => c.companyId === companyId);
    },
    async findComponentsByIds(auth, companyId, ids) {
      assertScope(auth, companyId);
      return store.components.filter((c) => c.companyId === companyId && ids.includes(c.id));
    },
    async findComponentById(auth, companyId, id) {
      assertScope(auth, companyId);
      return store.components.find((c) => c.companyId === companyId && c.id === id) ?? null;
    },
    async createComponent(auth, companyId, input) {
      assertScope(auth, companyId);
      const row = { id: crypto.randomUUID(), companyId, ...input, isActive: true };
      store.components.push(row);
      return row;
    },
    async listStructures(auth, companyId) {
      assertScope(auth, companyId);
      return store.structures.filter((s) => s.companyId === companyId);
    },
    async createStructure(auth, companyId, input) {
      assertScope(auth, companyId);
      const row = { id: crypto.randomUUID(), companyId, ...input, isActive: true };
      store.structures.push(row);
      return row;
    },
    async listEmployeeSalaries(auth, companyId, employeeId) {
      assertScope(auth, companyId);
      return store.revisions
        .filter((r) => r.companyId === companyId && r.employeeId === employeeId)
        .sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom));
    },
    async createSalaryRevision(auth, companyId, employeeId, input) {
      assertScope(auth, companyId);
      for (const prior of store.revisions) {
        if (
          prior.companyId === companyId &&
          prior.employeeId === employeeId &&
          prior.effectiveFrom < input.effectiveFrom &&
          (prior.effectiveTo === null || prior.effectiveTo >= input.effectiveFrom)
        ) {
          prior.effectiveTo = input.previousEffectiveTo;
        }
      }
      const row = {
        id: crypto.randomUUID(),
        companyId,
        employeeId,
        ...input,
        createdBy: auth.userId,
        createdAt: new Date(),
      };
      store.revisions.push(row);
      return row;
    },
  };

  const statutoryRepo = {
    async listConfigs(auth, filter = {}) {
      if (filter.companyId) assertScope(auth, filter.companyId);
      return store.statutoryConfigs.filter(
        (c) => c.companyId === null || auth.allowedCompanyIds.includes(c.companyId),
      );
    },
    async findActiveConfigsAsOf(auth, companyId, asOfDate) {
      assertScope(auth, companyId);
      return store.statutoryConfigs.filter(
        (c) =>
          (c.companyId === null || c.companyId === companyId) &&
          c.effectiveFrom <= asOfDate &&
          (c.effectiveTo === null || c.effectiveTo >= asOfDate),
      );
    },
    async createConfig(auth, input) {
      if (input.companyId === null) {
        if (auth.role !== 'ADMIN') {
          throw new ForbiddenError('Global statutory rules are read-only for company users');
        }
      } else {
        assertScope(auth, input.companyId);
        if (!OVERRIDABLE_STATUTORY_KEYS.includes(input.key)) {
          throw new StatutoryOverrideError(
            `Statutory parameter "${input.key}" cannot be overridden per company`,
          );
        }
      }
      const row = {
        id: crypto.randomUUID(),
        ...input,
        effectiveTo: input.effectiveTo ?? null,
      };
      store.statutoryConfigs.push(row);
      return row;
    },
    async listPtSlabs(auth, filter = {}) {
      if (filter.companyId) assertScope(auth, filter.companyId);
      return store.ptSlabs.filter(
        (p) =>
          (p.companyId === null || auth.allowedCompanyIds.includes(p.companyId)) &&
          (!filter.state || p.state === filter.state),
      );
    },
    async createPtSlab(auth, input) {
      if (input.companyId === null) {
        if (auth.role !== 'ADMIN') {
          throw new ForbiddenError('Global PT slabs are read-only for company users');
        }
      } else {
        assertScope(auth, input.companyId);
      }
      const row = {
        id: crypto.randomUUID(),
        ...input,
        jurisdiction: input.jurisdiction ?? null,
        gender: input.gender ?? null,
        monthOverride: input.monthOverride ?? null,
        toAmount: input.toAmount ?? null,
        effectiveTo: input.effectiveTo ?? null,
      };
      store.ptSlabs.push(row);
      return row;
    },
  };

  return createApp({
    userRepo,
    authService: new AuthService(userRepo, auditService, { singleAdminOnly: false }),
    userService: new UserService(userRepo, auditService, { singleAdminOnly: false }),
    companyService: new CompanyService({}, auditService),
    employeeService: new EmployeeService(employeeRepo, {}, auditService),
    salaryService: new SalaryService(salaryRepo, employeeRepo, auditService),
    statutoryService: new StatutoryService(statutoryRepo, auditService),
  });
}

describe('Phase 2 API: Salary Revisions & Effective-Dated Statutory Config', () => {
  let store;
  let app;

  beforeAll(async () => {
    const passHash = await bcrypt.hash('Qwerty@987', 10);
    store = {
      users: [
        {
          id: 'u-admin',
          email: 'admin',
          passwordHash: passHash,
          fullName: 'Admin',
          roleId: 'r-admin',
          roleName: 'ADMIN',
          isActive: true,
        },
        {
          id: 'u-consultant-a',
          email: 'consultant-a',
          passwordHash: passHash,
          fullName: 'Consultant A',
          roleId: 'r-cons',
          roleName: 'CONSULTANT',
          isActive: true,
        },
      ],
      companyAccess: new Map([['u-consultant-a', [COMPANY_A_ID]]]),
      companies: [{ id: COMPANY_A_ID }, { id: COMPANY_B_ID }],
      employees: [
        {
          id: EMP_A_ID,
          companyId: COMPANY_A_ID,
          branchId: BRANCH_A_ID,
          employeeCode: 'A001',
          name: 'Priya',
          doj: '2024-01-01',
        },
      ],
      components: [],
      structures: [],
      revisions: [],
      statutoryConfigs: [
        {
          id: 'g-epf-rate',
          companyId: null,
          key: 'EPF_EE_RATE',
          value: '0.12',
          valueType: 'DECIMAL',
          isCompanyOverridable: false,
          effectiveFrom: '2020-04-01',
          effectiveTo: null,
        },
        {
          id: 'g-epf-round',
          companyId: null,
          key: 'EPF_ROUNDING',
          value: 'ROUND_HALF_UP',
          valueType: 'ROUNDING_MODE',
          isCompanyOverridable: true,
          effectiveFrom: '2020-04-01',
          effectiveTo: null,
        },
      ],
      ptSlabs: [
        {
          id: 'ka-pt-1',
          companyId: null,
          state: 'Karnataka',
          jurisdiction: null,
          gender: null,
          fromAmount: '25000.00',
          toAmount: null,
          taxAmount: '200.00',
          monthOverride: null,
          effectiveFrom: '2023-04-01',
          effectiveTo: null,
        },
      ],
      auditLogs: [],
    };
    app = buildPhase2TestApp(store);
  });

  it('creates salary components, structures, and auto-closes prior salary revisions with audit', async () => {
    const agent = request.agent(app);
    await agent.post('/api/v1/auth/login').send({ username: 'consultant-a', password: 'Qwerty@987' });

    const basicRes = await agent
      .post(`/api/v1/companies/${COMPANY_A_ID}/salary-components`)
      .send({
        code: 'BASIC',
        name: 'Basic Salary',
        type: 'EARNING',
        countsForEpfWage: true,
        countsForEsiWage: true,
      });
    expect(basicRes.status).toBe(201);

    const hraRes = await agent
      .post(`/api/v1/companies/${COMPANY_A_ID}/salary-components`)
      .send({
        code: 'HRA',
        name: 'House Rent Allowance',
        type: 'EARNING',
        countsForEpfWage: false,
        countsForEsiWage: true,
      });
    expect(hraRes.status).toBe(201);

    const rev1 = await agent
      .post(`/api/v1/companies/${COMPANY_A_ID}/employees/${EMP_A_ID}/salaries`)
      .send({
        effectiveFrom: '2024-04-01',
        revisionReason: 'Joining salary',
        components: [
          { componentId: basicRes.body.data.id, amount: '12000.00' },
          { componentId: hraRes.body.data.id, amount: '6000.00' },
        ],
      });
    expect(rev1.status).toBe(201);
    expect(rev1.body.data.grossMonthly).toBe('18000.00');

    const rev2 = await agent
      .post(`/api/v1/companies/${COMPANY_A_ID}/employees/${EMP_A_ID}/salaries`)
      .send({
        effectiveFrom: '2025-04-01',
        revisionReason: 'Annual increment',
        components: [
          { componentId: basicRes.body.data.id, amount: '15000.00' },
          { componentId: hraRes.body.data.id, amount: '7500.00' },
        ],
      });
    expect(rev2.status).toBe(201);
    expect(rev2.body.data.grossMonthly).toBe('22500.00');

    const historyRes = await agent.get(
      `/api/v1/companies/${COMPANY_A_ID}/employees/${EMP_A_ID}/salaries`,
    );
    expect(historyRes.status).toBe(200);
    expect(historyRes.body.data).toHaveLength(2);
    expect(historyRes.body.data[1].effectiveTo).toBe('2025-03-31');
    expect(store.auditLogs.filter((l) => l.action === 'SALARY_REVISION')).toHaveLength(2);

    // Cross-tenant isolation check
    const crossTenant = await agent.get(`/api/v1/companies/${COMPANY_B_ID}/salary-components`);
    expect(crossTenant.status).toBe(403);
  });

  it('enforces read-only global statutory rules for company users and restricts overrides', async () => {
    const consultant = request.agent(app);
    await consultant
      .post('/api/v1/auth/login')
      .send({ username: 'consultant-a', password: 'Qwerty@987' });

    // Non-ADMIN cannot write global statutory rules or PT slabs
    const globalAttempt = await consultant.post('/api/v1/statutory/config').send({
      companyId: null,
      key: 'EPF_EE_RATE',
      value: '0.10',
      valueType: 'DECIMAL',
      effectiveFrom: '2026-01-01',
    });
    expect(globalAttempt.status).toBe(403);

    // Company user cannot override non-overridable mandatory rate
    const illegalOverride = await consultant.post('/api/v1/statutory/config').send({
      companyId: COMPANY_A_ID,
      key: 'EPF_EE_RATE',
      value: '0.10',
      valueType: 'DECIMAL',
      effectiveFrom: '2026-01-01',
    });
    expect(illegalOverride.status).toBe(403);
    expect(illegalOverride.body.error.code).toBe('STATUTORY_OVERRIDE_FORBIDDEN');

    // Company user CAN override legally configurable rounding mode for Company A
    const legalOverride = await consultant.post('/api/v1/statutory/config').send({
      companyId: COMPANY_A_ID,
      key: 'EPF_ROUNDING',
      value: 'ROUND_UP',
      valueType: 'ROUNDING_MODE',
      effectiveFrom: '2026-01-01',
    });
    expect(legalOverride.status).toBe(201);

    // Effective resolver reflects override for Company A
    const effectiveRes = await consultant.get(
      `/api/v1/statutory/config/effective?companyId=${COMPANY_A_ID}&asOf=2026-06-01`,
    );
    expect(effectiveRes.status).toBe(200);
    expect(effectiveRes.body.data.EPF_ROUNDING.value).toBe('ROUND_UP');
    expect(effectiveRes.body.data.EPF_ROUNDING.source).toBe('COMPANY_OVERRIDE');
    expect(effectiveRes.body.data.EPF_EE_RATE.value).toBe('0.12');

    // User A cannot create override for Company B
    const crossOverride = await consultant.post('/api/v1/statutory/config').send({
      companyId: COMPANY_B_ID,
      key: 'EPF_ROUNDING',
      value: 'TRUNCATE',
      valueType: 'ROUNDING_MODE',
      effectiveFrom: '2026-01-01',
    });
    expect(crossOverride.status).toBe(403);
  });
});
