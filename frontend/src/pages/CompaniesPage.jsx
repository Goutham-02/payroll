import { zodResolver } from '@hookform/resolvers/zod';
import {
  createBranchSchema,
  createCompanySchema,
  createRegistrationSchema,
  REGISTRATION_TYPES,
} from '@payroll/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarDays, MapPin, Plus, Shield } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { ModalDialog } from '../components/ui/ModalDialog';
import { Button, Card, Input, StatusPill } from '../components/ui/Primitives';
import { useAuth } from '../hooks/useAuth';
import { useWorkspace } from '../hooks/useWorkspace';
import { ApiClientError, apiRequest } from '../lib/apiClient';
import { payDayOptions } from '../lib/payrollWorkflow';

function PayDaysSettings({ firm, canEdit }) {
  const queryClient = useQueryClient();
  const [choice, setChoice] = useState(null);
  const basis = firm.payrollPolicy?.lopBasis ?? 'CALENDAR_DAYS';
  const save = useMutation({
    mutationFn: (lopBasis) =>
      apiRequest(`/companies/${firm.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ payrollPolicy: { lopBasis } }),
      }),
    onSuccess: async (updated) => {
      queryClient.setQueryData(['company-details', firm.id], (current) => ({
        ...current,
        ...updated,
      }));
      setChoice(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['companies'] }),
        queryClient.invalidateQueries({ queryKey: ['attendance-grid', firm.id] }),
      ]);
    },
  });

  return (
    <Card className="p-5 sm:p-6">
      <h2 className="flex items-center gap-2 text-lg font-medium">
        <CalendarDays size={19} className="text-google-textMuted" aria-hidden="true" />
        Payroll days
      </h2>
      <p className="mt-2 text-sm text-google-textMuted">
        Choose how many days count as a full month when calculating partial pay and overtime.
      </p>
      {canEdit ? (
        <form
          className="mt-4 space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (choice && choice !== basis && !save.isPending) save.mutate(choice);
          }}
        >
          <div className="flex flex-wrap items-end gap-2">
            <div className="min-w-0 flex-1">
              <label htmlFor="firm-pay-days" className="mb-1 block text-sm font-medium">
                Days used to calculate pay
              </label>
              <select
                id="firm-pay-days"
                className="w-full rounded-lg border border-google-border bg-google-surface px-3 py-2 text-sm"
                value={choice ?? basis}
                disabled={save.isPending}
                onChange={(event) => {
                  save.reset();
                  setChoice(event.target.value);
                }}
              >
                {Object.entries(payDayOptions).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
            <Button type="submit" disabled={!choice || choice === basis || save.isPending}>
              {save.isPending ? 'Saving…' : 'Save payroll days'}
            </Button>
          </div>
          {save.isSuccess && (
            <p role="status" className="text-sm text-google-green">
              Payroll days saved for {firm.name}. Recalculate any open run to use this setting.
            </p>
          )}
          {save.isError && (
            <p role="alert" className="text-sm text-google-red">
              Couldn’t save payroll days. {save.error.message}
            </p>
          )}
        </form>
      ) : (
        <p className="mt-3 text-sm font-medium">
          {payDayOptions[basis] ?? payDayOptions.CALENDAR_DAYS}
        </p>
      )}
    </Card>
  );
}

export function CompaniesPage() {
  const { user } = useAuth();
  const { selectedCompanyId, setSelectedCompanyId } = useWorkspace();
  const queryClient = useQueryClient();

  const [companyModalOpen, setCompanyModalOpen] = useState(false);
  const [branchModalOpen, setBranchModalOpen] = useState(false);
  const [regModalOpen, setRegModalOpen] = useState(false);
  const [errorMsg, setErrorMsg] = useState(null);

  const companyDetails = useQuery({
    queryKey: ['company-details', selectedCompanyId],
    queryFn: () => apiRequest(`/companies/${selectedCompanyId}`),
    enabled: Boolean(selectedCompanyId),
  });
  const details = companyDetails.data;

  const companyForm = useForm({
    resolver: zodResolver(createCompanySchema),
    defaultValues: {
      name: '',
      pan: '',
      tan: '',
      address: '',
      city: '',
      state: 'Karnataka',
      pincode: '',
      payrollPolicy: {
        lopBasis: 'CALENDAR_DAYS',
        otMultiplier: '2.00',
        weeklyOffPolicy: 'PAID',
        earnedWageRounding: 'ROUND_HALF_UP',
        esiErRoundingLevel: 'TOTAL',
        recentLeftMonths: 3,
        grossVarianceThresholdPct: '25.00',
        roundingDefaults: {
          earnings: 'ROUND_HALF_UP',
          epf: 'ROUND_HALF_UP',
          esi: 'ROUND_UP',
          pt: 'ROUND_HALF_UP',
          netPay: 'ROUND_HALF_UP',
        },
      },
    },
  });

  const branchForm = useForm({
    resolver: zodResolver(createBranchSchema),
    defaultValues: { code: '', name: '', state: 'Karnataka', isHeadOffice: false },
  });

  const regForm = useForm({
    resolver: zodResolver(createRegistrationSchema),
    defaultValues: {
      type: 'EPFO',
      registrationCode: '',
      state: 'Karnataka',
      effectiveFrom: '2025-04-01',
    },
  });

  const formatApiError = (err, fallback) => {
    if (!(err instanceof ApiClientError)) return fallback;
    if (Array.isArray(err.details) && err.details.length > 0) {
      const first = err.details.map((d) => `${d.path ? `${d.path}: ` : ''}${d.message}`).join('; ');
      return `${err.message} (${first})`;
    }
    return err.message;
  };

  const createCompanyMutation = useMutation({
    mutationFn: (payload) =>
      apiRequest('/companies', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: (created) => {
      setErrorMsg(null);
      queryClient.setQueryData(['companies'], (prev = []) =>
        prev.some((c) => c.id === created.id) ? prev : [...prev, created],
      );
      setSelectedCompanyId(created.id);
      void queryClient.invalidateQueries({ queryKey: ['companies'] });
      void queryClient.invalidateQueries({ queryKey: ['payroll-pending'] });
      setCompanyModalOpen(false);
      companyForm.reset();
    },
    onError: (err) => {
      setErrorMsg(formatApiError(err, 'Failed to create company'));
    },
  });

  const createBranchMutation = useMutation({
    mutationFn: (payload) =>
      apiRequest(`/companies/${selectedCompanyId}/branches`, {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['company-details', selectedCompanyId] });
      setBranchModalOpen(false);
      branchForm.reset();
    },
    onError: (err) => {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Failed to create branch');
    },
  });

  const createRegMutation = useMutation({
    mutationFn: (payload) =>
      apiRequest(`/companies/${selectedCompanyId}/registrations`, {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['company-details', selectedCompanyId] });
      setRegModalOpen(false);
      regForm.reset();
    },
    onError: (err) => {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Failed to add registration');
    },
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-google-text">Client firms</h1>
          <p className="mt-1 text-sm text-google-textMuted">
            Manage firm details, payroll days, branches, and registrations.
          </p>
        </div>
        {user?.role === 'ADMIN' && (
          <Button
            onClick={() => {
              setErrorMsg(null);
              setCompanyModalOpen(true);
            }}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            New Client Firm
          </Button>
        )}
      </div>

      {companyDetails.isLoading && (
        <p role="status" className="text-sm text-google-textMuted">
          Loading firm details…
        </p>
      )}
      {companyDetails.isError && (
        <div className="flex flex-wrap items-center gap-3">
          <p role="alert" className="text-sm text-google-red">
            Couldn’t load firm details.
          </p>
          <Button variant="secondary" onClick={() => companyDetails.refetch()}>
            Retry
          </Button>
        </div>
      )}

      {details && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card className="p-6">
            <div className="flex items-start justify-between">
              <div>
                <h2 className="text-lg font-medium text-google-text">{details.name}</h2>
                <p className="text-sm text-google-textMuted">
                  {details.legalName ?? details.address}
                </p>
              </div>
              <StatusPill tone={details.isActive ? 'green' : 'neutral'}>
                {details.isActive ? 'Active' : 'Inactive'}
              </StatusPill>
            </div>

            <dl className="mt-5 grid grid-cols-2 gap-4 text-sm">
              <div>
                <dt className="text-xs font-medium text-google-textMuted">PAN</dt>
                <dd className="mt-0.5 font-mono text-google-text">{details.pan}</dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-google-textMuted">TAN</dt>
                <dd className="mt-0.5 font-mono text-google-text">{details.tan ?? '—'}</dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-google-textMuted">City / State</dt>
                <dd className="mt-0.5 text-google-text">
                  {details.city}, {details.state} ({details.pincode})
                </dd>
              </div>
            </dl>
          </Card>

          <PayDaysSettings
            key={details.id}
            firm={details}
            canEdit={['ADMIN', 'CONSULTANT'].includes(user.role)}
          />

          <Card className="p-6">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <MapPin className="h-5 w-5 text-google-blue" aria-hidden="true" />
                <h2 className="text-lg font-medium text-google-text">Branches</h2>
              </div>
              {(user?.role === 'ADMIN' || user?.role === 'CONSULTANT') && (
                <Button
                  variant="secondary"
                  onClick={() => {
                    setErrorMsg(null);
                    setBranchModalOpen(true);
                  }}
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Add Branch
                </Button>
              )}
            </div>
            <ul className="mt-4 divide-y divide-google-border">
              {details.branches.map((b) => (
                <li key={b.id} className="flex items-center justify-between py-3 text-sm">
                  <div>
                    <span className="font-medium text-google-text">{b.name}</span>
                    <span className="ml-2 font-mono text-xs text-google-textMuted">({b.code})</span>
                    <div className="text-xs text-google-textMuted">{b.state}</div>
                  </div>
                  {b.isHeadOffice && <StatusPill tone="blue">Head Office</StatusPill>}
                </li>
              ))}
            </ul>
          </Card>

          <Card className="p-6 lg:col-span-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Shield className="h-5 w-5 text-google-green" aria-hidden="true" />
                <h2 className="text-lg font-medium text-google-text">Payroll registrations</h2>
              </div>
              {(user?.role === 'ADMIN' || user?.role === 'CONSULTANT') && (
                <Button
                  variant="secondary"
                  onClick={() => {
                    setErrorMsg(null);
                    setRegModalOpen(true);
                  }}
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Add Registration
                </Button>
              )}
            </div>

            <div
              className="table-wrapper mt-4"
              tabIndex={0}
              role="region"
              aria-label="Statutory registrations"
            >
              <table className="text-left text-sm">
                <thead className="border-b border-google-border text-xs uppercase text-google-textMuted">
                  <tr>
                    <th scope="col" className="px-4 py-2.5">
                      Type
                    </th>
                    <th scope="col" className="px-4 py-2.5">
                      Registration Code
                    </th>
                    <th scope="col" className="px-4 py-2.5">
                      State
                    </th>
                    <th scope="col" className="px-4 py-2.5">
                      Effective From
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-google-border">
                  {details.registrations.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-4 py-6 text-center text-google-textMuted">
                        No statutory registrations configured yet.
                      </td>
                    </tr>
                  ) : (
                    details.registrations.map((r) => (
                      <tr key={r.id}>
                        <td className="px-4 py-3">
                          <StatusPill tone="blue">{r.type}</StatusPill>
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-google-text">
                          {r.registrationCode}
                        </td>
                        <td className="px-4 py-3 text-google-textMuted">{r.state}</td>
                        <td className="px-4 py-3 text-google-textMuted">{r.effectiveFrom}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      <ModalDialog
        open={companyModalOpen}
        onClose={() => setCompanyModalOpen(false)}
        title="Add Client Firm"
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
          onSubmit={companyForm.handleSubmit(
            (v) => {
              setErrorMsg(null);
              createCompanyMutation.mutate(v);
            },
            (errors) => {
              const firstMsg = Object.values(errors)
                .map((e) => e?.message)
                .filter(Boolean)[0];
              setErrorMsg(
                firstMsg ?? 'Please fix the highlighted validation errors before saving.',
              );
            },
          )}
          className="grid gap-4 sm:grid-cols-2"
        >
          <div className="sm:col-span-2">
            <label htmlFor="c-name" className="mb-1 block text-xs font-medium text-google-text">
              Company Name
            </label>
            <Input id="c-name" placeholder="Nandi Marketing" {...companyForm.register('name')} />
            {companyForm.formState.errors.name && (
              <p className="mt-1 text-xs text-google-red">
                {companyForm.formState.errors.name.message}
              </p>
            )}
          </div>
          <div>
            <label htmlFor="c-pan" className="mb-1 block text-xs font-medium text-google-text">
              PAN (10 chars, e.g. ABCDE1234F)
            </label>
            <Input id="c-pan" placeholder="ABCDE1234F" {...companyForm.register('pan')} />
            {companyForm.formState.errors.pan && (
              <p className="mt-1 text-xs text-google-red">
                {companyForm.formState.errors.pan.message}
              </p>
            )}
          </div>
          <div>
            <label htmlFor="c-tan" className="mb-1 block text-xs font-medium text-google-text">
              TAN (optional, e.g. BLRA12345B)
            </label>
            <Input id="c-tan" placeholder="BLRA12345B" {...companyForm.register('tan')} />
            {companyForm.formState.errors.tan && (
              <p className="mt-1 text-xs text-google-red">
                {companyForm.formState.errors.tan.message}
              </p>
            )}
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="c-addr" className="mb-1 block text-xs font-medium text-google-text">
              Registered Address
            </label>
            <Input
              id="c-addr"
              placeholder="Main Road, Tumkur"
              {...companyForm.register('address')}
            />
            {companyForm.formState.errors.address && (
              <p className="mt-1 text-xs text-google-red">
                {companyForm.formState.errors.address.message}
              </p>
            )}
          </div>
          <div>
            <label htmlFor="c-city" className="mb-1 block text-xs font-medium text-google-text">
              City
            </label>
            <Input id="c-city" placeholder="Tumkur" {...companyForm.register('city')} />
            {companyForm.formState.errors.city && (
              <p className="mt-1 text-xs text-google-red">
                {companyForm.formState.errors.city.message}
              </p>
            )}
          </div>
          <div>
            <label htmlFor="c-state" className="mb-1 block text-xs font-medium text-google-text">
              State
            </label>
            <Input id="c-state" {...companyForm.register('state')} />
            {companyForm.formState.errors.state && (
              <p className="mt-1 text-xs text-google-red">
                {companyForm.formState.errors.state.message}
              </p>
            )}
          </div>
          <div>
            <label htmlFor="c-pin" className="mb-1 block text-xs font-medium text-google-text">
              Pincode (6 digits)
            </label>
            <Input id="c-pin" placeholder="560001" {...companyForm.register('pincode')} />
            {companyForm.formState.errors.pincode && (
              <p className="mt-1 text-xs text-google-red">
                {companyForm.formState.errors.pincode.message}
              </p>
            )}
          </div>
          <div>
            <label htmlFor="c-lop" className="mb-1 block text-xs font-medium text-google-text">
              Days used to calculate pay
            </label>
            <select
              id="c-lop"
              className="w-full rounded-lg border border-google-border bg-google-surface px-3 py-2 text-sm text-google-text"
              {...companyForm.register('payrollPolicy.lopBasis')}
            >
              {Object.entries(payDayOptions).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setCompanyModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={createCompanyMutation.isPending}>
              {createCompanyMutation.isPending ? 'Saving...' : 'Create Firm'}
            </Button>
          </div>
        </form>
      </ModalDialog>

      <ModalDialog
        open={branchModalOpen}
        onClose={() => setBranchModalOpen(false)}
        title="Add Branch"
        maxWidthClass="max-w-lg"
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
          onSubmit={branchForm.handleSubmit((v) => createBranchMutation.mutate(v))}
          className="space-y-4"
        >
          <div>
            <label htmlFor="b-code" className="mb-1 block text-xs font-medium text-google-text">
              Branch Code
            </label>
            <Input id="b-code" placeholder="BLR-2" {...branchForm.register('code')} />
          </div>
          <div>
            <label htmlFor="b-name" className="mb-1 block text-xs font-medium text-google-text">
              Branch Name
            </label>
            <Input id="b-name" {...branchForm.register('name')} />
          </div>
          <div>
            <label htmlFor="b-state" className="mb-1 block text-xs font-medium text-google-text">
              State
            </label>
            <Input id="b-state" defaultValue="Karnataka" {...branchForm.register('state')} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setBranchModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={createBranchMutation.isPending}>
              Save Branch
            </Button>
          </div>
        </form>
      </ModalDialog>

      <ModalDialog
        open={regModalOpen}
        onClose={() => setRegModalOpen(false)}
        title="Add Statutory Registration"
        maxWidthClass="max-w-lg"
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
          onSubmit={regForm.handleSubmit((v) => createRegMutation.mutate(v))}
          className="space-y-4"
        >
          <div>
            <label htmlFor="r-type" className="mb-1 block text-xs font-medium text-google-text">
              Type
            </label>
            <select
              id="r-type"
              className="w-full rounded-lg border border-google-border bg-google-surface px-3 py-2 text-sm text-google-text"
              {...regForm.register('type')}
            >
              {REGISTRATION_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="r-code" className="mb-1 block text-xs font-medium text-google-text">
              Registration Code
            </label>
            <Input id="r-code" {...regForm.register('registrationCode')} />
          </div>
          <div>
            <label htmlFor="r-state" className="mb-1 block text-xs font-medium text-google-text">
              State
            </label>
            <Input id="r-state" defaultValue="Karnataka" {...regForm.register('state')} />
          </div>
          <div>
            <label htmlFor="r-eff" className="mb-1 block text-xs font-medium text-google-text">
              Effective From
            </label>
            <Input id="r-eff" type="date" {...regForm.register('effectiveFrom')} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setRegModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={createRegMutation.isPending}>
              Save Registration
            </Button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
