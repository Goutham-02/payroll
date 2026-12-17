import { describe, expect, it } from 'vitest';
import {
  computeAttendanceMetrics,
  getDaysInMonth,
  resolveAttendanceDays,
  parseAttendanceSheet,
} from '../../src/services/AttendanceService.js';

describe('Attendance calculations and spreadsheet parsing', () => {
  it('computes calendar days accurately including leap years', () => {
    expect(getDaysInMonth(2, 2024)).toBe(29);
    expect(getDaysInMonth(2, 2026)).toBe(28);
    expect(getDaysInMonth(4, 2026)).toBe(30);
    expect(getDaysInMonth(12, 2026)).toBe(31);
  });

  it('auto-calculates payableDays, lopDays, and ncpDays accurately', () => {
    const res = computeAttendanceMetrics(
      { presentDays: 20, paidLeaveDays: 2, weeklyOffDays: 4, holidayDays: 1, otHours: 8.5 },
      30,
      'PAID',
    );
    expect(res.error).toBeUndefined();
    expect(res.payableDays).toBe('27.00');
    expect(res.lopDays).toBe('3.00');
    expect(res.ncpDays).toBe('3.00');
    expect(res.otHours).toBe('8.50');
  });

  it('rejects negative values and days exceeding daysInMonth', () => {
    expect(
      computeAttendanceMetrics({ presentDays: -1 }, 30, 'PAID').error,
    ).toMatch(/negative/i);

    expect(
      computeAttendanceMetrics({ presentDays: 28, weeklyOffDays: 5 }, 30, 'PAID').error,
    ).toMatch(/exceed/i);
  });

  it('handles UNPAID weekly-off policy', () => {
    const res = computeAttendanceMetrics(
      { presentDays: 22, weeklyOffDays: 4 },
      30,
      'UNPAID',
    );
    expect(res.payableDays).toBe('22.00');
    expect(res.lopDays).toBe('8.00');
  });

  it('uses the wage basis for automatic LOP and NCP while retaining calendar validation', () => {
    const partial = computeAttendanceMetrics({ presentDays: 25 }, 30, 'PAID', 26);
    expect(partial.lopDays).toBe('1.00');
    expect(partial.ncpDays).toBe('1.00');
    expect(computeAttendanceMetrics({ presentDays: 30 }, 30, 'PAID', 26).ncpDays).toBe('0.00');
    expect(computeAttendanceMetrics({ presentDays: 27 }, 28, 'PAID', 30).ncpDays).toBe('3.00');
    expect(computeAttendanceMetrics({ presentDays: 25, lopDays: 2 }, 30, 'PAID', 26).ncpDays).toBe('2.00');
  });

  it('sets NCP days to calendar days in month when absent for all days, and never negative', () => {
    expect(computeAttendanceMetrics({ presentDays: 0 }, 30, 'PAID', 26).ncpDays).toBe('30.00');
    expect(computeAttendanceMetrics({ presentDays: 0 }, 31, 'PAID', 26).ncpDays).toBe('31.00');
    expect(computeAttendanceMetrics({ presentDays: 31 }, 31, 'PAID', 26).ncpDays).toBe('0.00');
  });

  it('corrects legacy automatic manual entries and preserves imported LOP values', () => {
    const entry = { source: 'MANUAL', payableDays: '25.00', lopDays: '5.00', ncpDays: '5.00' };
    expect(resolveAttendanceDays(entry, 30, 26).ncpDays).toBe('1.00');
    expect(resolveAttendanceDays({ ...entry, source: 'IMPORT' }, 30, 26).ncpDays).toBe('5.00');
  });

  it('recomputes automatic imported days when the firm changes basis and keeps explicit values', () => {
    const imported = { source: 'IMPORT', ...computeAttendanceMetrics({ presentDays: 25 }, 31, 'PAID', 26) };
    expect(resolveAttendanceDays(imported, 31, 30).lopDays).toBe('5.00');
    expect(resolveAttendanceDays(imported, 31, 31).ncpDays).toBe('6.00');
    expect(resolveAttendanceDays({ ...imported, lopIsExplicit: true }, 31, 31).lopDays).toBe('1.00');
    expect(computeAttendanceMetrics({ presentDays: 28 }, 28, 'PAID', 31)).toMatchObject({
      lopDays: '0.00',
      ncpDays: '0.00',
    });
  });

  it('parses CSV attendance sheets with custom headerRowIndex', () => {
    const csv = [
      'Company Attendance Export,,',
      'EmpCode,Present,OT',
      'E001,26,4',
      'E002,24,0',
    ].join('\n');

    const parsed = parseAttendanceSheet(Buffer.from(csv, 'utf8'), 'att.csv', 2);
    expect(parsed.headers).toEqual(['EmpCode', 'Present', 'OT']);
    expect(parsed.rows).toHaveLength(2);
    expect(parsed.rows[0].data.EmpCode).toBe('E001');
  });
});
