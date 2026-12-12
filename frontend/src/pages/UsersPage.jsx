import { zodResolver } from '@hookform/resolvers/zod';
import { createUserSchema, ROLES } from '@payroll/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { ModalDialog } from '../components/ui/ModalDialog';
import { Button, Card, Input, StatusPill } from '../components/ui/Primitives';
import { useWorkspace } from '../hooks/useWorkspace';
import { ApiClientError, apiRequest } from '../lib/apiClient';

export function UsersPage() {
  const { companies } = useWorkspace();
  const queryClient = useQueryClient();
  const [modalOpen, setModalOpen] = useState(false);
  const [errorMsg, setErrorMsg] = useState(null);

  const { data: users = [] } = useQuery({
    queryKey: ['users'],
    queryFn: () => apiRequest('/users'),
  });

  const form = useForm({
    resolver: zodResolver(createUserSchema),
    defaultValues: { role: 'CONSULTANT', companyIds: [] },
  });

  const createMutation = useMutation({
    mutationFn: (payload) =>
      apiRequest('/users', { method: 'POST', body: JSON.stringify(payload) }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['users'] });
      setModalOpen(false);
      form.reset();
    },
    onError: (err) => {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Failed to create user');
    },
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-google-text">
            Users & Company Access (RBAC)
          </h1>
          <p className="mt-1 text-sm text-google-textMuted">
            Assign roles (ADMIN, CONSULTANT, DATA_ENTRY, VIEWER) and client company scope.
          </p>
        </div>
        <Button
          onClick={() => {
            setErrorMsg(null);
            setModalOpen(true);
          }}
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Add User
        </Button>
      </div>

      <Card className="overflow-hidden">
        <div className="table-wrapper" tabIndex={0} role="region" aria-label="Users table">
          <table className="text-left text-sm">
            <thead className="border-b border-google-border text-xs uppercase text-google-textMuted">
              <tr>
                <th scope="col" className="px-6 py-3">
                  Name
                </th>
                <th scope="col" className="px-6 py-3">
                  Email
                </th>
                <th scope="col" className="px-6 py-3">
                  Role
                </th>
                <th scope="col" className="px-6 py-3">
                  Company Scope
                </th>
                <th scope="col" className="px-6 py-3">
                  Status
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-google-border bg-google-surface">
              {users.map((u) => (
                <tr key={u.id}>
                  <td className="px-6 py-3.5 font-medium text-google-text">{u.fullName}</td>
                  <td className="px-6 py-3.5 text-google-textMuted">{u.email}</td>
                  <td className="px-6 py-3.5">
                    <StatusPill tone="blue">
                      <ShieldCheck className="mr-1 h-3 w-3" aria-hidden="true" />
                      {u.role}
                    </StatusPill>
                  </td>
                  <td className="px-6 py-3.5 text-google-textMuted">
                    {u.role === 'ADMIN' ? 'All Companies' : `${u.companyIds.length} firm(s)`}
                  </td>
                  <td className="px-6 py-3.5">
                    <StatusPill tone={u.isActive ? 'green' : 'neutral'}>
                      {u.isActive ? 'Active' : 'Disabled'}
                    </StatusPill>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <ModalDialog open={modalOpen} onClose={() => setModalOpen(false)} title="Create User">
        {errorMsg && (
          <div role="alert" className="mb-4 rounded-xl bg-google-redSoft p-3 text-sm text-google-red">
            {errorMsg}
          </div>
        )}
        <form onSubmit={form.handleSubmit((v) => createMutation.mutate(v))} className="space-y-4">
          <div>
            <label htmlFor="u-name" className="mb-1 block text-xs font-medium">
              Full Name
            </label>
            <Input id="u-name" {...form.register('fullName')} />
          </div>
          <div>
            <label htmlFor="u-email" className="mb-1 block text-xs font-medium">
              Email
            </label>
            <Input id="u-email" type="email" {...form.register('email')} />
          </div>
          <div>
            <label htmlFor="u-pass" className="mb-1 block text-xs font-medium">
              Temporary Password
            </label>
            <Input id="u-pass" type="password" {...form.register('password')} />
          </div>
          <div>
            <label htmlFor="u-role" className="mb-1 block text-xs font-medium">
              Role
            </label>
            <select
              id="u-role"
              className="w-full rounded-lg border border-google-border bg-google-surface px-3 py-2 text-sm text-google-text"
              {...form.register('role')}
            >
              {ROLES.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>
          <fieldset>
            <legend className="mb-1.5 text-xs font-medium text-google-text">
              Assigned Client Firms
            </legend>
            <div className="max-h-40 space-y-1.5 overflow-y-auto rounded-xl border border-google-border p-3 text-sm">
              {companies.map((c) => (
                <label key={c.id} className="flex items-center gap-2">
                  <input type="checkbox" value={c.id} {...form.register('companyIds')} />
                  <span>{c.name}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={createMutation.isPending}>
              Create User
            </Button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
