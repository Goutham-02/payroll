import { zodResolver } from '@hookform/resolvers/zod';
import {
  ALL_STATUTORY_KEYS,
  createPtSlabSchema,
  OVERRIDABLE_STATUTORY_KEYS,
  STATUTORY_VALUE_TYPES,
  upsertStatutoryConfigSchema,
} from '@payroll/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Scale } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { ModalDialog } from '../components/ui/ModalDialog';
import { Button, Card, Input, StatusPill } from '../components/ui/Primitives';
import { useWorkspace } from '../hooks/useWorkspace';
import { ApiClientError, apiRequest } from '../lib/apiClient';

export function StatutoryPage() {
  const { selectedCompanyId, selectedMonth, selectedYear } = useWorkspace();
  const queryClient = useQueryClient();

  const [activeTab, setActiveTab] = useState('rules');
  const [stateFilter, setStateFilter] = useState('Karnataka');
  const [ruleModalOpen, setRuleModalOpen] = useState(false);
  const [ptModalOpen, setPtModalOpen] = useState(false);
  const [overrideScope, setOverrideScope] = useState('COMPANY');
  const [errorMsg, setErrorMsg] = useState(null);

  const asOfDate = `${selectedYear}-${String(selectedMonth).padStart(2, '0')}-01`;

  const { data: configs = [] } = useQuery({
    queryKey: ['statutory-configs', selectedCompanyId],
    queryFn: () => apiRequest(`/statutory/config?companyId=${selectedCompanyId}`),
    enabled: Boolean(selectedCompanyId),
  });

  const { data: effectiveConfig = {} } = useQuery({
    queryKey: ['statutory-effective', selectedCompanyId, asOfDate],
    queryFn: () =>
      apiRequest(`/statutory/config/effective?companyId=${selectedCompanyId}&asOf=${asOfDate}`),
    enabled: Boolean(selectedCompanyId),
  });

  const { data: ptSlabs = [] } = useQuery({
    queryKey: ['pt-slabs', selectedCompanyId, stateFilter],
    queryFn: () =>
      apiRequest(
        `/statutory/pt-slabs?companyId=${selectedCompanyId}&state=${encodeURIComponent(stateFilter)}`,
      ),
    enabled: Boolean(selectedCompanyId),
  });

  const ruleForm = useForm({
    resolver: zodResolver(upsertStatutoryConfigSchema),
    defaultValues: {
      companyId: null,
      key: 'EPF_ROUNDING',
      value: 'ROUND_HALF_UP',
      valueType: 'ROUNDING_MODE',
      isCompanyOverridable: true,
      effectiveFrom: asOfDate,
    },
  });

  const ptForm = useForm({
    resolver: zodResolver(createPtSlabSchema),
    defaultValues: {
      companyId: null,
      state: 'Karnataka',
      fromAmount: '0.00',
      taxAmount: '200.00',
      effectiveFrom: asOfDate,
    },
  });

  const createRuleMutation = useMutation({
    mutationFn: (payload) =>
      apiRequest('/statutory/config', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['statutory-configs', selectedCompanyId] });
      void queryClient.invalidateQueries({
        queryKey: ['statutory-effective', selectedCompanyId, asOfDate],
      });
      setRuleModalOpen(false);
      ruleForm.reset();
    },
    onError: (err) => {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Failed to save statutory rule');
    },
  });

  const createPtMutation = useMutation({
    mutationFn: (payload) =>
      apiRequest('/statutory/pt-slabs', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['pt-slabs', selectedCompanyId, stateFilter] });
      setPtModalOpen(false);
      ptForm.reset();
    },
    onError: (err) => {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Failed to save PT slab');
    },
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-google-text">
            Statutory Rules & PT Slabs
          </h1>
          <p className="mt-1 text-sm text-google-textMuted">
            Effective-dated global Indian statutory law + legally permissible company overrides (as
            of {asOfDate}).
          </p>
        </div>
      </div>

      <div className="flex flex-wrap gap-2 border-b border-google-border pb-3">
        {[
          { id: 'rules', label: 'EPF / ESI / Rounding Rules' },
          { id: 'pt', label: 'Professional Tax (PT) Slabs' },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`rounded-full px-4 py-2 text-sm font-medium transition-colors ${
              activeTab === tab.id
                ? 'bg-google-blueSoft text-google-blueText'
                : 'text-google-textMuted hover:bg-google-surfaceAlt'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {activeTab === 'rules' && (
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-medium text-google-text">
              Effective Resolved Config ({asOfDate})
            </h2>
            <Button
              onClick={() => {
                setErrorMsg(null);
                setOverrideScope('COMPANY');
                ruleForm.setValue('companyId', selectedCompanyId);
                ruleForm.setValue('key', 'EPF_ROUNDING');
                setRuleModalOpen(true);
              }}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add Rule / Override
            </Button>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {Object.values(effectiveConfig).map((item) => (
              <Card key={item.id} className="p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-semibold text-google-text">
                    {item.key}
                  </span>
                  <StatusPill tone={item.source === 'COMPANY_OVERRIDE' ? 'amber' : 'blue'}>
                    {item.source === 'COMPANY_OVERRIDE' ? 'Override' : 'Global'}
                  </StatusPill>
                </div>
                <div className="mt-2 text-lg font-semibold text-google-text">{item.value}</div>
                <div className="mt-1 text-[11px] text-google-textMuted">
                  Effective: {item.effectiveFrom}
                  {item.effectiveTo ? ` → ${item.effectiveTo}` : '+'}
                </div>
              </Card>
            ))}
          </div>

          <Card className="overflow-hidden">
            <div className="border-b border-google-border px-6 py-4">
              <h3 className="text-sm font-medium text-google-text">All Effective-Dated Versions</h3>
            </div>
            <div className="table-wrapper" tabIndex={0} role="region" aria-label="Statutory rule versions">
              <table className="text-left text-sm">
                <thead className="border-b border-google-border text-xs uppercase text-google-textMuted">
                  <tr>
                    <th scope="col" className="px-4 py-3">
                      Scope
                    </th>
                    <th scope="col" className="px-4 py-3">
                      Key
                    </th>
                    <th scope="col" className="px-4 py-3">
                      Value
                    </th>
                    <th scope="col" className="px-4 py-3">
                      Effective Range
                    </th>
                    <th scope="col" className="px-4 py-3">
                      Company Overridable
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-google-border bg-google-surface">
                  {configs.map((c) => (
                    <tr key={c.id}>
                      <td className="px-4 py-3">
                        <StatusPill tone={c.companyId ? 'amber' : 'blue'}>
                          {c.companyId ? 'Company Override' : 'Global Baseline'}
                        </StatusPill>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs font-medium">{c.key}</td>
                      <td className="px-4 py-3 font-mono text-xs">{c.value}</td>
                      <td className="px-4 py-3 text-xs text-google-textMuted">
                        {c.effectiveFrom} → {c.effectiveTo ?? 'Open'}
                      </td>
                      <td className="px-4 py-3 text-xs">
                        {c.isCompanyOverridable ? 'Permitted' : 'Mandatory Law'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      {activeTab === 'pt' && (
        <div className="space-y-4">
          <Card className="flex flex-wrap items-center justify-between gap-4 p-4">
            <div className="flex items-center gap-3">
              <Scale className="h-4 w-4 text-google-blue" aria-hidden="true" />
              <label htmlFor="pt-state-filter" className="text-sm font-medium">
                State
              </label>
              <Input
                id="pt-state-filter"
                value={stateFilter}
                onChange={(e) => setStateFilter(e.target.value)}
                className="max-w-[200px]"
              />
            </div>
            <Button
              onClick={() => {
                setErrorMsg(null);
                ptForm.setValue('state', stateFilter);
                ptForm.setValue('companyId', null);
                setPtModalOpen(true);
              }}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add PT Slab
            </Button>
          </Card>

          <Card className="overflow-hidden">
            <div className="table-wrapper" tabIndex={0} role="region" aria-label="PT Slabs table">
              <table className="text-left text-sm">
                <thead className="border-b border-google-border text-xs uppercase text-google-textMuted">
                  <tr>
                    <th scope="col" className="px-4 py-3">
                      Scope
                    </th>
                    <th scope="col" className="px-4 py-3">
                      State / Jurisdiction
                    </th>
                    <th scope="col" className="px-4 py-3">
                      Salary Band (₹)
                    </th>
                    <th scope="col" className="px-4 py-3">
                      PT Tax (₹)
                    </th>
                    <th scope="col" className="px-4 py-3">
                      Month / Gender
                    </th>
                    <th scope="col" className="px-4 py-3">
                      Effective Dates
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-google-border bg-google-surface">
                  {ptSlabs.map((slab) => (
                    <tr key={slab.id}>
                      <td className="px-4 py-3">
                        <StatusPill tone={slab.companyId ? 'amber' : 'blue'}>
                          {slab.companyId ? 'Company' : 'State Baseline'}
                        </StatusPill>
                      </td>
                      <td className="px-4 py-3">
                        {slab.state}
                        {slab.jurisdiction ? ` (${slab.jurisdiction})` : ''}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs">
                        ₹{slab.fromAmount} – {slab.toAmount ? `₹${slab.toAmount}` : 'Above'}
                      </td>
                      <td className="px-4 py-3 font-mono text-sm font-semibold">
                        ₹{slab.taxAmount}
                      </td>
                      <td className="px-4 py-3 text-xs text-google-textMuted">
                        {slab.monthOverride ? `Month ${slab.monthOverride}` : 'All months'} ·{' '}
                        {slab.gender ?? 'All genders'}
                      </td>
                      <td className="px-4 py-3 text-xs text-google-textMuted">
                        {slab.effectiveFrom} → {slab.effectiveTo ?? 'Open'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      {/* Add Statutory Rule Modal */}
      <ModalDialog
        open={ruleModalOpen}
        onClose={() => setRuleModalOpen(false)}
        title="Add Effective-Dated Statutory Rule"
      >
        {errorMsg && (
          <div role="alert" className="mb-4 rounded-xl bg-google-redSoft p-3 text-sm text-google-red">
            {errorMsg}
          </div>
        )}
        <form
          onSubmit={ruleForm.handleSubmit((v) =>
            createRuleMutation.mutate({
              ...v,
              companyId: overrideScope === 'COMPANY' ? selectedCompanyId : null,
            }),
          )}
          className="space-y-4"
        >
          <div>
            <label htmlFor="sr-scope" className="mb-1 block text-xs font-medium">
              Scope
            </label>
            <select
              id="sr-scope"
              value={overrideScope}
              onChange={(e) => setOverrideScope(e.target.value)}
              className="w-full rounded-lg border border-google-border bg-google-surface px-3 py-2 text-sm text-google-text"
            >
              <option value="COMPANY">Selected Company Override (Legally Permitted Keys Only)</option>
              <option value="GLOBAL">Global Baseline (Admin Only)</option>
            </select>
          </div>
          <div>
            <label htmlFor="sr-key" className="mb-1 block text-xs font-medium">
              Parameter Key
            </label>
            <select
              id="sr-key"
              className="w-full rounded-lg border border-google-border bg-google-surface px-3 py-2 text-sm text-google-text"
              {...ruleForm.register('key')}
            >
              {(overrideScope === 'COMPANY' ? OVERRIDABLE_STATUTORY_KEYS : ALL_STATUTORY_KEYS).map(
                (k) => (
                  <option key={k} value={k}>
                    {k}
                  </option>
                ),
              )}
            </select>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="sr-val" className="mb-1 block text-xs font-medium">
                Value
              </label>
              <Input id="sr-val" {...ruleForm.register('value')} />
            </div>
            <div>
              <label htmlFor="sr-vtype" className="mb-1 block text-xs font-medium">
                Value Type
              </label>
              <select
                id="sr-vtype"
                className="w-full rounded-lg border border-google-border bg-google-surface px-3 py-2 text-sm text-google-text"
                {...ruleForm.register('valueType')}
              >
                {STATUTORY_VALUE_TYPES.map((vt) => (
                  <option key={vt} value={vt}>
                    {vt}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="sr-eff-from" className="mb-1 block text-xs font-medium">
                Effective From
              </label>
              <Input id="sr-eff-from" type="date" {...ruleForm.register('effectiveFrom')} />
            </div>
            <div>
              <label htmlFor="sr-eff-to" className="mb-1 block text-xs font-medium">
                Effective To (optional)
              </label>
              <Input id="sr-eff-to" type="date" {...ruleForm.register('effectiveTo')} />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setRuleModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={createRuleMutation.isPending}>
              Save Rule
            </Button>
          </div>
        </form>
      </ModalDialog>

      {/* Add PT Slab Modal */}
      <ModalDialog
        open={ptModalOpen}
        onClose={() => setPtModalOpen(false)}
        title="Add Professional Tax Slab"
      >
        {errorMsg && (
          <div role="alert" className="mb-4 rounded-xl bg-google-redSoft p-3 text-sm text-google-red">
            {errorMsg}
          </div>
        )}
        <form
          onSubmit={ptForm.handleSubmit((v) =>
            createPtMutation.mutate({
              ...v,
              toAmount: v.toAmount || null,
              jurisdiction: v.jurisdiction || null,
              monthOverride: v.monthOverride || null,
            }),
          )}
          className="grid gap-4 sm:grid-cols-2"
        >
          <div>
            <label htmlFor="pt-state" className="mb-1 block text-xs font-medium">
              State
            </label>
            <Input id="pt-state" {...ptForm.register('state')} />
          </div>
          <div>
            <label htmlFor="pt-jur" className="mb-1 block text-xs font-medium">
              Jurisdiction (optional)
            </label>
            <Input id="pt-jur" placeholder="e.g. BBMP / Municipal" {...ptForm.register('jurisdiction')} />
          </div>
          <div>
            <label htmlFor="pt-from" className="mb-1 block text-xs font-medium">
              From Amount (₹)
            </label>
            <Input id="pt-from" {...ptForm.register('fromAmount')} />
          </div>
          <div>
            <label htmlFor="pt-to" className="mb-1 block text-xs font-medium">
              To Amount (blank = unbounded)
            </label>
            <Input id="pt-to" {...ptForm.register('toAmount')} />
          </div>
          <div>
            <label htmlFor="pt-tax" className="mb-1 block text-xs font-medium">
              Tax Amount (₹)
            </label>
            <Input id="pt-tax" {...ptForm.register('taxAmount')} />
          </div>
          <div>
            <label htmlFor="pt-eff" className="mb-1 block text-xs font-medium">
              Effective From
            </label>
            <Input id="pt-eff" type="date" {...ptForm.register('effectiveFrom')} />
          </div>
          <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setPtModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={createPtMutation.isPending}>
              Save Slab
            </Button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
