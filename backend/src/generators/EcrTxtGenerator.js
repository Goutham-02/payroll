import Decimal from 'decimal.js';
import { ECR_CONFIG } from './reportFormats.config.js';

function toIntString(val) {
  return new Decimal(val ?? 0).toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toFixed(0);
}

/**
 * Generates EPFO ECR 2.0 text file (#~# delimited, integer values only,
 * no header line, no trailing blank line).
 */
export class EcrTxtGenerator {
  reportType = 'EPFO_ECR_TXT';
  mimeType = 'text/plain; charset=utf-8';

  async generate({ company, run, lines, employeesById }) {
    const periodTag = `${run.year}-${String(run.month).padStart(2, '0')}`;
    const outputLines = [];

    for (const l of lines) {
      const emp = employeesById.get(l.employeeId);
      const isPfMember =
        emp?.pfApplicable || new Decimal(l.epfWage).gt(0) || new Decimal(l.eeEpf).gt(0);
      if (!isPfMember) continue;

      const uan = (emp?.uan ?? '').trim();
      const memberName = (l.employeeName ?? '')
        .trim()
        .slice(0, ECR_CONFIG.maxNameLength);

      const fieldMap = {
        uan,
        memberName,
        grossWages: toIntString(l.earnedGross),
        epfWages: toIntString(l.epfWage),
        epsWages: toIntString(l.epsWage),
        edliWages: toIntString(l.edliWage),
        eeEpf: toIntString(l.eeEpf),
        erEps: toIntString(l.erEps),
        erEpfDiff: toIntString(l.erEpfDiff),
        ncpDays: toIntString(l.ncpDays),
        refundOfAdvances: toIntString(l.refundOfAdvances ?? '0'),
      };

      const record = ECR_CONFIG.fields.map((f) => fieldMap[f]).join(ECR_CONFIG.delimiter);
      outputLines.push(record);
    }

    // No header line and no trailing blank line
    const content = outputLines.join(ECR_CONFIG.lineEnding);
    const safeName = company.name.replace(/[^A-Za-z0-9]+/g, '_');

    return {
      buffer: Buffer.from(content, 'utf8'),
      fileName: `${safeName}_ECR_${periodTag}.txt`,
      mimeType: this.mimeType,
    };
  }
}
