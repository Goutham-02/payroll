import { performance } from 'node:perf_hooks';
import ExcelJS from 'exceljs';
import * as XLSX from 'xlsx';
import { describe, expect, it } from 'vitest';
import { calculateEmployeePayroll } from '../../src/engine/payrollEngine.js';
import { evaluateRunVerification } from '../../src/engine/verificationEngine.js';
import { EcrTxtGenerator } from '../../src/generators/EcrTxtGenerator.js';
import { EsicContributionXlsGenerator } from '../../src/generators/EsicContributionXlsGenerator.js';
import { PaysheetXlsxGenerator } from '../../src/generators/PaysheetXlsxGenerator.js';
import { ESIC_XLS_CONFIG } from '../../src/generators/reportFormats.config.js';

describe('Scale & Performance Benchmark: 12 Companies x 500 Employees (6,000 Total)', () => {
  const statutoryConfig = {
    EPF_EE_RATE: { value: '0.12' },
    EPF_EPS_RATE: { value: '0.0833' },
    EPF_WAGE_CEILING: { value: '15000.00' },
    EPF_EPS_MAX_CAP: { value: '1250.00' },
    EPF_EDLI_RATE: { value: '0.005' },
    EPF_ADMIN_RATE: { value: '0.005' },
    EPF_ADMIN_MIN_AMOUNT: { value: '500.00' },
    EPS_AGE_LIMIT: { value: '58' },
    EPF_ROUNDING: { value: 'ROUND_HALF_UP' },
    EPF_ALLOW_VOLUNTARY_HIGHER_WAGE: { value: 'true' },
    ESI_EE_RATE: { value: '0.0075' },
    ESI_ER_RATE: { value: '0.0325' },
    ESI_WAGE_CEILING: { value: '21000.00' },
    ESI_ROUNDING: { value: 'ROUND_UP' },
    PT_ROUNDING: { value: 'ROUND_HALF_UP' },
    NET_PAY_ROUNDING: { value: 'ROUND_HALF_UP' },
  };

  const companyPolicy = {
    lopBasis: 'FIXED_26',
    otMultiplier: '2.00',
    weeklyOffPolicy: 'PAID',
    earnedWageRounding: 'ROUND_HALF_UP',
    esiErRoundingLevel: 'TOTAL',
    recentLeftMonths: 3,
    grossVarianceThresholdPct: '25.00',
    place: 'Bengaluru',
  };

  const ptSlabs = [
    { state: 'Karnataka', jurisdiction: null, gender: null, fromAmount: '0.00', toAmount: '24999.99', taxAmount: '0.00', monthOverride: null },
    { state: 'Karnataka', jurisdiction: null, gender: null, fromAmount: '25000.00', toAmount: null, taxAmount: '200.00', monthOverride: null },
  ];

  it('processes payroll engine + verification for 12 x 500 employees and generates all 3 reports for a 500-employee firm within strict time budgets', async () => {
    const companiesCount = 12;
    const employeesPerCompany = 500;
    const period = { month: 11, year: 2026, daysInMonth: 30 };

    const tEngineStart = performance.now();
    let totalLinesComputed = 0;
    let firstCompanyData = null;

    for (let c = 0; c < companiesCount; c += 1) {
      const lines = [];
      const employeesById = new Map();

      for (let e = 0; e < employeesPerCompany; e += 1) {
        const empId = `c${c}-e${e}`;
        const employee = {
          id: empId,
          employeeCode: `F${String(c + 1).padStart(2, '0')}E${String(e + 1).padStart(4, '0')}`,
          name: `Employee ${c + 1} ${e + 1}`,
          branchId: `br-${c}`,
          gender: e % 3 === 0 ? 'FEMALE' : 'MALE',
          dob: e % 40 === 0 ? '1966-01-15' : '1993-05-10',
          doj: '2022-04-01',
          doe: null,
          status: 'ACTIVE',
          uan: `${101000000000 + c * 1000 + e}`,
          esiIpNumber: `${4930000000 + c * 1000 + e}`,
          pfApplicable: true,
          esiApplicable: true,
          pfOnActualWages: false,
          ptApplicable: true,
        };

        const basic = 10000 + (e % 10) * 500;
        const hra = 4000 + (e % 5) * 300;
        const salary = {
          components: [
            { code: 'BASIC', type: 'EARNING', amount: `${basic}.00`, countsForEpfWage: true, countsForEsiWage: true, countsForPtWage: true, isProRata: true },
            { code: 'HRA', type: 'EARNING', amount: `${hra}.00`, countsForEpfWage: false, countsForEsiWage: true, countsForPtWage: true, isProRata: true },
          ],
        };

        const payableDays = e % 7 === 0 ? 24 : 26;
        const attendance = {
          daysInMonth: '30.00',
          payableDays: `${payableDays}.00`,
          lopDays: `${26 - payableDays}.00`,
          ncpDays: `${26 - payableDays}.00`,
          otHours: '0.00',
        };

        const { line } = calculateEmployeePayroll({
          employee,
          salary,
          attendance,
          adjustments: [],
          statutoryConfig,
          companyPolicy,
          ptSlabs,
          period,
        });

        employeesById.set(empId, employee);
        lines.push(line);
        totalLinesComputed += 1;
      }

      const issues = evaluateRunVerification({
        run: { id: `run-${c}`, month: 11, year: 2026, daysInMonth: 30 },
        lines,
        employeesById,
        previousLines: [],
        grossVarianceThresholdPct: '25.00',
        epsAgeLimit: 58,
      });
      // Every company has 500/40 = 13 members aged 58+ producing EPS WARNING checks, 0 BLOCKINGs
      expect(issues.some((i) => i.severity === 'BLOCKING')).toBe(false);

      if (c === 0) {
        firstCompanyData = {
          company: {
            id: 'comp-0',
            name: 'Firm 01 Manufacturing Pvt Ltd',
            city: 'Bengaluru',
            state: 'Karnataka',
            payrollPolicy: companyPolicy,
          },
          run: {
            id: 'run-0',
            month: 11,
            year: 2026,
            daysInMonth: 30,
            status: 'LOCKED',
            statutorySnapshotJson: { config: statutoryConfig, companyPolicy },
          },
          lines,
          employeesById,
        };
      }
    }

    const engineAndVerifyMs = performance.now() - tEngineStart;
    expect(totalLinesComputed).toBe(6000);
    expect(engineAndVerifyMs).toBeLessThan(10000);

    // Benchmark report generation for a full 500-employee firm
    const tReportsStart = performance.now();
    const [xlsxOut, ecrOut, esicOut] = await Promise.all([
      new PaysheetXlsxGenerator().generate({
        ...firstCompanyData,
        statutoryConfig,
        headcount: { lastMonthBalance: 500, leftEmployeesCount: 0, addNewCount: 0 },
        recentLeftEmployees: [],
      }),
      new EcrTxtGenerator().generate(firstCompanyData),
      new EsicContributionXlsGenerator().generate(firstCompanyData),
    ]);
    const reportsMs = performance.now() - tReportsStart;

    expect(reportsMs).toBeLessThan(10000);

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(xlsxOut.buffer);
    expect(wb.worksheets.map((w) => w.name)).toEqual(['Paysheet', 'PF', 'ESI']);
    expect(wb.getWorksheet('Paysheet').getCell('D508').value).toBe('TOTAL');

    const ecrLines = ecrOut.buffer.toString('utf8').split('\n');
    expect(ecrLines).toHaveLength(500);

    const esicWb = XLSX.read(esicOut.buffer, { type: 'buffer' });
    const esicRows = XLSX.utils.sheet_to_json(esicWb.Sheets[ESIC_XLS_CONFIG.sheetName], {
      header: 1,
    });
    expect(esicRows).toHaveLength(501);

    console.info(
      `[Benchmark 12x500] 6,000 engine+verification lines: ${engineAndVerifyMs.toFixed(1)}ms | 500-emp reports (3-sheet XLSX + ECR + ESIC XLS): ${reportsMs.toFixed(1)}ms`,
    );
  });
});
