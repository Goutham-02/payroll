import bcrypt from 'bcrypt';
import { ne } from 'drizzle-orm';
import { encryptSensitive, extractLast4, hashForLookup } from '../config/crypto.js';
import { closeDb, getDb } from '../config/db.js';
import { logger } from '../config/logger.js';
import {
  branches,
  companies,
  companyRegistrations,
  employees,
  roles,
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

  const existingCompanies = await db.select().from(companies);
  if (existingCompanies.length > 0) {
    logger.info('Demo companies already exist; skipping company/employee demo seed');
    return;
  }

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
