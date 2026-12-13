import { ChevronRight } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { settingsGroups } from '../lib/navigation';

export function SettingsPage() {
  const { user } = useAuth();
  const [update, setUpdate] = useState(null);
  useEffect(() => {
    if (!window.desktopUpdates) return undefined;
    window.desktopUpdates.getState().then(setUpdate);
    return window.desktopUpdates.subscribe(setUpdate);
  }, []);
  return (
    <div className="max-w-3xl space-y-7">
      <h1 className="text-2xl font-semibold">Settings</h1>
      {update && (
        <section>
          <h2 className="mb-2 text-sm font-medium text-google-textMuted">Application updates</h2>
          <div className="rounded-2xl border border-google-border bg-google-surface px-5 py-4 text-sm">
            <p>Installed version: {update.version}</p>
            <p className="mt-2 text-google-textMuted" role="status">
              {update.status === 'idle' && 'Check for the latest release.'}
              {update.status === 'checking' && 'Checking for updates...'}
              {update.status === 'available' && `Update ${update.latest} is available.`}
              {update.status === 'downloading' && `Downloading update: ${update.percent}%`}
              {update.status === 'current' && 'You are up to date.'}
              {update.status === 'downloaded' && `Version ${update.latest} is ready to install.`}
              {update.status === 'error' && `Update failed: ${update.message}`}
            </p>
            <button
              type="button"
              className="mt-3 rounded-lg bg-google-blue px-4 py-2 font-medium text-google-onBlue disabled:opacity-50"
              disabled={['checking', 'available', 'downloading'].includes(update.status)}
              onClick={() =>
                update.status === 'downloaded'
                  ? window.desktopUpdates.install()
                  : window.desktopUpdates.check()
              }
            >
              {update.status === 'downloaded' ? 'Restart and install' : 'Check for updates'}
            </button>
          </div>
        </section>
      )}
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
