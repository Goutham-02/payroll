import { ChevronRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { settingsGroups } from '../lib/navigation';

export function SettingsPage() {
  const { user } = useAuth();
  return (
    <div className="max-w-3xl space-y-7">
      <h1 className="text-2xl font-semibold">Settings</h1>
      {settingsGroups.map((group) => {
        const items = group.items.filter((item) => !item.adminOnly || user.role === 'ADMIN');
        return (
          items.length > 0 && (
            <section key={group.label}>
              <h2 className="mb-2 text-sm font-medium text-google-textMuted">{group.label}</h2>
              <div className="divide-y divide-google-border overflow-hidden rounded-2xl border border-google-border bg-google-surface">
                {items.map(({ to, label, icon }) => {
                  const Icon = icon;
                  return (
                    <Link
                      key={to}
                      to={to}
                      className="flex items-center gap-3 px-5 py-4 text-sm hover:bg-google-surfaceAlt"
                    >
                      <Icon size={18} className="text-google-textMuted" />
                      {label}
                      <ChevronRight size={16} className="ml-auto text-google-textMuted" />
                    </Link>
                  );
                })}
              </div>
            </section>
          )
        );
      })}
    </div>
  );
}
