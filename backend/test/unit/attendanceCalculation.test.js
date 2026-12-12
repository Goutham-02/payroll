import { describe, expect, it } from 'vitest';
import {
  computeAttendanceMetrics,
  getDaysInMonth,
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
