import crypto from 'node:crypto';
import bcrypt from 'bcrypt';
import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { TenantAccessDeniedError } from '../../src/models/errors.js';
import { AdjustmentService } from '../../src/services/AdjustmentService.js';
import { AttendanceService } from '../../src/services/AttendanceService.js';
import { AuditService } from '../../src/services/AuditService.js';
import { AuthService } from '../../src/services/AuthService.js';
import { CompanyService } from '../../src/services/CompanyService.js';
import { EmployeeService } from '../../src/services/EmployeeService.js';
import { SalaryService } from '../../src/services/SalaryService.js';
import { StatutoryService } from '../../src/services/StatutoryService.js';
import { UserService } from '../../src/services/UserService.js';

const COMPANY_A_ID = '11111111-1111-4111-8111-111111111111';
const COMPANY_B_ID = '22222222-2222-4222-8222-222222222222';
const EMP_A1_ID = '66666666-6666-4666-8666-666666666661';
const EMP_A2_ID = '66666666-6666-4666-8666-666666666662';

function buildPhase3TestApp(store) {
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
  };

  const employeeRepo = {
    async listScoped(auth, companyId, filter = {}) {
      assertScope(auth, companyId);
      return store.employees.filter(
        (e) => e.companyId === companyId && (!filter.status || e.status === filter.status),
      );
    },
    async findByIdScoped(auth, companyId, employeeId) {
      assertScope(auth, companyId);
      return store.employees.find((e) => e.companyId === companyId && e.id === employeeId) ?? null;
    },
  };

  const attendanceRepo = {
    async findRun(auth, companyId, month, year) {
      assertScope(auth, companyId);
      return (
        store.runs.find((r) => r.companyId === companyId && r.month === month && r.year === year) ??
        null
      );
    },
    async findRunById(auth, companyId, runId) {
      assertScope(auth, companyId);
      return store.runs.find((r) => r.companyId === companyId && r.id === runId) ?? null;
    },
    async ensureDraftRun(auth, companyId, month, year, daysInMonth) {
      assertScope(auth, companyId);
      const existing = await this.findRun(auth, companyId, month, year);
      if (existing) return existing;
      const run = {
        id: crypto.randomUUID(),
        companyId,
        month,
        year,
        status: 'DRAFT',
        daysInMonth,
      };
      store.runs.push(run);
      return run;
    },
    async listEntriesForRun(auth, companyId, runId) {
      assertScope(auth, companyId);
      return store.attendance.filter((a) => a.companyId === companyId && a.payrollRunId === runId);
    },
    async upsertEntries(auth, companyId, runId, entries) {
      assertScope(auth, companyId);
      const saved = [];
      for (const e of entries) {
        const idx = store.attendance.findIndex(
          (x) => x.payrollRunId === runId && x.employeeId === e.employeeId,
        );
        const row = { id: crypto.randomUUID(), companyId, payrollRunId: runId, ...e };
        if (idx >= 0) {
          store.attendance[idx] = row;
        } else {
          store.attendance.push(row);
        }
        saved.push(row);
      }
      return saved;
    },
    async listTemplates(auth, companyId) {
      assertScope(auth, companyId);
      return store.templates.filter((t) => t.companyId === companyId);
    },
    async saveTemplate(auth, companyId, tpl) {
      assertScope(auth, companyId);
      for (const existing of store.templates) {
        if (existing.companyId === companyId && tpl.isDefault) existing.isDefault = false;
      }
      const row = { id: crypto.randomUUID(), companyId, ...tpl };
      store.templates.push(row);
      return row;
    },
  };

  const adjustmentRepo = {
    async listForRun(auth, companyId, runId) {
      assertScope(auth, companyId);
      return store.adjustments.filter((a) => a.companyId === companyId && a.payrollRunId === runId);
    },
    async findByIdScoped(auth, companyId, id) {
      assertScope(auth, companyId);
      return store.adjustments.find((a) => a.companyId === companyId && a.id === id) ?? null;
    },
    async createAdjustment(auth, companyId, input) {
      assertScope(auth, companyId);
      const row = { id: crypto.randomUUID(), companyId, ...input };
      store.adjustments.push(row);
      return row;
    },
    async deleteAdjustment(auth, companyId, id) {
      assertScope(auth, companyId);
      const idx = store.adjustments.findIndex((a) => a.companyId === companyId && a.id === id);
      if (idx < 0) return null;
      const [removed] = store.adjustments.splice(idx, 1);
      return removed;
    },
  };

  return createApp({
    userRepo,
    authService: new AuthService(userRepo, auditService, { singleAdminOnly: false }),
    userService: new UserService(userRepo, auditService, { singleAdminOnly: false }),
    companyService: new CompanyService(companyRepo, auditService),
    employeeService: new EmployeeService(employeeRepo, companyRepo, auditService),
    salaryService: new SalaryService({}, employeeRepo, auditService),
    statutoryService: new StatutoryService({}, auditService),
    attendanceService: new AttendanceService(attendanceRepo, employeeRepo, companyRepo, auditService),
    adjustmentService: new AdjustmentService(
      adjustmentRepo,
      attendanceRepo,
      employeeRepo,
      auditService,
    ),
  });
}

