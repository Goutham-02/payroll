import { z } from 'zod';
import {
  ADJUSTMENT_TYPES,
  ALL_STATUTORY_KEYS,
  COMPONENT_TYPES,
  EMPLOYEE_STATUSES,
  FORMULA_TYPES,
  GENDERS,
  LOP_BASES,
  REGISTRATION_TYPES,
  REPORT_TYPES,
  ROLES,
  ROUNDING_MODES,
  STATUTORY_VALUE_TYPES,
  WEEKLY_OFF_POLICIES,
} from '../constants/index.js';

export const uuidSchema = z.string().uuid('Invalid UUID');

export const loginSchema = z.object({
  username: z.string().trim().min(2, 'Username is required').max(255),
  password: z.string().min(8, 'Password must be at least 8 characters').max(128),
});

export const createUserSchema = z.object({
  email: z.string().trim().email().max(255),
  password: z.string().min(8).max(128),
  fullName: z.string().trim().min(2).max(150),
  role: z.enum(ROLES),
  companyIds: z.array(uuidSchema).default([]),
});

export const updateUserSchema = z.object({
  fullName: z.string().trim().min(2).max(150).optional(),
  role: z.enum(ROLES).optional(),
  isActive: z.boolean().optional(),
  companyIds: z.array(uuidSchema).optional(),
});

export const payrollPolicySchema = z.object({
  lopBasis: z.enum(LOP_BASES).default('CALENDAR_DAYS'),
  otMultiplier: z
    .string()
    .regex(/^\d+(\.\d{1,2})?$/, 'Invalid OT multiplier')
    .default('2.00'),
  weeklyOffPolicy: z.enum(WEEKLY_OFF_POLICIES).default('PAID'),
  earnedWageRounding: z.enum(['NONE', ...ROUNDING_MODES]).default('ROUND_HALF_UP'),
  esiErRoundingLevel: z.enum(['TOTAL', 'PER_EMPLOYEE']).default('TOTAL'),
  recentLeftMonths: z.number().int().min(0).max(24).default(3),
  place: z.string().trim().max(120).optional(),
  roundingDefaults: z
    .object({
      earnings: z.enum(['NONE', ...ROUNDING_MODES]).default('ROUND_HALF_UP'),
      epf: z.enum(ROUNDING_MODES).default('ROUND_HALF_UP'),
      esi: z.enum(ROUNDING_MODES).default('ROUND_UP'),
      pt: z.enum(ROUNDING_MODES).default('ROUND_HALF_UP'),
      netPay: z.enum(ROUNDING_MODES).default('ROUND_HALF_UP'),
    })
    .default({}),
  grossVarianceThresholdPct: z
    .string()
    .regex(/^\d+(\.\d{1,2})?$/, 'Invalid threshold percentage')
    .default('25.00'),
});

export const createCompanySchema = z.object({
  name: z.string().trim().min(2).max(200),
  legalName: z.string().trim().min(2).max(250).optional(),
  pan: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/, 'PAN must be 10 characters (e.g. ABCDE1234F)'),
  tan: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{4}[0-9]{5}[A-Z]{1}$/, 'Invalid TAN format')
    .optional()
    .or(z.literal('')),
  address: z.string().trim().min(3).max(500),
  city: z.string().trim().min(2).max(100),
  state: z.string().trim().min(2).max(100),
  pincode: z
    .string()
    .trim()
    .regex(/^[0-9]{6}$/, 'Pincode must be 6 digits'),
  payrollPolicy: payrollPolicySchema.default({}),
});

export const updateCompanySchema = createCompanySchema.partial().extend({
  payrollPolicy: payrollPolicySchema
    .extend({
      roundingDefaults: payrollPolicySchema.shape.roundingDefaults.removeDefault().partial(),
    })
    .partial()
    .optional(),
  isActive: z.boolean().optional(),
});

export const createBranchSchema = z.object({
  code: z.string().trim().min(1).max(30),
  name: z.string().trim().min(2).max(150),
  address: z.string().trim().min(2).max(500).optional(),
  state: z.string().trim().min(2).max(100),
  isHeadOffice: z.boolean().default(false),
});

export const updateBranchSchema = createBranchSchema.partial();

export const createRegistrationSchema = z.object({
  branchId: uuidSchema.nullable().optional(),
  type: z.enum(REGISTRATION_TYPES),
  registrationCode: z.string().trim().min(3).max(100),
  state: z.string().trim().min(2).max(100),
  effectiveFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD date'),
  effectiveTo: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD date')
    .nullable()
    .optional(),
});

