import { useQuery } from '@tanstack/react-query';
import { Eye, Filter, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { ModalDialog } from '../components/ui/ModalDialog';
import { Button, Card, Input, StatusPill } from '../components/ui/Primitives';
import { useWorkspace } from '../hooks/useWorkspace';
import { apiRequest } from '../lib/apiClient';

export function AuditLogsPage() {
  const { selectedCompanyId } = useWorkspace();
  const [scopeSelectedOnly, setScopeSelectedOnly] = useState(true);
  const [actionFilter, setActionFilter] = useState('');
  const [entityTypeFilter, setEntityTypeFilter] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [selectedLog, setSelectedLog] = useState(null);

  const queryParams = new URLSearchParams();
  if (scopeSelectedOnly && selectedCompanyId) queryParams.set('companyId', selectedCompanyId);
  if (actionFilter.trim()) queryParams.set('action', actionFilter.trim());
  if (entityTypeFilter.trim()) queryParams.set('entityType', entityTypeFilter.trim());
  if (fromDate) queryParams.set('from', `${fromDate}T00:00:00.000Z`);
  if (toDate) queryParams.set('to', `${toDate}T23:59:59.999Z`);
  queryParams.set('limit', '150');

  const { data: logs = [], isLoading } = useQuery({
    queryKey: [
      'audit-logs',
      scopeSelectedOnly ? selectedCompanyId : 'ALL',
      actionFilter,
      entityTypeFilter,
      fromDate,
      toDate,
    ],
    queryFn: () => apiRequest(`/audit-logs?${queryParams.toString()}`),
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-normal tracking-tight text-google-text">
            Immutable Audit Log Viewer
          </h1>
          <p className="mt-1 text-sm text-google-textMuted">
            Append-only log of salary revisions, attendance imports, payroll calculations,
            approvals/locks, statutory edits, and report exports.
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-google-surfaceAlt px-3 py-1 text-xs font-medium text-google-text">
          <ShieldCheck className="h-3.5 w-3.5 text-google-green" aria-hidden="true" />
          Append-Only · PII Redacted
        </span>
      </div>

      <Card className="p-4">
        <div className="mb-3 flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-google-textMuted">
          <Filter className="h-3.5 w-3.5" aria-hidden="true" />
          Filters
        </div>
        <div className="grid gap-3 md:grid-cols-5">
          <div>
            <label className="mb-1 block text-xs text-google-textMuted">Company Scope</label>
            <select
              value={scopeSelectedOnly ? 'SELECTED' : 'ALL'}
              onChange={(e) => setScopeSelectedOnly(e.target.value === 'SELECTED')}
              className="h-10 w-full rounded-xl border border-google-border bg-google-canvas px-3 text-sm text-google-text"
            >
              <option value="SELECTED">Active Firm Only</option>
              <option value="ALL">All Accessible Firms + System</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs text-google-textMuted">Action</label>
            <Input
              value={actionFilter}
              onChange={(e) => setActionFilter(e.target.value)}
              placeholder="e.g. PAYROLL_LOCK"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-google-textMuted">Entity Type</label>
            <Input
              value={entityTypeFilter}
              onChange={(e) => setEntityTypeFilter(e.target.value)}
              placeholder="e.g. payroll_run"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-google-textMuted">From Date</label>
            <Input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} />
          </div>
          <div>
            <label className="mb-1 block text-xs text-google-textMuted">To Date</label>
            <Input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} />
          </div>
        </div>
      </Card>

      <Card className="overflow-hidden">
        <div className="table-wrapper">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-google-border bg-google-surfaceAlt/60 text-xs uppercase text-google-textMuted">
              <tr>
                <th className="px-4 py-3 font-medium">Timestamp</th>
                <th className="px-4 py-3 font-medium">Action</th>
                <th className="px-4 py-3 font-medium">Entity</th>
                <th className="px-4 py-3 font-medium">Reason</th>
                <th className="px-4 py-3 text-right font-medium">Diff</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-google-border">
              {isLoading ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-google-textMuted">
                    Loading audit events...
                  </td>
                </tr>
              ) : logs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-google-textMuted">
                    No matching audit entries found.
                  </td>
                </tr>
              ) : (
                logs.map((entry) => (
                  <tr key={entry.id} className="hover:bg-google-surfaceAlt/30">
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-google-textMuted">
                      {new Date(entry.createdAt).toLocaleString()}
                    </td>
                    <td className="px-4 py-3">
                      <StatusPill tone="blue">{entry.action}</StatusPill>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-google-text">
                      {entry.entityType} ({String(entry.entityId).slice(0, 8)})
                    </td>
                    <td className="px-4 py-3 text-xs text-google-textMuted">
                      {entry.reason || '—'}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Button
                        variant="secondary"
                        onClick={() => setSelectedLog(entry)}
                        className="px-3 py-1 text-xs"
                      >
                        <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                        Inspect
                      </Button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <ModalDialog
        open={Boolean(selectedLog)}
        onClose={() => setSelectedLog(null)}
        title={selectedLog ? `Audit Event · ${selectedLog.action}` : 'Audit Event'}
      >
        {selectedLog && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-2 text-google-textMuted">
              <div>
                <span className="font-semibold text-google-text">Entity:</span>{' '}
                {selectedLog.entityType} / {selectedLog.entityId}
              </div>
              <div>
                <span className="font-semibold text-google-text">Timestamp:</span>{' '}
                {new Date(selectedLog.createdAt).toLocaleString()}
              </div>
            </div>
            {selectedLog.reason && (
              <div className="rounded-xl bg-google-surfaceAlt p-3 text-google-text">
                <span className="font-semibold">Reason:</span> {selectedLog.reason}
              </div>
            )}
            <div className="grid gap-3 md:grid-cols-2">
              <div>
                <div className="mb-1 font-semibold text-google-textMuted">Old Value</div>
                <pre className="max-h-60 overflow-auto rounded-xl border border-google-border bg-google-canvas p-3 text-[11px] text-google-text">
                  {JSON.stringify(selectedLog.oldValue ?? null, null, 2)}
                </pre>
              </div>
              <div>
                <div className="mb-1 font-semibold text-google-textMuted">New Value</div>
                <pre className="max-h-60 overflow-auto rounded-xl border border-google-border bg-google-canvas p-3 text-[11px] text-google-text">
                  {JSON.stringify(selectedLog.newValue ?? null, null, 2)}
                </pre>
              </div>
            </div>
          </div>
        )}
      </ModalDialog>
    </div>
  );
}
