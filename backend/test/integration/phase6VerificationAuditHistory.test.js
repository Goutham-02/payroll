import crypto from 'node:crypto';
import bcrypt from 'bcrypt';
import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { encryptSensitive } from '../../src/config/crypto.js';
import { TenantAccessDeniedError } from '../../src/models/errors.js';
import { AuditService } from '../../src/services/AuditService.js';
import { AuthService } from '../../src/services/AuthService.js';
import { PayrollService } from '../../src/services/PayrollService.js';
import { UserService } from '../../src/services/UserService.js';
import { VerificationService } from '../../src/services/VerificationService.js';

const COMPANY_A_ID = '11111111-1111-4111-8111-111111111111';
const COMPANY_B_ID = '22222222-2222-4222-8222-222222222222';
const BRANCH_A_ID = '33333333-3333-4333-8333-333333333333';
const EMP_A1_ID = '66666666-6666-4666-8666-666666666661';

function buildPhase6TestApp(store) {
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

  const auditRepo = {
    async append(entry) {
      store.auditLogs.push({
        id: crypto.randomUUID(),
        createdAt: new Date().toISOString(),
        ...entry,
      });
    },
    async listScoped(auth, filter) {
      if (filter.companyId) {
        assertScope(auth, filter.companyId);
      }
      return store.auditLogs.filter((l) => {
        if (filter.companyId && l.companyId !== filter.companyId) return false;
        if (!filter.companyId && auth.role !== 'ADMIN') {
          if (!l.companyId || !auth.allowedCompanyIds.includes(l.companyId)) return false;
        }
        if (filter.action && l.action !== filter.action) return false;
        if (filter.entityType && l.entityType !== filter.entityType) return false;
        return true;
      });
    },
  };

  const auditService = new AuditService(auditRepo);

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

  const payrollRepo = {
    async findRun(auth, companyId, month, year) {
      assertScope(auth, companyId);
      return (
        store.runs.find((r) => r.companyId === companyId && r.month === month && r.year === year) ??
        null
      );
    },
    async findPreviousRun(auth, companyId, month, year) {
      assertScope(auth, companyId);
      const target = year * 12 + month;
      return (
        store.runs
          .filter((r) => r.companyId === companyId && r.year * 12 + r.month < target)
          .sort((a, b) => b.year * 12 + b.month - (a.year * 12 + a.month))[0] ?? null
      );
    },
    async listRunsForCompany(auth, companyId) {
      assertScope(auth, companyId);
      return store.runs.filter((r) => r.companyId === companyId);
    },
    async listLinesForRun(auth, companyId, runId) {
      assertScope(auth, companyId);
      return store.lines.filter((l) => l.companyId === companyId && l.payrollRunId === runId);
    },
  };

  const reportRepo = {
    async listReportsForCompany(auth, companyId) {
      assertScope(auth, companyId);
      return store.reports.filter((r) => r.companyId === companyId);
    },
  };

  const verificationRepo = {
    async listForRun(auth, companyId, payrollRunId) {
      assertScope(auth, companyId);
      return store.issues.filter(
        (i) => i.companyId === companyId && i.payrollRunId === payrollRunId,
      );
    },
    async findById(auth, companyId, issueId) {
      assertScope(auth, companyId);
      return store.issues.find((i) => i.id === issueId && i.companyId === companyId) ?? null;
    },
    async replaceForRun(auth, companyId, payrollRunId, detected) {
      assertScope(auth, companyId);
      store.issues = store.issues.filter(
        (i) => !(i.companyId === companyId && i.payrollRunId === payrollRunId),
      );
      const rows = detected.map((d) => ({
        id: crypto.randomUUID(),
        companyId,
        payrollRunId,
        ...d,
        isAcknowledged: false,
        acknowledgedBy: null,
        acknowledgedAt: null,
        createdAt: new Date().toISOString(),
      }));
      store.issues.push(...rows);
      return rows;
    },
    async acknowledgeIssue(auth, companyId, issueId, userId) {
      assertScope(auth, companyId);
      const row = store.issues.find((i) => i.id === issueId && i.companyId === companyId);
      if (!row) return null;
      row.isAcknowledged = true;
      row.acknowledgedBy = userId;
      row.acknowledgedAt = new Date().toISOString();
      return row;
    },
  };

  const payrollService = new PayrollService(
    payrollRepo,
    {},
    {},
    employeeRepo,
    companyRepo,
    {},
    auditService,
    reportRepo,
  );

  const verificationService = new VerificationService(
    verificationRepo,
    payrollRepo,
    companyRepo,
    employeeRepo,
    auditService,
  );

  return createApp({
    userRepo,
    authService: new AuthService(userRepo, auditService, { singleAdminOnly: false }),
    userService: new UserService(userRepo, auditService, { singleAdminOnly: false }),
    payrollService,
    verificationService,
    auditRepo,
  });
}

