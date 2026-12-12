import { relations } from 'drizzle-orm';
import { refreshTokens, roles, userCompanyAccess, users } from './auth.js';
import { branches, companies, companyRegistrations } from './company.js';
import { employees } from './employee.js';
import {
  attendanceEntries,
  attendanceImportTemplates,
  monthlyAdjustments,
  payrollLines,
  payrollRuns,
  reportFiles,
  verificationIssues,
} from './payroll.js';
import {
  employeeSalaries,
  employeeSalaryComponents,
  salaryComponents,
  salaryStructureComponents,
  salaryStructures,
} from './salary.js';

export const rolesRelations = relations(roles, ({ many }) => ({
  users: many(users),
}));

export const usersRelations = relations(users, ({ one, many }) => ({
  role: one(roles, { fields: [users.roleId], references: [roles.id] }),
  refreshTokens: many(refreshTokens),
  companyAccess: many(userCompanyAccess),
}));

export const userCompanyAccessRelations = relations(userCompanyAccess, ({ one }) => ({
  user: one(users, { fields: [userCompanyAccess.userId], references: [users.id] }),
  company: one(companies, { fields: [userCompanyAccess.companyId], references: [companies.id] }),
}));

export const companiesRelations = relations(companies, ({ many }) => ({
  branches: many(branches),
  registrations: many(companyRegistrations),
  employees: many(employees),
  payrollRuns: many(payrollRuns),
  userAccess: many(userCompanyAccess),
}));

export const branchesRelations = relations(branches, ({ one, many }) => ({
  company: one(companies, { fields: [branches.companyId], references: [companies.id] }),
  employees: many(employees),
}));

export const employeesRelations = relations(employees, ({ one, many }) => ({
  company: one(companies, { fields: [employees.companyId], references: [companies.id] }),
  branch: one(branches, { fields: [employees.branchId], references: [branches.id] }),
  salaries: many(employeeSalaries),
}));

export const salaryStructuresRelations = relations(salaryStructures, ({ many }) => ({
  components: many(salaryStructureComponents),
}));

export const salaryStructureComponentsRelations = relations(
  salaryStructureComponents,
  ({ one }) => ({
    structure: one(salaryStructures, {
      fields: [salaryStructureComponents.structureId],
      references: [salaryStructures.id],
    }),
    component: one(salaryComponents, {
      fields: [salaryStructureComponents.componentId],
      references: [salaryComponents.id],
    }),
  }),
);

export const employeeSalariesRelations = relations(employeeSalaries, ({ one, many }) => ({
  employee: one(employees, { fields: [employeeSalaries.employeeId], references: [employees.id] }),
  components: many(employeeSalaryComponents),
}));

export const employeeSalaryComponentsRelations = relations(
  employeeSalaryComponents,
  ({ one }) => ({
    salary: one(employeeSalaries, {
      fields: [employeeSalaryComponents.employeeSalaryId],
      references: [employeeSalaries.id],
    }),
    component: one(salaryComponents, {
      fields: [employeeSalaryComponents.componentId],
      references: [salaryComponents.id],
    }),
  }),
);

export const payrollRunsRelations = relations(payrollRuns, ({ one, many }) => ({
  company: one(companies, { fields: [payrollRuns.companyId], references: [companies.id] }),
  attendanceEntries: many(attendanceEntries),
  adjustments: many(monthlyAdjustments),
  lines: many(payrollLines),
  verificationIssues: many(verificationIssues),
  reportFiles: many(reportFiles),
}));

export const attendanceImportTemplatesRelations = relations(
  attendanceImportTemplates,
  ({ one }) => ({
    company: one(companies, {
      fields: [attendanceImportTemplates.companyId],
      references: [companies.id],
    }),
  }),
);
