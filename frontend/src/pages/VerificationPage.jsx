import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, CheckCircle2, RefreshCw, ShieldAlert } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { useState } from 'react';
import { Button, Card, StatusPill } from '../components/ui/Primitives';
import { useWorkspace } from '../hooks/useWorkspace';
import { ApiClientError, apiRequest } from '../lib/apiClient';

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

  const { data, isLoading } = useQuery({
    queryKey: ['verification', selectedCompanyId, selectedMonth, selectedYear],
    queryFn: () =>
      apiRequest(
        `/companies/${selectedCompanyId}/payroll/verification?month=${selectedMonth}&year=${selectedYear}`,
      ),
    enabled: Boolean(selectedCompanyId),
  });

  const run = data?.run;
  const issues = data?.issues ?? [];

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['reports', selectedCompanyId, selectedMonth, selectedYear] });
    void queryClient.invalidateQueries({ queryKey: ['payroll-history', selectedCompanyId] });
    void queryClient.invalidateQueries({
      queryKey: ['verification', selectedCompanyId, selectedMonth, selectedYear],
    });
    void queryClient.invalidateQueries({
      queryKey: ['payroll-run', selectedCompanyId, selectedMonth, selectedYear],
    });
  };

  const rerunMutation = useMutation({
    mutationFn: () =>
      apiRequest(`/companies/${selectedCompanyId}/payroll/verification/run`, {
        method: 'POST',
        body: JSON.stringify({ month: selectedMonth, year: selectedYear }),
      }),
    onSuccess: () => {
      setErrorMsg(null);
      invalidate();
    },
    onError: (err) => {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Failed to run verification checks');
    },
  });

  const ackMutation = useMutation({
    mutationFn: (issueId) =>
      apiRequest(`/companies/${selectedCompanyId}/payroll/verification/${issueId}/acknowledge`, {
        method: 'POST',
      }),
    onSuccess: () => {
      setErrorMsg(null);
      invalidate();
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
      invalidate();
    },
    onError: (err) => {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Verification transition failed');
    },
  });

  const errorsCount = issues.filter((i) => i.severity === 'BLOCKING').length;
  const warningsCount = issues.filter((i) => i.severity === 'WARNING').length;
  const ackedCount = issues.filter((i) => i.isAcknowledged).length;

  const filteredIssues =
    filterSeverity === 'ALL' ? issues : issues.filter((i) => i.severity === filterSeverity);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-normal tracking-tight text-google-text">
            Payroll Verification Checks
          </h1>
          <p className="mt-1 text-sm text-google-textMuted">
            Automated statutory &amp; anomaly checks before approving and locking{' '}
            {String(selectedMonth).padStart(2, '0')}/{selectedYear}.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <StatusPill tone={run?.status === 'LOCKED' ? 'green' : run ? 'blue' : 'neutral'}>
            {run ? `Run: ${run.status}` : 'No Run Calculated'}
          </StatusPill>
          <Link to="/payroll" className="flow-link">Back to Payroll Run</Link>
          {canVerify && <Button
            variant="secondary"
            disabled={!run || rerunMutation.isPending}
            onClick={() => rerunMutation.mutate()}
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            {rerunMutation.isPending ? 'Checking...' : 'Re-run Checks'}
          </Button>}
          {canVerify && run?.status === 'CALCULATED' && (
            <Button
              variant="primary"
              disabled={errorsCount > 0 || markVerifiedMutation.isPending}
              onClick={() => markVerifiedMutation.mutate()}
            >
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              Mark Run Verified
            </Button>
          )}
        </div>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="rounded-2xl border border-google-red/40 bg-google-redSoft p-4 text-sm text-google-red"
        >
          {errorMsg}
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
            {['ALL', 'BLOCKING', 'WARNING'].map((sev) => (
              <button
                key={sev}
                type="button"
                onClick={() => setFilterSeverity(sev)}
                className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                  filterSeverity === sev
                    ? 'bg-google-blueSoft text-google-blueText'
                    : 'text-google-textMuted hover:bg-google-surfaceAlt'
                }`}
              >
                {sev}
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
              {isLoading ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-google-textMuted">
                    Running verification checks...
                  </td>
                </tr>
              ) : !run ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-google-textMuted">
                    Calculate payroll first for {selectedMonth}/{selectedYear} to inspect anomalies.
                  </td>
                </tr>
              ) : filteredIssues.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-google-textMuted">
                    No {filterSeverity === 'ALL' ? '' : filterSeverity.toLowerCase()} issues found.
                  </td>
                </tr>
              ) : (
                filteredIssues.map((issue) => (
                  <tr key={issue.id} className="hover:bg-google-surfaceAlt/30">
                    <td className="px-4 py-3">
                      <StatusPill tone={severityTone(issue.severity)}>{issue.severity}</StatusPill>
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
                      <Link className="flow-link" to={`${({
                        ZERO_ATTENDANCE: '/attendance',
                        NEGATIVE_NET_PAY: '/adjustments',
                        GROSS_VARIANCE_HIGH: '/salary',
                      })[issue.issueCode] || '/employees'}?employee=${issue.employeeId}&from=verification`}>Review record</Link>
                      {canVerify && !issue.isAcknowledged && issue.severity !== 'BLOCKING' ? (
                        <Button
                          variant="secondary"
                          disabled={ackMutation.isPending}
                          onClick={() => ackMutation.mutate(issue.id)}
                          className="px-3 py-1 text-xs"
                        >
                          Acknowledge
                        </Button>
                      ) : null}
                    </td>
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
