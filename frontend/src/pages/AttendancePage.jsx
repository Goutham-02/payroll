import { ESIC_ZERO_WAGE_REASON_CODES } from '@payroll/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useBeforeUnload, useBlocker, useSearchParams } from 'react-router-dom';
import { Pencil, Save, Upload } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { ModalDialog } from '../components/ui/ModalDialog';
import { Button, Card, Input, StatusPill } from '../components/ui/Primitives';
import { useAuth } from '../hooks/useAuth';
import { useWorkspace } from '../hooks/useWorkspace';
import { ApiClientError, apiRequest } from '../lib/apiClient';
import { formatPayrollPeriod } from '../lib/payrollWorkflow';

const attendanceFields = [
  ['presentDays', 'Present days'],
  ['paidLeaveDays', 'Paid leave'],
  ['weeklyOffDays', 'Weekly off'],
  ['holidayDays', 'Holidays'],
  ['otHours', 'Overtime hours'],
];

const totalFields = [...attendanceFields.map(([field]) => field), 'payableDays', 'ncpDays'];

function selectDays(event) {
  event.currentTarget.select();
}

function handlePresentDaysTab(event) {
  if (event.key !== 'Tab' || event.ctrlKey || event.altKey || event.metaKey) return;

  const row = event.currentTarget.closest('tr');
  const adjacentRow = event.shiftKey ? row.previousElementSibling : row.nextElementSibling;
  const input = adjacentRow?.querySelector('input[name="presentDays"]:enabled');
  if (!input) return;

  event.preventDefault();
  input.focus();
}

export function AttendancePage() {
  const { selectedCompanyId, selectedMonth, selectedYear } = useWorkspace();
  const [params] = useSearchParams();
  const employeeId = params.get('employee');
  // A draft, edit permission and import preview belong to just one view.
  return (
    <AttendanceGrid
      key={JSON.stringify([selectedCompanyId, selectedYear, selectedMonth, employeeId])}
      employeeId={employeeId}
    />
  );
}

