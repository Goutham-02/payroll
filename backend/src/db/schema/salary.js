import {
  boolean,
  date,
  index,
  integer,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { users } from './auth.js';
import { companies } from './company.js';
import { employees } from './employee.js';
import { componentTypeEnum, formulaTypeEnum } from './enums.js';

export const salaryComponents = pgTable(
  'salary_components',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    code: varchar('code', { length: 50 }).notNull(),
    name: varchar('name', { length: 150 }).notNull(),
    type: componentTypeEnum('type').notNull(),
    countsForEpfWage: boolean('counts_for_epf_wage').notNull().default(false),
    countsForEsiWage: boolean('counts_for_esi_wage').notNull().default(false),
    countsForPtWage: boolean('counts_for_pt_wage').notNull().default(true),
    isFixed: boolean('is_fixed').notNull().default(true),
    isProRata: boolean('is_pro_rata').notNull().default(true),
    formulaType: formulaTypeEnum('formula_type').notNull().default('FIXED'),
    formulaValue: numeric('formula_value', { precision: 14, scale: 4 }),
    displayOrder: integer('display_order').notNull().default(0),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('uq_salary_components_company_code').on(t.companyId, t.code),
    index('idx_salary_components_company_id').on(t.companyId),
  ],
);

export const salaryStructures = pgTable(
  'salary_structures',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    name: varchar('name', { length: 150 }).notNull(),
    description: text('description'),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [uniqueIndex('uq_salary_structures_company_name').on(t.companyId, t.name)],
);

export const salaryStructureComponents = pgTable(
  'salary_structure_components',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    structureId: uuid('structure_id')
      .notNull()
      .references(() => salaryStructures.id, { onDelete: 'cascade' }),
    componentId: uuid('component_id')
      .notNull()
      .references(() => salaryComponents.id, { onDelete: 'restrict' }),
    defaultAmount: numeric('default_amount', { precision: 14, scale: 2 }).notNull().default('0.00'),
    formulaType: formulaTypeEnum('formula_type').notNull().default('FIXED'),
    formulaValue: numeric('formula_value', { precision: 14, scale: 4 }),
  },
  (t) => [
    uniqueIndex('uq_salary_structure_components_struct_comp').on(t.structureId, t.componentId),
    index('idx_salary_structure_components_company_id').on(t.companyId),
  ],
);

export const employeeSalaries = pgTable(
  'employee_salaries',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    employeeId: uuid('employee_id')
      .notNull()
      .references(() => employees.id, { onDelete: 'cascade' }),
    structureId: uuid('structure_id').references(() => salaryStructures.id, {
      onDelete: 'set null',
    }),
    effectiveFrom: date('effective_from', { mode: 'string' }).notNull(),
    effectiveTo: date('effective_to', { mode: 'string' }),
    ctcMonthly: numeric('ctc_monthly', { precision: 14, scale: 2 }).notNull().default('0.00'),
    grossMonthly: numeric('gross_monthly', { precision: 14, scale: 2 }).notNull().default('0.00'),
    revisionReason: text('revision_reason'),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index('idx_employee_salaries_company_emp_eff').on(t.companyId, t.employeeId, t.effectiveFrom),
    uniqueIndex('uq_employee_salaries_emp_eff_from').on(t.employeeId, t.effectiveFrom),
  ],
);

export const employeeSalaryComponents = pgTable(
  'employee_salary_components',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    employeeSalaryId: uuid('employee_salary_id')
      .notNull()
      .references(() => employeeSalaries.id, { onDelete: 'cascade' }),
    componentId: uuid('component_id')
      .notNull()
      .references(() => salaryComponents.id, { onDelete: 'restrict' }),
    amount: numeric('amount', { precision: 14, scale: 2 }).notNull(),
  },
  (t) => [
    uniqueIndex('uq_employee_salary_components_sal_comp').on(t.employeeSalaryId, t.componentId),
    index('idx_employee_salary_components_company_id').on(t.companyId),
  ],
);
