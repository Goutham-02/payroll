import { useQuery } from '@tanstack/react-query';
import { Building2, Clock } from 'lucide-react';
import { Card } from '../components/ui/Primitives';
import { useWorkspace } from '../hooks/useWorkspace';
import { apiRequest } from '../lib/apiClient';

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export function DashboardPage() {
  const { selectedMonth, selectedYear } = useWorkspace();

  const { data, isLoading } = useQuery({
    queryKey: ['payroll-pending', selectedMonth, selectedYear],
    queryFn: () =>
      apiRequest(`/companies/payroll-pending?month=${selectedMonth}&year=${selectedYear}`),
  });

  const totalCompanies = data?.totalCompanies ?? 0;
  const pendingCompanies = data?.pendingCompanies ?? [];
  const monthLabel = `${MONTH_NAMES[selectedMonth - 1] ?? ''} ${selectedYear}`;

  return (
    <div className="space-y-6">
      <Card className="max-w-xs p-6">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium uppercase tracking-wider text-google-textMuted">
            Total Companies
          </span>
          <Building2 className="h-5 w-5 text-google-blue" aria-hidden="true" />
        </div>
        <div className="mt-3 text-4xl font-semibold text-google-text">
          {isLoading ? '—' : totalCompanies}
        </div>
      </Card>

      <Card className="overflow-hidden">
        <div className="flex items-center justify-between border-b border-google-border px-6 py-4">
          <div className="flex items-center gap-2.5">
            <Clock className="h-5 w-5 text-google-amber" aria-hidden="true" />
            <h1 className="text-base font-medium text-google-text">
              Payroll Not Yet Generated — {monthLabel}
            </h1>
          </div>
          <span className="text-sm font-medium text-google-textMuted">
            {isLoading ? '' : `${pendingCompanies.length} pending`}
          </span>
        </div>

        <div
          className="table-wrapper"
          tabIndex={0}
          role="region"
          aria-labelledby="pending-payroll-caption"
        >
          <table className="text-left text-sm">
            <caption id="pending-payroll-caption" className="visually-hidden">
              Companies whose payroll has not been generated for {monthLabel}
            </caption>
            <thead className="border-b border-google-border text-xs font-medium uppercase tracking-wider text-google-textMuted">
              <tr>
                <th scope="col" className="px-6 py-3">
                  Company Name
                </th>
                <th scope="col" className="px-6 py-3">
                  State
                </th>
                <th scope="col" className="px-6 py-3">
                  PAN
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-google-border bg-google-surface">
              {isLoading ? (
                <tr>
                  <td colSpan={3} className="px-6 py-8 text-center text-google-textMuted">
                    Loading...
                  </td>
                </tr>
              ) : pendingCompanies.length === 0 ? (
                <tr>
                  <td colSpan={3} className="px-6 py-8 text-center text-google-textMuted">
                    Payroll has been generated for all companies in {monthLabel}.
                  </td>
                </tr>
              ) : (
                pendingCompanies.map((c) => (
                  <tr key={c.id} className="hover:bg-google-canvas">
                    <td className="px-6 py-3.5 font-medium text-google-text">{c.name}</td>
                    <td className="px-6 py-3.5 text-google-textMuted">{c.state}</td>
                    <td className="px-6 py-3.5 font-mono text-xs text-google-textMuted">{c.pan}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
