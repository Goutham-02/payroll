import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { calculateEmployeePayroll } from '../../src/engine/payrollEngine.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const goldenFixture = JSON.parse(
  fs.readFileSync(path.join(__dirname, '../fixtures/sample-dec-2026.json'), 'utf8'),
);

const baseConfig = goldenFixture.statutoryConfig;
const basePolicy = goldenFixture.companyPolicy;
const basePtSlabs = goldenFixture.ptSlabs;

describe('Pure Payroll Engine', () => {
  it('matches golden-file fixture outputs', () => {
    for (const tc of goldenFixture.cases) {
      const { line } = calculateEmployeePayroll({
        ...tc.input,
        statutoryConfig: baseConfig,
        companyPolicy: basePolicy,
        ptSlabs: basePtSlabs,
        period: goldenFixture.period,
      });

      for (const [key, expectedVal] of Object.entries(tc.expected)) {
        expect(line[key]).toBe(expectedVal);
      }
    }
  });

  it('handles PF on actual wages (no ceiling) vs capped PF', () => {
    const employee = {
      id: 'e1',
      employeeCode: 'E001',
      name: 'Senior Lead',
      branchId: 'b1',
      gender: 'FEMALE',
      dob: '1988-03-10',
      pfApplicable: true,
      esiApplicable: false,
      pfOnActualWages: true,
      ptApplicable: true,
    };
    const salary = {
      components: [
        { code: 'BASIC', type: 'EARNING', amount: '25000.00', countsForEpfWage: true, countsForEsiWage: true, countsForPtWage: true, isProRata: true },
        { code: 'HRA', type: 'EARNING', amount: '10000.00', countsForEpfWage: false, countsForEsiWage: true, countsForPtWage: true, isProRata: true },
      ],
    };

    const { line } = calculateEmployeePayroll({
      employee,
      salary,
      attendance: { payableDays: '31', lopDays: '0', ncpDays: '0', otHours: '0' },
      statutoryConfig: baseConfig,
      companyPolicy: basePolicy,
      ptSlabs: basePtSlabs,
      period: { month: 11, year: 2026, daysInMonth: 30 },
    });

    expect(line.epfWage).toBe('25000.00');
    expect(line.eeEpf).toBe('3000.00');
    expect(line.erEps).toBe('1250.00');
    expect(line.erEpfDiff).toBe('1750.00');
    expect(line.pt).toBe('200.00');
    expect(line.netPay).toBe('31800.00');
  });

  it('stops EPS contribution for members aged 58+ and routes full ER share to EPF', () => {
    const employee = {
      id: 'e58',
      employeeCode: 'E058',
      name: 'Veteran Advisor',
      branchId: 'b1',
      gender: 'MALE',
      dob: '1968-01-01', // 58+ in Dec 2026
      pfApplicable: true,
      esiApplicable: false,
      pfOnActualWages: false,
      ptApplicable: true,
    };
    const salary = {
      components: [
        { code: 'BASIC', type: 'EARNING', amount: '20000.00', countsForEpfWage: true, countsForEsiWage: true, countsForPtWage: true, isProRata: true },
      ],
    };

    const { line } = calculateEmployeePayroll({
      employee,
      salary,
      attendance: { payableDays: '31', lopDays: '0', ncpDays: '0', otHours: '0' },
      statutoryConfig: baseConfig,
      companyPolicy: basePolicy,
      ptSlabs: basePtSlabs,
      period: { month: 12, year: 2026, daysInMonth: 31 },
    });

    expect(line.epsWage).toBe('0.00');
    expect(line.erEps).toBe('0.00');
    expect(line.eeEpf).toBe('1800.00');
    expect(line.erEpfDiff).toBe('1800.00');
  });

  it('prorates LOP / mid-month joiners and applies OT and arrears accurately', () => {
    const employee = {
      id: 'e-lop',
      employeeCode: 'E002',
      name: 'Mid Month',
      branchId: 'b1',
      gender: 'MALE',
      dob: '1994-05-05',
      pfApplicable: true,
      esiApplicable: true,
      pfOnActualWages: false,
      ptApplicable: true,
    };
    const salary = {
      components: [
        { code: 'BASIC', type: 'EARNING', amount: '12000.00', countsForEpfWage: true, countsForEsiWage: true, countsForPtWage: true, isProRata: true },
        { code: 'HRA', type: 'EARNING', amount: '6000.00', countsForEpfWage: false, countsForEsiWage: true, countsForPtWage: true, isProRata: true },
      ],
    };

    const { line } = calculateEmployeePayroll({
      employee,
      salary,
      attendance: { payableDays: '15.00', lopDays: '15.00', ncpDays: '15.00', otHours: '8.00' },
      adjustments: [
        { type: 'ARREAR', amount: '2000.00', countsForEpf: true, countsForEsi: true, countsForPt: true },
      ],
      statutoryConfig: baseConfig,
      companyPolicy: basePolicy,
      ptSlabs: basePtSlabs,
      period: { month: 11, year: 2026, daysInMonth: 30 },
    });

    // Basic = 6000, HRA = 3000, OT = (18000 / 30 / 8) * 2 * 8 = 1200, Arrear = 2000 => 12200
    expect(line.earnedGross).toBe('12200.00');
    expect(line.epfWage).toBe('8000.00');
    expect(line.eeEpf).toBe('960.00');
    expect(line.ncpDays).toBe('15.00');
    // ESI = 12200 * 0.0075 = 91.50 -> ROUND_UP => 92.00
    expect(line.eeEsi).toBe('92.00');
  });

  it('keeps employee covered under ESI when crossing ceiling mid-contribution period', () => {
    const employee = {
      id: 'e-esi',
      employeeCode: 'E003',
      name: 'Promoted Mid Period',
      branchId: 'b1',
      gender: 'FEMALE',
      dob: '1993-04-12',
      pfApplicable: true,
      esiApplicable: true,
      pfOnActualWages: false,
      ptApplicable: true,
    };
    const salary = {
      components: [
        { code: 'BASIC', type: 'EARNING', amount: '16000.00', countsForEpfWage: true, countsForEsiWage: true, countsForPtWage: true, isProRata: true },
        { code: 'HRA', type: 'EARNING', amount: '8000.00', countsForEpfWage: false, countsForEsiWage: true, countsForPtWage: true, isProRata: true },
      ],
    };

    const { line, esiPeriodUpdate } = calculateEmployeePayroll({
      employee,
      salary,
      attendance: { payableDays: '31', lopDays: '0', ncpDays: '0', otHours: '0' },
      statutoryConfig: baseConfig,
      companyPolicy: basePolicy,
      ptSlabs: basePtSlabs,
      esiPeriodRecord: {
        periodType: 'APR_SEP',
        periodYear: 2026,
        isEligibleAtStart: true,
        initialEsiWage: '19500.00',
        crossedCeilingInMonth: null,
      },
      period: { month: 7, year: 2026, daysInMonth: 31 },
    });

    // Salary is 24000 (> 21000 ceiling), yet remains covered until end of Apr-Sep period
    expect(line.esiWage).toBe('24000.00');
    expect(line.eeEsi).toBe('180.00'); // 24000 * 0.0075
    expect(line.erEsi).toBe('780.00'); // 24000 * 0.0325
    expect(line.formulaTrailJson.esi.crossedCeilingThisMonth).toBe(true);
    expect(esiPeriodUpdate).toEqual({ crossedCeilingInMonth: 7 });
  });

  it('switches behavior dynamically when statutoryConfig changes by effective date', () => {
    const upgradedConfig = {
      ...baseConfig,
      EPF_WAGE_CEILING: { value: '25000.00' },
    };

    const { line } = calculateEmployeePayroll({
      employee: {
        id: 'e-cfg',
        employeeCode: 'E004',
        name: 'Config Switch',
        branchId: 'b1',
        gender: 'MALE',
        dob: '1991-01-01',
        pfApplicable: true,
        esiApplicable: false,
        pfOnActualWages: false,
        ptApplicable: false,
      },
      salary: {
        components: [
          { code: 'BASIC', type: 'EARNING', amount: '22000.00', countsForEpfWage: true, countsForEsiWage: true, countsForPtWage: true, isProRata: true },
        ],
      },
      attendance: { payableDays: '31', lopDays: '0', ncpDays: '0', otHours: '0' },
      statutoryConfig: upgradedConfig,
      companyPolicy: basePolicy,
      ptSlabs: basePtSlabs,
      period: { month: 6, year: 2026, daysInMonth: 30 },
    });

    expect(line.eeEpf).toBe('2640.00'); // 12% of 22000 under new 25000 ceiling
  });
});