export const updateRegistrationSchema = createRegistrationSchema.partial();

const isoDateRegex = /^\d{4}-\d{2}-\d{2}$/;

export const createEmployeeSchema = z.object({
  branchId: uuidSchema,
  employeeCode: z.string().trim().min(1).max(50),
  name: z.string().trim().min(2).max(150),
  fatherOrSpouseName: z.string().trim().min(1).max(150).optional().or(z.literal('')),
  gender: z.enum(GENDERS),
  dob: z.string().regex(isoDateRegex, 'DOB must be YYYY-MM-DD'),
  doj: z.string().regex(isoDateRegex, 'DOJ must be YYYY-MM-DD'),
  doe: z.string().regex(isoDateRegex, 'DOE must be YYYY-MM-DD').nullable().optional(),
  exitReason: z.string().trim().max(300).nullable().optional(),
  uan: z
    .string()
    .trim()
    .regex(/^\d{12}$/, 'UAN must be exactly 12 digits')
    .nullable()
    .optional()
    .or(z.literal('')),
  esiIpNumber: z
    .string()
    .trim()
    .regex(/^\d{10,17}$/, 'ESIC IP number must be 10-17 digits')
    .nullable()
    .optional()
    .or(z.literal('')),
  bankName: z.string().trim().max(120).optional().or(z.literal('')),
  bankIfsc: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{4}0[A-Z0-9]{6}$/, 'Invalid IFSC code')
    .optional()
    .or(z.literal('')),
  bankAccountNumber: z.string().trim().min(6).max(30).optional().or(z.literal('')),
  aadhaar: z
    .string()
    .trim()
    .regex(/^\d{12}$/, 'Aadhaar must be 12 digits')
    .optional()
    .or(z.literal('')),
  pan: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/, 'Invalid PAN')
    .optional()
    .or(z.literal('')),
  status: z.enum(EMPLOYEE_STATUSES).default('ACTIVE'),
  pfApplicable: z.boolean().default(true),
  esiApplicable: z.boolean().default(false),
  pfOnActualWages: z.boolean().default(false),
  isInternationalWorker: z.boolean().default(false),
  ptApplicable: z.boolean().default(true),
});

export const updateEmployeeSchema = createEmployeeSchema.partial();

export const exitEmployeeSchema = z.object({
  doe: z.string().regex(isoDateRegex, 'DOE must be YYYY-MM-DD'),
  exitReason: z.string().trim().min(2).max(300),
});

const moneyStringSchema = z
  .string()
  .trim()
  .regex(/^\d+(\.\d{1,2})?$/, 'Must be a non-negative amount with up to 2 decimals');

export const createSalaryComponentSchema = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .min(1)
    .max(50)
    .regex(/^[A-Z0-9_]+$/, 'Code must be uppercase alphanumeric with underscores'),
  name: z.string().trim().min(2).max(150),
  type: z.enum(COMPONENT_TYPES),
  countsForEpfWage: z.boolean().default(false),
  countsForEsiWage: z.boolean().default(false),
  countsForPtWage: z.boolean().default(true),
  isFixed: z.boolean().default(true),
  isProRata: z.boolean().default(true),
  formulaType: z.enum(FORMULA_TYPES).default('FIXED'),
  formulaValue: z
    .string()
    .trim()
    .regex(/^\d+(\.\d{1,4})?$/, 'Invalid formula value')
    .nullable()
    .optional(),
  displayOrder: z.coerce.number().int().min(0).max(999).default(0),
});

export const updateSalaryComponentSchema = createSalaryComponentSchema.partial().extend({
  isActive: z.boolean().optional(),
});

export const salaryStructureItemSchema = z.object({
  componentId: uuidSchema,
  defaultAmount: moneyStringSchema.default('0.00'),
  formulaType: z.enum(FORMULA_TYPES).default('FIXED'),
  formulaValue: z
    .string()
    .trim()
    .regex(/^\d+(\.\d{1,4})?$/)
    .nullable()
    .optional(),
});

export const createSalaryStructureSchema = z.object({
  name: z.string().trim().min(2).max(150),
  description: z.string().trim().max(500).optional().or(z.literal('')),
  components: z.array(salaryStructureItemSchema).min(1, 'At least one component is required'),
});

export const updateSalaryStructureSchema = createSalaryStructureSchema.partial().extend({
  isActive: z.boolean().optional(),
});