function AttendanceGrid({ employeeId }) {
  const { selectedCompanyId, selectedMonth, selectedYear, companies, registerChangeGuard } =
    useWorkspace();
  const { user } = useAuth();
  const canEdit = ['ADMIN', 'CONSULTANT', 'DATA_ENTRY'].includes(user.role);
  const queryClient = useQueryClient();

  const [editing, setEditing] = useState(false);
  const [discardOpen, setDiscardOpen] = useState(false);
  const [editedRows, setEditedRows] = useState(null);
  const dirty = editedRows !== null;
  const [saveBanner, setSaveBanner] = useState(null);
  const [errorMsg, setErrorMsg] = useState(null);
  const [workspaceChange, setWorkspaceChange] = useState(null);
  const blocker = useBlocker(
    useCallback(
      ({ currentLocation, nextLocation }) =>
        dirty &&
        (currentLocation.pathname !== nextLocation.pathname ||
          currentLocation.search !== nextLocation.search),
      [dirty],
    ),
  );
  const confirmChange = blocker.state === 'blocked' || Boolean(workspaceChange);
  const firm = companies.find((company) => company.id === selectedCompanyId);
  const period = formatPayrollPeriod(selectedMonth, selectedYear);

  useBeforeUnload(
    useCallback(
      (event) => {
        if (dirty) {
          event.preventDefault();
          event.returnValue = true;
        }
      },
      [dirty],
    ),
  );

  useEffect(() => {
    if (!dirty) return undefined;
    return registerChangeGuard((change) => {
      setErrorMsg(null);
      setWorkspaceChange(() => change);
    });
  }, [dirty, registerChangeGuard]);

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

  const { data, isLoading, isFetching, isError, refetch } = useQuery({
    queryKey: ['attendance-grid', selectedCompanyId, selectedMonth, selectedYear],
    queryFn: () =>
      apiRequest(
        `/companies/${selectedCompanyId}/attendance?month=${selectedMonth}&year=${selectedYear}`,
      ),
    enabled: Boolean(selectedCompanyId),
    refetchOnMount: 'always',
  });

  const rows = editedRows ?? data?.rows ?? [];
  const visibleRows = employeeId ? rows.filter((row) => row.employeeId === employeeId) : rows;
  const daysInMonth = data?.daysInMonth ?? 30;
  const basisDays = data?.basisDays ?? daysInMonth;
  const isLocked = data?.runStatus === 'LOCKED';

  const needsEdit = data?.hasSavedAttendance && !editing;
  const canModify = canEdit && !isLocked && data && !isError && !isFetching;

  const cancelEditing = () => {
    setEditedRows(null);
    setEditing(false);
    setDiscardOpen(false);
    setErrorMsg(null);
  };

  const refreshAttendance = async () => {
    cancelEditing();
    await Promise.all([
      ...['attendance-grid', 'payroll-run', 'reports'].map((key) =>
        queryClient.invalidateQueries({
          queryKey: [key, selectedCompanyId, selectedMonth, selectedYear],
        }),
      ),
      queryClient.invalidateQueries({ queryKey: ['payroll-pending', selectedMonth, selectedYear] }),
    ]);
  };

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
      if (res.importedCount > 0) await refreshAttendance();
    },
    onError: (err) => {
      if (err.code === 'RUN_LOCKED') void refetch();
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
            ...(r.lopIsExplicit ? { lopDays: Number(r.lopDays) } : {}),
            otHours: Number(r.otHours || 0),
            esiZeroWageReasonCode: r.esiZeroWageReasonCode || '',
          })),
        }),
      }),
    onSuccess: async (res) => {
      setSaveBanner(`Saved ${res.savedCount} attendance entries.`);
      setErrorMsg(null);
      await refreshAttendance();
    },
    onError: (err) => {
      if (err.code === 'RUN_LOCKED') void refetch();
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Failed to save attendance');
    },
  });
  const saving = saveGridMutation.isPending;
  const busy = saving || importMutation.isPending;
  const writable = canModify && !needsEdit && !busy;
  const canSave = writable && visibleRows.length > 0;

  const updateCell = (empId, field, value) => {
    if (!writable) return;
    if (field === 'presentDays') {
      if (value.startsWith('.')) value = '0' + value;
      if (!/^\d*(?:\.\d{0,2})?$/.test(value)) return;
    }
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
        const lop = next.lopIsExplicit
          ? Number(next.lopDays)
          : payable === daysInMonth
            ? 0
            : Math.max(0, basisDays - payable);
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

  const stayOnAttendance = () => {
    if (saving) return;
    blocker.reset?.();
    setWorkspaceChange(null);
  };

  const leaveAttendance = () => {
    if (blocker.state === 'blocked') blocker.proceed();
    else workspaceChange?.();
    setWorkspaceChange(null);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-google-text">Attendance</h1>
          <p className="mt-1 text-sm text-google-textMuted">
            {period}
            {data && ` · ${daysInMonth} calendar days · Pay is based on ${basisDays} days`}
            {!isLocked && data && (needsEdit || !canEdit) && (
              <>
                {' '}
                · <StatusPill tone="neutral">Read only</StatusPill>
              </>
            )}
            {isLocked && (
              <>
                {' '}
                · <StatusPill tone="green">Locked · read only</StatusPill>
              </>
            )}
          </p>
        </div>
        {canEdit && data && visibleRows.length > 0 && (
          <div className="flex flex-wrap items-center gap-2.5">
            {dirty && (
              <span role="status" className="text-sm font-medium text-google-amber">
                Unsaved changes
              </span>
            )}
            {(editing || dirty) && (
              <Button
                variant="secondary"
                disabled={busy}
                onClick={() => (dirty ? setDiscardOpen(true) : cancelEditing())}
              >
                Cancel
              </Button>
            )}
            {!isLocked &&
              (needsEdit ? (
                <Button
                  disabled={!canModify || busy}
                  onClick={() => {
                    setEditing(true);
                    setSaveBanner(null);
                    setErrorMsg(null);
                  }}
                >
                  <Pencil size={16} aria-hidden="true" />
                  Edit attendance
                </Button>
              ) : (
                <>
                  {!employeeId && (
                    <Button
                      variant="secondary"
                      disabled={!writable || dirty}
                      title={dirty ? 'Save or cancel your changes before importing' : undefined}
                      onClick={() => {
                        setErrorMsg(null);
                        setSaveBanner(null);
                        setFile(null);
                        setPreviewData(null);
                        setImportResult(null);
                        setImportOpen(true);
                      }}
                    >
                      <Upload className="h-4 w-4" aria-hidden="true" />
                      Import attendance
                    </Button>
                  )}
                  <Button
                    disabled={!canSave}
                    onClick={() => {
                      setErrorMsg(null);
                      saveGridMutation.mutate();
                    }}
                  >
                    <Save className="h-4 w-4" aria-hidden="true" />
                    {saving ? 'Saving…' : 'Save attendance'}
                  </Button>
                </>
              ))}
          </div>
        )}
      </div>

      {saveBanner && (
        <div
          role="status"
          className="rounded-xl bg-google-greenSoft px-4 py-3 text-sm text-google-green"
        >
          {saveBanner}
        </div>
      )}
      {errorMsg && !confirmChange && !importOpen && (
        <div
          role="alert"
          className="rounded-xl bg-google-redSoft px-4 py-3 text-sm text-google-red"
        >
          {errorMsg}
        </div>
      )}

      {isError && (
        <Card className="flex flex-wrap items-center gap-3 p-4">
          <p role="alert" className="text-sm text-google-red">
            Couldn’t load attendance for this firm and period.
          </p>
          <Button variant="secondary" onClick={() => refetch()}>
            Retry
          </Button>
        </Card>
      )}
      {!selectedCompanyId ? (
        <p className="text-sm text-google-textMuted">Select a client firm to view attendance.</p>
      ) : isLoading ? (
        <p role="status" className="text-sm text-google-textMuted">
          Loading attendance…
        </p>
      ) : data && visibleRows.length === 0 ? (
        <Card className="p-5 text-sm text-google-textMuted">
          {employeeId
            ? 'This employee has no attendance row for the selected firm and period.'
            : 'No active employees found for this firm.'}
        </Card>
      ) : (
        data && (
          <Card className="overflow-hidden">
            <p className="border-b border-google-border px-3 py-2 text-xs text-google-textMuted sm:hidden">
              Scroll across for more attendance fields.
            </p>
            <div
              className="table-wrapper attendance-grid max-h-[68dvh]"
              tabIndex={0}
              role="region"
              aria-labelledby="att-grid-caption"
            >
              <table className="text-left text-sm">
                <caption id="att-grid-caption" className="visually-hidden">
                  Monthly attendance and NCP days
                </caption>
                <thead className="border-b border-google-border text-xs uppercase text-google-textMuted">
                  <tr>
                    <th scope="col" className="attendance-employee px-3 py-3">
                      Employee
                    </th>
                    {attendanceFields.map(([field, label]) => (
                      <th key={field} scope="col" className="px-3 py-3">
                        {label}
                      </th>
                    ))}
                    <th scope="col" className="px-3 py-3">
                      Payable
                    </th>
                    <th scope="col" className="px-3 py-3">
                      NCP days
                    </th>
                    <th scope="col" className="px-3 py-3">
                      Zero-Wage Reason
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-google-border bg-google-surface">
                  {visibleRows.map((r) => {
                    const exceeds = Number(r.payableDays) > daysInMonth;
                    return (
                      <tr key={r.employeeId} className={exceeds ? 'bg-google-redSoft' : ''}>
                        <th
                          scope="row"
                          className="attendance-employee break-words bg-google-surface px-3 py-2 font-medium"
                        >
                          {r.employeeName}
                          <span className="block font-mono text-xs text-google-textMuted">
                            {r.employeeCode}
                          </span>
                          {data.hasSavedAttendance && !r.isSaved && (
                            <span className="block text-xs text-google-amber">Not saved</span>
                          )}
                        </th>
                        {attendanceFields.map(([field, label]) => (
                          <td key={field} className="px-2 py-2">
                            <input
                              name={field}
                              {...(field === 'presentDays'
                                ? {
                                    type: 'text',
                                    inputMode: 'decimal',
                                    onFocus: selectDays,
                                    onClick: selectDays,
                                    onKeyDown: handlePresentDaysTab,
                                  }
                                : { type: 'number', step: '0.5', min: '0' })}
                              aria-label={`${label} for ${r.employeeName} (${r.employeeCode})`}
                              disabled={!writable}
                              value={r[field]}
                              onChange={(e) => updateCell(r.employeeId, field, e.target.value)}
                              className="w-20 rounded-lg border border-google-border bg-google-surface px-2 py-1 text-right font-mono text-xs text-google-text"
                            />
                          </td>
                        ))}
                        <td className="px-3 py-2 font-mono text-xs font-semibold">
                          <span className={exceeds ? 'text-google-red' : 'text-google-green'}>
                            {r.payableDays}
                          </span>
                        </td>
                        <td className="px-3 py-2 font-mono text-xs text-google-textMuted">
                          {r.ncpDays}
                        </td>
                        <td className="px-2 py-2">
                          <select
                            aria-label={`Zero-wage reason for ${r.employeeName} (${r.employeeCode})`}
                            disabled={!writable}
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
                  })}
                </tbody>
                <tfoot className="bg-google-surfaceAlt text-xs font-semibold text-google-text">
                  <tr className="[&>*]:border-t [&>*]:border-google-border [&>*]:px-3 [&>*]:py-3">
                    <th scope="row" className="attendance-employee bg-google-surfaceAlt">
                      Total ({visibleRows.length}{' '}
                      {visibleRows.length === 1 ? 'employee' : 'employees'})
                    </th>
                    {totalFields.map((field) => (
                      <td key={field} className="font-mono">
                        {visibleRows
                          .reduce((sum, row) => sum + Number(row[field] || 0), 0)
                          .toFixed(2)}
                      </td>
                    ))}
                    <td />
                  </tr>
                </tfoot>
              </table>
            </div>
          </Card>
        )
      )}

      {data && (
        <div className="flex flex-wrap justify-between gap-2">
          <Link className="flow-link" to="/adjustments">
            Review adjustments
          </Link>
          <Link className="flow-link" to="/payroll">
            Continue to payroll run →
          </Link>
        </div>
      )}

      <ModalDialog
        open={discardOpen}
        onClose={() => setDiscardOpen(false)}
        title="Discard attendance changes?"
        maxWidthClass="max-w-lg"
      >
        <p className="text-sm text-google-textMuted">
          Your unsaved edits for {firm?.name} in {period} will be lost.
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setDiscardOpen(false)}>
            Keep changes
          </Button>
          <Button variant="danger" onClick={cancelEditing}>
            Discard changes
          </Button>
        </div>
      </ModalDialog>

      <ModalDialog
        open={confirmChange}
        onClose={stayOnAttendance}
        title="Unsaved attendance changes"
        maxWidthClass="max-w-lg"
      >
        <p className="text-sm text-google-textMuted">
          Save your edits for {firm?.name ?? 'this firm'} in {period} before continuing?
        </p>
        {errorMsg && (
          <p role="alert" className="mt-3 text-sm text-google-red">
            {errorMsg}
          </p>
        )}
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <Button variant="secondary" disabled={saving} onClick={stayOnAttendance}>
            Stay here
          </Button>
          {dirty && (
            <Button
              variant="ghost"
              disabled={saving}
              onClick={() => {
                setEditedRows(null);
                leaveAttendance();
              }}
            >
              Discard changes
            </Button>
          )}
          <Button
            disabled={saving || (dirty && !canSave)}
            onClick={() => {
              if (!dirty) leaveAttendance();
              else {
                setErrorMsg(null);
                saveGridMutation.mutate(undefined, { onSuccess: leaveAttendance });
              }
            }}
          >
            {saving ? 'Saving…' : dirty ? 'Save and continue' : 'Continue'}
          </Button>
        </div>
      </ModalDialog>

      <ModalDialog
        open={importOpen}
        onClose={() => {
          if (!importMutation.isPending && !previewMutation.isPending) setImportOpen(false);
        }}
        title="Import attendance"
      >
        <div className="space-y-4 text-sm">
          {errorMsg && (
            <p role="alert" className="text-google-red">
              {errorMsg}
            </p>
          )}
          <fieldset disabled={!writable || previewMutation.isPending} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label htmlFor="att-file" className="mb-1 block text-xs font-medium">
                  Excel / CSV File
                </label>
                <input
                  id="att-file"
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  disabled={previewMutation.isPending || importMutation.isPending}
                  onChange={(e) => {
                    const f = e.target.files?.[0] ?? null;
                    setErrorMsg(null);
                    setPreviewData(null);
                    setImportResult(null);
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
                  disabled={previewMutation.isPending || importMutation.isPending}
                  value={headerRowIndex}
                  onChange={(e) => {
                    setHeaderRowIndex(Number(e.target.value) || 1);
                    setPreviewData(null);
                  }}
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
          </fieldset>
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
            <Button
              variant="secondary"
              disabled={importMutation.isPending || previewMutation.isPending}
              onClick={() => setImportOpen(false)}
            >
              Close
            </Button>
            {file && !previewData && (
              <Button
                variant="secondary"
                disabled={!writable || previewMutation.isPending}
                onClick={() => {
                  setErrorMsg(null);
                  previewMutation.mutate(file);
                }}
              >
                {previewMutation.isPending ? 'Reading file…' : 'Preview file'}
              </Button>
            )}
            <Button
              disabled={
                !writable ||
                !file ||
                !previewData ||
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
