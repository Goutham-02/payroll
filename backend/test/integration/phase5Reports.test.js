import crypto from 'node:crypto';
import bcrypt from 'bcrypt';
import ExcelJS from 'exceljs';
import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { encryptSensitive } from '../../src/config/crypto.js';
import { TenantAccessDeniedError } from '../../src/models/errors.js';
import { AuditService } from '../../src/services/AuditService.js';
import { AuthService } from '../../src/services/AuthService.js';
import { PayrollService } from '../../src/services/PayrollService.js';
import { ReportService } from '../../src/services/ReportService.js';
import { StatutoryService } from '../../src/services/StatutoryService.js';
import { UserService } from '../../src/services/UserService.js';

const COMPANY_A_ID = '11111111-1111-4111-8111-111111111111';
const COMPANY_B_ID = '22222222-2222-4222-8222-222222222222';
const BRANCH_A_ID = '33333333-3333-4333-8333-333333333333';
const EMP_A1_ID = '66666666-6666-4666-8666-666666666661';

function buildPhase5TestApp(store) {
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
      return store.attendance.filter(
        (a) => a.companyId === companyId && (!a.payrollRunId || a.payrollRunId === runId),
      );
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
    async listActiveSalariesAsOf(auth, companyId) {
      assertScope(auth, companyId);
      const map = new Map();
      for (const e of store.employees.filter((emp) => emp.companyId === companyId)) {
        const s = store.salariesByEmp.get(e.id);
        if (s) map.set(e.id, s);
      }
      return map;
    },
    async listEsiPeriods() {
      return [];
    },
    async saveCalculatedRun(auth, companyId, runId, payload) {
      assertScope(auth, companyId);
      const run = store.runs.find((r) => r.id === runId);
      run.status = 'CALCULATED';
      Object.assign(run, payload.totals, {
        statutorySnapshotJson: payload.statutorySnapshotJson,
      });
      store.lines = store.lines.filter((l) => l.payrollRunId !== runId);
      const savedLines = payload.lines.map((l) => ({
        id: crypto.randomUUID(),
        companyId,
        payrollRunId: runId,
        ...l,
      }));
      store.lines.push(...savedLines);
      return { run, lines: savedLines };
    },
    async updateRunStatus(auth, companyId, runId, setFields) {
      assertScope(auth, companyId);
      const run = store.runs.find((r) => r.id === runId);
      Object.assign(run, setFields);
      return run;
    },
  };

  const reportRepo = {
    async listReportsForRun(auth, companyId, payrollRunId) {
      assertScope(auth, companyId);
      return store.reports
        .filter((r) => r.companyId === companyId && r.payrollRunId === payrollRunId)
        .map(({ fileContent: _blob, ...meta }) => meta);
    },
    async listReportsForCompany(auth, companyId) {
      assertScope(auth, companyId);
      return store.reports
        .filter((r) => r.companyId === companyId)
        .map(({ fileContent: _blob, ...meta }) => meta);
    },
    async findReportById(auth, companyId, reportId) {
      assertScope(auth, companyId);
      return store.reports.find((r) => r.id === reportId && r.companyId === companyId) ?? null;
    },
    async createReportFile(auth, companyId, record) {
      assertScope(auth, companyId);
      const row = {
        id: crypto.randomUUID(),
        companyId,
        ...record,
        generatedAt: new Date().toISOString(),
      };
      store.reports.push(row);
      const { fileContent: _blob, ...meta } = row;
      return meta;
    },
  };

  const statutoryService = new StatutoryService({
    async listConfig() {
      return [];
    },
    async listPtSlabs() {
      return [];
    },
  });
  statutoryService.getEffectiveConfig = async () => store.statutoryConfig;
  statutoryService.getEffectivePtSlabs = async () => store.ptSlabs;

  const payrollService = new PayrollService(
    payrollRepo,
    attendanceRepo,
    adjustmentRepo,
    employeeRepo,
    companyRepo,
    statutoryService,
    auditService,
  );

  const reportService = new ReportService(
    reportRepo,
    payrollRepo,
    companyRepo,
    employeeRepo,
    statutoryService,
    auditService,
  );

  return createApp({
    userRepo,
    authService: new AuthService(userRepo, auditService, { singleAdminOnly: false }),
    userService: new UserService(userRepo, auditService, { singleAdminOnly: false }),
    payrollService,
    reportService,
  });
}

