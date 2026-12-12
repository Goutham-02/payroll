import { z } from 'zod';
import {
  EMPLOYEE_STATUSES,
  GENDERS,
  LOP_BASES,
  REGISTRATION_TYPES,
  ROLES,
  ROUNDING_MODES,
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
  roundingDefaults: z
    .object({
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
  pincode: z.string().trim().regex(/^[0-9]{6}$/, 'Pincode must be 6 digits'),
  payrollPolicy: payrollPolicySchema.default({}),
});

export const updateCompanySchema = createCompanySchema.partial().extend({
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
