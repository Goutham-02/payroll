import { sql } from 'drizzle-orm';
import {
  boolean,
  date,
  index,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { branches, companies } from './company.js';
import { employeeStatusEnum, genderEnum } from './enums.js';

export const employees = pgTable(
  'employees',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    branchId: uuid('branch_id')
      .notNull()
      .references(() => branches.id, { onDelete: 'restrict' }),
    employeeCode: varchar('employee_code', { length: 50 }).notNull(),
    name: varchar('name', { length: 150 }).notNull(),
    fatherOrSpouseName: varchar('father_or_spouse_name', { length: 150 }),
    gender: genderEnum('gender').notNull(),
    dob: date('dob', { mode: 'string' }).notNull(),
    doj: date('doj', { mode: 'string' }).notNull(),
    doe: date('doe', { mode: 'string' }),
    exitReason: text('exit_reason'),
    uanEncrypted: text('uan_encrypted'),
    uanHash: varchar('uan_hash', { length: 64 }),
    uanLast4: varchar('uan_last4', { length: 4 }),
    esiIpNumber: varchar('esi_ip_number', { length: 30 }),
    bankName: varchar('bank_name', { length: 120 }),
    bankIfsc: varchar('bank_ifsc', { length: 11 }),
    bankAccountEncrypted: text('bank_account_encrypted'),
    bankAccountLast4: varchar('bank_account_last4', { length: 4 }),
    aadhaarEncrypted: text('aadhaar_encrypted'),
    aadhaarHash: varchar('aadhaar_hash', { length: 64 }),
    panEncrypted: text('pan_encrypted'),
    status: employeeStatusEnum('status').notNull().default('ACTIVE'),
    pfApplicable: boolean('pf_applicable').notNull().default(true),
    esiApplicable: boolean('esi_applicable').notNull().default(false),
    pfOnActualWages: boolean('pf_on_actual_wages').notNull().default(false),
    isInternationalWorker: boolean('is_international_worker').notNull().default(false),
    ptApplicable: boolean('pt_applicable').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('uq_employees_company_code').on(t.companyId, t.employeeCode),
    uniqueIndex('uq_employees_company_uan_hash')
      .on(t.companyId, t.uanHash)
      .where(sql`${t.uanHash} IS NOT NULL`),
    index('idx_employees_company_status').on(t.companyId, t.status),
    index('idx_employees_company_branch').on(t.companyId, t.branchId),
    index('idx_employees_company_esi_ip').on(t.companyId, t.esiIpNumber),
  ],
);
