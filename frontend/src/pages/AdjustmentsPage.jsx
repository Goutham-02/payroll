import { zodResolver } from '@hookform/resolvers/zod';
import { ADJUSTMENT_TYPES, createAdjustmentSchema } from '@payroll/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router-dom';
import { Plus, Trash2, Upload } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { ModalDialog } from '../components/ui/ModalDialog';
import { Button, Card, Input, StatusPill } from '../components/ui/Primitives';
import { useWorkspace } from '../hooks/useWorkspace';
import { ApiClientError, apiRequest } from '../lib/apiClient';

export function AdjustmentsPage() {
  const { selectedCompanyId, selectedMonth, selectedYear } = useWorkspace();
  const queryClient = useQueryClient();

  const [addOpen, setAddOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [file, setFile] = useState(null);
  const [importResult, setImportResult] = useState(null);
  const [errorMsg, setErrorMsg] = useState(null);

  const { data, isLoading } = useQuery({
    queryKey: ['adjustments', selectedCompanyId, selectedMonth, selectedYear],
    queryFn: () =>
      apiRequest(
        `/companies/${selectedCompanyId}/adjustments?month=${selectedMonth}&year=${selectedYear}`,
      ),
    enabled: Boolean(selectedCompanyId),
  });

  const { data: employees = [] } = useQuery({
    queryKey: ['employees', selectedCompanyId],
    queryFn: () => apiRequest(`/companies/${selectedCompanyId}/employees`),
    enabled: Boolean(selectedCompanyId),
  });

  const [params] = useSearchParams();
  const employeeId = params.get('employee');
  const isLocked = data?.runStatus === 'LOCKED';
  const adjustments = (data?.adjustments ?? []).filter((item) => !employeeId || item.employeeId === employeeId);

  const form = useForm({
    resolver: zodResolver(createAdjustmentSchema),
    defaultValues: {
      month: selectedMonth,
      year: selectedYear,
      type: 'BONUS',
      countsForEpf: false,
      countsForEsi: false,
      countsForPt: false,
    },
  });

  const createMutation = useMutation({
    mutationFn: (payload) =>
      apiRequest(`/companies/${selectedCompanyId}/adjustments`, {
        method: 'POST',
        body: JSON.stringify({ ...payload, month: selectedMonth, year: selectedYear }),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['reports', selectedCompanyId, selectedMonth, selectedYear] });
      void queryClient.invalidateQueries({
        queryKey: ['adjustments', selectedCompanyId, selectedMonth, selectedYear],
      });
      setAddOpen(false);
      form.reset({
        month: selectedMonth,
        year: selectedYear,
        type: 'BONUS',
        countsForEpf: false,
        countsForEsi: false,
        countsForPt: false,
      });
    },
    onError: (err) => {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Failed to save adjustment');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id) =>
      apiRequest(`/companies/${selectedCompanyId}/adjustments/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['reports', selectedCompanyId, selectedMonth, selectedYear] });
      void queryClient.invalidateQueries({
        queryKey: ['adjustments', selectedCompanyId, selectedMonth, selectedYear],
      });
    },
  });

  const importMutation = useMutation({
    mutationFn: (selectedFile) => {
      const formData = new FormData();
      formData.append('file', selectedFile);
      formData.append('month', String(selectedMonth));
      formData.append('year', String(selectedYear));
      return apiRequest(`/companies/${selectedCompanyId}/adjustments/import`, {
        method: 'POST',
        body: formData,
      });
    },
    onSuccess: (res) => {
      setImportResult(res);
      void queryClient.invalidateQueries({ queryKey: ['reports', selectedCompanyId, selectedMonth, selectedYear] });
      void queryClient.invalidateQueries({
        queryKey: ['adjustments', selectedCompanyId, selectedMonth, selectedYear],
      });
    },
    onError: (err) => {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Bulk import failed');
    },
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-google-text">
            Monthly Adjustments
          </h1>
          <p className="mt-1 text-sm text-google-textMuted">
            Period: {String(selectedMonth).padStart(2, '0')}/{selectedYear} · Bonus, incentives,
            arrears, advances, and loan recoveries.
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <Button
            variant="secondary"
            disabled={isLocked}
            onClick={() => {
              setErrorMsg(null);
              setImportResult(null);
              setImportOpen(true);
            }}
          >
            <Upload className="h-4 w-4" aria-hidden="true" />
            Bulk Import
          </Button>
          <Button
            disabled={isLocked}
            onClick={() => {
              setErrorMsg(null);
              if (employees.length) form.setValue('employeeId', employeeId || employees[0].id);
              form.setValue('month', selectedMonth);
              form.setValue('year', selectedYear);
              setAddOpen(true);
            }}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add Adjustment
          </Button>
        </div>
      </div>

      <Card className="overflow-hidden">
        <div className="table-wrapper" tabIndex={0} role="region" aria-label="Monthly adjustments">
          <table className="text-left text-sm">
            <thead className="border-b border-google-border text-xs uppercase text-google-textMuted">
              <tr>
                <th scope="col" className="px-4 py-3">
                  Employee
                </th>
                <th scope="col" className="px-4 py-3">
                  Type
                </th>
                <th scope="col" className="px-4 py-3">
                  Description
                </th>
                <th scope="col" className="px-4 py-3 text-right">
                  Amount (₹)
                </th>
                <th scope="col" className="px-4 py-3">
                  Statutory Flags
                </th>
                <th scope="col" className="px-4 py-3">
                  Action
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-google-border bg-google-surface">
              {isLoading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-google-textMuted">
                    Loading adjustments...
                  </td>
                </tr>
              ) : adjustments.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-google-textMuted">
                    No monthly adjustments entered for this period.
                  </td>
                </tr>
              ) : (
                adjustments.map((a) => (
                  <tr key={a.id}>
                    <td className="px-4 py-3">
                      <span className="font-mono text-xs text-google-textMuted">
                        {a.employeeCode}
                      </span>{' '}
                      <span className="font-medium">{a.employeeName}</span>
                    </td>
                    <td className="px-4 py-3">
                      <StatusPill tone="blue">{a.type}</StatusPill>
                    </td>
                    <td className="px-4 py-3 text-google-textMuted">{a.description}</td>
                    <td className="px-4 py-3 text-right font-mono font-semibold">₹{a.amount}</td>
                    <td className="px-4 py-3">
                      <div className="flex gap-1">
                        {a.countsForEpf && <StatusPill tone="blue">EPF</StatusPill>}
                        {a.countsForEsi && <StatusPill tone="amber">ESI</StatusPill>}
                        {a.countsForPt && <StatusPill tone="neutral">PT</StatusPill>}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      {!isLocked && (
                        <button
                          type="button"
                          onClick={() => deleteMutation.mutate(a.id)}
                          aria-label="Delete adjustment"
                          className="inline-flex h-8 w-8 items-center justify-center rounded-full text-google-red hover:bg-google-redSoft"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <div className="flex flex-wrap justify-between gap-3">
        <Link to="/attendance" className="flow-link">← Attendance</Link>
        <Link to="/payroll" className="flow-link">Continue to Payroll Run →</Link>
      </div>

      <ModalDialog open={addOpen} onClose={() => setAddOpen(false)} title="Add Monthly Adjustment">
        {errorMsg && (
          <div role="alert" className="mb-4 rounded-xl bg-google-redSoft p-3 text-sm text-google-red">
            {errorMsg}
          </div>
        )}
        <form
          onSubmit={form.handleSubmit((v) => createMutation.mutate(v))}
          className="space-y-4"
        >
          <div>
            <label htmlFor="adj-emp" className="mb-1 block text-xs font-medium">
              Employee
            </label>
            <select
              id="adj-emp"
              className="w-full rounded-lg border border-google-border bg-google-surface px-3 py-2 text-sm text-google-text"
              {...form.register('employeeId')}
            >
              {employees.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.employeeCode} — {e.name}
                </option>
              ))}
            </select>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="adj-type" className="mb-1 block text-xs font-medium">
                Type
              </label>
              <select
                id="adj-type"
                className="w-full rounded-lg border border-google-border bg-google-surface px-3 py-2 text-sm text-google-text"
                {...form.register('type')}
              >
                {ADJUSTMENT_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="adj-amt" className="mb-1 block text-xs font-medium">
                Amount (₹)
              </label>
              <Input id="adj-amt" placeholder="1500.00" {...form.register('amount')} />
            </div>
          </div>
          <div>
            <label htmlFor="adj-desc" className="mb-1 block text-xs font-medium">
              Description
            </label>
            <Input id="adj-desc" {...form.register('description')} />
          </div>
          <div className="flex flex-wrap gap-4 text-sm">
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" {...form.register('countsForEpf')} />
              Counts for EPF
            </label>
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" {...form.register('countsForEsi')} />
              Counts for ESI
            </label>
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" {...form.register('countsForPt')} />
              Counts for PT
            </label>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setAddOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={createMutation.isPending}>
              Save Adjustment
            </Button>
          </div>
        </form>
      </ModalDialog>

      <ModalDialog
        open={importOpen}
        onClose={() => setImportOpen(false)}
        title="Bulk Import Monthly Adjustments"
      >
        <div className="space-y-4 text-sm">
          <p className="text-google-textMuted">
            Upload an `.xlsx`/`.xls`/`.csv` with columns: <code>employee_code</code>,{' '}
            <code>type</code>, <code>description</code>, <code>amount</code>,{' '}
            <code>counts_for_epf</code>, <code>counts_for_esi</code>, <code>counts_for_pt</code>.
          </p>
          <input
            type="file"
            accept=".xlsx,.xls,.csv"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            className="block w-full text-xs text-google-text"
          />
          {errorMsg && (
            <div role="alert" className="rounded-xl bg-google-redSoft p-3 text-google-red">
              {errorMsg}
            </div>
          )}
          {importResult && (
            <div className="space-y-2 rounded-2xl border border-google-border bg-google-canvas p-4">
              <div className="flex gap-2">
                <StatusPill tone="neutral">Total: {importResult.totalRows}</StatusPill>
                <StatusPill tone="green">Imported: {importResult.importedCount}</StatusPill>
                <StatusPill tone={importResult.skippedCount > 0 ? 'red' : 'neutral'}>
                  Errors: {importResult.skippedCount}
                </StatusPill>
              </div>
              {importResult.errors.length > 0 && (
                <ul className="max-h-36 space-y-1 overflow-y-auto text-xs text-google-red">
                  {importResult.errors.map((err, i) => (
                    <li key={i}>
                      Row {err.rowNumber} ({err.employeeCode ?? 'N/A'}): {err.errors.join('; ')}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setImportOpen(false)}>
              Close
            </Button>
            <Button
              disabled={!file || importMutation.isPending}
              onClick={() => file && importMutation.mutate(file)}
            >
              {importMutation.isPending ? 'Importing...' : 'Run Import'}
            </Button>
          </div>
        </div>
      </ModalDialog>
    </div>
  );
}
