import { Link, useSearchParams } from 'react-router-dom';
import { zodResolver } from '@hookform/resolvers/zod';
import { createEmployeeSchema, exitEmployeeSchema, updateEmployeeSchema } from '@payroll/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  useReactTable,
} from '@tanstack/react-table';
import { Pencil, Plus, Search, Upload, UserMinus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { ModalDialog } from '../components/ui/ModalDialog';
import { Button, Card, Input, StatusPill } from '../components/ui/Primitives';
import { useAuth } from '../hooks/useAuth';
import { useWorkspace } from '../hooks/useWorkspace';
import { ApiClientError, apiRequest } from '../lib/apiClient';
import { masterRollPath } from '../lib/navigation';

const columnHelper = createColumnHelper();

export function EmployeesPage() {
  const { user } = useAuth();
  const { selectedCompanyId } = useWorkspace();
  const queryClient = useQueryClient();

  const [params] = useSearchParams();
  const employeeId = params.get('employee');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [addOpen, setAddOpen] = useState(false);
  const [editTarget, setEditTarget] = useState(null);
  const [importOpen, setImportOpen] = useState(false);
  const [exitTarget, setExitTarget] = useState(null);
  const [importResult, setImportResult] = useState(null);
  const [selectedFile, setSelectedFile] = useState(null);
  const [errorMsg, setErrorMsg] = useState(null);

  const canWrite = user?.role !== 'VIEWER';

  const { data: employees = [], isLoading } = useQuery({
    queryKey: ['employees', selectedCompanyId, statusFilter, search],
    queryFn: () => {
      const params = new URLSearchParams();
      if (statusFilter) params.set('status', statusFilter);
      if (search.trim()) params.set('search', search.trim());
      const qs = params.toString() ? `?${params.toString()}` : '';
      return apiRequest(`/companies/${selectedCompanyId}/employees${qs}`);
    },
    enabled: Boolean(selectedCompanyId),
  });

  const { data: branches = [] } = useQuery({
    queryKey: ['branches', selectedCompanyId],
    queryFn: () => apiRequest(`/companies/${selectedCompanyId}/branches`),
    enabled: Boolean(selectedCompanyId),
  });

  const empForm = useForm({
    resolver: zodResolver(createEmployeeSchema),
    defaultValues: {
      gender: 'MALE',
      status: 'ACTIVE',
      pfApplicable: true,
      esiApplicable: false,
      pfOnActualWages: false,
      isInternationalWorker: false,
      ptApplicable: true,
    },
  });

  const editForm = useForm({
    resolver: zodResolver(updateEmployeeSchema),
  });

  const exitForm = useForm({
    resolver: zodResolver(exitEmployeeSchema),
  });

  const createMutation = useMutation({
    mutationFn: (payload) =>
      apiRequest(`/companies/${selectedCompanyId}/employees`, {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['employees', selectedCompanyId] });
      setAddOpen(false);
      empForm.reset();
    },
    onError: (err) => {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Failed to create employee');
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, data }) =>
      apiRequest(`/companies/${selectedCompanyId}/employees/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['employees', selectedCompanyId] });
      setEditTarget(null);
      editForm.reset();
    },
    onError: (err) => {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Failed to update employee');
    },
  });

  const exitMutation = useMutation({
    mutationFn: ({ id, data }) =>
      apiRequest(`/companies/${selectedCompanyId}/employees/${id}/exit`, {
        method: 'POST',
        body: JSON.stringify(data),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['employees', selectedCompanyId] });
      setExitTarget(null);
      exitForm.reset();
    },
    onError: (err) => {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Failed to process exit');
    },
  });

  const importMutation = useMutation({
    mutationFn: (file) => {
      const formData = new FormData();
      formData.append('file', file);
      return apiRequest(`/companies/${selectedCompanyId}/employees/import`, {
        method: 'POST',
        body: formData,
      });
    },
    onSuccess: (result) => {
      setImportResult(result);
      void queryClient.invalidateQueries({ queryKey: ['employees', selectedCompanyId] });
    },
    onError: (err) => {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Bulk import failed');
    },
  });

  const columns = useMemo(
    () => [
      columnHelper.accessor('employeeCode', {
        header: 'Code',
        cell: (info) => <span className="font-mono text-xs font-medium">{info.getValue()}</span>,
      }),
      columnHelper.accessor('name', {
        header: 'Employee Name',
        cell: (info) => <span className="font-medium text-google-text">{info.getValue()}</span>,
      }),
      columnHelper.accessor('doj', { header: 'DOJ' }),
      columnHelper.accessor('uan', {
        header: 'UAN',
        cell: (info) => <span className="font-mono text-xs">{info.getValue() ?? '—'}</span>,
      }),
      columnHelper.accessor('esiIpNumber', {
        header: 'ESIC IP',
        cell: (info) => <span className="font-mono text-xs">{info.getValue() ?? '—'}</span>,
      }),
      columnHelper.display({
        id: 'statutory',
        header: 'Coverage',
        cell: ({ row }) => (
          <div className="flex gap-1.5">
            {row.original.pfApplicable && <StatusPill tone="blue">PF</StatusPill>}
            {row.original.esiApplicable && <StatusPill tone="amber">ESI</StatusPill>}
          </div>
        ),
      }),
      columnHelper.accessor('status', {
        header: 'Status',
        cell: (info) => {
          const st = info.getValue();
          const tone = st === 'ACTIVE' ? 'green' : st === 'EXITED' ? 'red' : 'amber';
          return <StatusPill tone={tone}>{st}</StatusPill>;
        },
      }),
      columnHelper.display({
        id: 'actions',
        header: 'Actions',
        cell: ({ row }) => (
          <div className="flex items-center gap-1.5">
            <Link
              to={{
                pathname: `${masterRollPath}/salary-revisions`,
                search: new URLSearchParams({
                  ...Object.fromEntries(params),
                  employee: row.original.id,
                }).toString(),
              }}
              aria-label={`Salary history for ${row.original.name}`}
              className="rounded-full px-2.5 py-1 text-xs font-medium text-google-blueText hover:bg-google-blueSoft"
            >
              Salary history
            </Link>
            {canWrite && (
              <button
                type="button"
                onClick={() => {
                  const emp = row.original;
                  setErrorMsg(null);
                  editForm.reset({
                    branchId: emp.branchId ?? branches[0]?.id ?? '',
                    name: emp.name ?? '',
                    gender: emp.gender ?? 'MALE',
                    dob: emp.dob ?? '',
                    doj: emp.doj ?? '',
                    uan: emp.uan ?? '',
                    esiIpNumber: emp.esiIpNumber ?? '',
                    bankAccountNumber: emp.bankAccountNumber ?? '',
                    status: emp.status ?? 'ACTIVE',
                    pfApplicable: Boolean(emp.pfApplicable),
                    esiApplicable: Boolean(emp.esiApplicable),
                    pfOnActualWages: Boolean(emp.pfOnActualWages),
                    isInternationalWorker: Boolean(emp.isInternationalWorker),
                    ptApplicable: Boolean(emp.ptApplicable),
                  });
                  setEditTarget(emp);
                }}
                className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium text-google-blueText hover:bg-google-blueSoft"
              >
                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                Edit
              </button>
            )}
            {canWrite && row.original.status === 'ACTIVE' && (
              <button
                type="button"
                onClick={() => {
                  setErrorMsg(null);
                  setExitTarget(row.original);
                }}
                className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium text-google-red hover:bg-google-redSoft"
              >
                <UserMinus className="h-3.5 w-3.5" aria-hidden="true" />
                Exit
              </button>
            )}
          </div>
        ),
      }),
    ],
    [canWrite, branches, editForm, params],
  );

  const visibleEmployees = useMemo(
    () => (employeeId ? employees.filter((employee) => employee.id === employeeId) : employees),
    [employees, employeeId],
  );
  const table = useReactTable({
    data: visibleEmployees,
    columns,
    getCoreRowModel: getCoreRowModel(),
  });

  return (
    <div className="space-y-6">
      {canWrite && (
        <div className="flex flex-wrap justify-end gap-2.5">
          <Button
            variant="secondary"
            onClick={() => {
              setErrorMsg(null);
              setImportResult(null);
              setImportOpen(true);
            }}
          >
            <Upload className="h-4 w-4" aria-hidden="true" />
            Import Employees
          </Button>
          <Button
            onClick={() => {
              setErrorMsg(null);
              if (branches[0]) {
                empForm.setValue('branchId', branches[0].id);
              }
              setAddOpen(true);
            }}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add Employee
          </Button>
        </div>
      )}

      <Card className="p-4">
        <search className="flex flex-wrap items-center gap-3">
          <div className="relative min-w-[240px] flex-1">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-google-textMuted"
              aria-hidden="true"
            />
            <label htmlFor="emp-search" className="visually-hidden">
              Search employees
            </label>
            <Input
              id="emp-search"
              type="search"
              placeholder="Search by employee code, name, or ESIC IP..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9"
            />
          </div>
          <div>
            <label htmlFor="emp-status-filter" className="visually-hidden">
              Filter by status
            </label>
            <select
              id="emp-status-filter"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-lg border border-google-border bg-google-surface px-3 py-2 text-sm text-google-text"
            >
              <option value="">All Statuses</option>
              <option value="ACTIVE">Active</option>
              <option value="EXITED">Exited</option>
              <option value="ON_HOLD">On Hold</option>
            </select>
          </div>
        </search>
      </Card>

      <Card className="overflow-hidden">
        <div
          className="table-wrapper max-h-[65dvh]"
          tabIndex={0}
          role="region"
          aria-labelledby="employee-dir-caption"
        >
          <table className="text-left text-sm">
            <caption id="employee-dir-caption" className="visually-hidden">
              Company employee directory
            </caption>
            <thead className="border-b border-google-border text-xs font-medium uppercase tracking-wider text-google-textMuted">
              {table.getHeaderGroups().map((hg) => (
                <tr key={hg.id}>
                  {hg.headers.map((header) => (
                    <th key={header.id} scope="col" className="px-4 py-3">
                      {header.isPlaceholder
                        ? null
                        : flexRender(header.column.columnDef.header, header.getContext())}
                    </th>
                  ))}
                </tr>
              ))}
            </thead>
            <tbody className="divide-y divide-google-border bg-google-surface">
              {isLoading ? (
                <tr>
                  <td
                    colSpan={columns.length}
                    className="px-4 py-8 text-center text-google-textMuted"
                  >
                    Loading employees...
                  </td>
                </tr>
              ) : visibleEmployees.length === 0 ? (
                <tr>
                  <td
                    colSpan={columns.length}
                    className="px-4 py-8 text-center text-google-textMuted"
                  >
                    No employees found matching your criteria.
                  </td>
                </tr>
              ) : (
                table.getRowModel().rows.map((row) => (
                  <tr key={row.id} className="hover:bg-google-canvas">
                    {row.getVisibleCells().map((cell) => (
                      <td key={cell.id} className="whitespace-nowrap px-4 py-3">
                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                      </td>
                    ))}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <ModalDialog open={addOpen} onClose={() => setAddOpen(false)} title="Add Employee">
        {errorMsg && (
          <div
            role="alert"
            className="mb-4 rounded-xl bg-google-redSoft p-3 text-sm text-google-red"
          >
            {errorMsg}
          </div>
        )}
        <form
          onSubmit={empForm.handleSubmit((v) => createMutation.mutate(v))}
          className="grid gap-4 sm:grid-cols-2"
        >
          <div>
            <label htmlFor="e-code" className="mb-1 block text-xs font-medium">
              Employee Code
            </label>
            <Input id="e-code" {...empForm.register('employeeCode')} />
          </div>
          <div>
            <label htmlFor="e-branch" className="mb-1 block text-xs font-medium">
              Branch
            </label>
            <select
              id="e-branch"
              className="w-full rounded-lg border border-google-border bg-google-surface px-3 py-2 text-sm text-google-text"
              {...empForm.register('branchId')}
            >
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name} ({b.code})
                </option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="e-name" className="mb-1 block text-xs font-medium">
              Full Name
            </label>
            <Input id="e-name" {...empForm.register('name')} />
          </div>
          <div>
            <label htmlFor="e-gender" className="mb-1 block text-xs font-medium">
              Gender
            </label>
            <select
              id="e-gender"
              className="w-full rounded-lg border border-google-border bg-google-surface px-3 py-2 text-sm text-google-text"
              {...empForm.register('gender')}
            >
              <option value="MALE">Male</option>
              <option value="FEMALE">Female</option>
              <option value="OTHER">Other</option>
            </select>
          </div>
          <div>
            <label htmlFor="e-uan" className="mb-1 block text-xs font-medium">
              UAN (12 digits, encrypted at rest)
            </label>
            <Input id="e-uan" placeholder="100900100001" {...empForm.register('uan')} />
          </div>
          <div>
            <label htmlFor="e-dob" className="mb-1 block text-xs font-medium">
              Date of Birth
            </label>
            <Input id="e-dob" type="date" {...empForm.register('dob')} />
          </div>
          <div>
            <label htmlFor="e-doj" className="mb-1 block text-xs font-medium">
              Date of Joining
            </label>
            <Input id="e-doj" type="date" {...empForm.register('doj')} />
          </div>
          <div>
            <label htmlFor="e-ip" className="mb-1 block text-xs font-medium">
              ESIC IP Number
            </label>
            <Input id="e-ip" {...empForm.register('esiIpNumber')} />
          </div>
          <div>
            <label htmlFor="e-acc" className="mb-1 block text-xs font-medium">
              Bank Account Number (encrypted at rest)
            </label>
            <Input id="e-acc" {...empForm.register('bankAccountNumber')} />
          </div>
          <div className="sm:col-span-2 flex flex-wrap gap-4 pt-1 text-sm">
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" {...empForm.register('pfApplicable')} />
              PF Applicable
            </label>
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" {...empForm.register('esiApplicable')} />
              ESI Applicable
            </label>
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" {...empForm.register('pfOnActualWages')} />
              PF on Actual Wages
            </label>
          </div>
          <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setAddOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={createMutation.isPending}>
              {createMutation.isPending ? 'Saving...' : 'Save Employee'}
            </Button>
          </div>
        </form>
      </ModalDialog>

      <ModalDialog
        open={Boolean(editTarget)}
        onClose={() => setEditTarget(null)}
        title={`Edit Employee: ${editTarget?.name ?? ''}`}
      >
        {errorMsg && (
          <div
            role="alert"
            className="mb-4 rounded-xl bg-google-redSoft p-3 text-sm text-google-red"
          >
            {errorMsg}
          </div>
        )}
        <form
          onSubmit={editForm.handleSubmit(
            (v) => editTarget && updateMutation.mutate({ id: editTarget.id, data: v }),
          )}
          className="grid gap-4 sm:grid-cols-2"
        >
          <div>
            <label htmlFor="edit-code" className="mb-1 block text-xs font-medium">
              Employee Code
            </label>
            <Input id="edit-code" value={editTarget?.employeeCode ?? ''} disabled />
          </div>
          <div>
            <label htmlFor="edit-branch" className="mb-1 block text-xs font-medium">
              Branch
            </label>
            <select
              id="edit-branch"
              className="w-full rounded-lg border border-google-border bg-google-surface px-3 py-2 text-sm text-google-text"
              {...editForm.register('branchId')}
            >
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name} ({b.code})
                </option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="edit-name" className="mb-1 block text-xs font-medium">
              Full Name
            </label>
            <Input id="edit-name" {...editForm.register('name')} />
          </div>
          <div>
            <label htmlFor="edit-gender" className="mb-1 block text-xs font-medium">
              Gender
            </label>
            <select
              id="edit-gender"
              className="w-full rounded-lg border border-google-border bg-google-surface px-3 py-2 text-sm text-google-text"
              {...editForm.register('gender')}
            >
              <option value="MALE">Male</option>
              <option value="FEMALE">Female</option>
              <option value="OTHER">Other</option>
            </select>
          </div>
          <div>
            <label htmlFor="edit-status" className="mb-1 block text-xs font-medium">
              Status
            </label>
            <select
              id="edit-status"
              className="w-full rounded-lg border border-google-border bg-google-surface px-3 py-2 text-sm text-google-text"
              {...editForm.register('status')}
            >
              <option value="ACTIVE">Active</option>
              <option value="ON_HOLD">On Hold</option>
              <option value="EXITED">Exited</option>
            </select>
          </div>
          <div>
            <label htmlFor="edit-uan" className="mb-1 block text-xs font-medium">
              UAN (12 digits, encrypted at rest)
            </label>
            <Input id="edit-uan" placeholder="100900100001" {...editForm.register('uan')} />
          </div>
          <div>
            <label htmlFor="edit-ip" className="mb-1 block text-xs font-medium">
              ESIC IP Number
            </label>
            <Input id="edit-ip" {...editForm.register('esiIpNumber')} />
          </div>
          <div>
            <label htmlFor="edit-dob" className="mb-1 block text-xs font-medium">
              Date of Birth
            </label>
            <Input id="edit-dob" type="date" {...editForm.register('dob')} />
          </div>
          <div>
            <label htmlFor="edit-doj" className="mb-1 block text-xs font-medium">
              Date of Joining
            </label>
            <Input id="edit-doj" type="date" {...editForm.register('doj')} />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="edit-acc" className="mb-1 block text-xs font-medium">
              Bank Account Number (encrypted at rest)
            </label>
            <Input id="edit-acc" {...editForm.register('bankAccountNumber')} />
          </div>
          <div className="sm:col-span-2 flex flex-wrap gap-4 pt-1 text-sm">
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" {...editForm.register('pfApplicable')} />
              PF Applicable
            </label>
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" {...editForm.register('esiApplicable')} />
              ESI Applicable
            </label>
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" {...editForm.register('pfOnActualWages')} />
              PF on Actual Wages
            </label>
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" {...editForm.register('ptApplicable')} />
              PT Applicable
            </label>
          </div>
          <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setEditTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={updateMutation.isPending}>
              {updateMutation.isPending ? 'Saving...' : 'Update Employee'}
            </Button>
          </div>
        </form>
      </ModalDialog>

      <ModalDialog
        open={importOpen}
        onClose={() => setImportOpen(false)}
        title="Bulk Import Employees (Excel / CSV)"
      >
        <div className="space-y-4 text-sm">
          <p className="text-google-textMuted">
            Upload an `.xlsx`, `.xls`, or `.csv` file with columns: <code>employee_code</code>,{' '}
            <code>name</code>, <code>gender</code>, <code>dob</code>, <code>doj</code>,{' '}
            <code>uan</code>, <code>esi_ip_number</code>, <code>branch_code</code>.
          </p>
          <input
            type="file"
            accept=".xlsx,.xls,.csv"
            onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
            className="block w-full text-sm text-google-text"
          />
          {errorMsg && (
            <div role="alert" className="rounded-xl bg-google-redSoft p-3 text-google-red">
              {errorMsg}
            </div>
          )}
          {importResult && (
            <div className="space-y-3 rounded-2xl border border-google-border bg-google-canvas p-4">
              <div className="flex gap-3">
                <StatusPill tone="neutral">Total: {importResult.totalRows}</StatusPill>
                <StatusPill tone="green">Imported: {importResult.importedCount}</StatusPill>
                <StatusPill tone={importResult.skippedCount > 0 ? 'red' : 'neutral'}>
                  Errors: {importResult.skippedCount}
                </StatusPill>
              </div>
              {importResult.errors.length > 0 && (
                <ul className="max-h-48 space-y-1 overflow-y-auto text-xs text-google-red">
                  {importResult.errors.map((err) => (
                    <li key={err.rowNumber}>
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
              disabled={!selectedFile || importMutation.isPending}
              onClick={() => selectedFile && importMutation.mutate(selectedFile)}
            >
              {importMutation.isPending ? 'Importing...' : 'Run Import'}
            </Button>
          </div>
        </div>
      </ModalDialog>

      <ModalDialog
        open={Boolean(exitTarget)}
        onClose={() => setExitTarget(null)}
        title={`Process Exit: ${exitTarget?.name ?? ''}`}
        maxWidthClass="max-w-md"
      >
        {errorMsg && (
          <div
            role="alert"
            className="mb-4 rounded-xl bg-google-redSoft p-3 text-sm text-google-red"
          >
            {errorMsg}
          </div>
        )}
        <form
          onSubmit={exitForm.handleSubmit(
            (data) => exitTarget && exitMutation.mutate({ id: exitTarget.id, data }),
          )}
          className="space-y-4"
        >
          <div>
            <label htmlFor="exit-doe" className="mb-1 block text-xs font-medium">
              Date of Exit
            </label>
            <Input id="exit-doe" type="date" {...exitForm.register('doe')} />
          </div>
          <div>
            <label htmlFor="exit-reason" className="mb-1 block text-xs font-medium">
              Exit Reason
            </label>
            <Input
              id="exit-reason"
              placeholder="Resignation"
              {...exitForm.register('exitReason')}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setExitTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" variant="danger" disabled={exitMutation.isPending}>
              Confirm Exit
            </Button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
