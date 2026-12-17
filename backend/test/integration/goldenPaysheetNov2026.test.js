import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import { calculateEmployeePayroll } from '../../src/engine/payrollEngine.js';
import { PaysheetXlsxGenerator } from '../../src/generators/PaysheetXlsxGenerator.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REFERENCE_XLSX_PATH = path.resolve(__dirname, '../fixtures/Paysheet Nov 2026.xlsx');

function normalizeFormula(formula) {
  if (!formula) return null;
  return String(formula).replace(/\s+/g, '').toUpperCase();
}

function resolveFormulaString(cell) {
  if (!cell || cell.value == null) return null;
  if (typeof cell.value === 'object' && cell.value.formula) {
    return normalizeFormula(cell.value.formula);
  }
  if (cell.formula) {
    return normalizeFormula(cell.formula);
  }
  return null;
}

function resolveComputedValue(cell) {
  if (!cell || cell.value == null) return null;
  const v = cell.value;
  if (typeof v === 'object') {
    if ('result' in v) return v.result ?? null;
    if ('richText' in v) return v.richText.map((r) => r.text).join('');
  }
  return v;
}

describe('Golden Acceptance Test: Paysheet Nov 2026 (NANDI MARKETING, TUMKUR)', () => {
  it('reads exact 11 employees + recent left employees from reference xlsx, runs pure engine + PaysheetXlsxGenerator, and matches reference cells, formulas, totals, styles, widths, and pageSetup', async () => {
    const refWb = new ExcelJS.Workbook();
    await refWb.xlsx.readFile(REFERENCE_XLSX_PATH);

    const refPay = refWb.getWorksheet('Paysheet');
    const refPf = refWb.getWorksheet('PF');
    const refEsi = refWb.getWorksheet('ESI');
    expect(refPay).toBeDefined();
    expect(refPf).toBeDefined();
    expect(refEsi).toBeDefined();

    // 1. Read exact 11 active employees, salary rates, and days payable from reference Paysheet sheet (rows 7..17)
    const fixtures = [];
    for (let r = 7; r <= 17; r += 1) {
      const row = refPay.getRow(r);
      const slNo = Number(row.getCell(1).value);
      const uan = String(row.getCell(2).value).trim();
      const esiIpNumber = String(row.getCell(3).value).trim();
      const name = String(row.getCell(4).value).trim();
      const payableDays = Number(row.getCell(5).value);
      const basicRate = Number(row.getCell(6).value);
      const hraRate = Number(row.getCell(7).value);

      fixtures.push({
        employee: {
          id: `emp-nm-${slNo}`,
          employeeCode: `NM${String(slNo).padStart(3, '0')}`,
          name,
          branchId: 'branch-tumkur',
          gender: 'MALE',
          dob: '1992-01-01',
          doj: '2022-01-01',
          doe: null,
          status: 'ACTIVE',
          uan,
          esiIpNumber,
          pfApplicable: true,
          esiApplicable: true,
          pfOnActualWages: false,
          ptApplicable: true,
        },
        salary: {
          components: [
            {
              code: 'BASIC',
              type: 'EARNING',
              amount: `${basicRate}.00`,
              countsForEpfWage: true,
              countsForEsiWage: true,
              countsForPtWage: true,
              isProRata: true,
            },
            {
              code: 'HRA',
              type: 'EARNING',
              amount: `${hraRate}.00`,
              countsForEpfWage: false,
              countsForEsiWage: true,
              countsForPtWage: true,
              isProRata: true,
            },
          ],
        },
        attendance: {
          daysInMonth: '30.00',
          payableDays: `${payableDays}.00`,
          lopDays: `${26 - payableDays}.00`,
          ncpDays: `${26 - payableDays}.00`,
          otHours: '0.00',
        },
      });
    }

    // Read exact recent left employees from reference Paysheet sheet (rows 29..30)
    const recentLeftEmployees = [];
    for (let r = 29; r <= 30; r += 1) {
      const row = refPay.getRow(r);
      const leftText = String(row.getCell(9).value ?? '').trim(); // "Left 31.08.2026"
      const match = leftText.match(/(\d{2})\.(\d{2})\.(\d{4})/);
      const doeIso = match ? `${match[3]}-${match[2]}-${match[1]}` : '2026-08-31';
      recentLeftEmployees.push({
        serialNo: Number(row.getCell(1).value),
        uan: String(row.getCell(2).value).trim(),
        esiIpNumber: String(row.getCell(3).value).trim(),
        name: String(row.getCell(4).value).trim(),
        basicRate: Number(row.getCell(6).value),
        hraRate: Number(row.getCell(7).value),
        doe: doeIso,
      });
    }

    // 2. Run pure payroll engine with statutory config + Karnataka PT slabs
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
      place: 'TUMKUR',
    };

    const ptSlabs = [
      { state: 'Karnataka', jurisdiction: null, gender: null, fromAmount: '0.00', toAmount: '24999.99', taxAmount: '0.00', monthOverride: null },
      { state: 'Karnataka', jurisdiction: null, gender: null, fromAmount: '25000.00', toAmount: null, taxAmount: '200.00', monthOverride: null },
    ];

    const period = { month: 11, year: 2026, daysInMonth: 30 };
    const lines = [];
    const employeesById = new Map();

    for (const f of fixtures) {
      employeesById.set(f.employee.id, f.employee);
      const { line } = calculateEmployeePayroll({
        employee: f.employee,
        salary: f.salary,
        attendance: f.attendance,
        adjustments: [],
        statutoryConfig,
        companyPolicy,
        ptSlabs,
        period,
      });
      lines.push(line);
    }

    const company = {
      id: 'comp-nandi-marketing',
      name: 'NANDI MARKETING',
      city: 'TUMKUR',
      state: 'Karnataka',
      payrollPolicy: companyPolicy,
    };

    const run = {
      id: 'run-nov-2026',
      month: 11,
      year: 2026,
      daysInMonth: 30,
      status: 'APPROVED',
      statutorySnapshotJson: { config: statutoryConfig, companyPolicy },
    };

    // 3. Run real PaysheetXlsxGenerator
    const generator = new PaysheetXlsxGenerator();
    const context = {
      company,
      run,
      lines,
      employeesById,
      statutoryConfig,
      headcount: { lastMonthBalance: 11, leftEmployeesCount: 0, addNewCount: 0 },
      recentLeftEmployees,
    };
    const { buffer } = await generator.generate(context);
    const preview = generator.preview(context);
    for (const [tab, reference, startRow] of [
      ['paysheet', refPay, 7], ['epf', refPf, 6], ['esi', refEsi, 6],
    ]) {
      expect(preview[tab].rows).toHaveLength(11);
      preview[tab].rows.forEach((row, index) => {
        row.forEach((value, col) => {
          const cell = reference.getCell(startRow + index, col + 1);
          expect(String(value), `${tab} ${cell.address}`).toBe(String(cell.formula ? cell.result : cell.value));
        });
      });
    }
    expect(preview.paysheet.total.at(-1)).toBe(131424);
    expect(preview.epf.summary.at(-1)[1]).toBe(25306);
    expect(preview.esi.summary.at(-1)[1]).toBe(5792);

    const uncovered = generator.preview({
      ...context,
      lines: lines.map((line) => ({ ...line, formulaTrailJson: {
        ...line.formulaTrailJson, epf: { applicable: false }, esi: { covered: false },
      } })),
    });
    for (const tab of ['epf', 'esi']) {
      expect(uncovered[tab].rows).toEqual([]);
      expect(uncovered[tab].total.at(-1)).toBe(0);
      expect(uncovered[tab].summary.at(-1)[1]).toBe(0);
    }

    const genWb = new ExcelJS.Workbook();
    await genWb.xlsx.load(buffer);

    // (a) Sheet names & sheet order
    expect(genWb.worksheets.map((w) => w.name)).toEqual(refWb.worksheets.map((w) => w.name));
    expect(genWb.worksheets.map((w) => w.name)).toEqual(['Paysheet', 'PF', 'ESI']);

    // Assert key totals explicitly required
    const genPay = genWb.getWorksheet('Paysheet');
    const genPf = genWb.getWorksheet('PF');
    const genEsi = genWb.getWorksheet('ESI');

    expect(resolveComputedValue(genPay.getCell('E19'))).toBe(267);
    expect(resolveComputedValue(genPay.getCell('I19'))).toBe(101218);
    expect(resolveComputedValue(genPay.getCell('J19'))).toBe(43443);
    expect(resolveComputedValue(genPay.getCell('K19'))).toBe(144661);
    expect(resolveComputedValue(genPay.getCell('L19'))).toBe(1090);
    expect(resolveComputedValue(genPay.getCell('M19'))).toBe(12147);
    expect(resolveComputedValue(genPay.getCell('N19'))).toBe(13237);
    expect(resolveComputedValue(genPay.getCell('O19'))).toBe(131424);

    expect(resolveComputedValue(genPf.getCell('D17'))).toBe(267);
    expect(resolveComputedValue(genPf.getCell('E17'))).toBe(101218);
    expect(resolveComputedValue(genPf.getCell('F17'))).toBe(12147);
    expect(resolveComputedValue(genPf.getCell('G17'))).toBe(3715);
    expect(resolveComputedValue(genPf.getCell('H17'))).toBe(8432);
    expect(resolveComputedValue(genPf.getCell('I17'))).toBe(19);
    expect(resolveComputedValue(genPf.getCell('D20'))).toBe(15862); // A/c 1
    expect(resolveComputedValue(genPf.getCell('D21'))).toBe(8432);  // A/c 10
    expect(resolveComputedValue(genPf.getCell('D22'))).toBe(506);   // A/c 2 (formula!)
    expect(resolveComputedValue(genPf.getCell('D23'))).toBe(506);   // A/c 21 (formula!)
    expect(resolveComputedValue(genPf.getCell('D24'))).toBe(25306); // Total

    expect(resolveComputedValue(genEsi.getCell('D17'))).toBe(267);
    expect(resolveComputedValue(genEsi.getCell('E17'))).toBe(144661);
    expect(resolveComputedValue(genEsi.getCell('F17'))).toBe(1090);
    expect(resolveComputedValue(genEsi.getCell('F18'))).toBe(4702);
    expect(resolveComputedValue(genEsi.getCell('F19'))).toBe(5792);

    // Verify all 11 engine-computed lines match every formula result on all 3 sheets
    for (let r = 7; r <= 17; r += 1) {
      for (const col of ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M', 'N', 'O']) {
        const refVal = resolveComputedValue(refPay.getCell(`${col}${r}`));
        const genVal = resolveComputedValue(genPay.getCell(`${col}${r}`));
        expect(String(genVal), `Paysheet!${col}${r}`).toBe(String(refVal));

        const refForm = resolveFormulaString(refPay.getCell(`${col}${r}`));
        if (col === 'I' || col === 'J') {
          const rateColumn = col === 'I' ? 'F' : 'G';
          expect(resolveFormulaString(genPay.getCell(`${col}${r}`))).toBe(
            `ROUND(${rateColumn}${r}*MIN(1,E${r}/26),0)`,
          );
        } else if (refForm) {
          expect(resolveFormulaString(genPay.getCell(`${col}${r}`)), `Paysheet formula ${col}${r}`).toBe(refForm);
        }
      }
      // Also Q helper formula
      expect(resolveFormulaString(genPay.getCell(`Q${r}`))).toBe('MAX(0,26-E' + r + ')');
    }

    // (b) Merged ranges check (excluding stray unused blank merges in ref PF documented in format-notes.md)
    expect(new Set(genPay.model.merges)).toEqual(new Set(refPay.model.merges));
    expect(new Set(genEsi.model.merges)).toEqual(new Set(refEsi.model.merges));
    const expectedPfSemanticMerges = [
      'A1:H1', 'A2:H2', 'A3:A5', 'B3:B5', 'C3:C5', 'D3:D5', 'E3:E5',
      'F3:F4', 'G3:H4', 'I3:I5', 'A17:B17', 'B19:D19',
      'B20:C20', 'B21:C21', 'B22:C22', 'B23:C23', 'B24:C24',
    ];
    for (const m of expectedPfSemanticMerges) {
      expect(genPf.model.merges, `PF merge ${m}`).toContain(m);
    }

    // (c) & (d) PF and ESI formulas & values for rows 6..19 / 6..24
    for (let r = 6; r <= 16; r += 1) {
      for (const col of ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I']) {
        expect(String(resolveComputedValue(genPf.getCell(`${col}${r}`))), `PF!${col}${r}`)
          .toBe(String(resolveComputedValue(refPf.getCell(`${col}${r}`))));
        const refForm = resolveFormulaString(refPf.getCell(`${col}${r}`));
        if (col === 'I') {
          expect(resolveFormulaString(genPf.getCell(`${col}${r}`)), `PF formula ${col}${r}`).toBe(
            `IF(D${r}<=0,30,MAX(0,26-D${r}))`,
          );
        } else if (refForm) {
          expect(resolveFormulaString(genPf.getCell(`${col}${r}`)), `PF formula ${col}${r}`).toBe(refForm);
        }
      }
      for (const col of ['A', 'B', 'C', 'D', 'E', 'F']) {
        expect(String(resolveComputedValue(genEsi.getCell(`${col}${r}`))), `ESI!${col}${r}`)
          .toBe(String(resolveComputedValue(refEsi.getCell(`${col}${r}`))));
        const refForm = resolveFormulaString(refEsi.getCell(`${col}${r}`));
        if (refForm) {
          expect(resolveFormulaString(genEsi.getCell(`${col}${r}`)), `ESI formula ${col}${r}`).toBe(refForm);
        }
      }
    }

    // PF A/c 2 and A/c 21 use formulas per Addendum (unlike hardcoded 506 in reference)
    expect(resolveFormulaString(genPf.getCell('D20'))).toBe('F17+G17');
    expect(resolveFormulaString(genPf.getCell('D21'))).toBe('H17');
    expect(resolveFormulaString(genPf.getCell('D22'))).toBe('MAX(500,ROUND((E17*0.5%),0))');
    expect(resolveFormulaString(genPf.getCell('D23'))).toBe('ROUND((E17*0.5%),0)');
    expect(resolveFormulaString(genPf.getCell('D24'))).toBe('SUM(D20:D23)');

    // (e) Number formats, fonts (name, size, bold), alignment & border styles on header & first data row
    for (const [sheetName, genWs, refWs, colCount, headerRows, dataRow] of [
      ['Paysheet', genPay, refPay, 16, [5, 6], 7],
      ['PF', genPf, refPf, 9, [3, 4, 5], 6],
      ['ESI', genEsi, refEsi, 6, [3, 4, 5], 6],
    ]) {
      for (const r of [...headerRows, dataRow]) {
        for (let c = 1; c <= colCount; c += 1) {
          const gc = genWs.getRow(r).getCell(c);
          const rc = refWs.getRow(r).getCell(c);
          if (rc.font?.name) {
            expect(gc.font?.name, `${sheetName}!R${r}C${c} font name`).toBe(rc.font.name);
            expect(gc.font?.size, `${sheetName}!R${r}C${c} font size`).toBe(rc.font.size);
            expect(Boolean(gc.font?.bold), `${sheetName}!R${r}C${c} font bold`).toBe(Boolean(rc.font.bold));
          }
          if (rc.numFmt) {
            expect(gc.numFmt, `${sheetName}!R${r}C${c} numFmt`).toBe(rc.numFmt);
          }
          // Every table cell has thin border in generated output
          expect(gc.border?.top?.style, `${sheetName}!R${r}C${c} top border`).toBe('thin');
          expect(gc.border?.bottom?.style, `${sheetName}!R${r}C${c} bottom border`).toBe('thin');
          expect(gc.border?.left?.style, `${sheetName}!R${r}C${c} left border`).toBe('thin');
          expect(gc.border?.right?.style, `${sheetName}!R${r}C${c} right border`).toBe('thin');
        }
      }
    }

    // (f) Column widths & Page setup (orientation, paper size A4, fit to page)
    for (const [sheetName, genWs, refWs, maxCol] of [
      ['Paysheet', genPay, refPay, 17],
      ['PF', genPf, refPf, 9],
      ['ESI', genEsi, refEsi, 6],
    ]) {
      expect(genWs.pageSetup.orientation, `${sheetName} orientation`).toBe(refWs.pageSetup.orientation);
      expect(genWs.pageSetup.paperSize, `${sheetName} paperSize`).toBe(9);
      expect(genWs.pageSetup.fitToPage, `${sheetName} fitToPage`).toBe(true);
      expect(genWs.pageSetup.margins?.left, `${sheetName} margin left`).toBeCloseTo(0.7, 2);
      expect(genWs.pageSetup.margins?.right, `${sheetName} margin right`).toBeCloseTo(0.7, 2);

      for (let c = 1; c <= maxCol; c += 1) {
        const refW = refWs.getColumn(c).width;
        const genW = genWs.getColumn(c).width;
        if (refW !== undefined) {
          expect(genW, `${sheetName} col ${c} width`).toBeCloseTo(refW, 2);
        }
      }
    }

    // Also verify headcount block, recent left employees, and Indian numbering amount in words
    expect(resolveComputedValue(genPay.getCell('A20'))).toBe(
      'Rupees One Lakh Thirty One Thousand Four Hundred and Twenty Four only.',
    );
    expect(resolveComputedValue(genPay.getCell('C23'))).toBe(11);
    expect(resolveComputedValue(genPay.getCell('C24'))).toBe(0);
    expect(resolveComputedValue(genPay.getCell('C25'))).toBe(0);
    expect(resolveComputedValue(genPay.getCell('C26'))).toBe(11);
    expect(resolveFormulaString(genPay.getCell('C26'))).toBe('C23-C24+C25');
    expect(resolveComputedValue(genPay.getCell('D29'))).toBe('VARUN G');
    expect(resolveComputedValue(genPay.getCell('I29'))).toBe('Left 31.08.2026');
    expect(resolveComputedValue(genPay.getCell('D30'))).toBe('GIRISHA A R');
    expect(resolveComputedValue(genPay.getCell('I30'))).toBe('Left 31.08.2026');
  });
});
