import { zodResolver } from '@hookform/resolvers/zod';
import {
  createPtSlabSchema,
  OVERRIDABLE_STATUTORY_KEYS,
  upsertStatutoryConfigSchema,
} from '@payroll/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { ModalDialog } from '../components/ui/ModalDialog';
import { Button, Card, Input, StatusPill } from '../components/ui/Primitives';
import { useAuth } from '../hooks/useAuth';
import { useWorkspace } from '../hooks/useWorkspace';
import { apiRequest } from '../lib/apiClient';
import { formatPayrollPeriod, payrollMonths } from '../lib/payrollWorkflow';

const rules = {
  EPF_EE_RATE: { label: 'Employee provident fund contribution', unit: 'percent' },
  EPF_EPS_RATE: { label: 'Employer pension contribution', unit: 'percent' },
  EPF_WAGE_CEILING: { label: 'Provident fund wage ceiling', unit: 'money' },
  EPF_EPS_MAX_CAP: { label: 'Maximum monthly pension contribution', unit: 'money' },
  EPS_AGE_LIMIT: { label: 'Pension contribution age limit', unit: 'years' },
  EPF_EDLI_RATE: { label: 'Deposit-linked insurance contribution', unit: 'percent' },
  EPF_ADMIN_RATE: { label: 'Provident fund administration charge', unit: 'percent' },
  EPF_ADMIN_MIN_AMOUNT: { label: 'Minimum provident fund administration charge', unit: 'money' },
  EPF_ALLOW_VOLUNTARY_HIGHER_WAGE: {
    label: 'Allow provident fund contributions above the wage ceiling',
    unit: 'boolean',
  },
  ESI_EE_RATE: { label: 'Employee ESI contribution', unit: 'percent' },
  ESI_ER_RATE: { label: 'Employer ESI contribution', unit: 'percent' },
  ESI_WAGE_CEILING: { label: 'Employee State Insurance wage ceiling', unit: 'money' },
  EPF_ROUNDING: { label: 'Provident fund rounding', unit: 'rounding' },
  ESI_ROUNDING: { label: 'Employee State Insurance rounding', unit: 'rounding' },
  PT_ROUNDING: { label: 'Professional tax rounding', unit: 'rounding' },
  NET_PAY_ROUNDING: { label: 'Take-home pay rounding', unit: 'rounding' },
};

const roundingLabels = {
  ROUND_HALF_UP: 'Round to the nearest rupee',
  ROUND_UP: 'Round up to the next rupee',
  TRUNCATE: 'Drop the paise',
};
const valueTypes = {
  money: 'DECIMAL',
  percent: 'DECIMAL',
  years: 'INTEGER',
  boolean: 'BOOLEAN',
  rounding: 'ROUNDING_MODE',
};
const inr = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 0,
});
const percent = new Intl.NumberFormat('en-IN', { style: 'percent', maximumFractionDigits: 8 });
const date = new Intl.DateTimeFormat('en-IN', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});
const selectClass =
  'w-full rounded-lg border border-google-border bg-google-surface px-3 py-2 text-sm';
const labelClass = 'mb-1 block text-sm font-medium';

function showDate(iso) {
  return date.format(new Date(iso));
}

function effectiveDates(item) {
  return item.effectiveTo
    ? `${showDate(item.effectiveFrom)} – ${showDate(item.effectiveTo)}`
    : `From ${showDate(item.effectiveFrom)}`;
}

function saveErrorMessage(error) {
  const message = error.message;
  if (message.includes('Overlapping'))
    return 'A rule already covers some of these dates. Choose a date range that does not overlap.';
  if (message.includes('effectiveTo')) return 'The end date must be on or after the start date.';
  if (message.includes('toAmount'))
    return 'The top of the salary range must be at least its starting amount.';
  return message;
}

function ruleValue(rule) {
  switch (rules[rule.key]?.unit) {
    case 'percent':
      return percent.format(Number(rule.value));
    case 'money':
      return inr.format(Number(rule.value));
    case 'years':
      return `${rule.value} years`;
    case 'rounding':
      return roundingLabels[rule.value] ?? rule.value;
    case 'boolean':
      return rule.value === 'true' ? 'Allowed' : 'Disabled';
    default:
      return rule.value;
  }
}

