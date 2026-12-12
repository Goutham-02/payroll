import { pgEnum } from 'drizzle-orm/pg-core';

export const roleNameEnum = pgEnum('role_name', ['ADMIN', 'CONSULTANT', 'DATA_ENTRY', 'VIEWER']);

export const registrationTypeEnum = pgEnum('registration_type', ['EPFO', 'ESIC', 'PT', 'LWF']);

export const genderEnum = pgEnum('gender', ['MALE', 'FEMALE', 'OTHER']);

export const employeeStatusEnum = pgEnum('employee_status', ['ACTIVE', 'EXITED', 'ON_HOLD']);

export const componentTypeEnum = pgEnum('component_type', ['EARNING', 'DEDUCTION']);

export const formulaTypeEnum = pgEnum('formula_type', [
  'FIXED',
  'PERCENT_OF_BASIC',
  'PERCENT_OF_GROSS',
  'BALANCING',
]);

export const payrollRunStatusEnum = pgEnum('payroll_run_status', [
  'DRAFT',
  'CALCULATED',
  'VERIFIED',
  'APPROVED',
  'LOCKED',
]);

export const adjustmentTypeEnum = pgEnum('adjustment_type', [
  'BONUS',
  'INCENTIVE',
  'OT',
  'ARREAR',
  'ADVANCE',
  'LOAN_RECOVERY',
  'OTHER_DEDUCTION',
  'OTHER_EARNING',
]);

export const esiPeriodTypeEnum = pgEnum('esi_period_type', ['APR_SEP', 'OCT_MAR']);

export const issueSeverityEnum = pgEnum('issue_severity', ['BLOCKING', 'WARNING']);

export const reportTypeEnum = pgEnum('report_type', [
  'PAYSHEET_XLSX',
  'EPFO_ECR_TXT',
  'ESIC_XLS',
  'EPF_CALC_XLSX',
  'ESI_CALC_XLSX',
]);

export const statutoryValueTypeEnum = pgEnum('statutory_value_type', [
  'DECIMAL',
  'INTEGER',
  'ROUNDING_MODE',
  'BOOLEAN',
]);

export const attendanceSourceEnum = pgEnum('attendance_source', ['IMPORT', 'MANUAL']);
