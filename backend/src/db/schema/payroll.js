import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  customType,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { users } from './auth.js';
import { branches, companies } from './company.js';
import { employees } from './employee.js';
import {
  adjustmentTypeEnum,
  attendanceSourceEnum,
  issueSeverityEnum,
  payrollRunStatusEnum,
  reportTypeEnum,
} from './enums.js';

const bytea = customType({
  dataType() {
    return 'bytea';
  },
});

export const attendanceImportTemplates = pgTable(
  'attendance_import_templates',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    name: varchar('name', { length: 120 }).notNull(),
    columnMapping: jsonb('column_mapping').notNull(),
    headerRowIndex: integer('header_row_index').notNull().default(1),
    isDefault: boolean('is_default').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [uniqueIndex('uq_attendance_templates_company_name').on(t.companyId, t.name)],
);

export const payrollRuns = pgTable(
  'payroll_runs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    month: smallint('month').notNull(),
    year: integer('year').notNull(),
    status: payrollRunStatusEnum('status').notNull().default('DRAFT'),
    daysInMonth: smallint('days_in_month').notNull(),
    totalEmployees: integer('total_employees').notNull().default(0),
    totalGross: numeric('total_gross', { precision: 14, scale: 2 }).notNull().default('0.00'),
    totalDeductions: numeric('total_deductions', { precision: 14, scale: 2 })
      .notNull()
      .default('0.00'),
    totalNetPay: numeric('total_net_pay', { precision: 14, scale: 2 }).notNull().default('0.00'),
    totalEmployerCost: numeric('total_employer_cost', { precision: 14, scale: 2 })
      .notNull()
      .default('0.00'),
    statutorySnapshotJson: jsonb('statutory_snapshot_json'),
    calculatedAt: timestamp('calculated_at', { withTimezone: true }),
    calculatedBy: uuid('calculated_by').references(() => users.id, { onDelete: 'restrict' }),
    verifiedAt: timestamp('verified_at', { withTimezone: true }),
    verifiedBy: uuid('verified_by').references(() => users.id, { onDelete: 'restrict' }),
    approvedAt: timestamp('approved_at', { withTimezone: true }),
    approvedBy: uuid('approved_by').references(() => users.id, { onDelete: 'restrict' }),
    lockedAt: timestamp('locked_at', { withTimezone: true }),
    lockedBy: uuid('locked_by').references(() => users.id, { onDelete: 'restrict' }),
    unlockReason: text('unlock_reason'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('uq_payroll_runs_company_month_year').on(t.companyId, t.month, t.year),
    index('idx_payroll_runs_company_status').on(t.companyId, t.status),
    check('chk_payroll_runs_month', sql`${t.month} >= 1 AND ${t.month} <= 12`),
    check('chk_payroll_runs_year', sql`${t.year} >= 2000 AND ${t.year} <= 2100`),
  ],
);

export const attendanceEntries = pgTable(
  'attendance_entries',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    payrollRunId: uuid('payroll_run_id')
      .notNull()
      .references(() => payrollRuns.id, { onDelete: 'cascade' }),
    employeeId: uuid('employee_id')
      .notNull()
      .references(() => employees.id, { onDelete: 'cascade' }),
    daysInMonth: numeric('days_in_month', { precision: 6, scale: 2 }).notNull(),
    presentDays: numeric('present_days', { precision: 6, scale: 2 }).notNull().default('0.00'),
    paidLeaveDays: numeric('paid_leave_days', { precision: 6, scale: 2 }).notNull().default('0.00'),
    weeklyOffDays: numeric('weekly_off_days', { precision: 6, scale: 2 }).notNull().default('0.00'),
    holidayDays: numeric('holiday_days', { precision: 6, scale: 2 }).notNull().default('0.00'),
    lopDays: numeric('lop_days', { precision: 6, scale: 2 }).notNull().default('0.00'),
    lopIsExplicit: boolean('lop_is_explicit'),
    otHours: numeric('ot_hours', { precision: 8, scale: 2 }).notNull().default('0.00'),
    ncpDays: numeric('ncp_days', { precision: 6, scale: 2 }).notNull().default('0.00'),
    payableDays: numeric('payable_days', { precision: 6, scale: 2 }).notNull().default('0.00'),
    esiZeroWageReasonCode: varchar('esi_zero_wage_reason_code', { length: 10 }),
    source: attendanceSourceEnum('source').notNull().default('MANUAL'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('uq_attendance_entries_run_emp').on(t.payrollRunId, t.employeeId),
    index('idx_attendance_entries_company_run').on(t.companyId, t.payrollRunId),
  ],
);

