export const payrollMonths = Array.from({ length: 12 }, (_, index) =>
  new Intl.DateTimeFormat('en-IN', { month: 'long', timeZone: 'UTC' }).format(
    new Date(Date.UTC(2024, index, 1)),
  ),
);

export function formatPayrollPeriod(month, year) {
  return `${payrollMonths[month - 1]} ${year}`;
}

export const payDayOptions = {
  CALENDAR_DAYS: 'Actual days in the month (28–31)',
  FIXED_26: 'Fixed 26 days',
  FIXED_30: 'Fixed 30 days',
  FIXED_31: 'Fixed 31 days',
};

export const payrollSteps = {
  DRAFT: { status: 'Draft', tone: 'neutral', action: 'Calculate payroll', to: '/payroll' },
  CALCULATED: {
    status: 'Needs verification',
    tone: 'amber',
    action: 'Review verification',
    to: '/verification',
  },
  VERIFIED: { status: 'Ready to approve', tone: 'blue', action: 'Approve payroll', to: '/payroll' },
  APPROVED: { status: 'Approved', tone: 'blue', action: 'Lock payroll', to: '/payroll' },
  LOCKED: { status: 'Locked', tone: 'green', action: 'Open reports', to: '/reports' },
};

export function getPayrollStep(status, canProcess) {
  const step = payrollSteps[status] ?? {
    status: 'Not started',
    tone: 'neutral',
    action: 'Prepare attendance',
    to: '/attendance',
  };
  if (!canProcess && step.to === '/payroll') return { ...step, action: 'View payroll run' };
  return step;
}
