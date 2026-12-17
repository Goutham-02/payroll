import { useQuery } from '@tanstack/react-query';
import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { ActionLink, Button, Card, StatusPill } from '../components/ui/Primitives';
import { useAuth } from '../hooks/useAuth';
import { usePeriodReports } from '../hooks/usePeriodReports';
import { useWorkspace } from '../hooks/useWorkspace';
import { apiRequest } from '../lib/apiClient';
import { formatPayrollPeriod, getPayrollStep } from '../lib/payrollWorkflow';

export function DashboardPage() {
  const { selectedMonth, selectedYear, selectedCompanyId, companies, setSelectedCompanyId } =
    useWorkspace();
  const { user } = useAuth();
  const canProcess = ['ADMIN', 'CONSULTANT'].includes(user.role);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['payroll-pending', selectedMonth, selectedYear],
    queryFn: () =>
      apiRequest(`/companies/payroll-pending?month=${selectedMonth}&year=${selectedYear}`),
  });

  const period = usePeriodReports();
  const company = companies.find((item) => item.id === selectedCompanyId);
  const next = getPayrollStep(period.data?.run?.status, canProcess);
  const firms = data?.firms ?? [];
  const monthLabel = formatPayrollPeriod(selectedMonth, selectedYear);

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Overview</h1>
      {company && (
        <Card className="flex flex-wrap items-center justify-between gap-4 p-5 sm:p-6">
          <div className="min-w-0">
            <h2 className="break-words text-lg font-semibold">{company.name}</h2>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-google-textMuted">
              <span>{monthLabel}</span>
              {period.isPending && <span role="status">Loading payroll status…</span>}
              {period.isSuccess && <StatusPill tone={next.tone}>{next.status}</StatusPill>}
            </div>
          </div>
          {period.isSuccess && (
            <ActionLink to={next.to}>
              {next.action} <ArrowRight size={16} aria-hidden="true" />
            </ActionLink>
          )}
          {period.isError && (
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <p role="alert" className="text-google-red">
                Couldn’t load this firm’s payroll status.
              </p>
              <Button variant="secondary" onClick={() => period.refetch()}>
                Retry
              </Button>
            </div>
          )}
        </Card>
      )}

      <Card className="overflow-hidden">
        <h2
          id="firm-payroll-heading"
          className="border-b border-google-border px-4 py-4 text-base font-medium sm:px-6"
        >
          Firm payroll status · {monthLabel}
        </h2>
        {isLoading ? (
          <p role="status" className="p-6 text-sm text-google-textMuted">
            Loading firms…
          </p>
        ) : error ? (
          <div className="flex flex-wrap items-center gap-3 p-6 text-sm">
            <p role="alert" className="text-google-red">
              Couldn’t load firm payroll statuses.
            </p>
            <Button variant="secondary" onClick={() => refetch()}>
              Retry
            </Button>
          </div>
        ) : firms.length === 0 ? (
          <p className="p-6 text-sm text-google-textMuted">
            No firms are available for your account.
          </p>
        ) : (
          <div
            className="table-wrapper"
            role="region"
            aria-labelledby="firm-payroll-heading"
            tabIndex={0}
          >
            <table className="text-left text-sm">
              <thead className="text-xs text-google-textMuted">
                <tr>
                  <th scope="col" className="px-3 py-3 sm:px-6">
                    Firm
                  </th>
                  <th scope="col" className="px-3 py-3 sm:px-6">
                    Payroll status
                  </th>
                  <th scope="col" className="px-3 py-3 sm:px-6">
                    Next action
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-google-border">
                {firms.map((firm) => {
                  const step =
                    firm.runStatus === undefined && firm.hasRun
                      ? {
                          status: 'Calculated or later',
                          tone: 'neutral',
                          action: 'View payroll run',
                          to: '/payroll',
                        }
                      : getPayrollStep(firm.runStatus, canProcess);
                  return (
                    <tr key={firm.id}>
                      <th scope="row" className="break-words px-3 py-3 font-medium sm:px-6">
                        {firm.name}
                      </th>
                      <td className="px-3 py-3 sm:px-6">
                        <StatusPill tone={step.tone}>{step.status}</StatusPill>
                      </td>
                      <td className="px-3 py-2 sm:px-6">
                        <Link
                          to={step.to}
                          onClick={() => setSelectedCompanyId(firm.id)}
                          aria-label={`${step.action} for ${firm.name}`}
                          className="flow-link"
                        >
                          {step.action}
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