export const createSalaryRevisionSchema = z.object({
  structureId: uuidSchema.nullable().optional(),
  effectiveFrom: z.string().regex(isoDateRegex, 'Effective date must be YYYY-MM-DD'),
  ctcMonthly: moneyStringSchema.optional(),
  revisionReason: z.string().trim().max(300).optional().or(z.literal('')),
  components: z
    .array(
      z.object({
        componentId: uuidSchema,
        amount: moneyStringSchema,
      }),
    )
    .min(1, 'At least one salary component amount is required'),
});

export const upsertStatutoryConfigSchema = z.object({
  companyId: uuidSchema.nullable().default(null),
  key: z.enum(ALL_STATUTORY_KEYS),
  value: z.string().trim().min(1).max(120),
  valueType: z.enum(STATUTORY_VALUE_TYPES),
  isCompanyOverridable: z.boolean().default(false),
  description: z.string().trim().max(400).optional().or(z.literal('')),
  effectiveFrom: z.string().regex(isoDateRegex, 'Effective from must be YYYY-MM-DD'),
  effectiveTo: z
    .string()
    .regex(isoDateRegex, 'Effective to must be YYYY-MM-DD')
    .nullable()
    .optional(),
});

export const createPtSlabSchema = z.object({
  companyId: uuidSchema.nullable().default(null),
  state: z.string().trim().min(2).max(100),
  jurisdiction: z.string().trim().max(120).nullable().optional(),
  gender: z.enum(GENDERS).nullable().optional(),
  fromAmount: moneyStringSchema,
  toAmount: moneyStringSchema.nullable().optional(),
  taxAmount: moneyStringSchema,
  monthOverride: z.coerce.number().int().min(1).max(12).nullable().optional(),
  effectiveFrom: z.string().regex(isoDateRegex, 'Effective from must be YYYY-MM-DD'),
  effectiveTo: z
    .string()
    .regex(isoDateRegex, 'Effective to must be YYYY-MM-DD')
    .nullable()
    .optional(),
});

const nonNegativeDaysSchema = z.coerce
  .number()
  .min(0, 'Days cannot be negative')
  .max(31, 'Days cannot exceed 31');

export const attendanceColumnMappingSchema = z.object({
  employeeCode: z.string().trim().min(1, 'Employee code column is required'),
  presentDays: z.string().trim().min(1, 'Present days column is required'),
  paidLeaveDays: z.string().trim().optional().default(''),
  weeklyOffDays: z.string().trim().optional().default(''),
  holidayDays: z.string().trim().optional().default(''),
  lopDays: z.string().trim().optional().default(''),
  otHours: z.string().trim().optional().default(''),
  esiZeroWageReasonCode: z.string().trim().optional().default(''),
});

export const attendanceGridEntrySchema = z.object({
  employeeId: uuidSchema,
  presentDays: nonNegativeDaysSchema,
  paidLeaveDays: nonNegativeDaysSchema.default(0),
  weeklyOffDays: nonNegativeDaysSchema.default(0),
  holidayDays: nonNegativeDaysSchema.default(0),
  lopDays: nonNegativeDaysSchema.optional(),
  otHours: z.coerce.number().min(0, 'OT hours cannot be negative').max(400).default(0),
  esiZeroWageReasonCode: z
    .string()
    .trim()
    .regex(/^\d{1,2}$/, 'Reason code must be numeric')
    .nullable()
    .optional()
    .or(z.literal('')),
});

export const saveAttendanceGridSchema = z.object({
  month: z.coerce.number().int().min(1).max(12),
  year: z.coerce.number().int().min(2000).max(2100),
  entries: z.array(attendanceGridEntrySchema).min(1),
});

export const createAdjustmentSchema = z.object({
  month: z.coerce.number().int().min(1).max(12),
  year: z.coerce.number().int().min(2000).max(2100),
  employeeId: uuidSchema,
  type: z.enum(ADJUSTMENT_TYPES),
  description: z.string().trim().min(1).max(300),
  amount: moneyStringSchema,
  countsForEpf: z.boolean().default(false),
  countsForEsi: z.boolean().default(false),
  countsForPt: z.boolean().default(false),
});

export const payrollPeriodSchema = z.object({
  month: z.coerce.number().int().min(1).max(12),
  year: z.coerce.number().int().min(2000).max(2100),
});

export const unlockPayrollSchema = z.object({
  month: z.coerce.number().int().min(1).max(12),
  year: z.coerce.number().int().min(2000).max(2100),
  reason: z.string().trim().min(5, 'Mandatory unlock reason (min 5 chars) is required').max(500),
});

export const generateReportSchema = z.object({
  month: z.coerce.number().int().min(1).max(12),
  year: z.coerce.number().int().min(2000).max(2100),
  reportType: z.enum(REPORT_TYPES),
});
