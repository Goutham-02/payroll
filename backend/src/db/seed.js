import bcrypt from 'bcrypt';
import Decimal from 'decimal.js';
import { eq, ne } from 'drizzle-orm';
import { encryptSensitive, extractLast4, hashForLookup } from '../config/crypto.js';
import { closeDb, getDb } from '../config/db.js';
import { logger } from '../config/logger.js';
import {
  branches,
  companies,
  companyRegistrations,
  employees,
  employeeSalaries,
  employeeSalaryComponents,
  ptSlabs,
  roles,
  salaryComponents,
  salaryStructureComponents,
  salaryStructures,
  statutoryConfig,
  users,
} from './schema/index.js';

async function seed() {
  const db = getDb();

  const roleSeeds = [
    {
      name: 'ADMIN',
      description: 'System administrator with full global & company access',
      permissions: ['*'],
    },
    {
      name: 'CONSULTANT',
      description: 'HR Consultant managing assigned client companies and payroll runs',
      permissions: ['company:read', 'company:write', 'employee:write', 'payroll:process'],
    },
    {
      name: 'DATA_ENTRY',
      description: 'Data entry operator for employees, attendance, and adjustments',
      permissions: ['company:read', 'employee:write', 'attendance:write'],
    },
    {
      name: 'VIEWER',
      description: 'Read-only access to assigned companies and reports',
      permissions: ['company:read', 'report:read'],
    },
  ];

  for (const r of roleSeeds) {
    await db.insert(roles).values(r).onConflictDoNothing({ target: roles.name });
  }

  const allRoles = await db.select().from(roles);
  const roleByName = new Map(allRoles.map((r) => [r.name, r.id]));

  const adminPasswordHash = await bcrypt.hash('Qwerty@987', 12);

  await db
    .insert(users)
    .values({
      email: 'admin',
      passwordHash: adminPasswordHash,
      fullName: 'Administrator',
      roleId: roleByName.get('ADMIN'),
    })
    .onConflictDoUpdate({
      target: users.email,
      set: {
        passwordHash: adminPasswordHash,
        fullName: 'Administrator',
        roleId: roleByName.get('ADMIN'),
        isActive: true,
      },
    });

  // Enforce strictly one active admin user without deleting historical audit-referenced rows
  await db.update(users).set({ isActive: false }).where(ne(users.email, 'admin'));

  const demoCompanies = [
    {
      name: 'Kaveri Precision Manufacturing Pvt Ltd',
      legalName: 'Kaveri Precision Manufacturing Private Limited',
      pan: 'AABCK1234F',
      tan: 'BLRK12345A',
      address: 'Plot 42, Peenya Industrial Area Phase II',
      city: 'Bengaluru',
      state: 'Karnataka',
      pincode: '560058',
      epfo: 'BG/BNG/0045123/000',
      esic: '53000451230000999',
      pt: 'PT/BLR/992104',
      codePrefix: 'KPM',
      uanBase: 100900100000n,
      ipBase: 5301000000n,
    },
    {
      name: 'Deccan Cloud Solutions LLP',
      legalName: 'Deccan Cloud Solutions Limited Liability Partnership',
      pan: 'AABCD5678G',
      tan: 'BLRD56789B',
      address: '9th Floor, Orion Tech Park, Outer Ring Road',
      city: 'Bengaluru',
      state: 'Karnataka',
      pincode: '560103',
      epfo: 'BG/BNG/0089412/000',
      esic: '53000894120000602',
      pt: 'PT/BLR/884319',
      codePrefix: 'DCS',
      uanBase: 100900200000n,
      ipBase: 5302000000n,
    },
  ];

  // 3. Seed Global Statutory Config Defaults (company_id = NULL)
  const globalStatutorySeeds = [
    {
      companyId: null,
      key: 'EPF_EE_RATE',
      value: '0.12',
      valueType: 'DECIMAL',
      isCompanyOverridable: false,
      description: 'Employee EPF contribution rate (12%)',
      effectiveFrom: '2020-04-01',
    },
    {
      companyId: null,
      key: 'EPF_EPS_RATE',
      value: '0.0833',
      valueType: 'DECIMAL',
      isCompanyOverridable: false,
      description: 'Employer EPS share rate (8.33%)',
      effectiveFrom: '2020-04-01',
    },
    {
      companyId: null,
      key: 'EPF_WAGE_CEILING',
      value: '15000.00',
      valueType: 'DECIMAL',
      isCompanyOverridable: false,
      description: 'Statutory EPF/EPS monthly wage ceiling',
      effectiveFrom: '2020-04-01',
    },
    {
      companyId: null,
      key: 'EPF_EPS_MAX_CAP',
      value: '1250.00',
      valueType: 'DECIMAL',
      isCompanyOverridable: false,
      description: 'Maximum monthly EPS contribution cap derived from wage ceiling',
      effectiveFrom: '2020-04-01',
    },
    {
      companyId: null,
      key: 'EPF_EDLI_RATE',
      value: '0.005',
      valueType: 'DECIMAL',
      isCompanyOverridable: false,
      description: 'Employer EDLI contribution rate (0.5%)',
      effectiveFrom: '2020-04-01',
    },
    {
      companyId: null,
      key: 'EPF_ADMIN_RATE',
      value: '0.005',
      valueType: 'DECIMAL',
      isCompanyOverridable: false,
      description: 'EPF administrative charges rate (0.5%)',
      effectiveFrom: '2020-04-01',
    },
    {
      companyId: null,
      key: 'EPF_ADMIN_MIN_AMOUNT',
      value: '500.00',
      valueType: 'DECIMAL',
      isCompanyOverridable: true,
      description: 'Minimum monthly EPF admin charge per establishment',
      effectiveFrom: '2020-04-01',
    },
    {
      companyId: null,
      key: 'EPS_AGE_LIMIT',
      value: '58',
      valueType: 'INTEGER',
      isCompanyOverridable: false,
      description: 'Age cutoff after which EPS contribution stops and ER share goes to EPF',
      effectiveFrom: '2020-04-01',
    },
    {
      companyId: null,
      key: 'ESI_EE_RATE',
      value: '0.0075',
      valueType: 'DECIMAL',
      isCompanyOverridable: false,
      description: 'Employee ESI contribution rate (0.75%)',
      effectiveFrom: '2020-04-01',
    },
    {
      companyId: null,
      key: 'ESI_ER_RATE',
      value: '0.0325',
      valueType: 'DECIMAL',
      isCompanyOverridable: false,
      description: 'Employer ESI contribution rate (3.25%)',
      effectiveFrom: '2020-04-01',
    },
    {
      companyId: null,
      key: 'ESI_WAGE_CEILING',
      value: '21000.00',
      valueType: 'DECIMAL',
      isCompanyOverridable: false,
      description: 'Statutory ESIC monthly gross wage ceiling',
      effectiveFrom: '2020-04-01',
    },
    {
      companyId: null,
      key: 'EPF_ROUNDING',
      value: 'ROUND_HALF_UP',
      valueType: 'ROUNDING_MODE',
      isCompanyOverridable: true,
      description: 'EPF contribution rounding mode',
      effectiveFrom: '2020-04-01',
    },
    {
      companyId: null,
      key: 'ESI_ROUNDING',
      value: 'ROUND_UP',
      valueType: 'ROUNDING_MODE',
      isCompanyOverridable: true,
      description: 'ESI contribution rounding mode (rounds up to next rupee)',
      effectiveFrom: '2020-04-01',
    },
    {
      companyId: null,
      key: 'PT_ROUNDING',
      value: 'ROUND_HALF_UP',
      valueType: 'ROUNDING_MODE',
      isCompanyOverridable: true,
      description: 'Professional Tax rounding mode',
      effectiveFrom: '2020-04-01',
    },
    {
      companyId: null,
      key: 'NET_PAY_ROUNDING',
      value: 'ROUND_HALF_UP',
      valueType: 'ROUNDING_MODE',
      isCompanyOverridable: true,
      description: 'Net pay rounding mode',
      effectiveFrom: '2020-04-01',
    },
    {
      companyId: null,
      key: 'EPF_ALLOW_VOLUNTARY_HIGHER_WAGE',
      value: 'true',
      valueType: 'BOOLEAN',
      isCompanyOverridable: true,
      description: 'Allow pf_on_actual_wages override above statutory ceiling',
      effectiveFrom: '2020-04-01',
    },
  ];

  for (const cfg of globalStatutorySeeds) {
    await db.insert(statutoryConfig).values(cfg).onConflictDoNothing();
  }

  // 4. Seed Karnataka PT Slabs (effective-dated historical + current)
  const karnatakaPtSeeds = [
    {
      companyId: null,
      state: 'Karnataka',
      jurisdiction: null,
      gender: null,
      fromAmount: '0.00',
      toAmount: '14999.99',
      taxAmount: '0.00',
      monthOverride: null,
      effectiveFrom: '2015-04-01',
      effectiveTo: '2023-03-31',
    },
    {
      companyId: null,
      state: 'Karnataka',
      jurisdiction: null,
      gender: null,
      fromAmount: '15000.00',
      toAmount: null,
      taxAmount: '200.00',
      monthOverride: null,
      effectiveFrom: '2015-04-01',
      effectiveTo: '2023-03-31',
    },
    {
      companyId: null,
      state: 'Karnataka',
      jurisdiction: null,
      gender: null,
      fromAmount: '0.00',
      toAmount: '24999.99',
      taxAmount: '0.00',
      monthOverride: null,
      effectiveFrom: '2023-04-01',
      effectiveTo: null,
    },
    {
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
  ];

  for (const slab of karnatakaPtSeeds) {
    await db.insert(ptSlabs).values(slab).onConflictDoNothing();
  }

  const existingCompanies = await db.select().from(companies);
  if (existingCompanies.length === 0) {

  const firstNames = [
    'Raghav', 'Sneha', 'Karthik', 'Divya', 'Suresh',
    'Ananya', 'Vikram', 'Meera', 'Prakash', 'Nandini',
    'Harish', 'Pooja', 'Deepak', 'Kavitha', 'Manoj',
    'Shruti', 'Ramesh', 'Lakshmi', 'Nikhil', 'Swathi',
    'Ajay', 'Bhavana', 'Sanjay', 'Rekha', 'Ganesh',
  ];
  const lastNames = [
    'Rao', 'Sharma', 'Patil', 'Iyer', 'Kulkarni',
    'Menon', 'Reddy', 'Joshi', 'Hegde', 'Bhat',
  ];

  for (const cfg of demoCompanies) {
    const [company] = await db
      .insert(companies)
      .values({
        name: cfg.name,
        legalName: cfg.legalName,
        pan: cfg.pan,
        tan: cfg.tan,
        address: cfg.address,
        city: cfg.city,
        state: cfg.state,
        pincode: cfg.pincode,
        payrollPolicy: {
          lopBasis: 'CALENDAR_DAYS',
          otMultiplier: '2.00',
          weeklyOffPolicy: 'PAID',
          roundingDefaults: {
            epf: 'ROUND_HALF_UP',
            esi: 'ROUND_UP',
            pt: 'ROUND_HALF_UP',
            netPay: 'ROUND_HALF_UP',
          },
          grossVarianceThresholdPct: '25.00',
        },
      })
      .returning();

    if (!company) continue;

    const [hoBranch] = await db
      .insert(branches)
      .values({
        companyId: company.id,
        code: 'HO',
        name: `${cfg.city} Head Office`,
        address: cfg.address,
        state: cfg.state,
        isHeadOffice: true,
      })
      .returning();

    if (!hoBranch) continue;

    await db.insert(companyRegistrations).values([
      {
        companyId: company.id,
        branchId: hoBranch.id,
        type: 'EPFO',
        registrationCode: cfg.epfo,
        state: cfg.state,
        effectiveFrom: '2020-04-01',
      },
      {
        companyId: company.id,
        branchId: hoBranch.id,
        type: 'ESIC',
        registrationCode: cfg.esic,
        state: cfg.state,
        effectiveFrom: '2020-04-01',
      },
      {
        companyId: company.id,
        branchId: hoBranch.id,
        type: 'PT',
        registrationCode: cfg.pt,
        state: cfg.state,
        effectiveFrom: '2020-04-01',
      },
    ]);

    const employeeInserts = Array.from({ length: 25 }, (_, idx) => {
      const seq = idx + 1;
      const empCode = `${cfg.codePrefix}${String(seq).padStart(3, '0')}`;
      const uan = String(cfg.uanBase + BigInt(seq));
      const esiEligible = idx >= 10;
      const esiIp = esiEligible ? String(cfg.ipBase + BigInt(seq)) : null;
      const bankAcc = `9100${String(seq).padStart(8, '0')}`;
      const fullName = `${firstNames[idx % firstNames.length]} ${lastNames[idx % lastNames.length]}`;
      const gender = idx % 2 === 0 ? 'MALE' : 'FEMALE';
      const birthYear = idx === 24 ? 1966 : 1986 + (idx % 12);

      return {
        companyId: company.id,
        branchId: hoBranch.id,
        employeeCode: empCode,
        name: fullName,
        fatherOrSpouseName: `Guardian of ${firstNames[idx % firstNames.length]}`,
        gender,
        dob: `${birthYear}-${String((idx % 12) + 1).padStart(2, '0')}-15`,
        doj: `2022-${String((idx % 12) + 1).padStart(2, '0')}-01`,
        uanEncrypted: encryptSensitive(uan),
        uanHash: hashForLookup(uan),
        uanLast4: extractLast4(uan),
        esiIpNumber: esiIp,
        bankName: 'HDFC Bank',
        bankIfsc: 'HDFC0000240',
        bankAccountEncrypted: encryptSensitive(bankAcc),
        bankAccountLast4: extractLast4(bankAcc),
        status: 'ACTIVE',
        pfApplicable: true,
        esiApplicable: esiEligible,
        pfOnActualWages: idx < 3,
        isInternationalWorker: false,
        ptApplicable: true,
      };
    });

    await db.insert(employees).values(employeeInserts);
    logger.info({ company: company.name, employees: employeeInserts.length }, 'Seeded company');
  }
  }

  // 5. Seed Default Salary Components, Structures & Initial Salaries for All Companies
  const [adminUser] = await db.select().from(users).where(eq(users.email, 'admin')).limit(1);
  if (!adminUser) return;

  const allCompanies = await db.select().from(companies);
  for (const company of allCompanies) {
    const componentDefs = [
      {
        companyId: company.id,
        code: 'BASIC',
        name: 'Basic Salary',
        type: 'EARNING',
        countsForEpfWage: true,
        countsForEsiWage: true,
        countsForPtWage: true,
        isFixed: true,
        isProRata: true,
        formulaType: 'PERCENT_OF_GROSS',
        formulaValue: '50.0000',
        displayOrder: 1,
      },
      {
        companyId: company.id,
        code: 'HRA',
        name: 'House Rent Allowance',
        type: 'EARNING',
        countsForEpfWage: false,
        countsForEsiWage: true,
        countsForPtWage: true,
        isFixed: true,
        isProRata: true,
        formulaType: 'PERCENT_OF_BASIC',
        formulaValue: '40.0000',
        displayOrder: 2,
      },
      {
        companyId: company.id,
        code: 'CONV',
        name: 'Conveyance Allowance',
        type: 'EARNING',
        countsForEpfWage: true,
        countsForEsiWage: true,
        countsForPtWage: true,
        isFixed: true,
        isProRata: true,
        formulaType: 'FIXED',
        formulaValue: '1600.0000',
        displayOrder: 3,
      },
      {
        companyId: company.id,
        code: 'SPL',
        name: 'Special Allowance',
        type: 'EARNING',
        countsForEpfWage: true,
        countsForEsiWage: true,
        countsForPtWage: true,
        isFixed: true,
        isProRata: true,
        formulaType: 'BALANCING',
        formulaValue: null,
        displayOrder: 4,
      },
    ];

    for (const comp of componentDefs) {
      await db.insert(salaryComponents).values(comp).onConflictDoNothing();
    }

    const companyComps = await db
      .select()
      .from(salaryComponents)
      .where(eq(salaryComponents.companyId, company.id));
    const compByCode = new Map(companyComps.map((c) => [c.code, c]));

    await db
      .insert(salaryStructures)
      .values({
        companyId: company.id,
        name: 'Standard Staff Structure',
        description: '50% Basic, 40% of Basic HRA, 1600 Conveyance, Balancing Special Allowance',
      })
      .onConflictDoNothing();

    const [structure] = await db
      .select()
      .from(salaryStructures)
      .where(eq(salaryStructures.companyId, company.id))
      .limit(1);

    if (structure) {
      for (const comp of companyComps) {
        await db
          .insert(salaryStructureComponents)
          .values({
            companyId: company.id,
            structureId: structure.id,
            componentId: comp.id,
            defaultAmount: comp.code === 'CONV' ? '1600.00' : '0.00',
            formulaType: comp.formulaType,
            formulaValue: comp.formulaValue,
          })
          .onConflictDoNothing();
      }
    }

    const companyEmployees = await db
      .select()
      .from(employees)
      .where(eq(employees.companyId, company.id));

    for (let idx = 0; idx < companyEmployees.length; idx++) {
      const emp = companyEmployees[idx];
      const existingSal = await db
        .select()
        .from(employeeSalaries)
        .where(eq(employeeSalaries.employeeId, emp.id))
        .limit(1);
      if (existingSal.length > 0) continue;

      // Realistic spread: indices 0-9 higher pay (28k-45k), 10-24 ESI-range (16k-20.5k)
      const gross =
        idx < 10
          ? new Decimal(28000).plus(idx * 1800)
          : new Decimal(16000).plus((idx - 10) * 300);
      const basic = gross.mul('0.50').toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
      const hra = basic.mul('0.40').toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
      const conv = new Decimal('1600.00');
      const spl = gross.minus(basic).minus(hra).minus(conv);

      const [salaryRow] = await db
        .insert(employeeSalaries)
        .values({
          companyId: company.id,
          employeeId: emp.id,
          structureId: structure?.id ?? null,
          effectiveFrom: emp.doj,
          effectiveTo: null,
          ctcMonthly: gross.toFixed(2),
          grossMonthly: gross.toFixed(2),
          revisionReason: 'Initial appointment package',
          createdBy: adminUser.id,
        })
        .returning();

      const compAmounts = [
        { code: 'BASIC', amount: basic.toFixed(2) },
        { code: 'HRA', amount: hra.toFixed(2) },
        { code: 'CONV', amount: conv.toFixed(2) },
        { code: 'SPL', amount: spl.toFixed(2) },
      ];

      await db.insert(employeeSalaryComponents).values(
        compAmounts
          .filter((item) => compByCode.has(item.code))
          .map((item) => ({
            companyId: company.id,
            employeeSalaryId: salaryRow.id,
            componentId: compByCode.get(item.code).id,
            amount: item.amount,
          })),
      );
    }
  }
}

seed()
  .then(async () => {
    await closeDb();
    logger.info('Seed completed');
  })
  .catch(async (err) => {
    logger.error({ err }, 'Seed failed');
    await closeDb();
    process.exit(1);
  });
