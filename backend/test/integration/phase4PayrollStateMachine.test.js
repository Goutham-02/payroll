import crypto from 'node:crypto';
import bcrypt from 'bcrypt';
import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { TenantAccessDeniedError } from '../../src/models/errors.js';
import { AuditService } from '../../src/services/AuditService.js';
import { AuthService } from '../../src/services/AuthService.js';
import { CompanyService } from '../../src/services/CompanyService.js';
import { EmployeeService } from '../../src/services/EmployeeService.js';
import { PayrollService } from '../../src/services/PayrollService.js';
import { SalaryService } from '../../src/services/SalaryService.js';
import { StatutoryService } from '../../src/services/StatutoryService.js';
import { UserService } from '../../src/services/UserService.js';

const COMPANY_A_ID = '11111111-1111-4111-8111-111111111111';
const COMPANY_B_ID = '22222222-2222-4222-8222-222222222222';
const BRANCH_A_ID = '33333333-3333-4333-8333-333333333333';
const EMP_A1_ID = '66666666-6666-4666-8666-666666666661';

function buildPhase4TestApp(store) {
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

  const companyRepo = {
    async findByIdScoped(auth, companyId) {
      assertScope(auth, companyId);
      return store.companies.find((c) => c.id === companyId) ?? null;
    },
    async listBranches(auth, companyId) {
      assertScope(auth, companyId);
      return store.branches.filter((b) => b.companyId === companyId);
    },
  };

  const employeeRepo = {
    async listScoped(auth, companyId) {
      assertScope(auth, companyId);
      return store.employees.filter((e) => e.companyId === companyId);
    },
  };

  const attendanceRepo = {
    async ensureDraftRun(auth, companyId, month, year, daysInMonth) {
      assertScope(auth, companyId);
      let run = store.runs.find(
        (r) => r.companyId === companyId && r.month === month && r.year === year,
      );
      if (!run) {
        run = { id: crypto.randomUUID(), companyId, month, year, status: 'DRAFT', daysInMonth };
        store.runs.push(run);
      }
      return run;
    },
    async listEntriesForRun(auth, companyId, runId) {
      assertScope(auth, companyId);
      return store.attendance.filter((a) => a.companyId === companyId && a.payrollRunId === runId);
    },
  };

  const adjustmentRepo = {
    async listForRun(auth, companyId, runId) {
      assertScope(auth, companyId);
      return store.adjustments.filter((a) => a.companyId === companyId && a.payrollRunId === runId);
    },
  };

  const payrollRepo = {
    async findRun(auth, companyId, month, year) {
      assertScope(auth, companyId);
      return (
        store.runs.find((r) => r.companyId === companyId && r.month === month && r.year === year) ??
        null
      );
    },
    async listLinesForRun(auth, companyId, runId) {
      assertScope(auth, companyId);
      return store.lines.filter((l) => l.companyId === companyId && l.payrollRunId === runId);
    },
    async findLineById(auth, companyId, lineId) {
      assertScope(auth, companyId);
      return store.lines.find((l) => l.companyId === companyId && l.id === lineId) ?? null;
    },
    async listActiveSalariesAsOf(auth, companyId) {
      assertScope(auth, companyId);
      return store.salariesByEmp;
    },
    async listEsiPeriods() {
      return [];
    },
    async saveCalculatedRun(auth, companyId, runId, payload) {
      assertScope(auth, companyId);
      store.lines = store.lines.filter((l) => l.payrollRunId !== runId);
      const inserted = payload.lines.map((l) => ({
        id: crypto.randomUUID(),
        companyId,
        payrollRunId: runId,
        ...l,
      }));
      store.lines.push(...inserted);

      const run = store.runs.find((r) => r.id === runId);
      Object.assign(run, {
        status: 'CALCULATED',
        ...payload.totals,
        statutorySnapshotJson: payload.statutorySnapshotJson,
      });
      return { run, lines: inserted };
    },
    async updateRunStatus(auth, companyId, runId, setFields) {
      assertScope(auth, companyId);
      const run = store.runs.find((r) => r.id === runId && r.companyId === companyId);
      Object.assign(run, setFields);
      return run;
    },
  };

  const statutoryService = {
    async getEffectiveConfig() {
      return store.statutoryConfig;
    },
    async getEffectivePtSlabs() {
      return store.ptSlabs;
    },
  };

  const payrollService = new PayrollService(
    payrollRepo,
    attendanceRepo,
    adjustmentRepo,
    employeeRepo,
    companyRepo,
    statutoryService,
    auditService,
  );

  return createApp({
    userRepo,
    authService: new AuthService(userRepo, auditService, { singleAdminOnly: false }),
    userService: new UserService(userRepo, auditService, { singleAdminOnly: false }),
    companyService: new CompanyService(companyRepo, auditService),
    employeeService: new EmployeeService(employeeRepo, companyRepo, auditService),
    salaryService: new SalaryService({}, employeeRepo, auditService),
    statutoryService: new StatutoryService({}, auditService),
    payrollService,
  });
}

