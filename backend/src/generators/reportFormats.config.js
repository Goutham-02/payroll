import { ESIC_ZERO_WAGE_REASON_CODES } from '@payroll/shared';

// VERIFY-WITH-SAMPLE: Validate ECR 2.0 delimiter, 11-field order, and allowed member name regex against accepted EPFO portal uploads.
export const ECR_CONFIG = {
  delimiter: '#~#',
  fields: [
    'uan',
    'memberName',
    'grossWages',
    'epfWages',
    'epsWages',
    'edliWages',
    'eeEpf',
    'erEps',
    'erEpfDiff',
    'ncpDays',
    'refundOfAdvances',
  ],
  allowedNameRegex: /^[A-Za-z .'-]+$/,
  maxNameLength: 85,
  lineEnding: '\n',
};

// VERIFY-WITH-SAMPLE: Validate ESIC Monthly Contribution .xls (BIFF8) sheet name, exact header names, column order, and date/reason code rules against accepted ESIC portal uploads.
export const ESIC_XLS_CONFIG = {
  sheetName: 'ESIC_Monthly_Contribution',
  columns: [
    'IP Number',
    'IP Name',
    'No. of Days for which wages paid/payable during the month',
    'Total Monthly Wages',
    'Reason Code for Zero Working Days',
    'Last Working Day',
  ],
  lastWorkingDayFormat: 'dd/mm/yyyy',
  zeroWageReasonCodes: ESIC_ZERO_WAGE_REASON_CODES,
};

export const PAYSHEET_WORKBOOK_CONFIG = {
  sheetNames: ['Paysheet', 'PF', 'ESI'],
  formTitle: 'FORM - T   ( COMBINED MUSTER ROLL CUM REGISTER OF WAGES)',
  ruleSubtitle: '[ See Rule 24(9-B) of the Karnataka Shops & Commercial Establishment Rules, 1963]',
  margins: { left: 0.7, right: 0.7, top: 0.75, bottom: 0.75, header: 0.3, footer: 0.3 },
  paperSize: 9, // A4
  defaultRecentLeftMonths: 3,
};

export const EPF_CALC_CONFIG = {
  sheetName: 'EPF Calculation',
  columns: [
    'UAN',
    'Member Name',
    'Gross Wages',
    'EPF Wages',
    'EPS Wages',
    'EDLI Wages',
    'EE Share (12%)',
    'EPS Share (8.33%)',
    'ER Diff',
    'NCP Days',
  ],
};

export const ESI_CALC_CONFIG = {
  sheetName: 'ESI Calculation',
  columns: [
    'IP Number',
    'Employee Name',
    'Payable Days',
    'ESI Wages',
    'EE Contribution',
    'ER Contribution',
  ],
};
