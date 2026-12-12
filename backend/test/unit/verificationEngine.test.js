import { describe, expect, it } from 'vitest';
import { evaluateRunVerification } from '../../src/engine/verificationEngine.js';

describe('Pure Verification Engine', () => {
  const run = {
    id: 'run-1',
    month: 11,
    year: 2026,
    daysInMonth: 30,
  };

  it('detects missing/invalid/duplicate UAN & IP, zero attendance, negative net pay, exited-but-paid, joined-after-month-end, EPS age check, and gross variance', () => {
    const employeesById = new Map([
      [
        'e1',
        {
          id: 'e1',
          employeeCode: 'E001',
          name: 'Alpha Duplicate',
          uan: '100900100001',
          esiIpNumber: '5301000001',
          status: 'ACTIVE',
          doj: '2023-01-01',
          doe: null,
          pfApplicable: true,
          esiApplicable: true,
        },
      ],
      [
        'e2',
        {
          id: 'e2',
          employeeCode: 'E002',
          name: 'Beta Duplicate & Exited Paid',
          uan: '100900100001',
          esiIpNumber: '5301000001',
          status: 'EXITED',
          doj: '2023-01-01',
          doe: '2026-10-31',
          pfApplicable: true,
          esiApplicable: true,
        },
      ],
      [
        'e3',
        {
          id: 'e3',
          employeeCode: 'E003',
          name: 'Gamma Missing IDs & Zero Att',
          uan: '',
          esiIpNumber: '',
          status: 'ACTIVE',
          doj: '2026-12-05', // Joined after Nov 30
          doe: null,
          pfApplicable: true,
          esiApplicable: true,
        },
      ],
      [
        'e4',
        {
          id: 'e4',
          employeeCode: 'E004',
          name: 'Delta Bad UAN & Aged 58 & Neg Net',
          uan: '12345',
          esiIpNumber: '5301000004',
          status: 'ACTIVE',
          doj: '2020-01-01',
          doe: null,
          pfApplicable: true,
          esiApplicable: false,
        },
      ],
    ]);

    const lines = [
      {
        employeeId: 'e1',
        employeeCode: 'E001',
        employeeName: 'Alpha Duplicate',
        payableDays: '26.00',
        earnedGross: '20000.00',
        epfWage: '15000.00',
        eeEpf: '1800.00',
        erEps: '1250.00',
        esiWage: '20000.00',
        eeEsi: '150.00',
        netPay: '18050.00',
        formulaTrailJson: { epf: { applicable: true, ageAtMonthEnd: 34 }, esi: { covered: true } },
      },
      {
        employeeId: 'e2',
        employeeCode: 'E002',
        employeeName: 'Beta Duplicate & Exited Paid',
        payableDays: '26.00',
        earnedGross: '12000.00',
        epfWage: '12000.00',
        eeEpf: '1440.00',
        erEps: '1000.00',
        esiWage: '12000.00',
        eeEsi: '90.00',
        netPay: '10470.00',
        formulaTrailJson: { epf: { applicable: true, ageAtMonthEnd: 30 }, esi: { covered: true } },
      },
      {
        employeeId: 'e3',
        employeeCode: 'E003',
        employeeName: 'Gamma Missing IDs & Zero Att',
        payableDays: '0.00',
        earnedGross: '1000.00',
        epfWage: '1000.00',
        eeEpf: '120.00',
        erEps: '83.00',
        esiWage: '1000.00',
        eeEsi: '8.00',
        netPay: '872.00',
        formulaTrailJson: { epf: { applicable: true, ageAtMonthEnd: 28 }, esi: { covered: true } },
      },
      {
        employeeId: 'e4',
        employeeCode: 'E004',
        employeeName: 'Delta Bad UAN & Aged 58 & Neg Net',
        payableDays: '20.00',
        earnedGross: '10000.00',
        epfWage: '10000.00',
        eeEpf: '1200.00',
        erEps: '0.00',
        esiWage: '0.00',
        eeEsi: '0.00',
        netPay: '-500.00',
        formulaTrailJson: { epf: { applicable: true, ageAtMonthEnd: 59 }, esi: { covered: false } },
      },
    ];

    const previousLines = [
      { employeeId: 'e1', earnedGross: '10000.00' }, // 100% spike vs 20000
    ];

    const issues = evaluateRunVerification({
      run,
      lines,
      employeesById,
      previousLines,
      grossVarianceThresholdPct: '25.00',
      epsAgeLimit: 58,
    });

    const codes = new Set(issues.map((i) => i.issueCode));
    expect(codes).toContain('DUPLICATE_UAN');
    expect(codes).toContain('DUPLICATE_IP_NUMBER');
    expect(codes).toContain('MISSING_UAN');
    expect(codes).toContain('INVALID_UAN_FORMAT');
    expect(codes).toContain('ESI_ELIGIBLE_NO_IP');
    expect(codes).toContain('ZERO_ATTENDANCE');
    expect(codes).toContain('NEGATIVE_NET_PAY');
    expect(codes).toContain('EPS_AGE_CHECK');
    expect(codes).toContain('EXITED_BUT_PAID');
    expect(codes).toContain('JOINED_AFTER_MONTH_END');
    expect(codes).toContain('GROSS_VARIANCE_HIGH');

    const varianceIssue = issues.find((i) => i.issueCode === 'GROSS_VARIANCE_HIGH');
    expect(varianceIssue?.severity).toBe('WARNING');
    expect(varianceIssue?.detailsJson?.variancePct).toBe('100.00');

    const epsIssue = issues.find((i) => i.issueCode === 'EPS_AGE_CHECK');
    expect(epsIssue?.severity).toBe('WARNING');
  });
});
