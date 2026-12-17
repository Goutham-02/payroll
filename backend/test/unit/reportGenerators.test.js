import * as XLSX from 'xlsx';
import { describe, expect, it } from 'vitest';
import { EcrTxtGenerator } from '../../src/generators/EcrTxtGenerator.js';
import { EsicContributionXlsGenerator } from '../../src/generators/EsicContributionXlsGenerator.js';
import { amountToIndianWords, PaysheetXlsxGenerator } from '../../src/generators/PaysheetXlsxGenerator.js';
import { ESIC_XLS_CONFIG } from '../../src/generators/reportFormats.config.js';
import { validateReportPreFlight } from '../../src/generators/ReportPreFlightValidator.js';

describe('Report Generators & Pre-Flight Validation', () => {
  const company = {
    id: 'c1',
    name: 'Karnataka Precision Manufacturing Pvt Ltd',
    state: 'Karnataka',
    city: 'Bengaluru',
    payrollPolicy: { lopBasis: 'FIXED_26', recentLeftMonths: 3 },
  };

  const run = {
    id: 'run-1',
    month: 11,
    year: 2026,
    daysInMonth: 30,
    status: 'APPROVED',
  };

  const emp1 = {
    id: 'e1',
    employeeCode: 'KPM001',
    name: 'Aarav Sharma',
    uan: '100900100001',
    esiIpNumber: '5301000001',
    doe: null,
    pfApplicable: true,
    esiApplicable: true,
    pfOnActualWages: false,
  };

  const emp2 = {
    id: 'e2',
    employeeCode: 'KPM002',
    name: 'Meera Nair',
    uan: '100900100002',
    esiIpNumber: '5301000002',
    doe: '2026-11-20',
    pfApplicable: true,
    esiApplicable: true,
    pfOnActualWages: false,
  };

  const emp3NonEsi = {
    id: 'e3',
    employeeCode: 'KPM003',
    name: 'Vikram Rao',
    uan: '100900100003',
    esiIpNumber: null,
    doe: null,
    pfApplicable: true,
    esiApplicable: false,
    pfOnActualWages: true,
  };

  const lines = [
    {
      employeeId: 'e1',
      employeeCode: 'KPM001',
      employeeName: 'Aarav Sharma',
      payableDays: '26.00',
      ncpDays: '0.00',
      earnedGross: '18000.00',
      epfWage: '12000.00',
      epsWage: '12000.00',
      edliWage: '12000.00',
      eeEpf: '1440.00',
      erEps: '1000.00',
      erEpfDiff: '440.00',
      esiWage: '18000.00',
      eeEsi: '135.00',
      refundOfAdvances: '0.00',
      esiZeroWageReasonCode: null,
      netPay: '16425.00',
      formulaTrailJson: { esi: { covered: true } },
    },
    {
      employeeId: 'e2',
      employeeCode: 'KPM002',
      employeeName: 'Meera Nair',
      payableDays: '0.00',
      ncpDays: '26.00',
      earnedGross: '0.00',
      epfWage: '0.00',
      epsWage: '0.00',
      edliWage: '0.00',
      eeEpf: '0.00',
      erEps: '0.00',
      erEpfDiff: '0.00',
      esiWage: '0.00',
      eeEsi: '0.00',
      refundOfAdvances: '0.00',
      esiZeroWageReasonCode: '2',
      netPay: '0.00',
      formulaTrailJson: { esi: { covered: true } },
    },
    {
      employeeId: 'e3',
      employeeCode: 'KPM003',
      employeeName: 'Vikram Rao',
      payableDays: '26.00',
      ncpDays: '0.00',
      earnedGross: '35000.00',
      epfWage: '22000.00',
      epsWage: '15000.00',
      edliWage: '15000.00',
      eeEpf: '2640.00',
      erEps: '1250.00',
      erEpfDiff: '1390.00',
      esiWage: '0.00',
      eeEsi: '0.00',
      refundOfAdvances: '500.00',
      esiZeroWageReasonCode: null,
      netPay: '31660.00',
      formulaTrailJson: { esi: { covered: false } },
    },
  ];

  const employeesById = new Map([
    ['e1', emp1],
    ['e2', emp2],
    ['e3', emp3NonEsi],
  ]);

  it('generates EPFO ECR 2.0 txt matching exact #~# 11-field format with integers only and no header/trailing newline', async () => {
    const gen = new EcrTxtGenerator();
    const { buffer, fileName } = await gen.generate({ company, run, lines, employeesById });
    const text = buffer.toString('utf8');

    expect(fileName).toBe('Karnataka_Precision_Manufacturing_Pvt_Ltd_ECR_2026-11.txt');
    expect(text.endsWith('\n')).toBe(false);
    expect(text).toMatchInlineSnapshot(`
      "100900100001#~#Aarav Sharma#~#18000#~#12000#~#12000#~#12000#~#1440#~#1000#~#440#~#0#~#0
      100900100002#~#Meera Nair#~#0#~#0#~#0#~#0#~#0#~#0#~#0#~#26#~#0
      100900100003#~#Vikram Rao#~#35000#~#22000#~#15000#~#15000#~#2640#~#1250#~#1390#~#0#~#500"
    `);
  });

  it('generates legacy BIFF8 ESIC .xls with exact column order, zero-wage reason codes, and dd/mm/yyyy Last Working Day', async () => {
    const gen = new EsicContributionXlsGenerator();
    const { buffer, fileName, mimeType } = await gen.generate({ company, run, lines, employeesById });

    expect(fileName).toBe('Karnataka_Precision_Manufacturing_Pvt_Ltd_ESIC_2026-11.xls');
    expect(mimeType).toBe('application/vnd.ms-excel');

    const wb = XLSX.read(buffer, { type: 'buffer' });
    expect(wb.SheetNames).toEqual([ESIC_XLS_CONFIG.sheetName]);
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[ESIC_XLS_CONFIG.sheetName], {
      header: 1,
      defval: '',
    });

    expect(rows).toEqual([
      [
        'IP Number',
        'IP Name',
        'No. of Days for which wages paid/payable during the month',
        'Total Monthly Wages',
        'Reason Code for Zero Working Days',
        'Last Working Day',
      ],
      ['5301000001', 'Aarav Sharma', 26, 18000, '', ''],
      ['5301000002', 'Meera Nair', 0, 0, '2', '20/11/2026'],
    ]);
  });

  it('blocks generation in pre-flight when duplicate UAN, missing IP, negative net pay, or missing zero-wage reason exists', () => {
    const dupMap = new Map([
      ['e1', { ...emp1, uan: '100900100001' }],
      ['e2', { ...emp2, uan: '100900100001' }],
      ['e3', emp3NonEsi],
    ]);
    const ecrRes = validateReportPreFlight('EPFO_ECR_TXT', {
      run,
      lines,
      employeesById: dupMap,
    });
    expect(ecrRes.valid).toBe(false);
    expect(ecrRes.blockingIssues.some((i) => i.code === 'DUPLICATE_UAN')).toBe(true);

    const badEsicLines = [
      { ...lines[1], esiZeroWageReasonCode: null },
      { ...lines[0], netPay: '-10.00' },
    ];
    const esicRes = validateReportPreFlight('ESIC_XLS', {
      run,
      lines: badEsicLines,
      employeesById: new Map([
        ['e1', { ...emp1, esiIpNumber: '' }],
        ['e2', emp2],
      ]),
    });
    expect(esicRes.valid).toBe(false);
    expect(esicRes.blockingIssues.map((i) => i.code)).toEqual(
      expect.arrayContaining([
        'NEGATIVE_NET_PAY',
        'MISSING_ESIC_IP',
        'MISSING_ESI_ZERO_WAGE_REASON',
      ]),
    );
  });

  it('converts rupee amounts using Indian numbering system words', () => {
    expect(amountToIndianWords(131424)).toBe(
      'Rupees One Lakh Thirty One Thousand Four Hundred and Twenty Four only.',
    );
    expect(amountToIndianWords(0)).toBe('Rupees Zero only.');
    expect(amountToIndianWords(10500000)).toBe('Rupees One Crore Five Lakh only.');
  });

  it('builds workbook preview with EPF/EPS wages summary, non-negative NCP (30 when absent all 26 days), and cell formula metadata', () => {
    const gen = new PaysheetXlsxGenerator();
    const preview = gen.preview({
      company,
      run: { ...run, daysInMonth: 30 },
      lines: [
        {
          ...lines[0],
          payableDays: '30.00',
          grossWages: '18000.00',
          totalDeductions: '1440.00',
          formulaTrailJson: {
            ...lines[0].formulaTrailJson,
            earningsRates: { BASIC: '12000', HRA: '6000' },
          },
          earningsBreakdownJson: { BASIC: '12000', HRA: '6000' },
        },
        {
          ...lines[1],
          payableDays: '0.00',
          grossWages: '15000.00',
          totalDeductions: '0.00',
          formulaTrailJson: {
            ...lines[1].formulaTrailJson,
            earningsRates: { BASIC: '10000', HRA: '5000' },
          },
          earningsBreakdownJson: { BASIC: '0', HRA: '0' },
        },
        {
          ...lines[2],
          payableDays: '26.00',
          grossWages: '35000.00',
          totalDeductions: '3340.00',
          formulaTrailJson: {
            ...lines[2].formulaTrailJson,
            earningsRates: { BASIC: '22000', HRA: '13000' },
          },
          earningsBreakdownJson: { BASIC: '22000', HRA: '13000' },
        },
      ],
      employeesById,
    });

    // EPF summary includes both EPF Wages and EPS Wages
    expect(preview.epf.summary.slice(0, 2)).toEqual([
      ['EPF Wages', 34000],
      ['EPS Wages', 27000],
    ]);

    // NCP days: 30 payable -> 0 (not -4); 0 payable -> 30 (daysInMonth); 26 payable -> 0
    expect(preview.epf.rows[0][8]).toBe(0);
    expect(preview.epf.rows[1][8]).toBe(30);
    expect(preview.epf.rows[2][8]).toBe(0);

    // Formula metadata present for calculated cells & totals
    expect(preview.epf.formulas[0][8]).toEqual(
      expect.objectContaining({
        excel: expect.stringContaining('IF(D6<=0,30,MAX(0,26-D6))'),
        explain: expect.stringContaining('= 0'),
      }),
    );
    expect(preview.epf.totalFormulas[4]).toEqual(
      expect.objectContaining({
        excel: '=SUM(E6:E8)',
        explain: 'SUM(3 rows) = 34,000',
      }),
    );
  });
});