describe('Phase 4 API: Payroll Calculate, State Machine & Lock Immutability', () => {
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
          id: 'u-cons-a',
          email: 'cons-a',
          passwordHash: passHash,
          fullName: 'Consultant A',
          roleId: 'r-cons',
          roleName: 'CONSULTANT',
          isActive: true,
        },
      ],
      companyAccess: new Map([['u-cons-a', [COMPANY_A_ID]]]),
      companies: [
        {
          id: COMPANY_A_ID,
          name: 'Alpha',
          state: 'Karnataka',
          payrollPolicy: { lopBasis: 'CALENDAR_DAYS', otMultiplier: '2.00', weeklyOffPolicy: 'PAID' },
        },
        {
          id: COMPANY_B_ID,
          name: 'Beta',
          state: 'Karnataka',
          payrollPolicy: { lopBasis: 'CALENDAR_DAYS', otMultiplier: '2.00', weeklyOffPolicy: 'PAID' },
        },
      ],
      branches: [{ id: BRANCH_A_ID, companyId: COMPANY_A_ID, state: 'Karnataka' }],
      employees: [
        {
          id: EMP_A1_ID,
          companyId: COMPANY_A_ID,
          branchId: BRANCH_A_ID,
          employeeCode: 'A001',
          name: 'Emp One',
          gender: 'MALE',
          dob: '1992-01-01',
          doj: '2022-01-01',
          doe: null,
          status: 'ACTIVE',
          pfApplicable: true,
          esiApplicable: true,
          pfOnActualWages: false,
          ptApplicable: true,
        },
      ],
      salariesByEmp: new Map([
        [
          EMP_A1_ID,
          {
            components: [
              { code: 'BASIC', type: 'EARNING', amount: '12000.00', countsForEpfWage: true, countsForEsiWage: true, countsForPtWage: true, isProRata: true },
              { code: 'HRA', type: 'EARNING', amount: '6000.00', countsForEpfWage: false, countsForEsiWage: true, countsForPtWage: true, isProRata: true },
            ],
          },
        ],
      ]),
      statutoryConfig: {
        EPF_EE_RATE: { value: '0.12' },
        EPF_EPS_RATE: { value: '0.0833' },
        EPF_WAGE_CEILING: { value: '15000.00' },
        EPF_EPS_MAX_CAP: { value: '1250.00' },
        EPF_EDLI_RATE: { value: '0.005' },
        EPF_ADMIN_RATE: { value: '0.005' },
        EPS_AGE_LIMIT: { value: '58' },
        EPF_ROUNDING: { value: 'ROUND_HALF_UP' },
        EPF_ALLOW_VOLUNTARY_HIGHER_WAGE: { value: 'true' },
        ESI_EE_RATE: { value: '0.0075' },
        ESI_ER_RATE: { value: '0.0325' },
        ESI_WAGE_CEILING: { value: '21000.00' },
        ESI_ROUNDING: { value: 'ROUND_UP' },
        PT_ROUNDING: { value: 'ROUND_HALF_UP' },
        NET_PAY_ROUNDING: { value: 'ROUND_HALF_UP' },
      },
      ptSlabs: [
        { state: 'Karnataka', jurisdiction: null, gender: null, fromAmount: '0.00', toAmount: '24999.99', taxAmount: '0.00', monthOverride: null },
        { state: 'Karnataka', jurisdiction: null, gender: null, fromAmount: '25000.00', toAmount: null, taxAmount: '200.00', monthOverride: null },
      ],
      runs: [],
      attendance: [],
      adjustments: [],
      lines: [],
      auditLogs: [],
    };
    app = buildPhase4TestApp(store);
  });

  it('calculates, verifies, approves, locks, prevents mutation while locked, and allows ADMIN unlock', async () => {
    const cons = request.agent(app);
    await cons.post('/api/v1/auth/login').send({ username: 'cons-a', password: 'Qwerty@987' });

    const calcRes = await cons
      .post(`/api/v1/companies/${COMPANY_A_ID}/payroll/calculate`)
      .send({ month: 12, year: 2026 });

    expect(calcRes.status).toBe(200);
    expect(calcRes.body.data.run.status).toBe('CALCULATED');
    expect(calcRes.body.data.lines).toHaveLength(1);
    expect(calcRes.body.data.lines[0].netPay).toBe('16425.00'); // 18000 - 1440 (EPF) - 135 (ESI)

    // Cross-tenant isolation check
    const crossCalc = await cons
      .post(`/api/v1/companies/${COMPANY_B_ID}/payroll/calculate`)
      .send({ month: 12, year: 2026 });
    expect(crossCalc.status).toBe(403);

    // Invalid state skip (CALCULATED -> LOCK directly fails)
    const skipLock = await cons
      .post(`/api/v1/companies/${COMPANY_A_ID}/payroll/lock`)
      .send({ month: 12, year: 2026 });
    expect(skipLock.status).toBe(400);

    // Verify -> Approve -> Lock
    expect(
      (await cons.post(`/api/v1/companies/${COMPANY_A_ID}/payroll/verify`).send({ month: 12, year: 2026 })).status,
    ).toBe(200);
    expect(
      (await cons.post(`/api/v1/companies/${COMPANY_A_ID}/payroll/approve`).send({ month: 12, year: 2026 })).status,
    ).toBe(200);
    const lockRes = await cons
      .post(`/api/v1/companies/${COMPANY_A_ID}/payroll/lock`)
      .send({ month: 12, year: 2026 });
    expect(lockRes.status).toBe(200);
    expect(lockRes.body.data.status).toBe('LOCKED');

    // Recalculate while LOCKED is refused (409 RUN_LOCKED)
    const lockedRecalc = await cons
      .post(`/api/v1/companies/${COMPANY_A_ID}/payroll/recalculate`)
      .send({ month: 12, year: 2026 });
    expect(lockedRecalc.status).toBe(409);
    expect(lockedRecalc.body.error.code).toBe('RUN_LOCKED');

    // Non-ADMIN cannot unlock
    const consUnlock = await cons
      .post(`/api/v1/companies/${COMPANY_A_ID}/payroll/unlock`)
      .send({ month: 12, year: 2026, reason: 'Forgot OT entry' });
    expect(consUnlock.status).toBe(403);

    // ADMIN can unlock with mandatory reason
    const admin = request.agent(app);
    await admin.post('/api/v1/auth/login').send({ username: 'admin', password: 'Qwerty@987' });
    const adminUnlock = await admin
      .post(`/api/v1/companies/${COMPANY_A_ID}/payroll/unlock`)
      .send({ month: 12, year: 2026, reason: 'Correction to December bonus' });
    expect(adminUnlock.status).toBe(200);
    expect(adminUnlock.body.data.status).toBe('APPROVED');
    expect(store.auditLogs.some((l) => l.action === 'PAYROLL_UNLOCK')).toBe(true);
  });
});
