import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { Calculator, CheckCircle2, Eye, Lock, Play, Unlock } from 'lucide-react';
import { useState } from 'react';
import { ModalDialog } from '../components/ui/ModalDialog';
import { Button, Card, Input, StatusPill } from '../components/ui/Primitives';
import { useWorkspace } from '../hooks/useWorkspace';
import { ApiClientError, apiRequest } from '../lib/apiClient';

const STEPS = ['DRAFT', 'CALCULATED', 'VERIFIED', 'APPROVED', 'LOCKED'];

export function PayrollRunPage() {
  const { selectedCompanyId, selectedMonth, selectedYear } = useWorkspace();
  const { user } = useAuth();
  const canProcess = ['ADMIN', 'CONSULTANT'].includes(user.role);
  const queryClient = useQueryClient();

  const [selectedLine, setSelectedLine] = useState(null);
  const [unlockOpen, setUnlockOpen] = useState(false);
  const [unlockReason, setUnlockReason] = useState('');
  const [errorMsg, setErrorMsg] = useState(null);

  const { data, isLoading } = useQuery({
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

  const invalidate = () => {
    for (const key of ['reports', 'report-preview', 'verification', 'attendance-grid', 'adjustments']) {
      void queryClient.invalidateQueries({ queryKey: [key, selectedCompanyId, selectedMonth, selectedYear] });
    }
    void queryClient.invalidateQueries({ queryKey: ['payroll-history', selectedCompanyId] });
    void queryClient.invalidateQueries({
      queryKey: ['payroll-run', selectedCompanyId, selectedMonth, selectedYear],
    });
    void queryClient.invalidateQueries({
      queryKey: ['payroll-pending', selectedMonth, selectedYear],
    });
  };

  const calculateMutation = useMutation({
    mutationFn: () =>
      apiRequest(
        `/companies/${selectedCompanyId}/payroll/${status === 'DRAFT' ? 'calculate' : 'recalculate'}`,
        {
          method: 'POST',
          body: JSON.stringify({ month: selectedMonth, year: selectedYear }),
        },
      ),
    onSuccess: () => {
      setErrorMsg(null);
      invalidate();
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
    onSuccess: () => {
      setErrorMsg(null);
      setUnlockOpen(false);
      setUnlockReason('');
      invalidate();
    },
    onError: (err) => {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Status update failed');
    },
  });

  const currentStepIdx = STEPS.indexOf(status);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-google-text">
            Payroll Run
          </h1>
          <p className="mt-1 text-sm text-google-textMuted">
            Period: {String(selectedMonth).padStart(2, '0')}/{selectedYear} · Status:{' '}
            <StatusPill
              tone={status === 'LOCKED' ? 'red' : status === 'APPROVED' ? 'green' : 'blue'}
            >
              {status}
            </StatusPill>
          </p>
        </div>

        <div className="flex flex-wrap gap-2.5">
          {canProcess && status !== 'LOCKED' && (
            <Button
              onClick={() => calculateMutation.mutate()}
              disabled={calculateMutation.isPending || !selectedCompanyId || isLoading}
            >
              <Play className="h-4 w-4" aria-hidden="true" />
              {calculateMutation.isPending
                ? 'Calculating...'
                : status === 'DRAFT'
                  ? 'Calculate Payroll'
                  : 'Recalculate'}
            </Button>
          )}
          {run && status !== 'DRAFT' && <>
            <Link className="flow-link" to="/verification">Review verification</Link>
            <Link className="flow-link" to="/reports">View Paysheet →</Link>
          </>}
          {canProcess && status === 'VERIFIED' && (
            <Button
              variant="secondary"
              onClick={() => transitionMutation.mutate({ action: 'approve' })}
              disabled={transitionMutation.isPending}
            >
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              Approve Run
            </Button>
          )}
          {canProcess && status === 'APPROVED' && (
            <Button
              variant="danger"
              onClick={() => transitionMutation.mutate({ action: 'lock' })}
              disabled={transitionMutation.isPending}
            >
              <Lock className="h-4 w-4" aria-hidden="true" />
              Lock Run
            </Button>
          )}
          {user.role === 'ADMIN' && status === 'LOCKED' && (
            <Button
              variant="secondary"
              onClick={() => {
                setErrorMsg(null);
                setUnlockOpen(true);
              }}
            >
              <Unlock className="h-4 w-4" aria-hidden="true" />
              Unlock (Admin)
            </Button>
          )}
        </div>
      </div>

      {/* Stepper */}
      <Card className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {STEPS.map((step, idx) => {
            const reached = idx <= currentStepIdx;
            return (
              <div key={step} className="flex items-center gap-2">
                <span
                  className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold ${
                    reached
                      ? 'bg-google-blueSoft text-google-blueText'
                      : 'bg-google-surfaceAlt text-google-textMuted'
                  }`}
                >
                  {idx + 1}
                </span>
                <span
                  className={`text-xs font-medium ${
                    reached ? 'text-google-text' : 'text-google-textMuted'
                  }`}
                >
                  {step}
                </span>
              </div>
            );
          })}
        </div>
      </Card>

      {errorMsg && (
        <div role="alert" className="rounded-xl bg-google-redSoft px-4 py-3 text-sm text-google-red">
          {errorMsg}
        </div>
      )}

      {/* Summary KPIs */}
      {run && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card className="p-4">
            <div className="text-xs uppercase text-google-textMuted">Employees Processed</div>
            <div className="mt-1 text-2xl font-semibold text-google-text">
              {run.totalEmployees}
            </div>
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
                    Click &ldquo;Calculate Payroll&rdquo; to compute payroll lines for this month.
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
        onClose={() => setUnlockOpen(false)}
        title="Unlock Payroll Run (Admin)"
        maxWidthClass="max-w-md"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            transitionMutation.mutate({ action: 'unlock', reason: unlockReason });
          }}
          className="space-y-4"
        >
          <p className="text-sm text-google-textMuted">
            Unlocking a locked run is recorded in the append-only audit log. Provide a reason:
          </p>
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
            <Button type="button" variant="secondary" onClick={() => setUnlockOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="danger" disabled={transitionMutation.isPending}>
              Confirm Unlock
            </Button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
