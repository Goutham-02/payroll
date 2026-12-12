import { describe, expect, it } from 'vitest';
import { createCompanySchema, createEmployeeSchema, loginSchema } from '../src/schemas/index.js';

describe('Shared Zod schemas', () => {
  it('validates single-admin username login', () => {
    const parsed = loginSchema.parse({ username: 'admin', password: 'Password123' });
    expect(parsed.username).toBe('admin');
  });

  it('validates company PAN, pincode, and default payrollPolicy', () => {
    const parsed = createCompanySchema.parse({
      name: 'Acme India Pvt Ltd',
      pan: 'aabca1234f',
      address: '12 MG Road',
      city: 'Bengaluru',
      state: 'Karnataka',
      pincode: '560001',
    });

    expect(parsed.pan).toBe('AABCA1234F');
    expect(parsed.payrollPolicy.lopBasis).toBe('CALENDAR_DAYS');
    expect(parsed.payrollPolicy.roundingDefaults.esi).toBe('ROUND_UP');
  });

  it('rejects invalid 12-digit UAN on employee schema', () => {
    const res = createEmployeeSchema.safeParse({
      branchId: '11111111-1111-4111-8111-111111111111',
      employeeCode: 'E001',
      name: 'Test Employee',
      gender: 'MALE',
      dob: '1990-01-01',
      doj: '2024-01-01',
      uan: '12345',
    });
    expect(res.success).toBe(false);
  });
});
