import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { usePeriodReports } from '../hooks/usePeriodReports';
import { ArrowRight, Check, Minus } from 'lucide-react';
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
  const { selectedMonth, selectedYear, selectedCompanyId, companies, setSelectedCompanyId } =
    useWorkspace();

  const { data, isLoading, error } = useQuery({
    queryKey: ['payroll-pending', selectedMonth, selectedYear],
    queryFn: () =>
      apiRequest(`/companies/payroll-pending?month=${selectedMonth}&year=${selectedYear}`),
  });

  const period = usePeriodReports();
  const run = period.data?.run;
  const company = companies.find((item) => item.id === selectedCompanyId);
  const next = !run
    ? '/attendance'
    : run.status === 'LOCKED'
      ? '/reports'
      : run.status === 'CALCULATED'
        ? '/verification'
        : '/payroll';
  const nextLabel = {
    '/attendance': 'Prepare attendance',
    '/reports': 'Review reports',
    '/verification': 'Review verification checks',
    '/payroll': run?.status === 'DRAFT' ? 'Calculate payroll' : 'Review payroll run',
  }[next];
  const firms = data?.firms ?? [];
  const runCount = firms.filter((firm) => firm.hasRun).length;
  const monthLabel = `${MONTH_NAMES[selectedMonth - 1] ?? ''} ${selectedYear}`;

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Overview</h1>
      <Card className="flex flex-wrap items-center justify-between gap-4 p-6">
        <div>
          <h2 className="text-lg font-semibold">{company?.name || 'Select a client firm'}</h2>
          <p className="mt-1 text-sm text-google-textMuted">
            {monthLabel}
            {company && period.isSuccess && ` · ${nextLabel}`}
          </p>
        </div>
        {company && period.isSuccess && (
          <Link
            to={next}
            className="inline-flex items-center gap-2 rounded-full bg-google-blue px-4 py-2 text-sm font-medium text-google-onBlue"
          >
            Continue payroll <ArrowRight size={16} />
          </Link>
        )}
        {period.isError && (
          <p role="alert" className="text-sm text-google-red">
            {period.error.message}
          </p>
        )}
      </Card>
      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-google-border px-4 py-4 sm:px-6">
          <h2 className="text-base font-medium text-google-text">
            Firm payroll status · {monthLabel}
          </h2>
          {data && !error && (
            <span className="text-sm text-google-textMuted">
              {runCount} of {firms.length} firms run
            </span>
          )}
        </div>

        <div
          className="table-wrapper"
          tabIndex={0}
          role="region"
          aria-labelledby="firm-payroll-caption"
        >
          <table className="text-left text-sm">
            <caption id="firm-payroll-caption" className="visually-hidden">
              Payroll status for all accessible firms for {monthLabel}
            </caption>
            <thead className="border-b border-google-border text-xs font-medium uppercase tracking-wider text-google-textMuted">
              <tr>
                <th scope="col" className="px-6 py-3">
                  Firm
                </th>
                <th scope="col" className="px-6 py-3">
                  Payroll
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
                  <td colSpan={4} className="px-6 py-8 text-center text-google-textMuted">
                    Loading firms…
                  </td>
                </tr>
              ) : error ? (
                <tr>
                  <td colSpan={4} className="px-6 py-8 text-center text-google-red" role="alert">
                    Couldn’t load payroll status for {monthLabel}. {error.message}
                  </td>
                </tr>
              ) : firms.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-6 py-8 text-center text-google-textMuted">
                    No firms are available for your account.
                  </td>
                </tr>
              ) : (
                firms.map((c) => (
                  <tr key={c.id} className="hover:bg-google-canvas">
                    <td className="px-6 py-3.5 font-medium text-google-text">
                      <Link
                        to={c.hasRun ? '/reports' : '/attendance'}
                        className="text-google-blueText hover:underline"
                        onClick={() => setSelectedCompanyId(c.id)}
                      >
                        {c.name}
                      </Link>
                    </td>
                    <td className="px-6 py-3.5">
                      {c.hasRun ? (
                        <span className="inline-flex items-center gap-1.5 whitespace-nowrap font-medium text-google-green">
                          <Check size={17} strokeWidth={2.5} aria-hidden="true" /> Payroll run
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-google-textMuted">
                          <Minus size={16} aria-hidden="true" /> Not run
                        </span>
                      )}
                    </td>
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
