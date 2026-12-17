import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { Calculator, CheckCircle2, Eye, Lock, Play, Unlock } from 'lucide-react';
import { useState } from 'react';
import { ModalDialog } from '../components/ui/ModalDialog';
import { ActionLink, Button, Card, Input, StatusPill } from '../components/ui/Primitives';
import { useWorkspace } from '../hooks/useWorkspace';
import { ApiClientError, apiRequest } from '../lib/apiClient';

import { formatPayrollPeriod, payrollSteps } from '../lib/payrollWorkflow';

const STEPS = ['Draft', 'Calculated', 'Verified', 'Approved', 'Locked'];

export function PayrollRunPage() {
  const { companies, selectedCompanyId, selectedMonth, selectedYear } = useWorkspace();
  const firm = companies.find((company) => company.id === selectedCompanyId);
  const period = formatPayrollPeriod(selectedMonth, selectedYear);
  const { user } = useAuth();
  const canProcess = ['ADMIN', 'CONSULTANT'].includes(user.role);
  const queryClient = useQueryClient();

  const [selectedLine, setSelectedLine] = useState(null);
  const [unlockOpen, setUnlockOpen] = useState(false);
  const [confirmation, setConfirmation] = useState(null);
  const [unlockReason, setUnlockReason] = useState('');
  const [errorMsg, setErrorMsg] = useState(null);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['payroll-run', selectedCompanyId, selectedMonth, selectedYear],
    queryFn: () =>
      apiRequest(
        `/companies/${selectedCompanyId}/payroll?month=${selectedMonth}&year=${selectedYear}`,
      ),
    enabled: Boolean(selectedCompanyId),
  });

  const run = data?.run;
  const lines = data?.lines ?? [];
  const status = run?.status ?? 'DRAFT';

  const invalidate = () =>
    Promise.all([
      ...[
        'reports',
        'report-preview',
        'verification',
        'attendance-grid',
        'adjustments',
        'payroll-run',
      ].map((key) =>
        queryClient.invalidateQueries({
          queryKey: [key, selectedCompanyId, selectedMonth, selectedYear],
        }),
      ),
      queryClient.invalidateQueries({ queryKey: ['payroll-history', selectedCompanyId] }),
      queryClient.invalidateQueries({ queryKey: ['payroll-pending', selectedMonth, selectedYear] }),
    ]);

  const calculateMutation = useMutation({
    mutationFn: () =>
      apiRequest(
        `/companies/${selectedCompanyId}/payroll/${status === 'DRAFT' ? 'calculate' : 'recalculate'}`,
        {
          method: 'POST',
          body: JSON.stringify({ month: selectedMonth, year: selectedYear }),
        },
      ),
    onSuccess: async () => {
      setErrorMsg(null);
      await invalidate();
      setConfirmation(null);
    },
    onError: (err) => {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Calculation failed');
    },
  });

  const transitionMutation = useMutation({
    mutationFn: ({ action, reason }) =>
      apiRequest(`/companies/${selectedCompanyId}/payroll/${action}`, {
        method: 'POST',
        body: JSON.stringify({
          month: selectedMonth,
          year: selectedYear,
          ...(reason ? { reason } : {}),
        }),
      }),
    onSuccess: async () => {
      setErrorMsg(null);
      await invalidate();
      setUnlockOpen(false);
      setUnlockReason('');
      setConfirmation(null);
    },
    onError: (err) => {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Status update failed');
    },
  });

  const currentStepIdx = Object.keys(payrollSteps).indexOf(status);
  const busy = calculateMutation.isPending || transitionMutation.isPending;
  const showConfirmation = (action) => {
    setErrorMsg(null);
    setConfirmation(action);
  };

  let primaryAction;
  if (canProcess && status === 'DRAFT') {
    primaryAction = (
      <Button
        disabled={busy}
        onClick={() => {
          setErrorMsg(null);
          calculateMutation.mutate();
        }}
      >
        <Play size={16} aria-hidden="true" />
        {calculateMutation.isPending ? 'Calculating…' : 'Calculate payroll'}
      </Button>
    );
  } else if (status === 'CALCULATED' || status === 'LOCKED') {
    const step = payrollSteps[status];
    primaryAction = <ActionLink to={step.to}>{step.action}</ActionLink>;
  } else if (canProcess && status === 'VERIFIED') {
    primaryAction = (
      <Button
        disabled={busy}
        onClick={() => {
          setErrorMsg(null);
          transitionMutation.mutate({ action: 'approve' });
        }}
      >
        <CheckCircle2 size={16} aria-hidden="true" />
        {transitionMutation.isPending ? 'Approving…' : 'Approve payroll'}
      </Button>
    );
  } else if (canProcess && status === 'APPROVED') {
    primaryAction = (
      <Button disabled={busy} onClick={() => showConfirmation('lock')}>
        <Lock size={16} aria-hidden="true" />
        Lock payroll
      </Button>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-google-text">Payroll Run</h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-google-textMuted">
            <span>{period}</span>
            {data && (
              <StatusPill tone={payrollSteps[status].tone}>
                {payrollSteps[status].status}
              </StatusPill>
            )}
          </div>
        </div>

        {data && !isError && (
          <div className="flex flex-wrap items-center gap-2.5">
            {primaryAction}
            {canProcess && run && status !== 'DRAFT' && status !== 'LOCKED' && (
              <Button
                variant="secondary"
                disabled={busy}
                onClick={() => showConfirmation('recalculate')}
              >
                Recalculate
              </Button>
            )}
            {run && ['CALCULATED', 'VERIFIED', 'APPROVED'].includes(status) && (
              <Link className="flow-link" to="/reports">
                View paysheet
              </Link>
            )}
            {user.role === 'ADMIN' && status === 'LOCKED' && (
              <Button
                variant="secondary"
                disabled={busy}
                onClick={() => {
                  setErrorMsg(null);
                  setUnlockOpen(true);
                }}
              >
                <Unlock size={16} aria-hidden="true" />
                Unlock payroll
              </Button>
            )}
          </div>
        )}
      </div>

      {!selectedCompanyId && (
        <p className="text-sm text-google-textMuted">Select a client firm to view payroll.</p>
      )}

      {data && (
        <Card className="p-4">
          <ol aria-label="Payroll progress" className="flex flex-wrap justify-between gap-3">
            {STEPS.map((step, index) => (
              <li
                key={step}
                aria-current={index === currentStepIdx ? 'step' : undefined}
                className={`flex items-center gap-2 text-sm ${index === currentStepIdx ? 'font-semibold text-google-blueText' : 'text-google-textMuted'}`}
              >
                <span
                  aria-hidden="true"
                  className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs ${index <= currentStepIdx ? 'bg-google-blueSoft text-google-blueText' : 'bg-google-surfaceAlt'}`}
                >
                  {index < currentStepIdx ? <CheckCircle2 size={14} /> : index + 1}
                </span>
                {step}
              </li>
            ))}
          </ol>
        </Card>
      )}

      {isError && (
        <Card className="flex flex-wrap items-center gap-3 p-4 text-sm">
          <p role="alert" className="text-google-red">
            Couldn’t load the payroll run.
          </p>
          <Button variant="secondary" onClick={() => refetch()}>
            Retry
          </Button>
        </Card>
      )}
      {errorMsg && !confirmation && !unlockOpen && (
        <div
          role="alert"
          className="rounded-xl bg-google-redSoft px-4 py-3 text-sm text-google-red"
        >
          {errorMsg}
        </div>
      )}

      {/* Summary KPIs */}
      {run && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card className="p-4">
            <div className="text-xs uppercase text-google-textMuted">Employees Processed</div>
            <div className="mt-1 text-2xl font-semibold text-google-text">{run.totalEmployees}</div>
          </Card>
          <Card className="p-4">
            <div className="text-xs uppercase text-google-textMuted">Earned Gross</div>
            <div className="mt-1 font-mono text-2xl font-semibold text-google-text">
              ₹{run.totalGross}
            </div>
          </Card>
          <Card className="p-4">
            <div className="text-xs uppercase text-google-textMuted">Total Deductions</div>
            <div className="mt-1 font-mono text-2xl font-semibold text-google-amber">
              ₹{run.totalDeductions}
            </div>
          </Card>
          <Card className="p-4">
            <div className="text-xs uppercase text-google-textMuted">Net Pay</div>
            <div className="mt-1 font-mono text-2xl font-semibold text-google-green">
              ₹{run.totalNetPay}
            </div>
          </Card>
        </div>
      )}

      {/* Computed Lines */}
      {selectedCompanyId && !isError && (
        <Card className="overflow-hidden">
          <div
            className="table-wrapper max-h-[65dvh]"
            tabIndex={0}
            role="region"
            aria-labelledby="payroll-lines-caption"
          >
            <table className="text-left text-sm">
              <caption id="payroll-lines-caption" className="visually-hidden">
                Calculated payroll lines for selected month
              </caption>
              <thead className="border-b border-google-border text-xs uppercase text-google-textMuted">
                <tr>
                  <th scope="col" className="px-4 py-3">
                    Code
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Employee
                  </th>
                  <th scope="col" className="px-4 py-3 text-right">
                    Days
                  </th>
                  <th scope="col" className="px-4 py-3 text-right">
                    Earned Gross
                  </th>
                  <th scope="col" className="px-4 py-3 text-right">
                    EE EPF
                  </th>
                  <th scope="col" className="px-4 py-3 text-right">
                    EE ESI
                  </th>
                  <th scope="col" className="px-4 py-3 text-right">
                    PT
                  </th>
                  <th scope="col" className="px-4 py-3 text-right">
                    Net Pay
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Trail
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-google-border bg-google-surface">
                {isLoading ? (
                  <tr>
                    <td colSpan={9} className="px-4 py-8 text-center text-google-textMuted">
                      Loading payroll run...
                    </td>
                  </tr>
                ) : lines.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="px-4 py-8 text-center text-google-textMuted">
                      {status === 'DRAFT'
                        ? 'Payroll has not been calculated for this period.'
                        : 'This payroll run has no employee lines.'}
                    </td>
                  </tr>
                ) : (
                  lines.map((line) => (
                    <tr key={line.id} className="hover:bg-google-canvas">
                      <td className="px-4 py-3 font-mono text-xs">{line.employeeCode}</td>
                      <td className="whitespace-nowrap px-4 py-3 font-medium">
                        {line.employeeName}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs">{line.payableDays}</td>
                      <td className="px-4 py-3 text-right font-mono">₹{line.earnedGross}</td>
                      <td className="px-4 py-3 text-right font-mono">₹{line.eeEpf}</td>
                      <td className="px-4 py-3 text-right font-mono">₹{line.eeEsi}</td>
                      <td className="px-4 py-3 text-right font-mono">₹{line.pt}</td>
                      <td className="px-4 py-3 text-right font-mono font-semibold text-google-green">
                        ₹{line.netPay}
                      </td>
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => setSelectedLine(line)}
                          className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium text-google-blue hover:bg-google-blueSoft"
                        >
                          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                          Inspect
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <ModalDialog
        open={Boolean(confirmation)}
        onClose={() => {
          if (!busy) setConfirmation(null);
        }}
        title={confirmation === 'lock' ? 'Lock payroll?' : 'Recalculate payroll?'}
        maxWidthClass="max-w-lg"
      >
        <div className="space-y-4 text-sm">
          <p className="font-medium">
            {firm?.name} · {period}
          </p>
          <p className="text-google-textMuted">
            {confirmation === 'lock'
              ? 'Locking makes payroll, attendance, and adjustments read only for this period. An administrator can unlock it with a reason.'
              : 'This replaces the current calculation and returns payroll to Calculated. Review verification and approve the run again before locking.'}
          </p>
          {errorMsg && (
            <p role="alert" className="text-google-red">
              {errorMsg}
            </p>
          )}
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="secondary" disabled={busy} onClick={() => setConfirmation(null)}>
              Cancel
            </Button>
            <Button
              variant={confirmation === 'lock' ? 'danger' : 'primary'}
              disabled={busy}
              onClick={() => {
                setErrorMsg(null);
                if (confirmation === 'lock') transitionMutation.mutate({ action: 'lock' });
                else calculateMutation.mutate();
              }}
            >
              {confirmation === 'lock'
                ? busy
                  ? 'Locking…'
                  : 'Lock payroll'
                : busy
                  ? 'Recalculating…'
                  : 'Recalculate payroll'}
            </Button>
          </div>
        </div>
      </ModalDialog>

      {/* Formula Trail Drill-Down Modal */}
      <ModalDialog
        open={Boolean(selectedLine)}
        onClose={() => setSelectedLine(null)}
        title={`Formula Trail — ${selectedLine?.employeeName ?? ''} (${selectedLine?.employeeCode ?? ''})`}
      >
        {selectedLine && (
          <div className="space-y-4 text-sm">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-2xl border border-google-border bg-google-canvas p-4">
                <div className="text-xs font-semibold uppercase text-google-textMuted">
                  Earnings Breakdown
                </div>
                <dl className="mt-2 space-y-1 text-xs">
                  {Object.entries(selectedLine.earningsJson ?? {}).map(([k, v]) => (
                    <div key={k} className="flex justify-between">
                      <dt className="text-google-textMuted">{k}</dt>
                      <dd className="font-mono font-medium">₹{v}</dd>
                    </div>
                  ))}
                  <div className="flex justify-between border-t border-google-border pt-1 font-semibold">
                    <dt>Earned Gross</dt>
                    <dd className="font-mono">₹{selectedLine.earnedGross}</dd>
                  </div>
                </dl>
              </div>

              <div className="rounded-2xl border border-google-border bg-google-canvas p-4">
                <div className="text-xs font-semibold uppercase text-google-textMuted">
                  Statutory & Deductions
                </div>
                <dl className="mt-2 space-y-1 text-xs">
                  <div className="flex justify-between">
                    <dt className="text-google-textMuted">EE EPF</dt>
                    <dd className="font-mono">₹{selectedLine.eeEpf}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-google-textMuted">EE ESI</dt>
                    <dd className="font-mono">₹{selectedLine.eeEsi}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-google-textMuted">Professional Tax</dt>
                    <dd className="font-mono">₹{selectedLine.pt}</dd>
                  </div>
                  {Object.entries(selectedLine.deductionsJson ?? {}).map(([k, v]) => (
                    <div key={k} className="flex justify-between">
                      <dt className="text-google-textMuted">{k}</dt>
                      <dd className="font-mono">₹{v}</dd>
                    </div>
                  ))}
                  <div className="flex justify-between border-t border-google-border pt-1 font-semibold text-google-green">
                    <dt>Net Pay</dt>
                    <dd className="font-mono">₹{selectedLine.netPay}</dd>
                  </div>
                </dl>
              </div>
            </div>

            <div className="rounded-2xl border border-google-border bg-google-canvas p-4">
              <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase text-google-textMuted">
                <Calculator className="h-4 w-4" aria-hidden="true" />
                Statutory Trail
              </div>
              <pre className="max-h-60 overflow-auto text-xs text-google-textMuted">
                {JSON.stringify(selectedLine.formulaTrailJson, null, 2)}
              </pre>
            </div>
          </div>
        )}
      </ModalDialog>

      {/* Admin Unlock Modal */}
      <ModalDialog
        open={unlockOpen}
        onClose={() => {
          if (!busy) setUnlockOpen(false);
        }}
        title="Unlock payroll?"
        maxWidthClass="max-w-md"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setErrorMsg(null);
            transitionMutation.mutate({ action: 'unlock', reason: unlockReason });
          }}
          className="space-y-4"
        >
          <p className="text-sm font-medium">
            {firm?.name} · {period}
          </p>
          <p className="text-sm text-google-textMuted">
            Unlocking restores the Approved status. The reason is recorded in the audit log.
          </p>
          {errorMsg && (
            <p role="alert" className="text-sm text-google-red">
              {errorMsg}
            </p>
          )}
          <div>
            <label htmlFor="unlock-reason" className="mb-1 block text-xs font-medium">
              Mandatory Reason
            </label>
            <Input
              id="unlock-reason"
              required
              minLength={5}
              value={unlockReason}
              onChange={(e) => setUnlockReason(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              disabled={busy}
              onClick={() => setUnlockOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" variant="danger" disabled={busy}>
              Confirm Unlock
            </Button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
