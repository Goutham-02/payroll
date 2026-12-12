import Decimal from 'decimal.js';
import * as XLSX from 'xlsx';
import { ESIC_XLS_CONFIG } from './reportFormats.config.js';

function formatDdMmYyyy(isoDate) {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return '';
  const [y, m, d] = isoDate.split('-');
  return `${d}/${m}/${y}`;
}

/**
 * Generates ESIC monthly contribution upload file (.xls legacy Excel 97-2003 / BIFF8).
 */
export class EsicContributionXlsGenerator {
  reportType = 'ESIC_XLS';
  mimeType = 'application/vnd.ms-excel';

  async generate({ company, run, lines, employeesById }) {
    const periodTag = `${run.year}-${String(run.month).padStart(2, '0')}`;
    const monthStartIso = `${periodTag}-01`;
    const daysInMonth = run.daysInMonth;
    const monthEndIso = `${periodTag}-${String(daysInMonth).padStart(2, '0')}`;

    const rows = [ESIC_XLS_CONFIG.columns];

    for (const l of lines) {
      const emp = employeesById.get(l.employeeId);
      const isEsiMember =
        l.formulaTrailJson?.esi?.covered === true ||
        new Decimal(l.esiWage).gt(0) ||
        new Decimal(l.eeEsi).gt(0);
      if (!isEsiMember) continue;

      const payableDays = new Decimal(l.payableDays).toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
      const totalWages = new Decimal(l.esiWage).toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
      const isZeroWages = totalWages.lte(0) || payableDays.lte(0);

      const reasonCode = isZeroWages ? String(l.esiZeroWageReasonCode ?? '0').trim() : '';
      const hasExitInMonth = emp?.doe && emp.doe >= monthStartIso && emp.doe <= monthEndIso;
      const lastWorkingDay =
        hasExitInMonth || reasonCode === '2' || reasonCode === '3'
          ? formatDdMmYyyy(emp?.doe)
          : '';

      rows.push([
        String(emp?.esiIpNumber ?? ''),
        String(l.employeeName ?? ''),
        Number(payableDays.toFixed(0)),
        Number(totalWages.toFixed(0)),
        reasonCode,
        lastWorkingDay,
      ]);
    }

    const ws = XLSX.utils.aoa_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, ESIC_XLS_CONFIG.sheetName);

    const out = XLSX.write(wb, { type: 'buffer', bookType: 'biff8' });
    const safeName = company.name.replace(/[^A-Za-z0-9]+/g, '_');

    return {
      buffer: Buffer.from(out),
      fileName: `${safeName}_ESIC_${periodTag}.xls`,
      mimeType: this.mimeType,
    };
  }
}