describe('Phase 6 API: Verification, History & Audit Log Viewer', () => {
  let store;
  let app;

  beforeAll(async () => {
    const hash = await bcrypt.hash('Qwerty@987', 10);
    const runId = '77777777-7777-4777-8777-777777777771';
    store = {
      users: [
        {
          id: 'u-cons-a',
          email: 'cons-a',
          passwordHash: hash,
          fullName: 'Consultant A',
          roleName: 'CONSULTANT',
          isActive: true,
        },
        {
          id: 'u-admin',
          email: 'admin',
          passwordHash: hash,
          fullName: 'Admin',
          roleName: 'ADMIN',
          isActive: true,
        },
      ],
      companyAccess: new Map([['u-cons-a', [COMPANY_A_ID]]]),
      companies: [
        {
          id: COMPANY_A_ID,
          name: 'Alpha Engineers',
          state: 'Karnataka',
          payrollPolicy: { grossVarianceThresholdPct: '25.00' },
        },
        {
          id: COMPANY_B_ID,
          name: 'Beta Corp',
          state: 'Karnataka',
          payrollPolicy: {},
        },
      ],
      branches: [{ id: BRANCH_A_ID, companyId: COMPANY_A_ID, state: 'Karnataka' }],
      employees: [
        {
          id: EMP_A1_ID,
          companyId: COMPANY_A_ID,
          branchId: BRANCH_A_ID,
          employeeCode: 'A001',
          name: 'Missing UAN Emp',
          gender: 'MALE',
          dob: '1992-01-01',
          doj: '2022-01-01',
          doe: null,
          uanEncrypted: encryptSensitive(''),
          esiIpNumber: '4939030995',
          status: 'ACTIVE',
          pfApplicable: true,
          esiApplicable: true,
        },
      ],
      runs: [
        {
          id: runId,
          companyId: COMPANY_A_ID,
          month: 11,
          year: 2026,
          daysInMonth: 30,
          status: 'LOCKED',
          totalEmployees: 1,
          totalGross: '18652.00',
          totalNetPay: '17000.00',
        },
      ],
      lines: [
        {
          id: 'line-a1',
          companyId: COMPANY_A_ID,
          payrollRunId: runId,
          employeeId: EMP_A1_ID,
          employeeCode: 'A001',
          employeeName: 'Missing UAN Emp',
          payableDays: '26.00',
          earnedGross: '18652.00',
          epfWage: '12600.00',
          eeEpf: '1512.00',
          erEps: '1050.00',
          esiWage: '18652.00',
          eeEsi: '140.00',
          netPay: '17000.00',
          formulaTrailJson: { epf: { applicable: true, ageAtMonthEnd: 34 }, esi: { covered: true } },
        },
      ],
      reports: [
        {
          id: 'rep-1',
          companyId: COMPANY_A_ID,
          payrollRunId: runId,
          reportType: 'PAYSHEET_XLSX',
          fileName: 'Alpha_Paysheet_2026-11.xlsx',
        },
      ],
      issues: [],
      auditLogs: [
        {
          id: 'aud-b',
          companyId: COMPANY_B_ID,
          action: 'PAYROLL_LOCK',
          entityType: 'payroll_run',
          entityId: 'run-b',
          createdAt: '2026-11-30T10:00:00.000Z',
        },
      ],
    };
    app = buildPhase6TestApp(store);
  });

  it('evaluates & acknowledges verification issues, returns payroll history with reports, and scopes audit logs strictly by tenant', async () => {
    const cons = request.agent(app);
    await cons.post('/api/v1/auth/login').send({ username: 'cons-a', password: 'Qwerty@987' });

    // 1. Run verification -> flags MISSING_UAN WARNING
    const verRes = await cons.get(`/api/v1/companies/${COMPANY_A_ID}/payroll/verification?month=11&year=2026`);
    expect(verRes.status).toBe(200);
    expect(verRes.body.data.issues).toHaveLength(1);
    const issueId = verRes.body.data.issues[0].id;
    expect(verRes.body.data.issues[0].issueCode).toBe('MISSING_UAN');

    // Acknowledge warning
    const ackRes = await cons.post(`/api/v1/companies/${COMPANY_A_ID}/payroll/verification/${issueId}/acknowledge`);
    expect(ackRes.status).toBe(200);
    expect(ackRes.body.data.isAcknowledged).toBe(true);

    // 2. History endpoint returns run + attached report files
    const histRes = await cons.get(`/api/v1/companies/${COMPANY_A_ID}/payroll/history`);
    expect(histRes.status).toBe(200);
    expect(histRes.body.data).toHaveLength(1);
    expect(histRes.body.data[0].reports).toHaveLength(1);

    // 3. Audit log scoping: Company B filter forbidden for Consultant A, unfiltered excludes Company B & system logs
    const crossAud = await cons.get(`/api/v1/audit-logs?companyId=${COMPANY_B_ID}`);
    expect(crossAud.status).toBe(403);

    const consAud = await cons.get('/api/v1/audit-logs');
    expect(consAud.status).toBe(200);
    expect(consAud.body.data.some((l) => l.companyId === COMPANY_B_ID)).toBe(false);
    expect(consAud.body.data.some((l) => l.action === 'VERIFICATION_ISSUE_ACK')).toBe(true);
  });

  it('refreshes findings that predate a recalculation', async () => {
    const run = store.runs[0];
    const oldIssue = {
      id: crypto.randomUUID(),
      companyId: COMPANY_A_ID,
      payrollRunId: run.id,
      employeeId: EMP_A1_ID,
      issueCode: 'ZERO_ATTENDANCE',
      severity: 'BLOCKING',
      createdAt: '2026-11-29T10:00:00.000Z',
    };
    const recalculated = {
      ...store,
      runs: [{ ...run, status: 'CALCULATED', calculatedAt: '2026-11-30T10:00:00.000Z' }],
      issues: [oldIssue],
    };
    const cons = request.agent(buildPhase6TestApp(recalculated));
    await cons.post('/api/v1/auth/login').send({ username: 'cons-a', password: 'Qwerty@987' });

    const result = await cons.get(
      `/api/v1/companies/${COMPANY_A_ID}/payroll/verification?month=11&year=2026`,
    );
    expect(result.status).toBe(200);
    expect(result.body.data.issues.map((issue) => issue.issueCode)).toEqual(['MISSING_UAN']);
  });
});
