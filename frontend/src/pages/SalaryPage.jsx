import { useSearchParams } from 'react-router-dom';
import { zodResolver } from '@hookform/resolvers/zod';
import { COMPONENT_TYPES, createSalaryComponentSchema, FORMULA_TYPES } from '@payroll/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Layers, Plus, TrendingUp } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { ModalDialog } from '../components/ui/ModalDialog';
import { Button, Card, Input, StatusPill } from '../components/ui/Primitives';
import { useAuth } from '../hooks/useAuth';
import { useWorkspace } from '../hooks/useWorkspace';
import { ApiClientError, apiRequest } from '../lib/apiClient';

export function SalaryPage({ section }) {
  const { selectedCompanyId } = useWorkspace();
  const { user } = useAuth();
  const canWrite = ['ADMIN', 'CONSULTANT'].includes(user.role);
  const queryClient = useQueryClient();

  const [compModalOpen, setCompModalOpen] = useState(false);
  const [structModalOpen, setStructModalOpen] = useState(false);
  const [revModalOpen, setRevModalOpen] = useState(false);
  const [params, setParams] = useSearchParams();
  const requestedEmployeeId = params.get('employee');
  const [errorMsg, setErrorMsg] = useState(null);

  // Structure modal state
  const [structName, setStructName] = useState('');
  const [structDesc, setStructDesc] = useState('');
  const [selectedStructComps, setSelectedStructComps] = useState([]);

  // Revision modal state
  const [revEffectiveFrom, setRevEffectiveFrom] = useState(new Date().toISOString().slice(0, 10));
  const [revReason, setRevReason] = useState('');
  const [revAmounts, setRevAmounts] = useState({});

  const { data: components = [] } = useQuery({
    queryKey: ['salary-components', selectedCompanyId],
    queryFn: () => apiRequest(`/companies/${selectedCompanyId}/salary-components`),
    enabled: Boolean(selectedCompanyId),
  });

  const { data: structures = [] } = useQuery({
    queryKey: ['salary-structures', selectedCompanyId],
    queryFn: () => apiRequest(`/companies/${selectedCompanyId}/salary-structures`),
    enabled: Boolean(selectedCompanyId) && section === 'structures',
  });

  const employeesQuery = useQuery({
    queryKey: ['employees', selectedCompanyId],
    queryFn: () => apiRequest(`/companies/${selectedCompanyId}/employees`),
    enabled: Boolean(selectedCompanyId) && section === 'revisions',
  });
  const employees = employeesQuery.data ?? [];
  const selectedEmployee = requestedEmployeeId
    ? employees.find((employee) => employee.id === requestedEmployeeId)
    : employees[0];
  const selectedEmployeeId = selectedEmployee?.id ?? '';

  const revisionsQuery = useQuery({
    queryKey: ['employee-salaries', selectedCompanyId, selectedEmployeeId],
    queryFn: () =>
      apiRequest(`/companies/${selectedCompanyId}/employees/${selectedEmployeeId}/salaries`),
    enabled: Boolean(selectedCompanyId && selectedEmployeeId) && section === 'revisions',
  });
  const revisions = revisionsQuery.data ?? [];

  const compForm = useForm({
    resolver: zodResolver(createSalaryComponentSchema),
    defaultValues: {
      type: 'EARNING',
      countsForEpfWage: false,
      countsForEsiWage: true,
      countsForPtWage: true,
      isFixed: true,
      isProRata: true,
      formulaType: 'FIXED',
      displayOrder: 10,
    },
  });

  const createCompMutation = useMutation({
    mutationFn: (payload) =>
      apiRequest(`/companies/${selectedCompanyId}/salary-components`, {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['salary-components', selectedCompanyId] });
      setCompModalOpen(false);
      compForm.reset();
    },
    onError: (err) => {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Failed to create component');
    },
  });

  const createStructMutation = useMutation({
    mutationFn: (payload) =>
      apiRequest(`/companies/${selectedCompanyId}/salary-structures`, {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['salary-structures', selectedCompanyId] });
      setStructModalOpen(false);
      setStructName('');
      setStructDesc('');
      setSelectedStructComps([]);
    },
    onError: (err) => {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Failed to create structure');
    },
  });

  const createRevMutation = useMutation({
    mutationFn: (payload) =>
      apiRequest(`/companies/${selectedCompanyId}/employees/${selectedEmployeeId}/salaries`, {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ['employee-salaries', selectedCompanyId, selectedEmployeeId],
      });
      setRevModalOpen(false);
      setRevReason('');
    },
    onError: (err) => {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Failed to create revision');
    },
  });

  const openRevisionModal = () => {
    setErrorMsg(null);
    const latest = revisions[0];
    const initial = {};
    for (const c of components) {
      const existing = latest?.components?.find((item) => item.componentId === c.id);
      initial[c.id] = existing ? existing.amount : '0.00';
    }
    setRevAmounts(initial);
    setRevModalOpen(true);
  };

  const handleSaveStructure = (e) => {
    e.preventDefault();
    setErrorMsg(null);
    createStructMutation.mutate({
      name: structName,
      description: structDesc,
      components: selectedStructComps.map((cid) => ({
        componentId: cid,
        defaultAmount: '0.00',
        formulaType: 'FIXED',
      })),
    });
  };

  const handleSaveRevision = (e) => {
    e.preventDefault();
    setErrorMsg(null);
    const items = components
      .filter((c) => Number(revAmounts[c.id] ?? 0) > 0)
      .map((c) => ({
        componentId: c.id,
        amount: String(revAmounts[c.id] ?? '0.00'),
      }));

    createRevMutation.mutate({
      effectiveFrom: revEffectiveFrom,
      revisionReason: revReason,
      components: items,
    });
  };

  return (
    <div className="space-y-6">
      {section === 'revisions' && (
        <div className="space-y-4">
          <Card className="flex flex-wrap items-center justify-between gap-4 p-4">
            <div className="flex min-w-0 flex-wrap items-center gap-3">
              <label htmlFor="sal-emp-select" className="text-sm font-medium text-google-text">
                Employee
              </label>
              <select
                id="sal-emp-select"
                value={selectedEmployeeId}
                onChange={(event) => {
                  const next = new URLSearchParams(params);
                  next.set('employee', event.target.value);
                  setParams(next, { replace: true });
                }}
                disabled={employees.length === 0}
                className="min-w-0 max-w-full rounded-lg border border-google-border bg-google-surface px-3 py-2 text-sm text-google-text"
              >
                {!selectedEmployeeId && (
                  <option value="" disabled>
                    Select an employee
                  </option>
                )}
                {employees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.employeeCode} — {emp.name}
                  </option>
                ))}
              </select>
            </div>
            {canWrite && (
              <Button
                onClick={openRevisionModal}
                disabled={!selectedEmployee || !revisionsQuery.isSuccess}
              >
                <TrendingUp className="h-4 w-4" aria-hidden="true" />
                New Salary Revision
              </Button>
            )}
          </Card>

          <div className="space-y-4">
            {employeesQuery.isError || revisionsQuery.isError ? (
              <Card className="p-5">
                <div
                  role="alert"
                  className="flex flex-wrap items-center gap-3 text-sm text-google-red"
                >
                  {employeesQuery.isError
                    ? 'Could not load employees.'
                    : 'Could not load salary history.'}
                  <Button
                    variant="secondary"
                    onClick={() =>
                      (employeesQuery.isError ? employeesQuery : revisionsQuery).refetch()
                    }
                  >
                    Retry
                  </Button>
                </div>
              </Card>
            ) : employeesQuery.isLoading || revisionsQuery.isLoading ? (
              <p role="status" className="text-sm text-google-textMuted">
                Loading salary history…
              </p>
            ) : !selectedEmployee ? (
              <Card className="p-8 text-center text-sm text-google-textMuted">
                {requestedEmployeeId
                  ? 'This employee is unavailable for the selected firm.'
                  : 'Add an employee in the Employees section to record a salary revision.'}
              </Card>
            ) : revisions.length === 0 ? (
              <Card className="p-8 text-center text-sm text-google-textMuted">
                No salary revisions recorded for this employee yet.
              </Card>
            ) : (
              revisions.map((rev, idx) => (
                <Card key={rev.id} className="p-5">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-google-border pb-3">
                    <div className="flex items-center gap-3">
                      <StatusPill tone={idx === 0 ? 'green' : 'neutral'}>
                        {rev.effectiveTo
                          ? `${rev.effectiveFrom} → ${rev.effectiveTo}`
                          : `From ${rev.effectiveFrom} (Current)`}
                      </StatusPill>
                      {rev.revisionReason && (
                        <span className="text-sm text-google-textMuted">{rev.revisionReason}</span>
                      )}
                    </div>
                    <div className="text-right">
                      <span className="text-xs uppercase text-google-textMuted">
                        Monthly Gross{' '}
                      </span>
                      <span className="text-lg font-semibold text-google-text">
                        ₹{rev.grossMonthly}
                      </span>
                    </div>
                  </div>
                  <div className="mt-3 grid gap-3 sm:grid-cols-2 md:grid-cols-4">
                    {rev.components.map((comp) => (
                      <div
                        key={comp.id}
                        className="rounded-xl border border-google-border bg-google-canvas px-3 py-2"
                      >
                        <div className="text-xs text-google-textMuted">
                          {comp.name} ({comp.code})
                        </div>
                        <div className="mt-0.5 font-mono text-sm font-medium text-google-text">
                          ₹{comp.amount}
                        </div>
                      </div>
                    ))}
                  </div>
                </Card>
              ))
            )}
          </div>
        </div>
      )}

      {section === 'components' && (
        <div className="space-y-4">
          {canWrite && (
            <div className="flex justify-end">
              <Button
                onClick={() => {
                  setErrorMsg(null);
                  setCompModalOpen(true);
                }}
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Add Component
              </Button>
            </div>
          )}
          <Card className="overflow-hidden">
            <div
              className="table-wrapper"
              tabIndex={0}
              role="region"
              aria-label="Salary components"
            >
              <table className="text-left text-sm">
                <thead className="border-b border-google-border text-xs uppercase text-google-textMuted">
                  <tr>
                    <th scope="col" className="px-4 py-3">
                      Code
                    </th>
                    <th scope="col" className="px-4 py-3">
                      Name
                    </th>
                    <th scope="col" className="px-4 py-3">
                      Type
                    </th>
                    <th scope="col" className="px-4 py-3">
                      Statutory Flags
                    </th>
                    <th scope="col" className="px-4 py-3">
                      Formula
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-google-border bg-google-surface">
                  {components.map((c) => (
                    <tr key={c.id}>
                      <td className="px-4 py-3 font-mono text-xs font-medium">{c.code}</td>
                      <td className="px-4 py-3 font-medium">{c.name}</td>
                      <td className="px-4 py-3">
                        <StatusPill tone={c.type === 'EARNING' ? 'green' : 'amber'}>
                          {c.type}
                        </StatusPill>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1">
                          {c.countsForEpfWage && <StatusPill tone="blue">EPF</StatusPill>}
                          {c.countsForEsiWage && <StatusPill tone="amber">ESI</StatusPill>}
                          {c.countsForPtWage && <StatusPill tone="neutral">PT</StatusPill>}
                          {c.isProRata && <StatusPill tone="neutral">Pro-Rata</StatusPill>}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs text-google-textMuted">
                        {c.formulaType} {c.formulaValue ? `(${c.formulaValue})` : ''}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      {section === 'structures' && (
        <div className="space-y-4">
          {canWrite && (
            <div className="flex justify-end">
              <Button
                onClick={() => {
                  setErrorMsg(null);
                  setSelectedStructComps(components.map((c) => c.id));
                  setStructModalOpen(true);
                }}
              >
                <Layers className="h-4 w-4" aria-hidden="true" />
                New Structure
              </Button>
            </div>
          )}
          <div className="grid gap-4 md:grid-cols-2">
            {structures.map((s) => (
              <Card key={s.id} className="p-5">
                <h2 className="text-base font-medium text-google-text">{s.name}</h2>
                {s.description && (
                  <p className="mt-1 text-xs text-google-textMuted">{s.description}</p>
                )}
                <div className="mt-4 flex flex-wrap gap-2">
                  {s.components.map((item) => (
                    <StatusPill key={item.id} tone="blue">
                      {item.componentCode} ({item.formulaType})
                    </StatusPill>
                  ))}
                </div>
              </Card>
            ))}
          </div>
        </div>
      )}

      {/* Add Component Modal */}
      <ModalDialog
        open={compModalOpen}
        onClose={() => setCompModalOpen(false)}
        title="Add Salary Component"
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
          onSubmit={compForm.handleSubmit((v) => createCompMutation.mutate(v))}
          className="grid gap-4 sm:grid-cols-2"
        >
          <div>
            <label htmlFor="sc-code" className="mb-1 block text-xs font-medium">
              Code
            </label>
            <Input id="sc-code" placeholder="MED_ALLOW" {...compForm.register('code')} />
          </div>
          <div>
            <label htmlFor="sc-type" className="mb-1 block text-xs font-medium">
              Type
            </label>
            <select
              id="sc-type"
              className="w-full rounded-lg border border-google-border bg-google-surface px-3 py-2 text-sm text-google-text"
              {...compForm.register('type')}
            >
              {COMPONENT_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="sc-name" className="mb-1 block text-xs font-medium">
              Name
            </label>
            <Input id="sc-name" {...compForm.register('name')} />
          </div>
          <div>
            <label htmlFor="sc-formula" className="mb-1 block text-xs font-medium">
              Formula Type
            </label>
            <select
              id="sc-formula"
              className="w-full rounded-lg border border-google-border bg-google-surface px-3 py-2 text-sm text-google-text"
              {...compForm.register('formulaType')}
            >
              {FORMULA_TYPES.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="sc-order" className="mb-1 block text-xs font-medium">
              Display Order
            </label>
            <Input id="sc-order" type="number" {...compForm.register('displayOrder')} />
          </div>
          <div className="sm:col-span-2 flex flex-wrap gap-4 text-sm">
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" {...compForm.register('countsForEpfWage')} />
              Counts for EPF Wage
            </label>
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" {...compForm.register('countsForEsiWage')} />
              Counts for ESI Wage
            </label>
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" {...compForm.register('countsForPtWage')} />
              Counts for PT Wage
            </label>
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" {...compForm.register('isProRata')} />
              Prorate on LOP
            </label>
          </div>
          <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setCompModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={createCompMutation.isPending}>
              Save Component
            </Button>
          </div>
        </form>
      </ModalDialog>

      {/* Add Structure Modal */}
      <ModalDialog
        open={structModalOpen}
        onClose={() => setStructModalOpen(false)}
        title="Create Salary Structure"
      >
        {errorMsg && (
          <div
            role="alert"
            className="mb-4 rounded-xl bg-google-redSoft p-3 text-sm text-google-red"
          >
            {errorMsg}
          </div>
        )}
        <form onSubmit={handleSaveStructure} className="space-y-4">
          <div>
            <label htmlFor="st-name" className="mb-1 block text-xs font-medium">
              Structure Name
            </label>
            <Input
              id="st-name"
              required
              value={structName}
              onChange={(e) => setStructName(e.target.value)}
            />
          </div>
          <div>
            <label htmlFor="st-desc" className="mb-1 block text-xs font-medium">
              Description
            </label>
            <Input
              id="st-desc"
              value={structDesc}
              onChange={(e) => setStructDesc(e.target.value)}
            />
          </div>
          <fieldset>
            <legend className="mb-1.5 text-xs font-medium">Included Components</legend>
            <div className="space-y-1.5 rounded-xl border border-google-border p-3 text-sm">
              {components.map((c) => (
                <label key={c.id} className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={selectedStructComps.includes(c.id)}
                    onChange={(e) => {
                      if (e.target.checked) {
                        setSelectedStructComps((prev) => [...prev, c.id]);
                      } else {
                        setSelectedStructComps((prev) => prev.filter((id) => id !== c.id));
                      }
                    }}
                  />
                  <span>
                    {c.name} ({c.code})
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setStructModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={createStructMutation.isPending}>
              Save Structure
            </Button>
          </div>
        </form>
      </ModalDialog>

      {/* Add Salary Revision Modal */}
      <ModalDialog
        open={revModalOpen}
        onClose={() => setRevModalOpen(false)}
        title={`Add salary revision for ${selectedEmployee?.name ?? 'employee'}`}
      >
        {errorMsg && (
          <div
            role="alert"
            className="mb-4 rounded-xl bg-google-redSoft p-3 text-sm text-google-red"
          >
            {errorMsg}
          </div>
        )}
        <form onSubmit={handleSaveRevision} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="rev-eff" className="mb-1 block text-xs font-medium">
                Effective From
              </label>
              <Input
                id="rev-eff"
                type="date"
                required
                value={revEffectiveFrom}
                onChange={(e) => setRevEffectiveFrom(e.target.value)}
              />
            </div>
            <div>
              <label htmlFor="rev-reason" className="mb-1 block text-xs font-medium">
                Revision Reason
              </label>
              <Input
                id="rev-reason"
                placeholder="Annual appraisal"
                value={revReason}
                onChange={(e) => setRevReason(e.target.value)}
              />
            </div>
          </div>

          <div className="space-y-2 rounded-2xl border border-google-border bg-google-canvas p-4">
            <div className="text-xs font-medium uppercase text-google-textMuted">
              Monthly Component Amounts (₹)
            </div>
            {components.map((c) => (
              <div key={c.id} className="flex items-center justify-between gap-4">
                <label htmlFor={`rev-comp-${c.id}`} className="text-sm text-google-text">
                  {c.name}{' '}
                  <span className="font-mono text-xs text-google-textMuted">({c.code})</span>
                </label>
                <Input
                  id={`rev-comp-${c.id}`}
                  type="text"
                  inputMode="decimal"
                  className="max-w-[160px] text-right font-mono"
                  value={revAmounts[c.id] ?? '0.00'}
                  onChange={(e) => setRevAmounts((prev) => ({ ...prev, [c.id]: e.target.value }))}
                />
              </div>
            ))}
          </div>

          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setRevModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={createRevMutation.isPending}>
              Save Revision
            </Button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
