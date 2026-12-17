export const ROLES = ['ADMIN', 'CONSULTANT', 'DATA_ENTRY', 'VIEWER'];

export const REGISTRATION_TYPES = ['EPFO', 'ESIC', 'PT', 'LWF'];

export const GENDERS = ['MALE', 'FEMALE', 'OTHER'];

export const EMPLOYEE_STATUSES = ['ACTIVE', 'EXITED', 'ON_HOLD'];

export const COMPONENT_TYPES = ['EARNING', 'DEDUCTION'];

export const FORMULA_TYPES = ['FIXED', 'PERCENT_OF_BASIC', 'PERCENT_OF_GROSS', 'BALANCING'];

export const PAYROLL_RUN_STATUSES = ['DRAFT', 'CALCULATED', 'VERIFIED', 'APPROVED', 'LOCKED'];

export const ADJUSTMENT_TYPES = [
  'BONUS',
  'INCENTIVE',
  'OT',
  'ARREAR',
  'ADVANCE',
  'LOAN_RECOVERY',
  'OTHER_DEDUCTION',
  'OTHER_EARNING',
];

export const ROUNDING_MODES = ['ROUND_HALF_UP', 'ROUND_UP', 'TRUNCATE'];

export const LOP_BASES = ['CALENDAR_DAYS', 'FIXED_26', 'FIXED_30', 'FIXED_31'];

export const WEEKLY_OFF_POLICIES = ['PAID', 'UNPAID', 'ALTERNATE_SATURDAY'];

/**
 * Only legally configurable statutory parameters may be overridden at company level.
 * Core statutory rates/ceilings remain global (company_id = NULL).
 */
export const OVERRIDABLE_STATUTORY_KEYS = [
  'EPF_ROUNDING',
  'ESI_ROUNDING',
  'PT_ROUNDING',
  'NET_PAY_ROUNDING',
  'EPF_ADMIN_MIN_AMOUNT',
  'EPF_ALLOW_VOLUNTARY_HIGHER_WAGE',
];

export const ALL_STATUTORY_KEYS = [
  ...OVERRIDABLE_STATUTORY_KEYS,
  'EPF_EE_RATE',
  'EPF_EPS_RATE',
  'EPF_WAGE_CEILING',
  'EPF_EPS_MAX_CAP',
  'EPF_EDLI_RATE',
  'EPF_ADMIN_RATE',
  'EPS_AGE_LIMIT',
  'ESI_EE_RATE',
  'ESI_ER_RATE',
  'ESI_WAGE_CEILING',
];

export const STATUTORY_VALUE_TYPES = ['DECIMAL', 'INTEGER', 'ROUNDING_MODE', 'BOOLEAN'];

export const ATTENDANCE_TARGET_FIELDS = [
  'employeeCode',
  'presentDays',
  'paidLeaveDays',
  'weeklyOffDays',
  'holidayDays',
  'lopDays',
  'otHours',
  'esiZeroWageReasonCode',
];

export const ESIC_ZERO_WAGE_REASON_CODES = [
  { code: '0', label: 'Without Reason' },
  { code: '1', label: 'On Leave' },
  { code: '2', label: 'Left Service' },
  { code: '3', label: 'Retired' },
  { code: '4', label: 'Out of Coverage' },
  { code: '5', label: 'Expired' },
  { code: '6', label: 'Non Implemented Area' },
  { code: '7', label: 'Compliance by Immediate Employer' },
  { code: '8', label: 'Suspension of Work' },
  { code: '9', label: 'Strike / Lockout' },
  { code: '10', label: 'Retrenchment' },
  { code: '11', label: 'No Work' },
  { code: '12', label: 'Doesnt Belong To This Employer' },
  { code: '13', label: 'Duplicate IP' },
];

export const REPORT_TYPES = [
  'PAYSHEET_XLSX',
  'EPFO_ECR_TXT',
  'ESIC_XLS',
  'EPF_CALC_XLSX',
  'ESI_CALC_XLSX',
];

export const ERROR_CODES = {
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  UNAUTHORIZED: 'UNAUTHORIZED',
  FORBIDDEN: 'FORBIDDEN',
  TENANT_ACCESS_DENIED: 'TENANT_ACCESS_DENIED',
  NOT_FOUND: 'NOT_FOUND',
  CONFLICT: 'CONFLICT',
  STATUTORY_OVERRIDE_FORBIDDEN: 'STATUTORY_OVERRIDE_FORBIDDEN',
  RUN_LOCKED: 'RUN_LOCKED',
  RATE_LIMITED: 'RATE_LIMITED',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
};
