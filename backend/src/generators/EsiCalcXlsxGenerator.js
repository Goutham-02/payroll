import Decimal from 'decimal.js';
import ExcelJS from 'exceljs';
import { ESI_CALC_CONFIG } from './reportFormats.config.js';

export class EsiCalcXlsxGenerator {
  reportType = 'ESI_CALC_XLSX';
  mimeType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

  async generate({ company, run, lines, employeesById }) {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet(ESI_CALC_CONFIG.sheetName, {
      pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
    });

    const periodTag = `${run.year}-${String(run.month).padStart(2, '0')}`;
    ws.addRow([`${company.name} — ESI Calculation Report (${periodTag})`]);
    ws.getRow(1).font = { bold: true, size: 13 };
    ws.addRow([]);

    const headerRow = ws.addRow(ESI_CALC_CONFIG.columns);
    headerRow.font = { bold: true };

    let sumWages = new Decimal(0);
    let sumEe = new Decimal(0);
    let sumEr = new Decimal(0);

    for (const l of lines) {
      const emp = employeesById.get(l.employeeId);
      const isEsiMember =
        l.formulaTrailJson?.esi?.covered === true ||
        new Decimal(l.esiWage).gt(0) ||
        new Decimal(l.eeEsi).gt(0);
      if (!isEsiMember) continue;

      sumWages = sumWages.plus(l.esiWage);
      sumEe = sumEe.plus(l.eeEsi);
      sumEr = sumEr.plus(l.erEsi);

      ws.addRow([
        emp?.esiIpNumber ?? '',
        l.employeeName,
        Number(l.payableDays),
        Number(l.esiWage),
        Number(l.eeEsi),
        Number(l.erEsi),
      ]);
    }

    const totalRow = ws.addRow([
      'TOTAL',
      '',
      '',
      Number(sumWages.toFixed(2)),
      Number(sumEe.toFixed(2)),
      Number(sumEr.toFixed(2)),
    ]);
    totalRow.font = { bold: true };

    ws.addRow([]);
    const challanRow = ws.addRow([
      'Total ESIC Challan Payable (EE + ER)',
      Number(sumEe.plus(sumEr).toFixed(2)),
    ]);
    challanRow.font = { bold: true };

    ws.columns.forEach((col) => {
      col.width = 20;
    });

    const buffer = Buffer.from(await wb.xlsx.writeBuffer());
    const safeName = company.name.replace(/[^A-Za-z0-9]+/g, '_');
    return {
      buffer,
      fileName: `${safeName}_ESI_Report_${periodTag}.xlsx`,
      mimeType: this.mimeType,
    };
  }
}
