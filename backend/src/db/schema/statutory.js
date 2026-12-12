import { OVERRIDABLE_STATUTORY_KEYS } from '@payroll/shared';
import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
  index,
  integer,
  numeric,
  pgTable,
  smallint,
  text,
  timestamp,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { companies } from './company.js';
import { employees } from './employee.js';
import { esiPeriodTypeEnum, genderEnum, statutoryValueTypeEnum } from './enums.js';

const overridableKeysSql = sql.raw(OVERRIDABLE_STATUTORY_KEYS.map((k) => `'${k}'`).join(', '));

export const statutoryConfig = pgTable(
  'statutory_config',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    companyId: uuid('company_id').references(() => companies.id, { onDelete: 'cascade' }),
    key: varchar('key', { length: 80 }).notNull(),
    value: varchar('value', { length: 120 }).notNull(),
    valueType: statutoryValueTypeEnum('value_type').notNull(),
    isCompanyOverridable: boolean('is_company_overridable').notNull().default(false),
    description: text('description'),
    effectiveFrom: date('effective_from', { mode: 'string' }).notNull(),
    effectiveTo: date('effective_to', { mode: 'string' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index('idx_statutory_config_company_key_eff').on(t.companyId, t.key, t.effectiveFrom),
    check(
      'chk_statutory_company_overridable_key',
      sql`${t.companyId} IS NULL OR ${t.key} IN (${overridableKeysSql})`,
    ),
    check(
      'chk_statutory_effective_dates',
      sql`${t.effectiveTo} IS NULL OR ${t.effectiveTo} >= ${t.effectiveFrom}`,
    ),
  ],
);

export const ptSlabs = pgTable(
  'pt_slabs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    companyId: uuid('company_id').references(() => companies.id, { onDelete: 'cascade' }),
    state: varchar('state', { length: 100 }).notNull(),
    jurisdiction: varchar('jurisdiction', { length: 120 }),
    gender: genderEnum('gender'),
    fromAmount: numeric('from_amount', { precision: 14, scale: 2 }).notNull(),
    toAmount: numeric('to_amount', { precision: 14, scale: 2 }),
    taxAmount: numeric('tax_amount', { precision: 14, scale: 2 }).notNull(),
    monthOverride: smallint('month_override'),
    effectiveFrom: date('effective_from', { mode: 'string' }).notNull(),
    effectiveTo: date('effective_to', { mode: 'string' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index('idx_pt_slabs_company_state_eff').on(
      t.companyId,
      t.state,
      t.jurisdiction,
      t.effectiveFrom,
    ),
    check(
      'chk_pt_slabs_amounts',
      sql`${t.toAmount} IS NULL OR ${t.toAmount} >= ${t.fromAmount}`,
    ),
    check(
      'chk_pt_slabs_month_override',
      sql`${t.monthOverride} IS NULL OR (${t.monthOverride} >= 1 AND ${t.monthOverride} <= 12)`,
    ),
    check(
      'chk_pt_slabs_effective_dates',
      sql`${t.effectiveTo} IS NULL OR ${t.effectiveTo} >= ${t.effectiveFrom}`,
    ),
  ],
);

export const esiContributionPeriods = pgTable(
  'esi_contribution_periods',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    employeeId: uuid('employee_id')
      .notNull()
      .references(() => employees.id, { onDelete: 'cascade' }),
    periodType: esiPeriodTypeEnum('period_type').notNull(),
    periodYear: integer('period_year').notNull(),
    periodStart: date('period_start', { mode: 'string' }).notNull(),
    periodEnd: date('period_end', { mode: 'string' }).notNull(),
    isEligibleAtStart: boolean('is_eligible_at_start').notNull(),
    initialEsiWage: numeric('initial_esi_wage', { precision: 14, scale: 2 }).notNull(),
    crossedCeilingInMonth: smallint('crossed_ceiling_in_month'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('idx_esi_periods_company_emp').on(t.companyId, t.employeeId, t.periodYear)],
);
