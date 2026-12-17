import Decimal from 'decimal.js';
import ExcelJS from 'exceljs';
import {
  computeAutomaticLopDays,
  computeNcpDays,
  getLopBasisDays,
} from '../engine/payrollEngine.js';
import { PAYSHEET_WORKBOOK_CONFIG } from './reportFormats.config.js';

const MONTH_NAMES = [
  'JANUARY',
  'FEBRUARY',
  'MARCH',
  'APRIL',
  'MAY',
  'JUNE',
  'JULY',
  'AUGUST',
  'SEPTEMBER',
  'OCTOBER',
  'NOVEMBER',
  'DECEMBER',
];

const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

const ONES = [
  '',
  'One',
  'Two',
  'Three',
  'Four',
  'Five',
  'Six',
  'Seven',
  'Eight',
  'Nine',
  'Ten',
  'Eleven',
  'Twelve',
  'Thirteen',
  'Fourteen',
  'Fifteen',
  'Sixteen',
  'Seventeen',
  'Eighteen',
  'Nineteen',
];

const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

function twoDigitsToWords(n) {
  if (n < 20) return ONES[n];
  const t = Math.floor(n / 10);
  const o = n % 10;
  return o > 0 ? `${TENS[t]} ${ONES[o]}` : TENS[t];
}

function segmentToWords(n) {
  if (n === 0) return '';
  const hundreds = Math.floor(n / 100);
  const rem = n % 100;
  const parts = [];
  if (hundreds > 0) parts.push(`${ONES[hundreds]} Hundred`);
  if (rem > 0) parts.push(twoDigitsToWords(rem));
  return parts.join(' ');
}

/**
 * Converts a non-negative integer rupee amount into Indian numbering words
 * (e.g. "Rupees One Lakh Thirty One Thousand Four Hundred and Twenty Four only.").
 */
export function amountToIndianWords(amount) {
  const num = Math.round(Number(amount ?? 0));
  if (num <= 0) return 'Rupees Zero only.';

  const crore = Math.floor(num / 10000000);
  const lakh = Math.floor((num % 10000000) / 100000);
  const thousand = Math.floor((num % 100000) / 1000);
  const hundredsPart = num % 1000;

  const parts = [];
  if (crore > 0) parts.push(`${segmentToWords(crore)} Crore`);
  if (lakh > 0) parts.push(`${twoDigitsToWords(lakh)} Lakh`);
  if (thousand > 0) parts.push(`${twoDigitsToWords(thousand)} Thousand`);

  if (hundredsPart > 0) {
    const h = Math.floor(hundredsPart / 100);
    const rem = hundredsPart % 100;
    if (h > 0 && rem > 0) {
      parts.push(`${ONES[h]} Hundred and ${twoDigitsToWords(rem)}`);
    } else if (h > 0) {
      parts.push(`${ONES[h]} Hundred`);
    } else {
      parts.push(`${parts.length > 0 ? 'and ' : ''}${twoDigitsToWords(rem)}`);
    }
  }

  return `Rupees ${parts.join(' ')} only.`;
}

function thinBorder() {
  const side = { style: 'thin', color: { indexed: 64 } };
  return { top: side, bottom: side, left: side, right: side };
}

function toInt(val) {
  return Number(new Decimal(val ?? 0).toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toFixed(0));
}

function toDecimalNumber(val) {
  return Number(new Decimal(val ?? 0).toString());
}

function formatRatePct(decimalRate) {
  const pct = new Decimal(decimalRate).mul(100);
  return pct.toDecimalPlaces(4).toString().replace(/\.0+$/, '');
}

function formatDdMmYyyyDot(isoDate) {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return '';
  const [y, m, d] = isoDate.split('-');
  return `${d}.${m}.${y}`;
}

function formatExcelIdCell(raw) {
  const str = String(raw ?? '').trim();
  if (!str) return '';
  if (/^[1-9]\d{0,14}$/.test(str)) {
    return Number(str);
  }
  return str;
}

function applyBoxBorder(ws, startRow, endRow, startCol, endCol, borderSpec) {
  for (let r = startRow; r <= endRow; r += 1) {
    for (let c = startCol; c <= endCol; c += 1) {
      ws.getCell(r, c).border = borderSpec;
    }
  }
}

/**
 * Generates the consolidated 3-sheet Paysheet workbook ("Paysheet", "PF", "ESI")
 * using live Excel formulas with cached calculated results matching the Indian
 * Form-T / EPF / ESIC reporting standard.
 */
export class PaysheetXlsxGenerator {
  reportType = 'PAYSHEET_XLSX';
  mimeType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