describe('Phase 3 API: Attendance Mapping/Grid & Monthly Adjustments', () => {
  let store;
  let app;

  beforeAll(async () => {
    const passHash = await bcrypt.hash('Qwerty@987', 10);
    store = {
      users: [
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
          payrollPolicy: { weeklyOffPolicy: 'PAID' },
        },
        {
          id: COMPANY_B_ID,
          name: 'Beta',
          payrollPolicy: { weeklyOffPolicy: 'PAID' },
        },
      ],
      employees: [
        { id: EMP_A1_ID, companyId: COMPANY_A_ID, employeeCode: 'A001', name: 'Emp One', status: 'ACTIVE' },
        { id: EMP_A2_ID, companyId: COMPANY_A_ID, employeeCode: 'A002', name: 'Emp Two', status: 'ACTIVE' },
      ],
      runs: [],
      attendance: [],
      templates: [],
      adjustments: [],
      auditLogs: [],
    };
    app = buildPhase3TestApp(store);
  });

  it('distinguishes saved full attendance from defaults and empty runs by period', async () => {
    const agent = request.agent(app);
    await agent.post('/api/v1/auth/login').send({ username: 'cons-a', password: 'Qwerty@987' });
    const path = `/api/v1/companies/${COMPANY_A_ID}/attendance`;
    const period = { month: 1, year: 2027 };
    const fresh = await agent.get(path).query(period);
    expect(fresh.body.data.hasSavedAttendance).toBe(false);
    expect(fresh.body.data.rows.map((row) => row.isSaved)).toEqual([false, false]);

    await agent.put(path).send({
      ...period,
      entries: [{ employeeId: EMP_A1_ID, presentDays: 31, weeklyOffDays: 1 }],
    }).expect(400);
    const empty = await agent.get(path).query(period);
    expect(empty.body.data.hasSavedAttendance).toBe(false);

    await agent.put(path).send({
      ...period,
      entries: [{ employeeId: EMP_A1_ID, presentDays: 31 }],
    }).expect(200);
    const saved = await agent.get(path).query(period);
    expect(saved.body.data.hasSavedAttendance).toBe(true);
    expect(saved.body.data.rows.map((row) => row.isSaved)).toEqual([true, false]);
    const otherYear = await agent.get(path).query({ month: 1, year: 2026 });
    expect(otherYear.body.data.hasSavedAttendance).toBe(false);
  });

  it('previews, maps, saves template, validates rows, and auto-applies template next month', async () => {
    const agent = request.agent(app);
    await agent.post('/api/v1/auth/login').send({ username: 'cons-a', password: 'Qwerty@987' });

    const csv = [
      'EmpCode,DaysWorked,WO,OT',
      'A001,24,4,5',
      'A001,25,4,0', // duplicate in file
      'UNKNOWN,22,4,0', // unknown employee
      'A002,35,0,0', // exceeds 31 days in Dec
    ].join('\n');

    const previewRes = await agent
      .post(`/api/v1/companies/${COMPANY_A_ID}/attendance/preview`)
      .attach('file', Buffer.from(csv, 'utf8'), 'dec.csv');
    expect(previewRes.status).toBe(200);
    expect(previewRes.body.data.headers).toEqual(['EmpCode', 'DaysWorked', 'WO', 'OT']);

    const importRes = await agent
      .post(`/api/v1/companies/${COMPANY_A_ID}/attendance/import`)
      .field('month', '12')
      .field('year', '2026')
      .field('saveTemplateName', 'Alpha Standard')
      .field(
        'columnMapping',
        JSON.stringify({
          employeeCode: 'EmpCode',
          presentDays: 'DaysWorked',
          weeklyOffDays: 'WO',
          otHours: 'OT',
        }),
      )
      .attach('file', Buffer.from(csv, 'utf8'), 'dec.csv');

    expect(importRes.status).toBe(200);
    expect(importRes.body.data.importedCount).toBe(1);
    expect(importRes.body.data.skippedCount).toBe(3);
    expect(importRes.body.data.errors).toHaveLength(3);

    const partial = await agent.get(`/api/v1/companies/${COMPANY_A_ID}/attendance?month=12&year=2026`);
    expect(partial.body.data.hasSavedAttendance).toBe(true);
    expect(partial.body.data.rows.map((row) => row.isSaved)).toEqual([true, false]);

    // Next month preview returns the saved template automatically
    const nextPreview = await agent
      .post(`/api/v1/companies/${COMPANY_A_ID}/attendance/preview`)
      .attach('file', Buffer.from(csv, 'utf8'), 'jan.csv');
    expect(nextPreview.body.data.defaultTemplate.name).toBe('Alpha Standard');

    // Cross-tenant check
    const crossAtt = await agent.get(`/api/v1/companies/${COMPANY_B_ID}/attendance?month=12&year=2026`);
    expect(crossAtt.status).toBe(403);
  });

  it('saves attendance grid, imports adjustments, and blocks mutations when run is LOCKED', async () => {
    const agent = request.agent(app);
    await agent.post('/api/v1/auth/login').send({ username: 'cons-a', password: 'Qwerty@987' });

    const gridSave = await agent.put(`/api/v1/companies/${COMPANY_A_ID}/attendance`).send({
      month: 12,
      year: 2026,
      entries: [
        { employeeId: EMP_A1_ID, presentDays: 25, paidLeaveDays: 2, weeklyOffDays: 4 },
        { employeeId: EMP_A2_ID, presentDays: 20, paidLeaveDays: 0, weeklyOffDays: 4 },
      ],
    });
    expect(gridSave.status).toBe(200);
    expect(gridSave.body.data.savedCount).toBe(2);

    const grid = await agent.get(`/api/v1/companies/${COMPANY_A_ID}/attendance?month=12&year=2026`);
    expect(grid.body.data.hasSavedAttendance).toBe(true);
    expect(grid.body.data.rows.map((row) => row.isSaved)).toEqual([true, true]);

    const adjCreate = await agent.post(`/api/v1/companies/${COMPANY_A_ID}/adjustments`).send({
      month: 12,
      year: 2026,
      employeeId: EMP_A1_ID,
      type: 'BONUS',
      description: 'Year-end bonus',
      amount: '5000.00',
      countsForEpf: false,
      countsForEsi: true,
      countsForPt: true,
    });
    expect(adjCreate.status).toBe(201);

    const adjCsv = [
      'employee_code,type,description,amount,counts_for_epf',
      'A002,ARREAR,Salary arrear,1200.50,true',
      'NOPE,BONUS,Invalid emp,500,false',
    ].join('\n');

    const adjImport = await agent
      .post(`/api/v1/companies/${COMPANY_A_ID}/adjustments/import`)
      .field('month', '12')
      .field('year', '2026')
      .attach('file', Buffer.from(adjCsv, 'utf8'), 'adj.csv');
    expect(adjImport.status).toBe(200);
    expect(adjImport.body.data.importedCount).toBe(1);
    expect(adjImport.body.data.skippedCount).toBe(1);

    // Lock the Dec 2026 run and verify edits & adjustments are blocked
    store.runs.find((r) => r.companyId === COMPANY_A_ID && r.month === 12).status = 'LOCKED';

    const lockedAtt = await agent.put(`/api/v1/companies/${COMPANY_A_ID}/attendance`).send({
      month: 12,
      year: 2026,
      entries: [{ employeeId: EMP_A1_ID, presentDays: 20 }],
    });
    expect(lockedAtt.status).toBe(409);
    expect(lockedAtt.body.error.code).toBe('RUN_LOCKED');

    const lockedAdj = await agent.post(`/api/v1/companies/${COMPANY_A_ID}/adjustments`).send({
      month: 12,
      year: 2026,
      employeeId: EMP_A1_ID,
      type: 'INCENTIVE',
      description: 'Blocked',
      amount: '100.00',
    });
    expect(lockedAdj.status).toBe(409);
  });
});
