import { Building2, History, Scale, ShieldCheck, UserCog, Users } from 'lucide-react';

export const masterRollPath = '/master-roll';

export const settingsGroups = [
  {
    label: 'Company setup',
    items: [
      { to: '/companies', label: 'Client firms', icon: Building2 },
      { to: masterRollPath, label: 'Master Roll', icon: Users },
      { to: '/statutory', label: 'Payroll taxes & contributions', icon: Scale },
    ],
  },
  {
    label: 'History',
    items: [
      { to: '/history', label: 'Payroll history', icon: History },
      { to: '/audit', label: 'Audit logs', icon: ShieldCheck },
    ],
  },
  {
    label: 'Access',
    items: [{ to: '/users', label: 'User management', icon: UserCog, adminOnly: true }],
  },
];