  buildWorkbook({
    company,
    run,
    lines,
    employeesById = new Map(),
    statutoryConfig = null,
    headcount = null,
    recentLeftEmployees = [],
  }) {
    const resolvedConfig = statutoryConfig ?? run.statutorySnapshotJson?.config ?? {};
    const companyPolicy = run.statutorySnapshotJson?.companyPolicy ?? company.payrollPolicy ?? {};
    const daysInMonth = Number(
      run?.daysInMonth ?? new Date(Date.UTC(run.year, run.month, 0)).getUTCDate(),
    );
    const dayDivisor = getLopBasisDays(companyPolicy.lopBasis, daysInMonth).toNumber();
    const automaticLopFormula = (cell) =>
      dayDivisor > daysInMonth
        ? `IF(${cell}=${daysInMonth},0,MAX(0,${dayDivisor}-${cell}))`
        : `MAX(0,${dayDivisor}-${cell})`;

    const epfEeRate = new Decimal(resolvedConfig.EPF_EE_RATE?.value ?? '0.12');
    const epfEpsRate = new Decimal(resolvedConfig.EPF_EPS_RATE?.value ?? '0.0833');
    const epfErDiffRate = epfEeRate.minus(epfEpsRate);
    const epfCeiling = toInt(resolvedConfig.EPF_WAGE_CEILING?.value ?? '15000');
    const epfEdliRate = new Decimal(resolvedConfig.EPF_EDLI_RATE?.value ?? '0.005');
    const epfAdminRate = new Decimal(resolvedConfig.EPF_ADMIN_RATE?.value ?? '0.005');
    const epfAdminMin = toInt(resolvedConfig.EPF_ADMIN_MIN_AMOUNT?.value ?? '500');
    const esiEeRate = new Decimal(resolvedConfig.ESI_EE_RATE?.value ?? '0.0075');
    const esiErRate = new Decimal(resolvedConfig.ESI_ER_RATE?.value ?? '0.0325');
    const esiErRoundingLevel = companyPolicy?.esiErRoundingLevel ?? 'TOTAL';

    const epfEePct = formatRatePct(epfEeRate);
    const epfEpsPct = formatRatePct(epfEpsRate);
    const epfEdliPct = formatRatePct(epfEdliRate);
    const epfAdminPct = formatRatePct(epfAdminRate);
    const esiEePct = formatRatePct(esiEeRate);
    const esiErPct = formatRatePct(esiErRate);

    const monthNameUpper = MONTH_NAMES[(run.month ?? 1) - 1] ?? 'JANUARY';
    const currShortMonth = SHORT_MONTHS[(run.month ?? 1) - 1] ?? 'Jan';
    const currShortYear = String(run.year).slice(-2);
    const prevDateMonthIdx = run.month === 1 ? 11 : run.month - 2;
    const prevDateYear = run.month === 1 ? run.year - 1 : run.year;
    const prevShortMonth = SHORT_MONTHS[prevDateMonthIdx];
    const prevShortYear = String(prevDateYear).slice(-2);

    const place = (companyPolicy?.place ?? company.city ?? '').trim();
    const companyTitlePaysheet =
      companyPolicy?.paysheetCompanyHeader ?? (place ? `${company.name}, ${place}` : company.name);
    const companyTitleStmt =
      companyPolicy?.statementCompanyHeader ?? (place ? `${company.name}, ${place}` : company.name);

    const wb = new ExcelJS.Workbook();
    wb.creator = 'Payroll';

    // =========================================================================
    // SHEET 1: Paysheet (Landscape, A4, Fit to 1 page wide x 1 page tall)
    // =========================================================================
    const wsPay = wb.addWorksheet(PAYSHEET_WORKBOOK_CONFIG.sheetNames[0], {
      pageSetup: {
        orientation: 'landscape',
        paperSize: PAYSHEET_WORKBOOK_CONFIG.paperSize,
        fitToPage: true,
        fitToWidth: 1,
        fitToHeight: 1,
        scale: 66,
        margins: PAYSHEET_WORKBOOK_CONFIG.margins,
      },
      views: [{ state: 'normal', showGridLines: true, zoomScale: 85 }],
    });

    const payWidths = [
      5.28515625,
      17.140625,
      15.28515625,
      27,
      9.001,
      8.42578125,
      7,
      8.42578125,
      9.140625,
      9.140625,
      9.85546875,
      undefined,
      9.140625,
      9.140625,
      9.140625,
      24.5703125,
      9.140625,
    ];
    payWidths.forEach((w, idx) => {
      if (w !== undefined) {
        wsPay.getColumn(idx + 1).width = w;
      }
    });

    // Rows 1-4 titles
    wsPay.mergeCells('A1:P1');
    wsPay.getRow(1).height = 23.25;
    wsPay.getCell('A1').value = {
      richText: [
        { font: { bold: true, size: 18, name: 'Calibri', color: { theme: 1 } }, text: 'FORM - T' },
        { font: { bold: true, size: 16, name: 'Calibri', color: { theme: 1 } }, text: ' ' },
        { font: { bold: true, size: 11, name: 'Calibri', color: { theme: 1 } }, text: '  ' },
        {
          font: { bold: true, size: 12, name: 'Calibri', color: { theme: 1 } },
          text: '( COMBINED MUSTER ROLL CUM ',
        },
        {
          font: { bold: true, size: 14, name: 'Calibri', color: { theme: 1 } },
          text: 'REGISTER OF WAGES)',
        },
      ],
    };
    wsPay.getCell('A1').font = { name: 'Calibri', size: 11, bold: true };
    wsPay.getCell('A1').alignment = { horizontal: 'center', vertical: 'middle' };

    wsPay.mergeCells('A2:P2');
    wsPay.getRow(2).height = 15.75;
    wsPay.getCell('A2').value = PAYSHEET_WORKBOOK_CONFIG.ruleSubtitle;
    wsPay.getCell('A2').font = { name: 'Calibri', size: 12, bold: true };
    wsPay.getCell('A2').alignment = { horizontal: 'center', vertical: 'middle' };

    wsPay.mergeCells('A3:P3');
    wsPay.getRow(3).height = 21;
    wsPay.getCell('A3').value = companyTitlePaysheet;
    wsPay.getCell('A3').font = { name: 'Calibri', size: 16, bold: true };
    wsPay.getCell('A3').alignment = { horizontal: 'center' };

    wsPay.mergeCells('A4:P4');
    wsPay.getRow(4).height = 27.75;
    wsPay.getCell('A4').value = {
      richText: [
        { text: 'PAY SHEET FOR THE MONTH OF ' },
        {
          font: { bold: true, size: 16, name: 'Calibri', color: { theme: 1 } },
          text: `${monthNameUpper} ${run.year}`,
        },
      ],
    };
    wsPay.getCell('A4').font = { name: 'Calibri', size: 12, bold: true };
    wsPay.getCell('A4').alignment = { horizontal: 'center', vertical: 'middle' };
    for (let c = 1; c <= 16; c += 1) {
      wsPay.getCell(4, c).border = { bottom: { style: 'thin', color: { indexed: 64 } } };
    }

    // Header rows 5-6
    wsPay.getRow(5).height = 30;
    const payMerges = [
      'A5:A6',
      'B5:B6',
      'C5:C6',
      'D5:D6',
      'E5:E6',
      'F5:H5',
      'I5:K5',
      'L5:N5',
      'O5:O6',
      'P5:P6',
    ];
    payMerges.forEach((m) => wsPay.mergeCells(m));

    const headerBorder = thinBorder();
    const setPayHeader = (addr, val, opts = {}) => {
      const cell = wsPay.getCell(addr);
      cell.value = val;
      cell.font = {
        name: 'Calibri',
        size: opts.size ?? 11,
        bold: opts.bold !== undefined ? opts.bold : true,
      };
      cell.alignment = {
        horizontal: 'center',
        vertical: 'middle',
        ...(opts.wrapText ? { wrapText: true } : {}),
      };
      cell.border = headerBorder;
    };

    setPayHeader('A5', 'Sl. No.', { wrapText: true });
    setPayHeader('B5', 'UAN');
    setPayHeader('C5', 'ESI No.');
    setPayHeader('D5', 'Name');
    setPayHeader('E5', 'Days Payable', { size: 10, wrapText: true });
    setPayHeader('F5', 'Rate of Wages');
    setPayHeader('I5', 'Earned Wages');
    setPayHeader('L5', 'Deductions');
    setPayHeader('O5', 'Net Pay', { wrapText: true });
    setPayHeader('P5', 'Signature', { bold: false, wrapText: true });

    const subHeaders = [
      ['F6', 'Basic'],
      ['G6', 'HRA'],
      ['H6', 'Total'],
      ['I6', 'Basic'],
      ['J6', 'HRA'],
      ['K6', 'Total'],
      ['L6', 'ESI'],
      ['M6', 'PF'],
      ['N6', 'T. Ded.'],
    ];
    subHeaders.forEach(([addr, text]) => setPayHeader(addr, text));
    applyBoxBorder(wsPay, 5, 6, 1, 16, headerBorder);

    const firstDataRow = 7;
    const paysheetRowByEmployeeId = new Map();
    const cellBorder = thinBorder();

    let totalPayableDays = 0;
    let totalEarnedBasic = 0;
    let totalEarnedHra = 0;
    let totalEarnedGross = 0;
    let totalEeEsi = 0;
    let totalEeEpf = 0;
    let totalDedSum = 0;
    let totalNetPay = 0;
    let totalAbsent = 0;

    lines.forEach((line, idx) => {
      const r = firstDataRow + idx;
      paysheetRowByEmployeeId.set(line.employeeId, r);
      const emp = employeesById.get(line.employeeId) ?? {};
      const trail = line.formulaTrailJson ?? {};

      const payableDaysNum = toDecimalNumber(line.payableDays);
      const rateMap = trail.earningsRates ?? {};
      const rateBasic = toInt(rateMap.BASIC ?? line.grossWages);
      const rateOther = toInt(new Decimal(line.grossWages).minus(rateBasic));
      const rateTotal = rateBasic + rateOther;

      const earnedBasic = toInt(line.earningsJson?.BASIC ?? line.epfWage);
      const earnedOther = toInt(new Decimal(line.earnedGross).minus(earnedBasic));
      const earnedTotal = earnedBasic + earnedOther;

      const isPfApplicable = Boolean(
        trail.epf?.applicable ??
        (emp.pfApplicable || new Decimal(line.epfWage).gt(0) || new Decimal(line.eeEpf).gt(0)),
      );
      const pfOnActualWages = Boolean(trail.epf?.pfOnActualWages ?? emp.pfOnActualWages);
      const isEsiCovered = Boolean(
        trail.esi?.covered ?? (new Decimal(line.esiWage).gt(0) || new Decimal(line.eeEsi).gt(0)),
      );

      const eeEsiInt = toInt(line.eeEsi);
      const eeEpfInt = toInt(line.eeEpf);
      const otherDedInt = toInt(new Decimal(line.totalDeductions).minus(eeEsiInt).minus(eeEpfInt));
      const tDedInt = toInt(line.totalDeductions);
      const netPayInt = toInt(line.netPay);
      const explicitLop = trail.attendance?.lopIsExplicit;
      const absent = explicitLop
        ? toDecimalNumber(line.lopDays)
        : computeAutomaticLopDays(payableDaysNum, dayDivisor, daysInMonth).toNumber();
      const wageRatio =
        dayDivisor > daysInMonth
          ? `IF(E${r}=${daysInMonth},1,E${r}/${dayDivisor})`
          : `MIN(1,E${r}/${dayDivisor})`;

      totalPayableDays += payableDaysNum;
      totalEarnedBasic += earnedBasic;
      totalEarnedHra += earnedOther;
      totalEarnedGross += earnedTotal;
      totalEeEsi += eeEsiInt;
      totalEeEpf += eeEpfInt;
      totalDedSum += tDedInt;
      totalNetPay += netPayInt;
      totalAbsent += absent;

      const row = wsPay.getRow(r);
      row.height = 30;

      const uanVal = emp.uan ? Number(String(emp.uan).trim()) : '';
      const esiVal = emp.esiIpNumber ? formatExcelIdCell(emp.esiIpNumber) : '';

      const values = [
        idx + 1,
        uanVal,
        esiVal,
        line.employeeName,
        payableDaysNum,
        rateBasic,
        rateOther,
        { formula: `SUM(F${r}:G${r})`, result: rateTotal },
        { formula: `ROUND(F${r}*${wageRatio},0)`, result: earnedBasic },
        { formula: `ROUND(G${r}*${wageRatio},0)`, result: earnedOther },
        { formula: `I${r}+J${r}`, result: earnedTotal },
        isEsiCovered ? { formula: `ROUNDUP((K${r}*${esiEePct}%),0)`, result: eeEsiInt } : 0,
        isPfApplicable
          ? earnedBasic > epfCeiling && !pfOnActualWages
            ? { formula: `ROUND((MIN(I${r},${epfCeiling})*${epfEePct}%),0)`, result: eeEpfInt }
            : { formula: `ROUND((I${r}*${epfEePct}%),0)`, result: eeEpfInt }
          : 0,
        otherDedInt !== 0
          ? { formula: `L${r}+M${r}+${otherDedInt}`, result: tDedInt }
          : { formula: `L${r}+M${r}`, result: tDedInt },
        { formula: `K${r}-N${r}`, result: netPayInt },
        null,
      ];

      values.forEach((v, colIdx) => {
        const c = colIdx + 1;
        const cell = row.getCell(c);
        cell.value = v;
        if (c === 16) {
          cell.font = { name: 'Calibri', size: 11, bold: false };
          cell.alignment = { vertical: 'middle' };
        } else {
          cell.font = { name: 'Calibri', size: 14, bold: true };
          cell.alignment =
            c <= 3 || c === 5
              ? { horizontal: 'center', vertical: 'middle' }
              : { vertical: 'middle' };
        }
        if (c === 2) cell.numFmt = '0';
        cell.border = cellBorder;
      });

      const qCell = row.getCell(17);
      qCell.value = explicitLop
        ? absent
        : { formula: automaticLopFormula(`E${r}`), result: absent };
    });

    // Blank bordered separator row
    const blankRowNum = firstDataRow + lines.length;
    const blankRow = wsPay.getRow(blankRowNum);
    blankRow.height = 30;
    for (let c = 1; c <= 16; c += 1) {
      const cell = blankRow.getCell(c);
      cell.value = null;
      cell.font =
        c === 16 ? { name: 'Calibri', size: 11 } : { name: 'Calibri', size: 14, bold: true };
      cell.alignment =
        c <= 3 || c === 5 ? { horizontal: 'center', vertical: 'middle' } : { vertical: 'middle' };
      if (c === 2) cell.numFmt = '0';
      cell.border = cellBorder;
    }

    // TOTAL row
    const totalRowNum = blankRowNum + 1;
    const totalRow = wsPay.getRow(totalRowNum);
    totalRow.height = 24.75;
    for (let c = 1; c <= 16; c += 1) {
      const cell = totalRow.getCell(c);
      cell.font =
        c === 16
          ? { name: 'Calibri', size: 12, bold: true }
          : { name: 'Calibri', size: 14, bold: true };
      cell.alignment =
        c === 1
          ? { horizontal: 'center' }
          : c === 4
            ? { vertical: 'middle' }
            : c >= 5
              ? { horizontal: 'center', vertical: 'middle' }
              : {};
      if (c === 2 || c === 3) cell.numFmt = '0';
      cell.border = cellBorder;
    }
    totalRow.getCell(4).value = 'TOTAL';
    totalRow.getCell(5).value = {
      formula: `SUM(E${firstDataRow}:E${blankRowNum})`,
      result: totalPayableDays,
    };
    totalRow.getCell(9).value = {
      formula: `SUM(I${firstDataRow}:I${blankRowNum})`,
      result: totalEarnedBasic,
    };
    totalRow.getCell(10).value = {
      formula: `SUM(J${firstDataRow}:J${blankRowNum})`,
      result: totalEarnedHra,
    };
    totalRow.getCell(11).value = {
      formula: `SUM(K${firstDataRow}:K${blankRowNum})`,
      result: totalEarnedGross,
    };
    totalRow.getCell(12).value = {
      formula: `SUM(L${firstDataRow}:L${blankRowNum})`,
      result: totalEeEsi,
    };
    totalRow.getCell(13).value = {
      formula: `SUM(M${firstDataRow}:M${blankRowNum})`,
      result: totalEeEpf,
    };
    totalRow.getCell(14).value = {
      formula: `SUM(N${firstDataRow}:N${blankRowNum})`,
      result: totalDedSum,
    };
    totalRow.getCell(15).value = {
      formula: `SUM(O${firstDataRow}:O${blankRowNum})`,
      result: totalNetPay,
    };

    const qTotalCell = totalRow.getCell(17);
    qTotalCell.value = {
      formula: `SUM(Q${firstDataRow}:Q${blankRowNum})`,
      result: totalAbsent,
    };
    qTotalCell.font = { name: 'Calibri', size: 12, bold: true };
    qTotalCell.alignment = { horizontal: 'center', vertical: 'middle' };
    qTotalCell.border = {
      left: { style: 'thin', color: { indexed: 64 } },
      right: { style: 'thin', color: { indexed: 64 } },
    };

    // Amount in words
    const wordsRowNum = totalRowNum + 1;
    wsPay.getRow(wordsRowNum).height = 15.75;
    wsPay.getCell(`A${wordsRowNum}`).value = amountToIndianWords(totalNetPay);
    wsPay.getCell(`A${wordsRowNum}`).font = { name: 'Calibri', size: 12, bold: true };

    // Headcount block
    const hcStartRow = wordsRowNum + 3;
    const prevCount = headcount?.lastMonthBalance ?? lines.length;
    const leftCount = headcount?.leftEmployeesCount ?? 0;
    const newCount = headcount?.addNewCount ?? 0;
    const balanceCount = prevCount - leftCount + newCount;

    const hcRows = [
      { label: 'Last Month Balance', val: prevCount, bold: false },
      { label: `Left employees ${prevShortMonth} ${prevShortYear}`, val: leftCount, bold: false },
      { label: `Add New ${currShortMonth} ${currShortYear}`, val: newCount, bold: false },
      {
        label: 'Balance ',
        val: {
          formula: `C${hcStartRow}-C${hcStartRow + 1}+C${hcStartRow + 2}`,
          result: balanceCount,
        },
        bold: true,
      },
    ];

    hcRows.forEach((item, offset) => {
      const r = hcStartRow + offset;
      wsPay.mergeCells(`A${r}:B${r}`);
      const cA = wsPay.getCell(`A${r}`);
      const cB = wsPay.getCell(`B${r}`);
      const cC = wsPay.getCell(`C${r}`);
      cA.value = item.label;
      cA.font = { name: 'Calibri', size: 11, bold: item.bold };
      cA.alignment = { horizontal: 'left' };
      cA.border = cellBorder;
      cB.font = { name: 'Calibri', size: 11, bold: item.bold };
      cB.border = cellBorder;
      cC.value = item.val;
      cC.font = { name: 'Calibri', size: 11, bold: item.bold };
      cC.border = cellBorder;
    });

    // Recently Left employees block
    let lastPrintableRow = hcStartRow + 3;
    if (recentLeftEmployees.length > 0) {
      const leftStartRow = hcStartRow + 6;
      recentLeftEmployees.forEach((le, offset) => {
        const r = leftStartRow + offset;
        const row = wsPay.getRow(r);
        row.height = 18.75;

        const lBasic = toInt(le.basicRate ?? 0);
        const lHra = toInt(le.hraRate ?? 0);
        const lTotal = lBasic + lHra;
        const vals = [
          le.serialNo ?? offset + 1,
          le.uan ? Number(String(le.uan).trim()) : '',
          le.esiIpNumber ? formatExcelIdCell(le.esiIpNumber) : '',
          le.name,
          0,
          lBasic,
          lHra,
          { formula: `SUM(F${r}:G${r})`, result: lTotal },
        ];
        vals.forEach((v, colIdx) => {
          const c = colIdx + 1;
          const cell = row.getCell(c);
          cell.value = v;
          cell.font = { name: 'Calibri', size: 14, bold: true };
          cell.alignment =
            c <= 3 || c === 5
              ? { horizontal: 'center', vertical: 'middle' }
              : { vertical: 'middle' };
          if (c === 2) cell.numFmt = '0';
          cell.border = cellBorder;
        });

        const leftTextCell = row.getCell(9);
        leftTextCell.value = `Left ${formatDdMmYyyyDot(le.doe)}`;
        leftTextCell.font = { name: 'Calibri', size: 11, bold: false };
        leftTextCell.alignment = { vertical: 'middle' };
        lastPrintableRow = r;
      });
    }

    wsPay.pageSetup.printArea = `A1:P${lastPrintableRow}`;

    // =========================================================================
    // SHEET 2: PF (Portrait, A4, Fit to 1x1)
    // =========================================================================
    const wsPf = wb.addWorksheet(PAYSHEET_WORKBOOK_CONFIG.sheetNames[1], {
      pageSetup: {
        orientation: 'portrait',
        paperSize: PAYSHEET_WORKBOOK_CONFIG.paperSize,
        fitToPage: true,
        fitToWidth: 1,
        fitToHeight: 1,
        scale: 64,
        margins: PAYSHEET_WORKBOOK_CONFIG.margins,
      },
      views: [{ state: 'normal', showGridLines: true }],
    });

    const pfWidths = [
      5.5703125, 23, 14.85546875, 12.28515625, 11.5703125, 7.85546875, 6.7109375, 6.7109375,
      7.28515625,
    ];
    pfWidths.forEach((w, idx) => {
      wsPf.getColumn(idx + 1).width = w;
    });

    for (let r = 1; r <= 5; r += 1) {
      wsPf.getRow(r).height = 18;
    }
    wsPf.mergeCells('A1:H1');
    wsPf.getCell('A1').value = companyTitleStmt;
    wsPf.getCell('A1').font = { name: 'Calibri', size: 11, bold: true };
    wsPf.getCell('A1').alignment = { horizontal: 'center' };

    wsPf.mergeCells('A2:H2');
    wsPf.getCell('A2').value = `PF STATEMENT FOR THE MONTH OF ${monthNameUpper} ${run.year}`;
    wsPf.getCell('A2').font = { name: 'Calibri', size: 11, bold: true };
    wsPf.getCell('A2').alignment = { horizontal: 'center' };

    ['A3:A5', 'B3:B5', 'C3:C5', 'D3:D5', 'E3:E5', 'F3:F4', 'G3:H4', 'I3:I5'].forEach((m) =>
      wsPf.mergeCells(m),
    );

    const setPfHeader = (addr, val, opts = {}) => {
      const cell = wsPf.getCell(addr);
      cell.value = val;
      cell.font = { name: 'Calibri', size: 11, bold: true };
      cell.alignment = {
        horizontal: 'center',
        ...(opts.vertical ? { vertical: opts.vertical } : {}),
        ...(opts.wrapText ? { wrapText: true } : {}),
      };
    };

    setPfHeader('A3', 'S.NO', { vertical: 'middle' });
    setPfHeader('B3', 'NAME', { vertical: 'middle' });
    setPfHeader('C3', 'UAN', { vertical: 'middle', wrapText: true });
    setPfHeader('D3', 'PAID MAN DAYS', { vertical: 'middle', wrapText: true });
    setPfHeader('E3', 'Earned EPF Wages', { vertical: 'middle', wrapText: true });
    setPfHeader('F3', 'EE');
    setPfHeader('G3', 'ER', { wrapText: true });
    setPfHeader('I3', 'NCP Days', { wrapText: true });

    applyBoxBorder(wsPf, 3, 5, 1, 9, headerBorder);

    wsPf.getCell('F5').value = toDecimalNumber(epfEeRate);
    wsPf.getCell('F5').numFmt = '0%';
    wsPf.getCell('F5').font = { name: 'Calibri', size: 11, bold: true };

    wsPf.getCell('G5').value = toDecimalNumber(epfErDiffRate);
    wsPf.getCell('G5').numFmt = '0.00%';
    wsPf.getCell('G5').font = { name: 'Calibri', size: 11, bold: true };

    wsPf.getCell('H5').value = toDecimalNumber(epfEpsRate);
    wsPf.getCell('H5').numFmt = '0.00%';
    wsPf.getCell('H5').font = { name: 'Calibri', size: 11, bold: true };

    const pfLines = lines.filter((line) => {
      const emp = employeesById.get(line.employeeId);
      const trail = line.formulaTrailJson;
      return Boolean(
        trail?.epf?.applicable ??
        (emp?.pfApplicable || new Decimal(line.epfWage).gt(0) || new Decimal(line.eeEpf).gt(0)),
      );
    });

    const pfStartRow = 6;
    let pfTotalDays = 0;
    let pfTotalEpfWage = 0;
    let pfTotalEpsWage = 0;
    let pfTotalEdliWage = 0;
    let pfTotalEe = 0;
    let pfTotalErDiff = 0;
    let pfTotalEps = 0;
    let pfTotalNcp = 0;
    let pfAnyCapped = false;

    pfLines.forEach((line, idx) => {
      const r = pfStartRow + idx;
      const pr = paysheetRowByEmployeeId.get(line.employeeId);
      const emp = employeesById.get(line.employeeId) ?? {};
      const trail = line.formulaTrailJson?.epf ?? {};

      const daysNum = toDecimalNumber(line.payableDays);
      const epfWageNum = toInt(line.epfWage);
      const epsWageNum = toInt(line.epsWage);
      const edliWageNum = toInt(line.edliWage);
      const eeNum = toInt(line.eeEpf);
      const epsNum = toInt(line.erEps);
      const erDiffNum = toInt(line.erEpfDiff);
      const explicitLop = line.formulaTrailJson?.attendance?.lopIsExplicit;
      const ncpNum = explicitLop
        ? toDecimalNumber(line.ncpDays)
        : computeNcpDays(daysNum, dayDivisor, daysInMonth).toNumber();
      const uanNum = emp.uan ? Number(String(emp.uan).trim()) : '';

      const pfOnActualWages = Boolean(trail.pfOnActualWages ?? emp.pfOnActualWages);
      const epsAgeLimit = Number(trail.epsAgeLimit ?? resolvedConfig.EPS_AGE_LIMIT?.value ?? 58);
      const isOverEpsAge = Number(trail.ageAtMonthEnd ?? 0) >= epsAgeLimit;

      if (epfWageNum > epfCeiling) pfAnyCapped = true;

      pfTotalDays += daysNum;
      pfTotalEpfWage += epfWageNum;
      pfTotalEpsWage += epsWageNum;
      pfTotalEdliWage += edliWageNum;
      pfTotalEe += eeNum;
      pfTotalErDiff += erDiffNum;
      pfTotalEps += epsNum;
      pfTotalNcp += ncpNum;

      const row = wsPf.getRow(r);
      row.height = 18;

      const cA = row.getCell(1);
      cA.value = idx + 1;
      cA.font = { name: 'Arial', size: 11 };
      cA.border = cellBorder;

      const cB = row.getCell(2);
      cB.value = { formula: `Paysheet!D${pr}`, result: line.employeeName };
      cB.font = { name: 'Arial', size: 10 };
      cB.alignment = { vertical: 'middle' };
      cB.border = cellBorder;

      const cC = row.getCell(3);
      cC.value = { formula: `Paysheet!B${pr}`, result: uanNum };
      cC.font = { name: 'Calibri', size: 11 };
      cC.numFmt = '0';
      cC.alignment = { vertical: 'middle' };
      cC.border = cellBorder;

      const cD = row.getCell(4);
      cD.value = { formula: `Paysheet!E${pr}`, result: daysNum };
      cD.font = { name: 'Calibri', size: 11, bold: true };
      cD.numFmt = '0';
      cD.alignment = { horizontal: 'center', vertical: 'middle' };
      cD.border = cellBorder;

      const cE = row.getCell(5);
      cE.value = { formula: `Paysheet!I${pr}`, result: epfWageNum };
      cE.font = { name: 'Arial', size: 11 };
      cE.border = cellBorder;

      const eeWageExpr =
        epfWageNum > epfCeiling && !pfOnActualWages ? `MIN(E${r},${epfCeiling})` : `E${r}`;
      const cF = row.getCell(6);
      cF.value = { formula: `ROUND((${eeWageExpr}*${epfEePct}%),0)`, result: eeNum };
      cF.font = { name: 'Arial', size: 11 };
      cF.border = cellBorder;

      const cG = row.getCell(7);
      cG.value = { formula: `F${r}-H${r}`, result: erDiffNum };
      cG.font = { name: 'Arial', size: 11 };
      cG.border = cellBorder;

      const epsWageExpr = epfWageNum > epfCeiling ? `MIN(E${r},${epfCeiling})` : `E${r}`;
      const cH = row.getCell(8);
      cH.value = isOverEpsAge
        ? 0
        : { formula: `ROUND((${epsWageExpr}*${epfEpsPct}%),0)`, result: epsNum };
      cH.font = { name: 'Arial', size: 11 };
      cH.border = cellBorder;

      const cI = row.getCell(9);
      cI.value = explicitLop
        ? ncpNum
        : {
            formula: `IF(D${r}<=0,${daysInMonth},${automaticLopFormula(`D${r}`)})`,
            result: ncpNum,
          };
      cI.font = { name: 'Calibri', size: 11, bold: true };
      cI.alignment = { vertical: 'middle' };
      cI.border = cellBorder;
    });

    const lastPfRow = pfStartRow + pfLines.length - 1;
    const pfTotalRowNum = pfLines.length > 0 ? lastPfRow + 1 : pfStartRow;
    const pfTotalRow = wsPf.getRow(pfTotalRowNum);
    pfTotalRow.height = 18;
    wsPf.mergeCells(`A${pfTotalRowNum}:B${pfTotalRowNum}`);

    const setPfTotalCell = (col, val) => {
      const cell = pfTotalRow.getCell(col);
      cell.value = val;
      cell.font = { name: 'Arial', size: 11, bold: true };
      cell.alignment = { horizontal: 'center' };
      if (col >= 4) cell.numFmt = '0';
      cell.border = cellBorder;
    };

    const sumRange = (colLetter) =>
      pfLines.length > 0 ? `SUM(${colLetter}${pfStartRow}:${colLetter}${lastPfRow})` : '0';

    setPfTotalCell(1, 'TOTAL');
    pfTotalRow.getCell(2).border = cellBorder;
    setPfTotalCell(3, null);
    setPfTotalCell(4, { formula: sumRange('D'), result: pfTotalDays });
    setPfTotalCell(5, { formula: sumRange('E'), result: pfTotalEpfWage });
    setPfTotalCell(6, { formula: sumRange('F'), result: pfTotalEe });
    setPfTotalCell(7, { formula: sumRange('G'), result: pfTotalErDiff });
    setPfTotalCell(8, { formula: sumRange('H'), result: pfTotalEps });
    setPfTotalCell(9, { formula: sumRange('I'), result: pfTotalNcp });

    // TOTAL WAGES / Gross Wages summary row
    const pfWagesRowNum = pfTotalRowNum + 1;
    const pfWagesRow = wsPf.getRow(pfWagesRowNum);
    pfWagesRow.height = 18;
    const accountingIntFmt = '_(* #,##0_);_(* (#,##0);_(* "-"??_);_(@_)';
    const accountingDecFmt = '_(* #,##0.00_);_(* (#,##0.00);_(* "-"??_);_(@_)';

    pfWagesRow.getCell(2).value = 'TOTAL WAGES';
    pfWagesRow.getCell(2).font = { name: 'Calibri', size: 11, bold: true };
    pfWagesRow.getCell(4).value = { formula: `E${pfTotalRowNum}`, result: pfTotalEpfWage };
    pfWagesRow.getCell(4).font = { name: 'Calibri', size: 11, bold: true };
    pfWagesRow.getCell(4).numFmt = accountingIntFmt;
    pfWagesRow.getCell(4).alignment = { horizontal: 'center', vertical: 'middle' };

    const thinSide = { style: 'thin', color: { indexed: 64 } };
    pfWagesRow.getCell(5).value = 'Gross Wages :';
    pfWagesRow.getCell(5).font = { name: 'Calibri', size: 10, bold: true };
    pfWagesRow.getCell(5).alignment = { vertical: 'middle' };
    pfWagesRow.getCell(5).border = { top: thinSide, bottom: thinSide, left: thinSide };

    pfWagesRow.getCell(6).value = {
      formula: `Paysheet!K${totalRowNum}`,
      result: totalEarnedGross,
    };
    pfWagesRow.getCell(6).font = { name: 'Calibri', size: 11, bold: true };
    pfWagesRow.getCell(6).alignment = { vertical: 'middle' };
    pfWagesRow.getCell(6).border = { top: thinSide, bottom: thinSide, right: thinSide };

    // Abstract block
    const absHeaderRow = pfWagesRowNum + 1;
    wsPf.getRow(absHeaderRow).height = 18;
    wsPf.mergeCells(`B${absHeaderRow}:D${absHeaderRow}`);
    wsPf.getCell(`B${absHeaderRow}`).value = `ABSTRACT FOR ${monthNameUpper}  ${run.year}`;
    wsPf.getCell(`B${absHeaderRow}`).font = { name: 'Calibri', size: 11, bold: true };
    wsPf.getCell(`B${absHeaderRow}`).alignment = { horizontal: 'center', vertical: 'middle' };
    for (let c = 2; c <= 4; c += 1) {
      wsPf.getCell(absHeaderRow, c).border = { bottom: thinSide };
    }

    const ac1Total = pfTotalEe + pfTotalErDiff;
    const ac10Total = pfTotalEps;
    const ac2Calc =
      pfLines.length > 0
        ? Math.max(epfAdminMin, Math.round(pfTotalEpfWage * toDecimalNumber(epfAdminRate)))
        : 0;
    const ac21Calc =
      pfLines.length > 0 ? Math.round(pfTotalEdliWage * toDecimalNumber(epfEdliRate)) : 0;
    const abstractTotal = ac1Total + ac10Total + ac2Calc + ac21Calc;

    const ac1Row = absHeaderRow + 1;
    const ac10Row = absHeaderRow + 2;
    const ac2Row = absHeaderRow + 3;
    const ac21Row = absHeaderRow + 4;
    const acSumRow = absHeaderRow + 5;

    const absItems = [
      {
        r: ac1Row,
        label: 'A/c No. 1',
        formula: `F${pfTotalRowNum}+G${pfTotalRowNum}`,
        result: ac1Total,
        vertical: 'top',
      },
      {
        r: ac10Row,
        label: 'A/c No. 10',
        formula: `H${pfTotalRowNum}`,
        result: ac10Total,
      },
      {
        r: ac2Row,
        label: `A/c No. 2 (${new Decimal(epfAdminRate).mul(100).toFixed(2)}%)`,
        formula:
          pfLines.length > 0
            ? `MAX(${epfAdminMin},ROUND((E${pfTotalRowNum}*${epfAdminPct}%),0))`
            : '0',
        result: ac2Calc,
      },
      {
        r: ac21Row,
        label: `A/c No. 21 (${new Decimal(epfEdliRate).mul(100).toFixed(1)}%)`,
        formula: pfAnyCapped
          ? `ROUND((${pfTotalEdliWage}*${epfEdliPct}%),0)`
          : `ROUND((E${pfTotalRowNum}*${epfEdliPct}%),0)`,
        result: ac21Calc,
      },
      {
        r: acSumRow,
        label: 'Total  ',
        formula: `SUM(D${ac1Row}:D${ac21Row})`,
        result: abstractTotal,
      },
    ];

    absItems.forEach((item) => {
      wsPf.getRow(item.r).height = 18;
      wsPf.mergeCells(`B${item.r}:C${item.r}`);
      const cB = wsPf.getCell(`B${item.r}`);
      const cC = wsPf.getCell(`C${item.r}`);
      const cD = wsPf.getCell(`D${item.r}`);

      cB.value = item.label;
      cB.font = { name: 'Calibri', size: 11, bold: true };
      cB.alignment = { horizontal: 'left', ...(item.vertical ? { vertical: item.vertical } : {}) };
      cB.border = { top: thinSide, bottom: thinSide, left: thinSide };
      cC.border = { top: thinSide, bottom: thinSide, right: thinSide };

      cD.value = { formula: item.formula, result: item.result };
      cD.font = { name: 'Calibri', size: 11, bold: true };
      cD.numFmt = accountingDecFmt;
      cD.alignment = { horizontal: 'center' };
      cD.border = cellBorder;
    });

    // =========================================================================
    // SHEET 3: ESI (Portrait, A4, Fit to 1x1)
    // =========================================================================
    const wsEsi = wb.addWorksheet(PAYSHEET_WORKBOOK_CONFIG.sheetNames[2], {
      pageSetup: {
        orientation: 'portrait',
        paperSize: PAYSHEET_WORKBOOK_CONFIG.paperSize,
        fitToPage: true,
        fitToWidth: 1,
        fitToHeight: 1,
        scale: 100,
        margins: PAYSHEET_WORKBOOK_CONFIG.margins,
      },
      views: [{ state: 'normal', showGridLines: true }],
    });

    [5.42578125, 27.28515625, 12.42578125].forEach((w, idx) => {
      wsEsi.getColumn(idx + 1).width = w;
    });

    wsEsi.mergeCells('A1:F1');
    wsEsi.getCell('A1').value = companyTitleStmt;
    wsEsi.getCell('A1').font = { name: 'Calibri', size: 11, bold: true };
    wsEsi.getCell('A1').alignment = { horizontal: 'center' };

    wsEsi.mergeCells('A2:F2');
    wsEsi.getCell('A2').value = `ESI STATEMENT FOR THE MONTH OF ${monthNameUpper} ${run.year}`;
    wsEsi.getCell('A2').font = { name: 'Calibri', size: 11, bold: true };
    wsEsi.getCell('A2').alignment = { horizontal: 'center' };
    for (let c = 1; c <= 6; c += 1) {
      wsEsi.getCell(2, c).border = { bottom: thinSide };
    }

    ['A3:A5', 'B3:B5', 'C3:C5', 'D3:D5', 'E3:E5', 'F3:F4'].forEach((m) => wsEsi.mergeCells(m));

    const setEsiHeader = (addr, val, opts = {}) => {
      const cell = wsEsi.getCell(addr);
      cell.value = val;
      cell.font = { name: 'Calibri', size: 11, bold: true };
      cell.alignment = {
        horizontal: 'center',
        ...(opts.vertical ? { vertical: opts.vertical } : {}),
        ...(opts.wrapText ? { wrapText: true } : {}),
      };
    };

    setEsiHeader('A3', 'S.NO', { vertical: 'middle' });
    setEsiHeader('B3', 'NAME', { vertical: 'middle' });
    setEsiHeader('C3', 'ESI No.', { vertical: 'middle', wrapText: true });
    setEsiHeader('D3', 'PAID MAN DAYS', { wrapText: true });
    setEsiHeader('E3', 'Gross Wages', { vertical: 'middle', wrapText: true });
    setEsiHeader('F3', 'ESI Employee Contribution', { wrapText: true });
    applyBoxBorder(wsEsi, 3, 5, 1, 6, headerBorder);

    wsEsi.getCell('F5').value = toDecimalNumber(esiEeRate);
    wsEsi.getCell('F5').numFmt = '0.00%';
    wsEsi.getCell('F5').font = { name: 'Calibri', size: 11, bold: true };
    wsEsi.getCell('F5').alignment = { horizontal: 'center' };
    wsEsi.getCell('F5').border = cellBorder;

    const esiLines = lines.filter((line) => {
      const trail = line.formulaTrailJson;
      return Boolean(
        trail?.esi?.covered ?? (new Decimal(line.esiWage).gt(0) || new Decimal(line.eeEsi).gt(0)),
      );
    });

    const esiStartRow = 6;
    let esiTotalDays = 0;
    let esiTotalWages = 0;
    let esiTotalEe = 0;
    let esiPerEmpErSum = 0;

    esiLines.forEach((line, idx) => {
      const r = esiStartRow + idx;
      const pr = paysheetRowByEmployeeId.get(line.employeeId);
      const emp = employeesById.get(line.employeeId) ?? {};

      const daysNum = toDecimalNumber(line.payableDays);
      const wagesNum = toInt(line.esiWage);
      const eeNum = toInt(line.eeEsi);
      const erNum = toInt(line.erEsi);
      const ipVal = emp.esiIpNumber ? formatExcelIdCell(emp.esiIpNumber) : '';

      esiTotalDays += daysNum;
      esiTotalWages += wagesNum;
      esiTotalEe += eeNum;
      esiPerEmpErSum += erNum;

      const row = wsEsi.getRow(r);
      row.height = 24.95;

      const cA = row.getCell(1);
      cA.value = idx + 1;
      cA.font = { name: 'Arial', size: 11 };
      cA.alignment = { horizontal: 'center', vertical: 'middle' };
      cA.border = cellBorder;

      const cB = row.getCell(2);
      cB.value = { formula: `Paysheet!D${pr}`, result: line.employeeName };
      cB.font = { name: 'Arial', size: 10 };
      cB.alignment = { vertical: 'middle' };
      cB.border = cellBorder;

      const cC = row.getCell(3);
      cC.value = { formula: `Paysheet!C${pr}`, result: ipVal };
      cC.font = { name: 'Arial', size: 10 };
      cC.alignment = { horizontal: 'center', vertical: 'middle' };
      cC.border = cellBorder;

      const cD = row.getCell(4);
      cD.value = { formula: `Paysheet!E${pr}`, result: daysNum };
      cD.font = { name: 'Arial', size: 10 };
      cD.alignment = { horizontal: 'center', vertical: 'middle' };
      cD.border = cellBorder;

      const cE = row.getCell(5);
      cE.value = { formula: `Paysheet!K${pr}`, result: wagesNum };
      cE.font = { name: 'Arial', size: 11 };
      cE.alignment = { horizontal: 'center', vertical: 'middle' };
      cE.border = cellBorder;

      const cF = row.getCell(6);
      cF.value = { formula: `ROUNDUP((E${r}*${esiEePct}%),0)`, result: eeNum };
      cF.font = { name: 'Arial', size: 11 };
      cF.alignment = { horizontal: 'center', vertical: 'middle' };
      cF.border = cellBorder;
    });

    const lastEsiRow = esiStartRow + esiLines.length - 1;
    const esiTotalRowNum = esiLines.length > 0 ? lastEsiRow + 1 : esiStartRow;
    const esiTotalRow = wsEsi.getRow(esiTotalRowNum);
    esiTotalRow.height = 22.5;
    wsEsi.mergeCells(`A${esiTotalRowNum}:C${esiTotalRowNum}`);

    const setEsiTotalCell = (col, val) => {
      const cell = esiTotalRow.getCell(col);
      cell.value = val;
      cell.font = { name: 'Calibri', size: 11, bold: true };
      cell.alignment = { horizontal: 'center', vertical: 'middle' };
      cell.border = cellBorder;
    };

    const esiSumRange = (col) =>
      esiLines.length > 0 ? `SUM(${col}${esiStartRow}:${col}${lastEsiRow})` : '0';

    setEsiTotalCell(1, 'TOTAL');
    esiTotalRow.getCell(2).border = cellBorder;
    esiTotalRow.getCell(3).border = cellBorder;
    setEsiTotalCell(4, { formula: esiSumRange('D'), result: esiTotalDays });
    setEsiTotalCell(5, { formula: esiSumRange('E'), result: esiTotalWages });
    setEsiTotalCell(6, { formula: esiSumRange('F'), result: esiTotalEe });

    // Employer Contribution row
    const esiErRowNum = esiTotalRowNum + 1;
    const esiErRow = wsEsi.getRow(esiErRowNum);
    esiErRow.height = 24.95;
    wsEsi.mergeCells(`C${esiErRowNum}:E${esiErRowNum}`);
    for (let c = 3; c <= 5; c += 1) {
      esiErRow.getCell(c).font = { name: 'Calibri', size: 11, bold: false };
      esiErRow.getCell(c).alignment = { horizontal: 'left', vertical: 'middle' };
      esiErRow.getCell(c).border = cellBorder;
    }
    esiErRow.getCell(3).value = `Employer Contribution ${esiErPct}%`;

    const erEsiResult =
      esiErRoundingLevel === 'PER_EMPLOYEE'
        ? esiPerEmpErSum
        : toInt(new Decimal(esiTotalWages).mul(esiErRate).toDecimalPlaces(0, Decimal.ROUND_CEIL));
    const esiErFormula =
      esiLines.length === 0
        ? '0'
        : esiErRoundingLevel === 'PER_EMPLOYEE'
          ? String(esiPerEmpErSum)
          : `ROUNDUP((E${esiTotalRowNum}*${esiErPct}%),0)`;

    esiErRow.getCell(6).value = { formula: esiErFormula, result: erEsiResult };
    esiErRow.getCell(6).font = { name: 'Calibri', size: 11, bold: true };
    esiErRow.getCell(6).alignment = { horizontal: 'center', vertical: 'middle' };
    esiErRow.getCell(6).border = cellBorder;

    // Total Contribution row
    const esiGrandRowNum = esiTotalRowNum + 2;
    const esiGrandRow = wsEsi.getRow(esiGrandRowNum);
    esiGrandRow.height = 24.95;
    wsEsi.mergeCells(`C${esiGrandRowNum}:E${esiGrandRowNum}`);
    for (let c = 3; c <= 5; c += 1) {
      esiGrandRow.getCell(c).font = { name: 'Calibri', size: 14, bold: true };
      esiGrandRow.getCell(c).alignment = { horizontal: 'left', vertical: 'middle' };
      esiGrandRow.getCell(c).border = cellBorder;
    }
    esiGrandRow.getCell(3).value = 'Total Contribution ';

    esiGrandRow.getCell(6).value = {
      formula: `F${esiTotalRowNum}+F${esiErRowNum}`,
      result: esiTotalEe + erEsiResult,
    };
    esiGrandRow.getCell(6).font = { name: 'Calibri', size: 14, bold: true };
    esiGrandRow.getCell(6).alignment = { horizontal: 'center', vertical: 'middle' };
    esiGrandRow.getCell(6).border = cellBorder;

    return {
      wb,
      ranges: {
        paysheet: {
          sheet: wsPay,
          start: firstDataRow,
          count: lines.length,
          total: totalRowNum,
          width: 15,
        },
        epf: {
          sheet: wsPf,
          start: pfStartRow,
          count: pfLines.length,
          total: pfTotalRowNum,
          width: 9,
        },
        esi: {
          sheet: wsEsi,
          start: esiStartRow,
          count: esiLines.length,
          total: esiTotalRowNum,
          width: 6,
        },
      },
      headcountStart: hcStartRow,
      accountStart: ac1Row,
      pfWagesRowNum,
      pfTotalEpfWage,
      pfTotalEpsWage,
      esiErRowNum,
    };
  }