export const monthlyAdjustments = pgTable(
  'monthly_adjustments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    payrollRunId: uuid('payroll_run_id')
      .notNull()
      .references(() => payrollRuns.id, { onDelete: 'cascade' }),
    employeeId: uuid('employee_id')
      .notNull()
      .references(() => employees.id, { onDelete: 'cascade' }),
    type: adjustmentTypeEnum('type').notNull(),
    description: text('description').notNull(),
    amount: numeric('amount', { precision: 14, scale: 2 }).notNull(),
    countsForEpf: boolean('counts_for_epf').notNull().default(false),
    countsForEsi: boolean('counts_for_esi').notNull().default(false),
    countsForPt: boolean('counts_for_pt').notNull().default(false),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index('idx_monthly_adjustments_company_run_emp').on(t.companyId, t.payrollRunId, t.employeeId),
  ],
);

export const payrollLines = pgTable(
  'payroll_lines',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    payrollRunId: uuid('payroll_run_id')
      .notNull()
      .references(() => payrollRuns.id, { onDelete: 'cascade' }),
    employeeId: uuid('employee_id')
      .notNull()
      .references(() => employees.id, { onDelete: 'restrict' }),
    employeeCode: varchar('employee_code', { length: 50 }).notNull(),
    employeeName: varchar('employee_name', { length: 150 }).notNull(),
    branchId: uuid('branch_id')
      .notNull()
      .references(() => branches.id, { onDelete: 'restrict' }),
    payableDays: numeric('payable_days', { precision: 6, scale: 2 }).notNull(),
    lopDays: numeric('lop_days', { precision: 6, scale: 2 }).notNull(),
    ncpDays: numeric('ncp_days', { precision: 6, scale: 2 }).notNull(),
    earningsJson: jsonb('earnings_json').notNull(),
    deductionsJson: jsonb('deductions_json').notNull(),
    grossWages: numeric('gross_wages', { precision: 14, scale: 2 }).notNull(),
    earnedGross: numeric('earned_gross', { precision: 14, scale: 2 }).notNull(),
    epfWage: numeric('epf_wage', { precision: 14, scale: 2 }).notNull(),
    epsWage: numeric('eps_wage', { precision: 14, scale: 2 }).notNull(),
    edliWage: numeric('edli_wage', { precision: 14, scale: 2 }).notNull(),
    eeEpf: numeric('ee_epf', { precision: 14, scale: 2 }).notNull(),
    erEps: numeric('er_eps', { precision: 14, scale: 2 }).notNull(),
    erEpfDiff: numeric('er_epf_diff', { precision: 14, scale: 2 }).notNull(),
    edli: numeric('edli', { precision: 14, scale: 2 }).notNull(),
    adminCharges: numeric('admin_charges', { precision: 14, scale: 2 }).notNull(),
    esiWage: numeric('esi_wage', { precision: 14, scale: 2 }).notNull(),
    eeEsi: numeric('ee_esi', { precision: 14, scale: 2 }).notNull(),
    erEsi: numeric('er_esi', { precision: 14, scale: 2 }).notNull(),
    pt: numeric('pt', { precision: 14, scale: 2 }).notNull(),
    totalDeductions: numeric('total_deductions', { precision: 14, scale: 2 }).notNull(),
    netPay: numeric('net_pay', { precision: 14, scale: 2 }).notNull(),
    refundOfAdvances: numeric('refund_of_advances', { precision: 14, scale: 2 })
      .notNull()
      .default('0.00'),
    esiZeroWageReasonCode: varchar('esi_zero_wage_reason_code', { length: 10 }),
    formulaTrailJson: jsonb('formula_trail_json').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('uq_payroll_lines_run_emp').on(t.payrollRunId, t.employeeId),
    index('idx_payroll_lines_company_run').on(t.companyId, t.payrollRunId),
  ],
);

export const verificationIssues = pgTable(
  'verification_issues',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    payrollRunId: uuid('payroll_run_id')
      .notNull()
      .references(() => payrollRuns.id, { onDelete: 'cascade' }),
    employeeId: uuid('employee_id').references(() => employees.id, { onDelete: 'cascade' }),
    issueCode: varchar('issue_code', { length: 80 }).notNull(),
    severity: issueSeverityEnum('severity').notNull(),
    message: text('message').notNull(),
    detailsJson: jsonb('details_json'),
    isAcknowledged: boolean('is_acknowledged').notNull().default(false),
    acknowledgedBy: uuid('acknowledged_by').references(() => users.id, { onDelete: 'set null' }),
    acknowledgedAt: timestamp('acknowledged_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('idx_verification_issues_company_run').on(t.companyId, t.payrollRunId)],
);

export const reportFiles = pgTable(
  'report_files',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    payrollRunId: uuid('payroll_run_id')
      .notNull()
      .references(() => payrollRuns.id, { onDelete: 'cascade' }),
    reportType: reportTypeEnum('report_type').notNull(),
    fileName: varchar('file_name', { length: 255 }).notNull(),
    mimeType: varchar('mime_type', { length: 150 }).notNull(),
    fileSizeBytes: integer('file_size_bytes').notNull(),
    checksumSha256: varchar('checksum_sha256', { length: 64 }).notNull(),
    fileContent: bytea('file_content').notNull(),
    generatedBy: uuid('generated_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    generatedAt: timestamp('generated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('idx_report_files_company_run_type').on(t.companyId, t.payrollRunId, t.reportType)],
);