function FormField({ id, label, children }) {
  return (
    <div>
      <label htmlFor={id} className={labelClass}>
        {label}
      </label>
      {children}
    </div>
  );
}

function QueryMessage({ query, empty, children }) {
  if (query.isLoading)
    return (
      <p role="status" className="p-4 text-sm text-google-textMuted">
        Loading…
      </p>
    );
  if (query.isError)
    return (
      <div className="flex flex-wrap items-center gap-3 p-4">
        <p role="alert" className="text-sm text-google-red">
          Couldn’t load these settings.
        </p>
        <Button variant="secondary" onClick={() => query.refetch()}>
          Retry
        </Button>
      </div>
    );
  return empty && !Object.keys(query.data ?? {}).length ? (
    <p className="p-4 text-sm text-google-textMuted">{empty}</p>
  ) : (
    children
  );
}

function RulesTable({ items, history = false }) {
  return (
    <div
      className="table-wrapper"
      tabIndex={0}
      role="region"
      aria-label={
        history ? 'Previous and scheduled rules' : 'Current contribution and rounding rules'
      }
    >
      <table className="text-left text-sm">
        <thead className="text-xs text-google-textMuted">
          <tr>
            <th scope="col" className="px-3 py-3 sm:px-5">
              Rule
            </th>
            <th scope="col" className="px-3 py-3 sm:px-5">
              Value
            </th>
            <th scope="col" className="px-3 py-3 sm:px-5">
              Applies to
            </th>
            <th scope="col" className="hidden px-3 py-3 sm:table-cell sm:px-5">
              Effective dates
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-google-border">
          {items.map((item) => {
            const firmRule = item.source === 'COMPANY_OVERRIDE' || item.companyId;
            const dates = effectiveDates(item);
            return (
              <tr key={item.id}>
                <th scope="row" className="px-3 py-3 font-medium sm:px-5">
                  {rules[item.key]?.label ?? item.key.replaceAll('_', ' ').toLowerCase()}
                  <span className="mt-1 block text-xs font-normal text-google-textMuted sm:hidden">
                    {dates}
                  </span>
                </th>
                <td className="px-3 py-3 sm:px-5">{ruleValue(item)}</td>
                <td className="px-3 py-3 sm:px-5">
                  <StatusPill tone={firmRule ? 'amber' : 'neutral'}>
                    {firmRule ? 'This firm' : 'All firms'}
                  </StatusPill>
                </td>
                <td className="hidden px-3 py-3 text-google-textMuted sm:table-cell sm:px-5">
                  {dates}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function StatutoryPage() {
  const { companies, selectedCompanyId, selectedMonth, selectedYear } = useWorkspace();
  const { user } = useAuth();
  const isAdmin = user.role === 'ADMIN';
  const canEdit = isAdmin || user.role === 'CONSULTANT';
  const queryClient = useQueryClient();
  const firm = companies.find((company) => company.id === selectedCompanyId);
  const [tab, setTab] = useState('rules');
  const [stateFilter, setStateFilter] = useState(firm?.state ?? 'Karnataka');
  const [stateInput, setStateInput] = useState(stateFilter);
  const [editor, setEditor] = useState(null);
  const startDate = `${selectedYear}-${String(selectedMonth).padStart(2, '0')}-01`;
  const endDate = new Date(Date.UTC(selectedYear, selectedMonth, 0)).toISOString().slice(0, 10);

  const activeRules = useQuery({
    queryKey: ['statutory-effective', selectedCompanyId, endDate],
    queryFn: () =>
      apiRequest(`/statutory/config/effective?companyId=${selectedCompanyId}&asOf=${endDate}`),
    enabled: tab === 'rules' && Boolean(selectedCompanyId),
  });
  const history = useQuery({
    queryKey: ['statutory-configs', selectedCompanyId],
    queryFn: () => apiRequest(`/statutory/config?companyId=${selectedCompanyId}`),
    enabled: tab === 'rules' && Boolean(selectedCompanyId),
  });
  const pt = useQuery({
    queryKey: ['pt-slabs', selectedCompanyId, stateFilter],
    queryFn: () =>
      apiRequest(
        `/statutory/pt-slabs?companyId=${selectedCompanyId}&state=${encodeURIComponent(stateFilter)}`,
      ),
    enabled: tab === 'pt' && Boolean(selectedCompanyId),
  });

  const ruleForm = useForm({ resolver: zodResolver(upsertStatutoryConfigSchema) });
  const taxForm = useForm({ resolver: zodResolver(createPtSlabSchema) });
  const ruleKey = ruleForm.watch('key') ?? 'EPF_ROUNDING';
  const ruleUnit = rules[ruleKey].unit;
  const firmOnly = ruleForm.watch('companyId') !== null;

  const save = useMutation({
    mutationFn: ({ path, body }) =>
      apiRequest(path, { method: 'POST', body: JSON.stringify(body) }),
    onSuccess: async () => {
      setEditor(null);
      for (const key of ['statutory-effective', 'statutory-configs', 'pt-slabs']) {
        void queryClient.invalidateQueries({ queryKey: [key] });
      }
    },
  });

  const openRule = () => {
    save.reset();
    ruleForm.reset({
      companyId: selectedCompanyId,
      key: 'EPF_ROUNDING',
      value: 'ROUND_HALF_UP',
      valueType: 'ROUNDING_MODE',
      effectiveFrom: startDate,
      effectiveTo: null,
      isCompanyOverridable: true,
    });
    setEditor('rule');
  };
  const openTax = () => {
    save.reset();
    taxForm.reset({
      companyId: isAdmin ? null : selectedCompanyId,
      state: stateFilter,
      fromAmount: '',
      taxAmount: '',
      effectiveFrom: startDate,
    });
    setEditor('tax');
  };
  const changeRule = (key) => {
    const unit = rules[key].unit;
    ruleForm.setValue('key', key);
    ruleForm.setValue('valueType', valueTypes[unit]);
    ruleForm.setValue(
      'value',
      unit === 'rounding' ? 'ROUND_HALF_UP' : unit === 'boolean' ? 'false' : '',
    );
    ruleForm.setValue('isCompanyOverridable', OVERRIDABLE_STATUTORY_KEYS.includes(key));
  };
  const close = () => {
    if (!save.isPending) setEditor(null);
  };
  const closeActions = (text) => (
    <div className="flex flex-wrap justify-end gap-2 pt-2">
      <Button type="button" variant="secondary" disabled={save.isPending} onClick={close}>
        Cancel
      </Button>
      <Button type="submit" disabled={save.isPending}>
        {save.isPending ? 'Saving…' : text}
      </Button>
    </div>
  );

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-semibold tracking-tight">Payroll taxes & contributions</h1>
      <div
        className="flex flex-wrap gap-1 border-b border-google-border"
        role="group"
        aria-label="Payroll tax settings"
      >
        {[
          ['rules', 'Contributions & rounding'],
          ['pt', 'Professional tax'],
        ].map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            aria-pressed={tab === key}
            className={`border-b-2 px-3 py-2.5 text-sm font-medium ${tab === key ? 'border-google-blue text-google-blueText' : 'border-transparent text-google-textMuted hover:text-google-text'}`}
          >
            {label}
          </button>
        ))}
      </div>

      {!selectedCompanyId ? (
        <p className="text-sm text-google-textMuted">
          Select a client firm to see its payroll tax settings.
        </p>
      ) : tab === 'rules' ? (
        <>
          <Card className="overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-google-border p-4 sm:px-5">
              <div>
                <h2 className="text-base font-semibold">
                  Rules for {formatPayrollPeriod(selectedMonth, selectedYear)}
                </h2>
                <p className="mt-1 text-sm text-google-textMuted">
                  Values in effect on {showDate(endDate)}.
                </p>
              </div>
              {canEdit && (
                <Button onClick={openRule}>
                  <Plus size={16} aria-hidden="true" />
                  Add rule
                </Button>
              )}
            </div>
            <QueryMessage query={activeRules} empty="No contribution rules found for this period.">
              <RulesTable items={Object.values(activeRules.data ?? {})} />
            </QueryMessage>
          </Card>
          <details className="rounded-2xl border border-google-border bg-google-surface">
            <summary className="cursor-pointer p-4 text-sm font-medium">
              Rule history and upcoming changes
            </summary>
            <QueryMessage query={history} empty="No rule history yet.">
              <RulesTable items={history.data ?? []} history />
            </QueryMessage>
          </details>
        </>
      ) : (
        <Card className="overflow-hidden">
          <div className="flex flex-wrap items-end justify-between gap-3 border-b border-google-border p-4 sm:px-5">
            <form
              className="flex flex-wrap items-end gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                if (stateInput.trim()) setStateFilter(stateInput.trim());
              }}
            >
              <FormField id="pt-state-filter" label="State">
                <Input
                  id="pt-state-filter"
                  required
                  list="pt-states"
                  value={stateInput}
                  onChange={(event) => setStateInput(event.target.value)}
                />
                <datalist id="pt-states">
                  {[...new Set(companies.map((company) => company.state).filter(Boolean))].map(
                    (state) => (
                      <option key={state} value={state} />
                    ),
                  )}
                </datalist>
              </FormField>
              <Button variant="secondary" type="submit">
                Show rates
              </Button>
            </form>
            {canEdit && (
              <Button onClick={openTax}>
                <Plus size={16} aria-hidden="true" />
                Add tax rate
              </Button>
            )}
          </div>
          <QueryMessage query={pt} empty={`No professional tax rates found for ${stateFilter}.`}>
            <div
              className="table-wrapper"
              tabIndex={0}
              role="region"
              aria-label={`Professional tax rates for ${stateFilter}`}
            >
              <table className="text-left text-sm">
                <thead className="text-xs text-google-textMuted">
                  <tr>
                    <th scope="col" className="px-4 py-3">
                      Monthly salary
                    </th>
                    <th scope="col" className="px-4 py-3">
                      Tax deducted
                    </th>
                    <th scope="col" className="px-4 py-3">
                      Applies to
                    </th>
                    <th scope="col" className="hidden px-4 py-3 sm:table-cell">
                      Effective dates
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-google-border">
                  {(pt.data ?? []).map((item) => (
                    <tr key={item.id}>
                      <th
                        scope="row"
                        className="px-3 py-3 font-medium sm:whitespace-nowrap sm:px-4"
                      >
                        {inr.format(item.fromAmount)}
                        {item.toAmount ? ` – ${inr.format(item.toAmount)}` : ' and above'}
                      </th>
                      <td className="px-4 py-3 tabular-nums">{inr.format(item.taxAmount)}</td>
                      <td className="px-4 py-3">
                        {item.companyId ? 'This firm' : 'All firms in the state'}
                        {item.jurisdiction && (
                          <span className="block text-xs text-google-textMuted">
                            {item.jurisdiction}
                          </span>
                        )}
                        {(item.monthOverride || item.gender) && (
                          <span className="block text-xs text-google-textMuted">
                            {[
                              item.monthOverride && payrollMonths[item.monthOverride - 1],
                              item.gender?.toLowerCase(),
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </span>
                        )}
                        <span className="mt-1 block text-xs text-google-textMuted sm:hidden">
                          {effectiveDates(item)}
                        </span>
                      </td>
                      <td className="hidden whitespace-nowrap px-4 py-3 text-google-textMuted sm:table-cell">
                        {effectiveDates(item)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </QueryMessage>
        </Card>
      )}

      <ModalDialog
        open={editor === 'rule'}
        onClose={close}
        title="Add contribution or rounding rule"
      >
        {save.isError && (
          <p role="alert" className="mb-4 text-sm text-google-red">
            {saveErrorMessage(save.error)}
          </p>
        )}
        <form
          className="space-y-4"
          onSubmit={ruleForm.handleSubmit((values) =>
            save.mutate({
              path: '/statutory/config',
              body: {
                ...values,
                value: ruleUnit === 'percent' ? String(Number(values.value) / 100) : values.value,
              },
            }),
          )}
        >
          {isAdmin && (
            <FormField id="sr-apply" label="Apply to">
              <select
                id="sr-apply"
                className={selectClass}
                value={firmOnly ? 'firm' : 'all'}
                onChange={(event) => {
                  const appliesToFirm = event.target.value === 'firm';
                  ruleForm.setValue('companyId', appliesToFirm ? selectedCompanyId : null);
                  if (appliesToFirm && !OVERRIDABLE_STATUTORY_KEYS.includes(ruleKey))
                    changeRule('EPF_ROUNDING');
                }}
              >
                <option value="firm">{firm?.name ?? 'Selected firm'}</option>
                <option value="all">All firms</option>
              </select>
            </FormField>
          )}
          <FormField id="sr-rule" label="Rule">
            <select
              id="sr-rule"
              className={selectClass}
              value={ruleKey}
              onChange={(event) => changeRule(event.target.value)}
            >
              {(firmOnly ? OVERRIDABLE_STATUTORY_KEYS : Object.keys(rules)).map((key) => (
                <option key={key} value={key}>
                  {rules[key].label}
                </option>
              ))}
            </select>
          </FormField>
          <FormField
            id="sr-value"
            label={
              {
                money: 'Amount (₹)',
                percent: 'Rate (%)',
                years: 'Age in years',
                rounding: 'Rounding method',
                boolean: 'Allow higher contributions',
              }[ruleUnit]
            }
          >
            {ruleUnit === 'rounding' || ruleUnit === 'boolean' ? (
              <select
                key={ruleUnit}
                id="sr-value"
                className={selectClass}
                {...ruleForm.register('value')}
              >
                {Object.entries(
                  ruleUnit === 'rounding' ? roundingLabels : { false: 'No', true: 'Yes' },
                ).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            ) : (
              <Input
                id="sr-value"
                type="number"
                required
                min="0"
                max={ruleUnit === 'percent' ? 100 : undefined}
                step={ruleUnit === 'years' ? 1 : 'any'}
                {...ruleForm.register('value')}
              />
            )}
          </FormField>
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField id="sr-from" label="Starts on">
              <Input id="sr-from" type="date" required {...ruleForm.register('effectiveFrom')} />
            </FormField>
            <FormField id="sr-to" label="Ends on (optional)">
              <Input
                id="sr-to"
                type="date"
                {...ruleForm.register('effectiveTo', { setValueAs: (value) => value || null })}
              />
            </FormField>
          </div>
          {!firmOnly && OVERRIDABLE_STATUTORY_KEYS.includes(ruleKey) && (
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" {...ruleForm.register('isCompanyOverridable')} />
              Allow individual firms to use a different value
            </label>
          )}
          {closeActions('Save rule')}
        </form>
      </ModalDialog>

      <ModalDialog open={editor === 'tax'} onClose={close} title="Add professional tax rate">
        {save.isError && (
          <p role="alert" className="mb-4 text-sm text-google-red">
            {saveErrorMessage(save.error)}
          </p>
        )}
        <form
          className="space-y-4"
          onSubmit={taxForm.handleSubmit((values) =>
            save.mutate({ path: '/statutory/pt-slabs', body: values }),
          )}
        >
          {isAdmin && (
            <FormField id="tax-apply" label="Apply to">
              <select
                id="tax-apply"
                className={selectClass}
                {...taxForm.register('companyId', { setValueAs: (value) => value || null })}
              >
                <option value="">All firms in this state</option>
                <option value={selectedCompanyId}>{firm?.name ?? 'Selected firm'}</option>
              </select>
            </FormField>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField id="tax-state" label="State">
              <Input id="tax-state" required {...taxForm.register('state')} />
            </FormField>
            <FormField id="tax-location" label="Municipality (optional)">
              <Input
                id="tax-location"
                {...taxForm.register('jurisdiction', { setValueAs: (value) => value || null })}
              />
            </FormField>
            <FormField id="tax-from" label="Monthly salary from (₹)">
              <Input
                id="tax-from"
                type="number"
                min="0"
                step="0.01"
                required
                {...taxForm.register('fromAmount')}
              />
            </FormField>
            <FormField id="tax-to" label="Monthly salary up to (₹, optional)">
              <Input
                id="tax-to"
                type="number"
                min="0"
                step="0.01"
                {...taxForm.register('toAmount', { setValueAs: (value) => value || null })}
              />
            </FormField>
            <FormField id="tax-amount" label="Tax deducted (₹)">
              <Input
                id="tax-amount"
                type="number"
                min="0"
                step="0.01"
                required
                {...taxForm.register('taxAmount')}
              />
            </FormField>
            <FormField id="tax-start" label="Starts on">
              <Input id="tax-start" type="date" required {...taxForm.register('effectiveFrom')} />
            </FormField>
          </div>
          {closeActions('Save tax rate')}
        </form>
      </ModalDialog>
    </div>
  );
}