  preview(context) {
    const {
      wb,
      ranges,
      headcountStart,
      accountStart,
      pfWagesRowNum,
      pfTotalEpfWage,
      pfTotalEpsWage,
      esiErRowNum,
    } = this.buildWorkbook(context);

    const fmtNum = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 });

    // Read the same populated cells as the XLSX writer, including cached zero formula results.
    const value = (cell) => {
      if (cell.isMerged && cell.master !== cell) return null;
      return cell.formula ? cell.result : cell.value;
    };

    const explainFormula = (formula, sheet, result) => {
      let expr = formula
        .replace(/([A-Za-z]+)!([A-Z]+)(\d+)/g, (_, sheetName, col, rowNum) => {
          const target = wb.getWorksheet(sheetName);
          if (!target) return `${sheetName}!${col}${rowNum}`;
          const v = value(target.getCell(`${col}${rowNum}`));
          return typeof v === 'number' ? fmtNum.format(v) : String(v ?? '');
        })
        .replace(/SUM\(([A-Z]+)(\d+):([A-Z]+)(\d+)\)/g, (_, c1, r1, c2, r2) => {
          const count = Math.abs(Number(r2) - Number(r1)) + 1;
          return `SUM(${count} ${c1 === c2 ? 'rows' : 'cells'})`;
        })
        .replace(/\b([A-Z]{1,2})(\d+)\b/g, (match, col, rowNum) => {
          const v = value(sheet.getCell(`${col}${rowNum}`));
          return typeof v === 'number' ? fmtNum.format(v) : match;
        })
        .replace(/,0\)/g, ')')
        .replace(/\*/g, ' × ')
        .replace(/\//g, ' ÷ ')
        .replace(/<=/g, ' ≤ ')
        .replace(/-/g, ' − ')
        .replace(/\+/g, ' + ');
      const resText = typeof result === 'number' ? fmtNum.format(result) : String(result ?? '');
      return `${expr} = ${resText}`;
    };

    const cellMeta = (cell, sheet) => {
      if (cell.isMerged && cell.master !== cell) return null;
      if (!cell.formula) return null;
      return {
        excel: `=${cell.formula}`,
        explain: explainFormula(cell.formula, sheet, cell.result),
      };
    };

    const readRow = (sheet, r, width) =>
      Array.from({ length: width }, (_, i) => value(sheet.getCell(r, i + 1)));
    const readFormulaRow = (sheet, r, width) =>
      Array.from({ length: width }, (_, i) => cellMeta(sheet.getCell(r, i + 1), sheet));

    const sheets = {};
    for (const [key, { sheet, start, count, total, width }] of Object.entries(ranges)) {
      sheets[key] = {
        rows: Array.from({ length: count }, (_, i) => readRow(sheet, start + i, width)),
        total: readRow(sheet, total, width),
        formulas: Array.from({ length: count }, (_, i) => readFormulaRow(sheet, start + i, width)),
        totalFormulas: readFormulaRow(sheet, total, width),
      };
    }

    const summary = (sheet, start, count, labelCol, valueCol) =>
      Array.from({ length: count }, (_, i) => [
        sheet.getCell(start + i, labelCol).text.trim(),
        value(sheet.getCell(start + i, valueCol)),
      ]);
    sheets.paysheet.summary = summary(ranges.paysheet.sheet, headcountStart, 4, 1, 3);
    sheets.epf.summary = [
      ['EPF Wages', pfTotalEpfWage],
      ['EPS Wages', pfTotalEpsWage],
      ...summary(ranges.epf.sheet, pfWagesRowNum, 1, 5, 6),
      ...summary(ranges.epf.sheet, accountStart, 5, 2, 4),
    ];
    sheets.esi.summary = summary(ranges.esi.sheet, esiErRowNum, 2, 3, 6);
    sheets.epf.rates = ['F5', 'G5', 'H5'].map((addr) => ranges.epf.sheet.getCell(addr).value);
    sheets.esi.rates = [ranges.esi.sheet.getCell('F5').value];
    return sheets;
  }

  async generate(context) {
    const { company, run } = context;
    const { wb } = this.buildWorkbook(context);
    const buffer = await wb.xlsx.writeBuffer();
    const safeName = company.name.replace(/[^A-Za-z0-9]+/g, '_');
    const periodTag = `${run.year}-${String(run.month).padStart(2, '0')}`;

    return {
      buffer: Buffer.from(buffer),
      fileName: `${safeName}_Paysheet_${periodTag}.xlsx`,
      mimeType: this.mimeType,
    };
  }
}
