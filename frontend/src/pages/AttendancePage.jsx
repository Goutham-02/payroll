import { ESIC_ZERO_WAGE_REASON_CODES } from '@payroll/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Save, Upload } from 'lucide-react';
import { useState } from 'react';
import { ModalDialog } from '../components/ui/ModalDialog';
import { Button, Card, Input, StatusPill } from '../components/ui/Primitives';
import { useWorkspace } from '../hooks/useWorkspace';
import { ApiClientError, apiRequest } from '../lib/apiClient';

export function AttendancePage() {
  const { selectedCompanyId, selectedMonth, selectedYear } = useWorkspace();
  const queryClient = useQueryClient();

  const navigate = useNavigate();
  const [params] = useSearchParams();
  const employeeId = params.get('employee');
  const [editedRows, setEditedRows] = useState(null);
  const dirty = editedRows !== null;
  const [saveBanner, setSaveBanner] = useState(null);
  const [errorMsg, setErrorMsg] = useState(null);

  // Import + Mapping modal state
  const [importOpen, setImportOpen] = useState(false);
  const [file, setFile] = useState(null);
  const [headerRowIndex, setHeaderRowIndex] = useState(1);
  const [previewData, setPreviewData] = useState(null);
  const [mapping, setMapping] = useState({
    employeeCode: '',
    presentDays: '',
    paidLeaveDays: '',
    weeklyOffDays: '',
    holidayDays: '',
    lopDays: '',
    otHours: '',
    esiZeroWageReasonCode: '',
  });
  const [saveTemplateName, setSaveTemplateName] = useState('Default Monthly Sheet');
  const [importResult, setImportResult] = useState(null);

  const { data, isLoading } = useQuery({
    queryKey: ['attendance-grid', selectedCompanyId, selectedMonth, selectedYear],
    queryFn: () =>
      apiRequest(
        `/companies/${selectedCompanyId}/attendance?month=${selectedMonth}&year=${selectedYear}`,
      ),
    enabled: Boolean(selectedCompanyId),
  });

  const rows = editedRows ?? data?.rows ?? [];
  const visibleRows = employeeId ? rows.filter((row) => row.employeeId === employeeId) : rows;
  const daysInMonth = data?.daysInMonth ?? 30;
  const basisDays = data?.basisDays ?? daysInMonth;
  const isLocked = data?.runStatus === 'LOCKED';

  const previewMutation = useMutation({
    mutationFn: (selectedFile) => {
      const formData = new FormData();
      formData.append('file', selectedFile);
      formData.append('headerRowIndex', String(headerRowIndex));
      return apiRequest(`/companies/${selectedCompanyId}/attendance/preview`, {
        method: 'POST',
        body: formData,
      });
    },
    onSuccess: (res) => {
      setPreviewData(res);
      setImportResult(null);
      const savedMap = res.defaultTemplate?.columnMapping ?? {};
      const headers = res.headers ?? [];
      const guess = (savedKey, candidates) => {
        if (savedKey && headers.includes(savedKey)) return savedKey;
        return (
          headers.find((h) => candidates.some((c) => h.toLowerCase().includes(c.toLowerCase()))) ??
          ''
        );
      };
      setMapping({
        employeeCode: guess(savedMap.employeeCode, ['emp', 'code', 'id']),
        presentDays: guess(savedMap.presentDays, ['present', 'worked', 'days']),
        paidLeaveDays: guess(savedMap.paidLeaveDays, ['leave', 'pl']),
        weeklyOffDays: guess(savedMap.weeklyOffDays, ['wo', 'weekly']),
        holidayDays: guess(savedMap.holidayDays, ['holiday', 'ph']),
        lopDays: guess(savedMap.lopDays, ['lop', 'absent']),
        otHours: guess(savedMap.otHours, ['ot', 'overtime']),
        esiZeroWageReasonCode: guess(savedMap.esiZeroWageReasonCode, ['reason', 'esi']),
      });
    },
    onError: (err) => {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Preview failed');
    },
  });

  const importMutation = useMutation({
    mutationFn: () => {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('month', String(selectedMonth));
      formData.append('year', String(selectedYear));
      formData.append('headerRowIndex', String(headerRowIndex));
      formData.append('columnMapping', JSON.stringify(mapping));
      if (saveTemplateName.trim()) {
        formData.append('saveTemplateName', saveTemplateName.trim());
      }
      return apiRequest(`/companies/${selectedCompanyId}/attendance/import`, {
        method: 'POST',
        body: formData,
      });
    },
    onSuccess: async (res) => {
      setImportResult(res);
      void queryClient.invalidateQueries({ queryKey: ['reports', selectedCompanyId, selectedMonth, selectedYear] });
      await queryClient.invalidateQueries({
        queryKey: ['attendance-grid', selectedCompanyId, selectedMonth, selectedYear],
      });
      setEditedRows(null);
    },
    onError: (err) => {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Attendance import failed');
    },
  });

  const saveGridMutation = useMutation({
    mutationFn: () =>
      apiRequest(`/companies/${selectedCompanyId}/attendance`, {
        method: 'PUT',
        body: JSON.stringify({
          month: selectedMonth,
          year: selectedYear,
          entries: visibleRows.map((r) => ({
            employeeId: r.employeeId,
            presentDays: Number(r.presentDays || 0),
            paidLeaveDays: Number(r.paidLeaveDays || 0),
            weeklyOffDays: Number(r.weeklyOffDays || 0),
            holidayDays: Number(r.holidayDays || 0),
            otHours: Number(r.otHours || 0),
            esiZeroWageReasonCode: r.esiZeroWageReasonCode || '',
          })),
        }),
      }),
    onSuccess: async (res) => {
      void queryClient.invalidateQueries({ queryKey: ['reports', selectedCompanyId, selectedMonth, selectedYear] });
      setSaveBanner(`Saved ${res.savedCount} attendance entries.`);
      setErrorMsg(null);
      await queryClient.invalidateQueries({
        queryKey: ['attendance-grid', selectedCompanyId, selectedMonth, selectedYear],
      });
      setEditedRows(null);
    },
    onError: (err) => {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Failed to save attendance');
    },
  });

  const updateCell = (empId, field, value) => {
    setSaveBanner(null);
    setEditedRows((prev) =>
      (prev ?? rows).map((row) => {
        if (row.employeeId !== empId) return row;
        const next = { ...row, [field]: value };
        const p = Number(next.presentDays || 0);
        const pl = Number(next.paidLeaveDays || 0);
        const wo = Number(next.weeklyOffDays || 0);
        const h = Number(next.holidayDays || 0);
        const payable = p + pl + (data?.weeklyOffPolicy === 'UNPAID' ? 0 : wo) + h;
        const lop = Math.max(0, basisDays - payable);
        const ncp = payable <= 0 ? daysInMonth : lop;
        return {
          ...next,
          payableDays: payable.toFixed(2),
          lopDays: lop.toFixed(2),
          ncpDays: ncp.toFixed(2),
        };
      }),
    );
  };

  const continueTo = (path) => {
    if (dirty) saveGridMutation.mutate(undefined, { onSuccess: () => navigate(path) });
    else navigate(path);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-google-text">
            Attendance
          </h1>
          <p className="mt-1 text-sm text-google-textMuted">
            Period: {String(selectedMonth).padStart(2, '0')}/{selectedYear} · Calendar days:{' '}
            {daysInMonth} · Wage basis: {basisDays} days · Run status:{' '}
            <StatusPill tone={isLocked ? 'red' : 'blue'}>{data?.runStatus ?? 'DRAFT'}</StatusPill>
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <Button
            variant="secondary"
            disabled={isLocked || saveGridMutation.isPending || importMutation.isPending}
            onClick={() => {
              setErrorMsg(null);
              setPreviewData(null);
              setImportResult(null);
              setImportOpen(true);
            }}
          >
            <Upload className="h-4 w-4" aria-hidden="true" />
            Upload & Map File
          </Button>
          <Button
            disabled={isLocked || visibleRows.length === 0 || saveGridMutation.isPending}
            onClick={() => saveGridMutation.mutate()}
          >
            <Save className="h-4 w-4" aria-hidden="true" />
            {saveGridMutation.isPending ? 'Saving...' : 'Save Attendance'}
          </Button>
        </div>
      </div>

      {saveBanner && (
        <div role="status" className="rounded-xl bg-google-greenSoft px-4 py-3 text-sm text-google-green">
          {saveBanner}
        </div>
      )}
      {errorMsg && (
        <div role="alert" className="rounded-xl bg-google-redSoft px-4 py-3 text-sm text-google-red">
          {errorMsg}
        </div>
      )}

      <Card className="overflow-hidden">
        <div
          className="table-wrapper max-h-[68dvh]"
          tabIndex={0}
          role="region"
          aria-labelledby="att-grid-caption"
        >
          <table className="text-left text-sm">
            <caption id="att-grid-caption" className="visually-hidden">
              Editable monthly attendance and LOP grid
            </caption>
            <thead className="border-b border-google-border text-xs uppercase text-google-textMuted">
              <tr>
                <th scope="col" className="px-3 py-3">
                  Code
                </th>
                <th scope="col" className="px-3 py-3">
                  Employee
                </th>
                <th scope="col" className="px-3 py-3">
                  Present
                </th>
                <th scope="col" className="px-3 py-3">
                  Paid Leave
                </th>
                <th scope="col" className="px-3 py-3">
                  Weekly Off
                </th>
                <th scope="col" className="px-3 py-3">
                  Holidays
                </th>
                <th scope="col" className="px-3 py-3">
                  OT Hrs
                </th>
                <th scope="col" className="px-3 py-3">
                  Payable
                </th>
                <th scope="col" className="px-3 py-3">
                  LOP / NCP
                </th>
                <th scope="col" className="px-3 py-3">
                  Zero-Wage Reason
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-google-border bg-google-surface">
              {isLoading ? (
                <tr>
                  <td colSpan={10} className="px-4 py-8 text-center text-google-textMuted">
                    Loading attendance grid...
                  </td>
                </tr>
              ) : visibleRows.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-4 py-8 text-center text-google-textMuted">
                    No active employees found for this company.
                  </td>
                </tr>
              ) : (
                visibleRows.map((r) => {
                  const exceeds = Number(r.payableDays) > daysInMonth;
                  return (
                    <tr key={r.employeeId} className={exceeds ? 'bg-google-redSoft' : ''}>
                      <td className="px-3 py-2 font-mono text-xs">{r.employeeCode}</td>
                      <td className="whitespace-nowrap px-3 py-2 font-medium">{r.employeeName}</td>
                      {['presentDays', 'paidLeaveDays', 'weeklyOffDays', 'holidayDays', 'otHours'].map(
                        (field) => (
                          <td key={field} className="px-2 py-2">
                            <input
                              type="number"
                              step="0.5"
                              min="0"
                              disabled={isLocked || saveGridMutation.isPending || importMutation.isPending}
                              value={r[field]}
                              onChange={(e) => updateCell(r.employeeId, field, e.target.value)}
                              className="w-20 rounded-lg border border-google-border bg-google-surface px-2 py-1 text-right font-mono text-xs text-google-text"
                            />
                          </td>
                        ),
                      )}
                      <td className="px-3 py-2 font-mono text-xs font-semibold">
                        <span className={exceeds ? 'text-google-red' : 'text-google-green'}>
                          {r.payableDays}
                        </span>
                      </td>
                      <td className="px-3 py-2 font-mono text-xs text-google-textMuted">
                        {r.lopDays}
                      </td>
                      <td className="px-2 py-2">
                        <select
                          disabled={isLocked || saveGridMutation.isPending || importMutation.isPending}
                          value={r.esiZeroWageReasonCode ?? ''}
                          onChange={(e) =>
                            updateCell(r.employeeId, 'esiZeroWageReasonCode', e.target.value)
                          }
                          className="w-36 rounded-lg border border-google-border bg-google-surface px-2 py-1 text-xs text-google-text"
                        >
                          <option value="">—</option>
                          {ESIC_ZERO_WAGE_REASON_CODES.map((rc) => (
                            <option key={rc.code} value={rc.code}>
                              {rc.code} - {rc.label}
                            </option>
                          ))}
                        </select>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <div className="flex flex-wrap justify-between gap-2">
        <Button variant="secondary" disabled={saveGridMutation.isPending || !selectedCompanyId} onClick={() => continueTo('/adjustments')}>
          {dirty ? 'Save and review adjustments' : 'Review adjustments'}
        </Button>
        <Button disabled={saveGridMutation.isPending || !selectedCompanyId} onClick={() => continueTo('/payroll')}>
          {dirty ? 'Save and continue to Payroll Run' : 'Continue to Payroll Run'} →
        </Button>
      </div>

      <ModalDialog
        open={importOpen}
        onClose={() => setImportOpen(false)}
        title="Upload & Map Attendance File"
      >
        <div className="space-y-4 text-sm">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label htmlFor="att-file" className="mb-1 block text-xs font-medium">
                Excel / CSV File
              </label>
              <input
                id="att-file"
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={(e) => {
                  const f = e.target.files?.[0] ?? null;
                  setFile(f);
                  if (f) previewMutation.mutate(f);
                }}
                className="block w-full text-xs text-google-text"
              />
            </div>
            <div>
              <label htmlFor="att-hdr-row" className="mb-1 block text-xs font-medium">
                Header Row #
              </label>
              <Input
                id="att-hdr-row"
                type="number"
                min="1"
                value={headerRowIndex}
                onChange={(e) => setHeaderRowIndex(Number(e.target.value) || 1)}
              />
            </div>
          </div>

          {previewData && (
            <div className="space-y-4 rounded-2xl border border-google-border bg-google-canvas p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase text-google-textMuted">
                  Column Mapping ({previewData.totalDataRows} rows detected)
                </span>
                {previewData.defaultTemplate && (
                  <StatusPill tone="blue">
                    Auto-mapped from: {previewData.defaultTemplate.name}
                  </StatusPill>
                )}
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                {[
                  ['employeeCode', 'Employee Code *'],
                  ['presentDays', 'Present Days *'],
                  ['paidLeaveDays', 'Paid Leave Days'],
                  ['weeklyOffDays', 'Weekly Off Days'],
                  ['holidayDays', 'Holiday Days'],
                  ['lopDays', 'LOP Days (optional)'],
                  ['otHours', 'OT Hours'],
                  ['esiZeroWageReasonCode', 'ESIC Zero-Wage Code'],
                ].map(([fieldKey, label]) => (
                  <div key={fieldKey}>
                    <label htmlFor={`map-${fieldKey}`} className="mb-1 block text-xs font-medium">
                      {label}
                    </label>
                    <select
                      id={`map-${fieldKey}`}
                      value={mapping[fieldKey]}
                      onChange={(e) =>
                        setMapping((prev) => ({ ...prev, [fieldKey]: e.target.value }))
                      }
                      className="w-full rounded-lg border border-google-border bg-google-surface px-2.5 py-1.5 text-xs text-google-text"
                    >
                      <option value="">-- Not mapped --</option>
                      {previewData.headers.map((h) => (
                        <option key={h} value={h}>
                          {h}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>

              <div>
                <label htmlFor="save-tpl" className="mb-1 block text-xs font-medium">
                  Save mapping template for next month (optional)
                </label>
                <Input
                  id="save-tpl"
                  value={saveTemplateName}
                  onChange={(e) => setSaveTemplateName(e.target.value)}
                />
              </div>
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
              disabled={
                !file ||
                !mapping.employeeCode ||
                !mapping.presentDays ||
                importMutation.isPending
              }
              onClick={() => importMutation.mutate()}
            >
              {importMutation.isPending ? 'Importing...' : 'Import Attendance'}
            </Button>
          </div>
        </div>
      </ModalDialog>
    </div>
  );
}
