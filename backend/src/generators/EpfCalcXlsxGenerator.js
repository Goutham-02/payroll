import Decimal from 'decimal.js';
import ExcelJS from 'exceljs';
import { EPF_CALC_CONFIG } from './reportFormats.config.js';

export class EpfCalcXlsxGenerator {
  reportType = 'EPF_CALC_XLSX';
  mimeType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

  async generate({ company, run, lines, employeesById }) {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet(EPF_CALC_CONFIG.sheetName, {
      pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
    });

    const periodTag = `${run.year}-${String(run.month).padStart(2, '0')}`;
    ws.addRow([`${company.name} — EPF Calculation & Challan Report (${periodTag})`]);
    ws.getRow(1).font = { bold: true, size: 13 };
    ws.addRow([]);

    const headerRow = ws.addRow(EPF_CALC_CONFIG.columns);
    headerRow.font = { bold: true };

    let sumGross = new Decimal(0);
    let sumEpfWage = new Decimal(0);
    let sumEpsWage = new Decimal(0);
    let sumEdliWage = new Decimal(0);
    let sumEeEpf = new Decimal(0);
    let sumErEps = new Decimal(0);
    let sumErDiff = new Decimal(0);
    let sumEdli = new Decimal(0);
    let sumAdmin = new Decimal(0);
    let sumNcp = new Decimal(0);

    for (const l of lines) {
      const emp = employeesById.get(l.employeeId);
      const isPfMember =
        emp?.pfApplicable || new Decimal(l.epfWage).gt(0) || new Decimal(l.eeEpf).gt(0);
      if (!isPfMember) continue;

      sumGross = sumGross.plus(l.earnedGross);
      sumEpfWage = sumEpfWage.plus(l.epfWage);
      sumEpsWage = sumEpsWage.plus(l.epsWage);
      sumEdliWage = sumEdliWage.plus(l.edliWage);
      sumEeEpf = sumEeEpf.plus(l.eeEpf);
      sumErEps = sumErEps.plus(l.erEps);
      sumErDiff = sumErDiff.plus(l.erEpfDiff);
      sumEdli = sumEdli.plus(l.edli);
      sumAdmin = sumAdmin.plus(l.adminCharges);
      sumNcp = sumNcp.plus(l.ncpDays);

      ws.addRow([
        emp?.uan ?? '',
        l.employeeName,
        Number(l.earnedGross),
        Number(l.epfWage),
        Number(l.epsWage),
        Number(l.edliWage),
        Number(l.eeEpf),
        Number(l.erEps),
        Number(l.erEpfDiff),
        Number(l.ncpDays),
      ]);
    }

    const totalRow = ws.addRow([
      'TOTAL',
      '',
      Number(sumGross.toFixed(2)),
      Number(sumEpfWage.toFixed(2)),
      Number(sumEpsWage.toFixed(2)),
      Number(sumEdliWage.toFixed(2)),
      Number(sumEeEpf.toFixed(2)),
      Number(sumErEps.toFixed(2)),
      Number(sumErDiff.toFixed(2)),
      Number(sumNcp.toFixed(2)),
    ]);
    totalRow.font = { bold: true };

    // Apply statutory minimum admin charge floor if configured in snapshot
    const minAdminStr =
      run.statutorySnapshotJson?.config?.EPF_ADMIN_MIN_AMOUNT?.value ?? '0.00';
    const minAdmin = new Decimal(minAdminStr);
    const effectiveAdmin = sumEpfWage.gt(0) ? Decimal.max(sumAdmin, minAdmin) : new Decimal(0);
    const totalChallan = sumEeEpf.plus(sumErEps).plus(sumErDiff).plus(sumEdli).plus(effectiveAdmin);

    ws.addRow([]);
    const summaryTitle = ws.addRow(['Employer Challan Summary']);
    summaryTitle.font = { bold: true, size: 12 };
    ws.addRow(['A/c 1 — Employee EPF Share', Number(sumEeEpf.toFixed(2))]);
    ws.addRow(['A/c 1 — Employer EPF Diff Share', Number(sumErDiff.toFixed(2))]);
    ws.addRow(['A/c 10 — Employer EPS Share', Number(sumErEps.toFixed(2))]);
    ws.addRow(['A/c 21 — Employer EDLI Share', Number(sumEdli.toFixed(2))]);
    ws.addRow(['A/c 2 — EPF Admin Charges (with min floor)', Number(effectiveAdmin.toFixed(2))]);
    const challanRow = ws.addRow(['Total EPFO Challan Payable', Number(totalChallan.toFixed(2))]);
    challanRow.font = { bold: true };

    ws.columns.forEach((col) => {
      col.width = 18;
    });

    const buffer = Buffer.from(await wb.xlsx.writeBuffer());
    const safeName = company.name.replace(/[^A-Za-z0-9]+/g, '_');
    return {
      buffer,
      fileName: `${safeName}_EPF_Report_${periodTag}.xlsx`,
      mimeType: this.mimeType,
    };
  }
}
