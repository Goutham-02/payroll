import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, CheckCircle2, RefreshCw, ShieldAlert } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { useState } from 'react';
import { ActionLink, Button, Card, StatusPill } from '../components/ui/Primitives';
import { useWorkspace } from '../hooks/useWorkspace';
import { ApiClientError, apiRequest } from '../lib/apiClient';
import { masterRollPath } from '../lib/navigation';
import { formatPayrollPeriod, getPayrollStep, payrollSteps } from '../lib/payrollWorkflow';

const findingLinks = {
  ZERO_ATTENDANCE: { to: '/attendance', label: 'Review attendance' },
  NEGATIVE_NET_PAY: { to: '/adjustments', label: 'Review adjustments' },
  GROSS_VARIANCE_HIGH: { to: `${masterRollPath}/salary-revisions`, label: 'Review salary history' },
};
const filters = { ALL: 'All', BLOCKING: 'Blocking', WARNING: 'Warnings' };

function severityTone(severity) {
  if (severity === 'BLOCKING') return 'red';
  return 'amber';
}

export function VerificationPage() {
  const { selectedCompanyId, selectedMonth, selectedYear } = useWorkspace();
  const { user } = useAuth();
  const canVerify = ['ADMIN', 'CONSULTANT'].includes(user.role);
  const queryClient = useQueryClient();
  const [filterSeverity, setFilterSeverity] = useState('ALL');
  const [errorMsg, setErrorMsg] = useState(null);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['verification', selectedCompanyId, selectedMonth, selectedYear],
    queryFn: () =>
      apiRequest(
        `/companies/${selectedCompanyId}/payroll/verification?month=${selectedMonth}&year=${selectedYear}`,
      ),
    enabled: Boolean(selectedCompanyId),
  });

  const run = data?.run;
  const issues = data?.issues ?? [];
  const calculated = Boolean(run && run.status !== 'DRAFT');
  const period = formatPayrollPeriod(selectedMonth, selectedYear);

  const invalidate = () =>
    Promise.all([
      ...['reports', 'verification', 'payroll-run'].map((key) =>
        queryClient.invalidateQueries({
          queryKey: [key, selectedCompanyId, selectedMonth, selectedYear],
        }),
      ),
      queryClient.invalidateQueries({ queryKey: ['payroll-history', selectedCompanyId] }),
      queryClient.invalidateQueries({ queryKey: ['payroll-pending', selectedMonth, selectedYear] }),
    ]);

  const rerunMutation = useMutation({
    mutationFn: () =>
      apiRequest(`/companies/${selectedCompanyId}/payroll/verification/run`, {
        method: 'POST',
        body: JSON.stringify({ month: selectedMonth, year: selectedYear }),
      }),
    onSuccess: () => {
      setErrorMsg(null);
      return invalidate();
    },
    onError: (err) => {
      setErrorMsg(
        err instanceof ApiClientError ? err.message : 'Failed to run verification checks',
      );
    },
  });

  const ackMutation = useMutation({
    mutationFn: (issueId) =>
      apiRequest(`/companies/${selectedCompanyId}/payroll/verification/${issueId}/acknowledge`, {
        method: 'POST',
      }),
    onSuccess: () => {
      setErrorMsg(null);
      return invalidate();
    },
    onError: (err) => {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Failed to acknowledge issue');
    },
  });

  const markVerifiedMutation = useMutation({
    mutationFn: () =>
      apiRequest(`/companies/${selectedCompanyId}/payroll/verify`, {
        method: 'POST',
        body: JSON.stringify({ month: selectedMonth, year: selectedYear }),
      }),
    onSuccess: () => {
      setErrorMsg(null);
      return invalidate();
    },
    onError: (err) => {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Verification transition failed');
    },
  });

  const blockers = issues.filter((issue) => issue.severity === 'BLOCKING');
  const warnings = issues.filter((issue) => issue.severity === 'WARNING');
  const errorsCount = blockers.length;
  const warningsCount = warnings.length;
  const ackedCount = warnings.filter((issue) => issue.isAcknowledged).length;
  const busy = rerunMutation.isPending || ackMutation.isPending || markVerifiedMutation.isPending;

  const orderedIssues = [...blockers, ...warnings];
  const filteredIssues =
    filterSeverity === 'ALL'
      ? orderedIssues
      : orderedIssues.filter((issue) => issue.severity === filterSeverity);

  let primaryAction;
  if (!calculated) {
    primaryAction = (
      <ActionLink to="/payroll">
        {canVerify ? 'Go to payroll calculation' : 'View payroll run'}
      </ActionLink>
    );
  } else if (run.status === 'CALCULATED' && canVerify && errorsCount === 0) {
    primaryAction = (
      <Button
        disabled={busy}
        onClick={() => {
          setErrorMsg(null);
          markVerifiedMutation.mutate();
        }}
      >
        <CheckCircle2 size={16} aria-hidden="true" />
        {markVerifiedMutation.isPending ? 'Marking verified…' : 'Mark payroll verified'}
      </Button>
    );
  } else if (run.status !== 'CALCULATED') {
    const step = getPayrollStep(run.status, canVerify);
    primaryAction = <ActionLink to={step.to}>{step.action}</ActionLink>;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-google-text">
            Payroll Verification Checks
          </h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-google-textMuted">
            <span>{period}</span>
            {calculated && (
              <StatusPill tone={payrollSteps[run.status].tone}>
                {payrollSteps[run.status].status}
              </StatusPill>
            )}
          </div>
        </div>
        {data && !isError && (
          <div className="flex flex-wrap items-center gap-2.5">
            {primaryAction}
            {calculated && canVerify && (
              <Button
                variant="secondary"
                disabled={busy}
                onClick={() => {
                  setErrorMsg(null);
                  rerunMutation.mutate();
                }}
              >
                <RefreshCw size={16} aria-hidden="true" />
                {rerunMutation.isPending ? 'Checking…' : 'Run checks again'}
              </Button>
            )}
            {run?.status === 'CALCULATED' && (
              <Link to="/payroll" className="flow-link">
                Back to payroll run
              </Link>
            )}
          </div>
        )}
      </div>

      {errorMsg && (
        <div role="alert" className="rounded-xl bg-google-redSoft p-4 text-sm text-google-red">
          {errorMsg}
        </div>
      )}
      {isError ? (
        <Card className="flex flex-wrap items-center gap-3 p-4 text-sm">
          <p role="alert" className="text-google-red">
            Couldn’t load verification checks.
          </p>
          <Button variant="secondary" onClick={() => refetch()}>
            Retry
          </Button>
        </Card>
      ) : !selectedCompanyId ? (
        <p className="text-sm text-google-textMuted">
          Select a client firm to view verification checks.
        </p>
      ) : isLoading ? (
        <p role="status" className="text-sm text-google-textMuted">
          Loading verification checks…
        </p>
      ) : !calculated ? (
        <p className="text-sm text-google-textMuted">
          Calculate payroll for this period to see verification findings.
        </p>
      ) : (
        <>
          {run.status === 'CALCULATED' && errorsCount > 0 && (
            <div className="rounded-xl bg-google-redSoft p-4 text-sm text-google-red">
              <p className="font-medium">
                {errorsCount} {errorsCount === 1 ? 'issue blocks' : 'issues block'} verification.
              </p>
              <p className="mt-1">
                Review the affected records below, then recalculate payroll and check the results
                again.
              </p>
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-3">
            <Card className="p-4">
              <div className="flex items-center justify-between text-xs uppercase text-google-textMuted">
                <span>Blocking Issues</span>
                <AlertCircle className="h-4 w-4 text-google-red" aria-hidden="true" />
              </div>
              <div className="mt-2 text-2xl font-semibold text-google-text">{errorsCount}</div>
            </Card>
            <Card className="p-4">
              <div className="flex items-center justify-between text-xs uppercase text-google-textMuted">
                <span>Warnings</span>
                <ShieldAlert className="h-4 w-4 text-google-amber" aria-hidden="true" />
              </div>
              <div className="mt-2 text-2xl font-semibold text-google-text">{warningsCount}</div>
            </Card>
            <Card className="p-4">
              <div className="flex items-center justify-between text-xs uppercase text-google-textMuted">
                <span>Acknowledged</span>
                <CheckCircle2 className="h-4 w-4 text-google-green" aria-hidden="true" />
              </div>
              <div className="mt-2 text-2xl font-semibold text-google-text">{ackedCount}</div>
            </Card>
          </div>

          <Card className="overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-google-border px-5 py-3">
              <div className="flex items-center gap-2">
                {Object.entries(filters).map(([sev, label]) => (
                  <button
                    key={sev}
                    type="button"
                    onClick={() => setFilterSeverity(sev)}
                    aria-pressed={filterSeverity === sev}
                    className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                      filterSeverity === sev
                        ? 'bg-google-blueSoft text-google-blueText'
                        : 'text-google-textMuted hover:bg-google-surfaceAlt'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <span className="text-xs text-google-textMuted">
                Showing {filteredIssues.length} of {issues.length} findings
              </span>
            </div>

            <div className="table-wrapper">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-google-border bg-google-surfaceAlt/60 text-xs uppercase text-google-textMuted">
                  <tr>
                    <th className="px-4 py-3 font-medium">Severity</th>
                    <th className="px-4 py-3 font-medium">Check Code</th>
                    <th className="px-4 py-3 font-medium">Finding</th>
                    <th className="px-4 py-3 font-medium">State</th>
                    <th className="px-4 py-3 text-right font-medium">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-google-border">
                  {filteredIssues.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-google-textMuted">
                        {filterSeverity === 'ALL'
                          ? 'All checks passed.'
                          : filterSeverity === 'BLOCKING'
                            ? 'No blocking issues.'
                            : 'No warnings.'}
                      </td>
                    </tr>
                  ) : (
                    filteredIssues.map((issue) => {
                      const record = findingLinks[issue.issueCode] ?? {
                        to: masterRollPath,
                        label: 'Review employee',
                      };
                      const params = new URLSearchParams({ from: 'verification' });
                      if (issue.employeeId) params.set('employee', issue.employeeId);
                      return (
                        <tr key={issue.id} className="hover:bg-google-surfaceAlt/30">
                          <td className="px-4 py-3">
                            <StatusPill tone={severityTone(issue.severity)}>
                              {issue.severity}
                            </StatusPill>
                          </td>
                          <td className="px-4 py-3 font-mono text-xs text-google-text">
                            {issue.issueCode}
                          </td>
                          <td className="px-4 py-3 text-google-text">{issue.message}</td>
                          <td className="px-4 py-3">
                            <StatusPill tone={issue.isAcknowledged ? 'green' : 'neutral'}>
                              {issue.isAcknowledged ? 'Acknowledged' : 'Open'}
                            </StatusPill>
                          </td>
                          <td className="px-4 py-3 text-right">
                            <Link
                              className="flow-link"
                              to={{ pathname: record.to, search: params.toString() }}
                            >
                              {record.label}
                            </Link>
                            {canVerify && !issue.isAcknowledged && issue.severity !== 'BLOCKING' ? (
                              <Button
                                variant="secondary"
                                disabled={busy}
                                onClick={() => ackMutation.mutate(issue.id)}
                                className="px-3 py-1 text-xs"
                              >
                                Acknowledge
                              </Button>
                            ) : null}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}
    </div>
  );
}
