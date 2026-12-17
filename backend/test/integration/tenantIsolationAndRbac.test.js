import crypto from 'node:crypto';
import bcrypt from 'bcrypt';
import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { encryptSensitive, extractLast4, hashForLookup } from '../../src/config/crypto.js';
import { TenantAccessDeniedError } from '../../src/models/errors.js';
import { AuditService } from '../../src/services/AuditService.js';
import { AuthService } from '../../src/services/AuthService.js';
import { CompanyService } from '../../src/services/CompanyService.js';
import { EmployeeService } from '../../src/services/EmployeeService.js';
import { UserService } from '../../src/services/UserService.js';

const COMPANY_A_ID = '11111111-1111-4111-8111-111111111111';
const COMPANY_B_ID = '22222222-2222-4222-8222-222222222222';
const BRANCH_A_ID = '33333333-3333-4333-8333-333333333333';
const BRANCH_B_ID = '44444444-4444-4444-8444-444444444444';
const EMP_B_ID = '55555555-5555-4555-8555-555555555555';

function buildTestApp(store, authOptions = { singleAdminOnly: false }) {
  const userRepo = {
    async findByEmail(email) {
      return store.users.find((u) => u.email === email.toLowerCase()) ?? null;
    },
    async findById(userId) {
      return store.users.find((u) => u.id === userId) ?? null;
    },
    async getAllowedCompanyIds(userId, roleName) {
      if (roleName === 'ADMIN') return store.companies.map((c) => c.id);
      return store.companyAccess.get(userId) ?? [];
    },
    async listAllUsers() {
      return store.users.map((u) => ({
        id: u.id,
        email: u.email,
        fullName: u.fullName,
        role: u.roleName,
        isActive: u.isActive,
        lastLoginAt: u.lastLoginAt,
        createdAt: u.createdAt,
        companyIds: store.companyAccess.get(u.id) ?? [],
      }));
    },
    async findRoleByName(name) {
      return { id: `role-${name}`, name, description: name, permissions: [] };
    },
    async createUser(input) {
      const id = crypto.randomUUID();
      const roleName = input.roleId.replace('role-', '');
      const user = {
        id,
        email: input.email.toLowerCase(),
        passwordHash: input.passwordHash,
        fullName: input.fullName,
        roleId: input.roleId,
        roleName,
        isActive: true,
        lastLoginAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      store.users.push(user);
      store.companyAccess.set(id, input.companyIds);
      return user;
    },
    async updateUser() {
      return null;
    },
    async recordLastLogin(userId) {
      const u = store.users.find((x) => x.id === userId);
      if (u) u.lastLoginAt = new Date();
    },
    async createRefreshToken(input) {
      const row = { id: crypto.randomUUID(), ...input, revokedAt: null, createdAt: new Date() };
      store.refreshTokens.push(row);
      return row;
    },
    async findRefreshTokenByHash(tokenHash) {
      return store.refreshTokens.find((t) => t.tokenHash === tokenHash) ?? null;
    },
    async revokeRefreshTokenById(id) {
      const t = store.refreshTokens.find((x) => x.id === id);
      if (t && !t.revokedAt) t.revokedAt = new Date();
    },
    async revokeRefreshTokenFamily(familyId) {
      for (const t of store.refreshTokens) {
        if (t.familyId === familyId && !t.revokedAt) t.revokedAt = new Date();
      }
    },
  };

  const auditRepo = {
    async append(entry) {
      store.auditLogs.push(entry);
    },
  };
  const auditService = new AuditService(auditRepo);

  const assertScope = (auth, companyId) => {
    if (!auth.allowedCompanyIds.includes(companyId)) {
      throw new TenantAccessDeniedError(companyId);
    }
  };

  const companyRepo = {
    async listScoped(auth) {
      return store.companies.filter((c) => auth.allowedCompanyIds.includes(c.id));
    },
    async listPendingPayrollForMonth(auth, month, year) {
      const scoped = store.companies.filter((c) => auth.allowedCompanyIds.includes(c.id));
      return {
        totalCompanies: scoped.length,
        month,
        year,
        pendingCompanies: scoped.map((c) => ({
          id: c.id,
          name: c.name,
          state: c.state,
          pan: c.pan,
        })),
      };
    },
    async findByIdScoped(auth, companyId) {
      assertScope(auth, companyId);
      return store.companies.find((c) => c.id === companyId) ?? null;
    },
    async createCompany(auth, input) {
      const id = crypto.randomUUID();
      const company = { id, ...input, isActive: true, createdAt: new Date(), updatedAt: new Date() };
      store.companies.push(company);
      store.branches.push({
        id: crypto.randomUUID(),
        companyId: id,
        code: 'HO',
        name: 'Head Office',
        state: input.state,
        isHeadOffice: true,
      });
      const existing = store.companyAccess.get(auth.userId) ?? [];
      store.companyAccess.set(auth.userId, [...existing, id]);
      return company;
    },
    async updateCompany(auth, companyId, input) {
      assertScope(auth, companyId);
      const company = store.companies.find((c) => c.id === companyId);
      if (!company) return null;
      Object.assign(company, input);
      return company;
    },
    async listBranches(auth, companyId) {
      assertScope(auth, companyId);
      return store.branches.filter((b) => b.companyId === companyId);
    },
    async findBranchById(auth, companyId, branchId) {
      assertScope(auth, companyId);
      return store.branches.find((b) => b.companyId === companyId && b.id === branchId) ?? null;
    },
    async createBranch(auth, companyId, input) {
      assertScope(auth, companyId);
      const branch = { id: crypto.randomUUID(), companyId, ...input };
      store.branches.push(branch);
      return branch;
    },
    async listRegistrations(auth, companyId) {
      assertScope(auth, companyId);
      return store.registrations.filter((r) => r.companyId === companyId);
    },
    async createRegistration(auth, companyId, input) {
      assertScope(auth, companyId);
      const reg = { id: crypto.randomUUID(), companyId, ...input };
      store.registrations.push(reg);
      return reg;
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
    async findByCodeScoped(auth, companyId, employeeCode) {
      assertScope(auth, companyId);
      return (
        store.employees.find((e) => e.companyId === companyId && e.employeeCode === employeeCode) ??
        null
      );
    },
    async findByUanHashScoped(auth, companyId, uanHash) {
      assertScope(auth, companyId);
      return store.employees.find((e) => e.companyId === companyId && e.uanHash === uanHash) ?? null;
    },
    async listExistingIdentifiersScoped(auth, companyId) {
      const employees = await this.listScoped(auth, companyId);
      return employees.map(({ employeeCode, uanHash }) => ({ employeeCode, uanHash }));
    },
    async createEmployee(auth, companyId, input) {
      assertScope(auth, companyId);
      const uan = input.uan ? input.uan.trim() : null;
      const bankAcc = input.bankAccountNumber ? input.bankAccountNumber.trim() : null;
      const row = {
        id: crypto.randomUUID(),
        companyId,
        branchId: input.branchId,
        employeeCode: input.employeeCode,
        name: input.name,
        fatherOrSpouseName: input.fatherOrSpouseName || null,
        gender: input.gender,
        dob: input.dob,
        doj: input.doj,
        doe: input.doe ?? null,
        exitReason: input.exitReason ?? null,
        uanEncrypted: encryptSensitive(uan),
        uanHash: hashForLookup(uan),
        uanLast4: extractLast4(uan),
        esiIpNumber: input.esiIpNumber || null,
        bankName: input.bankName || null,
        bankIfsc: input.bankIfsc || null,
        bankAccountEncrypted: encryptSensitive(bankAcc),
        bankAccountLast4: extractLast4(bankAcc),
        aadhaarEncrypted: null,
        aadhaarHash: null,
        panEncrypted: null,
        status: input.status,
        pfApplicable: input.pfApplicable,
        esiApplicable: input.esiApplicable,
        pfOnActualWages: input.pfOnActualWages,
        isInternationalWorker: input.isInternationalWorker,
        ptApplicable: input.ptApplicable,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      store.employees.push(row);
      return row;
    },
    async createEmployeesBulk(auth, companyId, inputs) {
      return Promise.all(inputs.map((input) => this.createEmployee(auth, companyId, input)));
    },
    async updateEmployee(auth, companyId, employeeId, input) {
      assertScope(auth, companyId);
      const emp = store.employees.find((e) => e.companyId === companyId && e.id === employeeId);
      if (!emp) return null;
      Object.assign(emp, input, { updatedAt: new Date() });
      return emp;
    },
  };

  return createApp({
    userRepo,
    authService: new AuthService(userRepo, auditService, authOptions),
    userService: new UserService(userRepo, auditService, authOptions),
    companyService: new CompanyService(companyRepo, auditService),
    employeeService: new EmployeeService(employeeRepo, companyRepo, auditService),
  });
}

describe('Phase 1 API: Auth, RBAC, Multi-Tenant Isolation & Bulk Import', () => {
  let store;
  let app;

  beforeAll(async () => {
    const passHash = await bcrypt.hash('Qwerty@987', 10);
    store = {
      users: [
        {
          id: 'user-admin',
          email: 'admin',
          passwordHash: passHash,
          fullName: 'Administrator',
          roleId: 'role-ADMIN',
          roleName: 'ADMIN',
          isActive: true,
          lastLoginAt: null,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
        {
          id: 'user-a',
          email: 'usera@firm.in',
          passwordHash: passHash,
          fullName: 'User A (Company A only)',
          roleId: 'role-CONSULTANT',
          roleName: 'CONSULTANT',
          isActive: true,
          lastLoginAt: null,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
        {
          id: 'user-viewer',
          email: 'viewer@firm.in',
          passwordHash: passHash,
          fullName: 'Viewer A',
          roleId: 'role-VIEWER',
          roleName: 'VIEWER',
          isActive: true,
          lastLoginAt: null,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      ],
      companyAccess: new Map([
        ['user-a', [COMPANY_A_ID]],
        ['user-viewer', [COMPANY_A_ID]],
      ]),
      refreshTokens: [],
      companies: [
        {
          id: COMPANY_A_ID,
          name: 'Alpha Tech Pvt Ltd',
          pan: 'AABCA1234F',
          address: 'MG Road',
          city: 'Bengaluru',
          state: 'Karnataka',
          pincode: '560001',
          payrollPolicy: { lopBasis: 'CALENDAR_DAYS', otMultiplier: '2.00', weeklyOffPolicy: 'PAID' },
          isActive: true,
        },
        {
          id: COMPANY_B_ID,
          name: 'Beta Manufacturing Ltd',
          pan: 'AABCB5678G',
          address: 'Peenya',
          city: 'Bengaluru',
          state: 'Karnataka',
          pincode: '560058',
          payrollPolicy: { lopBasis: 'CALENDAR_DAYS', otMultiplier: '2.00', weeklyOffPolicy: 'PAID' },
          isActive: true,
        },
      ],
      branches: [
        {
          id: BRANCH_A_ID,
          companyId: COMPANY_A_ID,
          code: 'HO',
          name: 'Alpha HO',
          state: 'Karnataka',
          isHeadOffice: true,
        },
        {
          id: BRANCH_B_ID,
          companyId: COMPANY_B_ID,
          code: 'HO',
          name: 'Beta HO',
          state: 'Karnataka',
          isHeadOffice: true,
        },
      ],
      registrations: [],
      employees: [
        {
          id: EMP_B_ID,
          companyId: COMPANY_B_ID,
          branchId: BRANCH_B_ID,
          employeeCode: 'BETA001',
          name: 'Secret Beta Employee',
          fatherOrSpouseName: null,
          gender: 'MALE',
          dob: '1990-01-01',
          doj: '2023-01-01',
          doe: null,
          exitReason: null,
          uanEncrypted: encryptSensitive('100999888777'),
          uanHash: hashForLookup('100999888777'),
          uanLast4: '8777',
          esiIpNumber: null,
          bankName: 'SBI',
          bankIfsc: 'SBIN0000123',
          bankAccountEncrypted: encryptSensitive('112233445566'),
          bankAccountLast4: '5566',
          aadhaarEncrypted: null,
          aadhaarHash: null,
          panEncrypted: null,
          status: 'ACTIVE',
          pfApplicable: true,
          esiApplicable: false,
          pfOnActualWages: false,
          isInternationalWorker: false,
          ptApplicable: true,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      ],
      auditLogs: [],
    };
    app = buildTestApp(store);
  });

  it('rejects unauthenticated access and rotates httpOnly refresh tokens with reuse detection', async () => {
    const unauth = await request(app).get('/api/v1/companies');
    expect(unauth.status).toBe(401);

    const agent = request.agent(app);
    const loginRes = await agent
      .post('/api/v1/auth/login')
      .send({ username: 'usera@firm.in', password: 'Qwerty@987' });

    expect(loginRes.status).toBe(200);
    const cookies = loginRes.headers['set-cookie'];
    expect(cookies.some((c) => c.includes('payroll_access_token') && c.includes('HttpOnly'))).toBe(
      true,
    );

    const oldRefreshCookie = cookies.find((c) => c.startsWith('payroll_refresh_token='));
    const refreshRes = await agent.post('/api/v1/auth/refresh');
    expect(refreshRes.status).toBe(200);

    const replayRes = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', oldRefreshCookie);
    expect(replayRes.status).toBe(401);
  });

  it('strictly isolates User A from reading or modifying Company B data', async () => {
    const agentA = request.agent(app);
    await agentA.post('/api/v1/auth/login').send({
      username: 'usera@firm.in',
      password: 'Qwerty@987',
    });

    const listCompanies = await agentA.get('/api/v1/companies');
    expect(listCompanies.status).toBe(200);
    expect(listCompanies.body.data).toHaveLength(1);
    expect(listCompanies.body.data[0].id).toBe(COMPANY_A_ID);

    const pendingRes = await agentA.get('/api/v1/companies/payroll-pending?month=12&year=2026');
    expect(pendingRes.status).toBe(200);
    expect(pendingRes.body.data.totalCompanies).toBe(1);
    expect(pendingRes.body.data.pendingCompanies).toHaveLength(1);
    expect(pendingRes.body.data.pendingCompanies[0].id).toBe(COMPANY_A_ID);

    const getCompB = await agentA.get(`/api/v1/companies/${COMPANY_B_ID}`);
    expect(getCompB.status).toBe(403);
    expect(getCompB.body.error.code).toBe('TENANT_ACCESS_DENIED');

    const patchCompB = await agentA
      .patch(`/api/v1/companies/${COMPANY_B_ID}`)
      .send({ name: 'Hijacked' });
    expect(patchCompB.status).toBe(403);

    const listEmpB = await agentA.get(`/api/v1/companies/${COMPANY_B_ID}/employees`);
    expect(listEmpB.status).toBe(403);

    expect(
      (await agentA.get(`/api/v1/companies/${COMPANY_B_ID}/employees/${EMP_B_ID}`)).status,
    ).toBe(403);
    expect(
      (
        await agentA
          .patch(`/api/v1/companies/${COMPANY_B_ID}/employees/${EMP_B_ID}`)
          .send({ name: 'Tampered' })
      ).status,
    ).toBe(403);
    expect(
      (
        await agentA
          .post(`/api/v1/companies/${COMPANY_B_ID}/employees/${EMP_B_ID}/exit`)
          .send({ doe: '2026-12-01', exitReason: 'Forced' })
      ).status,
    ).toBe(403);

    const createEmpB = await agentA
      .post(`/api/v1/companies/${COMPANY_B_ID}/employees`)
      .send({
        branchId: BRANCH_B_ID,
        employeeCode: 'HACK001',
        name: 'Intruder',
        gender: 'MALE',
        dob: '1992-01-01',
        doj: '2024-01-01',
      });
    expect(createEmpB.status).toBe(403);

    const betaEmp = store.employees.find((e) => e.id === EMP_B_ID);
    expect(betaEmp.name).toBe('Secret Beta Employee');
    expect(betaEmp.status).toBe('ACTIVE');
  });

  it('enforces RBAC for VIEWER vs CONSULTANT vs ADMIN', async () => {
    const viewer = request.agent(app);
    await viewer.post('/api/v1/auth/login').send({
      username: 'viewer@firm.in',
      password: 'Qwerty@987',
    });

    expect((await viewer.get(`/api/v1/companies/${COMPANY_A_ID}/employees`)).status).toBe(200);
    expect(
      (
        await viewer.post(`/api/v1/companies/${COMPANY_A_ID}/employees`).send({
          branchId: BRANCH_A_ID,
          employeeCode: 'V001',
          name: 'Blocked',
          gender: 'MALE',
          dob: '1990-01-01',
          doj: '2024-01-01',
        })
      ).status,
    ).toBe(403);
    expect((await viewer.get('/api/v1/users')).status).toBe(403);

    const admin = request.agent(app);
    await admin.post('/api/v1/auth/login').send({
      username: 'admin',
      password: 'Qwerty@987',
    });
    expect((await admin.get('/api/v1/users')).status).toBe(200);
  });

  it('enforces single-admin login and blocks creating other users by default', async () => {
    const strictApp = buildTestApp(store, { singleAdminOnly: true });

    const nonAdminLogin = await request(strictApp).post('/api/v1/auth/login').send({
      username: 'usera@firm.in',
      password: 'Qwerty@987',
    });
    expect(nonAdminLogin.status).toBe(401);

    const adminAgent = request.agent(strictApp);
    const adminLogin = await adminAgent.post('/api/v1/auth/login').send({
      username: 'admin',
      password: 'Qwerty@987',
    });
    expect(adminLogin.status).toBe(200);

    const createUserRes = await adminAgent.post('/api/v1/users').send({
      email: 'other@firm.in',
      password: 'Password@123',
      fullName: 'Other User',
      role: 'CONSULTANT',
      companyIds: [COMPANY_A_ID],
    });
    expect(createUserRes.status).toBe(403);
  });

  it('encrypts sensitive fields, audits mutations with redaction, and validates CSV bulk import', async () => {
    const agentA = request.agent(app);
    await agentA.post('/api/v1/auth/login').send({
      username: 'usera@firm.in',
      password: 'Qwerty@987',
    });

    const createRes = await agentA
      .post(`/api/v1/companies/${COMPANY_A_ID}/employees`)
      .send({
        branchId: BRANCH_A_ID,
        employeeCode: 'ALP001',
        name: 'Ravi Kumar',
        gender: 'MALE',
        dob: '1991-05-10',
        doj: '2024-04-01',
        uan: '100900100001',
        bankAccountNumber: '910000001111',
        bankIfsc: 'HDFC0000240',
      });

    expect(createRes.status).toBe(201);
    expect(createRes.body.data.uan).toBe('100900100001');
    expect(createRes.body.data.uanMasked).toBe('********0001');
    expect(createRes.body.data.bankAccountMasked).toBe('********1111');
    expect(createRes.body.data.uanEncrypted).toBeUndefined();

    const listRes = await agentA.get(`/api/v1/companies/${COMPANY_A_ID}/employees`);
    expect(listRes.status).toBe(200);
    expect(listRes.body.data.find((employee) => employee.id === createRes.body.data.id).uan).toBe(
      '100900100001',
    );

    const csvPayload = [
      'employee_code,name,gender,dob,doj,uan,branch_code',
      'ALP002,Meena Kumari,FEMALE,1993-08-20,2024-06-01,100900100002,HO',
      'ALP003,Bad UAN User,MALE,1992-01-01,2024-06-01,12345,HO',
      'ALP001,Duplicate Code,MALE,1992-01-01,2024-06-01,100900100003,HO',
    ].join('\n');

    const importRes = await agentA
      .post(`/api/v1/companies/${COMPANY_A_ID}/employees/import`)
      .attach('file', Buffer.from(csvPayload, 'utf8'), 'employees.csv');

    expect(importRes.status).toBe(200);
    expect(importRes.body.data.totalRows).toBe(3);
    expect(importRes.body.data.importedCount).toBe(1);
    expect(importRes.body.data.skippedCount).toBe(2);
    expect(importRes.body.data.errors).toHaveLength(2);
    expect(store.auditLogs.some((l) => l.action === 'EMPLOYEE_BULK_IMPORT')).toBe(true);
  });
});