describe('Phase 5: Report Generation, Pre-flight, Locking & Tenant Isolation', () => {
  let store;
  let app;

  beforeAll(async () => {
    const hash = await bcrypt.hash('Qwerty@987', 10);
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
      ],
      companyAccess: new Map([['u-cons-a', [COMPANY_A_ID]]]),
      companies: [
        {
          id: COMPANY_A_ID,
          name: 'Alpha Engineers',
          city: 'Tumkur',
          state: 'Karnataka',
          payrollPolicy: { lopBasis: 'FIXED_26', otMultiplier: '2.00', weeklyOffPolicy: 'PAID', earnedWageRounding: 'ROUND_HALF_UP' },
        },
        {
          id: COMPANY_B_ID,
          name: 'Beta Corp',
          city: 'Bengaluru',
          state: 'Karnataka',
          payrollPolicy: { lopBasis: 'FIXED_26', otMultiplier: '2.00', weeklyOffPolicy: 'PAID' },
        },
      ],
      branches: [{ id: BRANCH_A_ID, companyId: COMPANY_A_ID, state: 'Karnataka' }],
      employees: [
        {
          id: EMP_A1_ID,
          companyId: COMPANY_A_ID,
          branchId: BRANCH_A_ID,
          employeeCode: 'A001',
          name: 'Emp Snapshot Name',
          gender: 'MALE',
          dob: '1992-01-01',
          doj: '2022-01-01',
          doe: null,
          uanEncrypted: encryptSensitive('100759209539'),
          uanLast4: '9539',
          esiIpNumber: '4939030995',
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
              { code: 'BASIC', type: 'EARNING', amount: '12600.00', countsForEpfWage: true, countsForEsiWage: true, countsForPtWage: true, isProRata: true },
              { code: 'HRA', type: 'EARNING', amount: '6052.00', countsForEpfWage: false, countsForEsiWage: true, countsForPtWage: true, isProRata: true },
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
        EPF_ADMIN_MIN_AMOUNT: { value: '500.00' },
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
      ],
      runs: [],
      attendance: [
        {
          companyId: COMPANY_A_ID,
          employeeId: EMP_A1_ID,
          daysInMonth: '30.00',
          payableDays: '26.00',
          lopDays: '0.00',
          ncpDays: '0.00',
          otHours: '0.00',
        },
      ],
      adjustments: [],
      lines: [],
      reports: [],
      auditLogs: [],
    };
    app = buildPhase5TestApp(store);
  });

  it('rejects un-calculated runs, blocks cross-tenant access, generates & stores 3-sheet workbook + ECR + ESIC, and uses LOCKED snapshot even if live data changes', async () => {
    const cons = request.agent(app);
    await cons.post('/api/v1/auth/login').send({ username: 'cons-a', password: 'Qwerty@987' });

    // Cross-tenant isolation check
    const crossList = await cons.get(`/api/v1/companies/${COMPANY_B_ID}/reports?month=11&year=2026`);
    expect(crossList.status).toBe(403);

    const previewUrl = `/api/v1/companies/${COMPANY_A_ID}/reports/preview?month=11&year=2026`;
    expect((await cons.get(previewUrl.replace(COMPANY_A_ID, COMPANY_B_ID))).status).toBe(403);
    const emptyPreview = await cons.get(previewUrl);
    expect(emptyPreview.status).toBe(200);
    expect(emptyPreview.body.data).toBeNull();

    // Pre-flight refuses before run exists
    const preCalcFail = await cons
      .post(`/api/v1/companies/${COMPANY_A_ID}/reports/generate`)
      .send({ month: 11, year: 2026, reportType: 'PAYSHEET_XLSX' });
    expect(preCalcFail.status).toBe(422);
    expect(preCalcFail.body.error.details.blockingIssues[0].code).toBe('RUN_NOT_CALCULATED');

    // Calculate, verify, approve, lock run
    await cons.post(`/api/v1/companies/${COMPANY_A_ID}/payroll/calculate`).send({ month: 11, year: 2026 });
    const before = await cons.get(previewUrl);
    store.attendance[0].payableDays = '20.00';
    await cons.post(`/api/v1/companies/${COMPANY_A_ID}/payroll/recalculate`)
      .send({ month: 11, year: 2026 }).expect(200);
    const after = await cons.get(previewUrl);
    expect(after.body.data.paysheet.total.at(-1)).toBeLessThan(before.body.data.paysheet.total.at(-1));
    expect(after.body.data.paysheet.rows[0][4]).toBe(20);
    await cons.post(`/api/v1/companies/${COMPANY_A_ID}/payroll/verify`).send({ month: 11, year: 2026 });
    await cons.post(`/api/v1/companies/${COMPANY_A_ID}/payroll/approve`).send({ month: 11, year: 2026 });
    await cons.post(`/api/v1/companies/${COMPANY_A_ID}/payroll/lock`).send({ month: 11, year: 2026 });

    // Mutate live salary & employee name AFTER lock — locked reports MUST use stored payroll_lines!
    store.employees[0].name = 'Mutated Live Name';
    store.salariesByEmp.get(EMP_A1_ID).components[0].amount = '99999.00';

    const preview = await cons.get(previewUrl);
    expect(preview.status).toBe(200);
    expect(preview.body.data.paysheet.rows[0][3]).toBe('Emp Snapshot Name');
    expect(preview.body.data.paysheet.rows[0][5]).toBe(12600);
    expect(store.reports).toHaveLength(0);

    const genPayRes = await cons
      .post(`/api/v1/companies/${COMPANY_A_ID}/reports/generate`)
      .send({ month: 11, year: 2026, reportType: 'PAYSHEET_XLSX' });
    expect(genPayRes.status).toBe(201);
    expect(genPayRes.body.data.reportType).toBe('PAYSHEET_XLSX');
    expect(genPayRes.body.data.checksumSha256).toHaveLength(64);

    // Download binary & inspect workbook snapshot contents
    const dlRes = await cons
      .get(`/api/v1/companies/${COMPANY_A_ID}/reports/${genPayRes.body.data.id}/download`)
      .buffer(true)
      .parse((res, cb) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      });
    expect(dlRes.status).toBe(200);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(dlRes.body);
    expect(wb.worksheets.map((w) => w.name)).toEqual(['Paysheet', 'PF', 'ESI']);
    expect(wb.getWorksheet('Paysheet').getCell('D7').value).toBe('Emp Snapshot Name');
    expect(wb.getWorksheet('Paysheet').getCell('F7').value).toBe(12600);

    // Generate ECR & ESIC too
    const genEcr = await cons
      .post(`/api/v1/companies/${COMPANY_A_ID}/reports/generate`)
      .send({ month: 11, year: 2026, reportType: 'EPFO_ECR_TXT' });
    expect(genEcr.status).toBe(201);

    const genEsic = await cons
      .post(`/api/v1/companies/${COMPANY_A_ID}/reports/generate`)
      .send({ month: 11, year: 2026, reportType: 'ESIC_XLS' });
    expect(genEsic.status).toBe(201);

    for (const [reportType, sheetName] of [
      ['EPF_CALC_XLSX', 'EPF Calculation'], ['ESI_CALC_XLSX', 'ESI Calculation'],
    ]) {
      const generated = await cons.post(`/api/v1/companies/${COMPANY_A_ID}/reports/generate`)
        .send({ month: 11, year: 2026, reportType }).expect(201);
      const savedFile = store.reports.find((file) => file.id === generated.body.data.id);
      const calculation = new ExcelJS.Workbook();
      await calculation.xlsx.load(savedFile.fileContent);
      expect(calculation.worksheets.map((sheet) => sheet.name)).toEqual([sheetName]);
    }

    // Each explicit generation is archived and audited once.
    const reportAudits = store.auditLogs.filter((l) => l.action === 'REPORT_GENERATE');
    expect(reportAudits).toHaveLength(5);
  });
});
