import { Building2, History, IndianRupee, Scale, ShieldCheck, UserCog, Users } from 'lucide-react';

export const settingsGroups = [
  {
    label: 'Company setup',
    items: [
      { to: '/companies', label: 'Client firms', icon: Building2 },
      { to: '/employees', label: 'Employees', icon: Users },
      { to: '/salary', label: 'Salary & revisions', icon: IndianRupee },
      { to: '/statutory', label: 'Statutory & PT', icon: Scale },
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
