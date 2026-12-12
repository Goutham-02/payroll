import {
  Building2,
  CalendarCheck2,
  CalendarDays,
  Calculator,
  Download,
  FileSpreadsheet,
  Settings,
  ArrowLeft,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Sun,
} from 'lucide-react';
import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import { useTheme } from '../../hooks/useTheme';
import { useWorkspace } from '../../hooks/useWorkspace';
import { cn } from '../../lib/apiClient';
import { usePeriodReports } from '../../hooks/usePeriodReports';
import { settingsGroups } from '../../lib/navigation';
import { StatusPill } from '../ui/Primitives';

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export function AppShell({ children }) {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const {
    companies,
    selectedCompanyId,
    setSelectedCompanyId,
    selectedMonth,
    setSelectedMonth,
    selectedYear,
    setSelectedYear,
  } = useWorkspace();
  const [sidebarOpen, setSidebarOpen] = useState(
    () => window.matchMedia('(min-width: 768px)').matches,
  );
  const { pathname, search } = useLocation();
  const period = usePeriodReports();
  const status = period.data?.run?.status ?? 'DRAFT';
  const setting = settingsGroups
    .flatMap((group) => group.items)
    .find((item) => item.to === pathname);
  const navItems = [
    { to: '/', label: 'Overview', icon: LayoutDashboard },
    { to: '/attendance', label: 'Attendance', icon: CalendarCheck2, child: '/adjustments' },
    { to: '/payroll', label: 'Payroll Run', icon: Calculator, child: '/verification' },
    { to: '/reports', label: 'Reports', icon: Download },
    { to: '/settings', label: 'Settings', icon: Settings },
  ];

  return (
    <div className="flex min-h-dvh flex-col bg-google-canvas">
      <a
        href="#main-content"
        className="visually-hidden fixed left-3 top-3 z-50 rounded-full bg-google-blue px-4 py-2 text-sm font-medium text-google-onBlue shadow-elevated"
      >
        Skip to main content
      </a>

      <header className="sticky top-0 z-30 flex min-h-16 flex-wrap items-center justify-between gap-2 py-2 border-b border-google-border bg-google-surface px-4 lg:px-6">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setSidebarOpen((v) => !v)}
            aria-expanded={sidebarOpen}
            aria-label={sidebarOpen ? 'Collapse navigation' : 'Expand navigation'}
            className="inline-flex h-10 w-10 items-center justify-center rounded-full text-google-textMuted hover:bg-google-surfaceAlt"
          >
            <Menu className="h-5 w-5" aria-hidden="true" />
          </button>
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-google-blue text-google-onBlue">
              <FileSpreadsheet className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <span className="text-base font-semibold tracking-tight text-google-text">
                Payroll Desk
              </span>
            </div>
          </div>
        </div>

        <div className="contents md:flex md:flex-wrap md:items-center md:gap-2.5">
          <div className="order-last flex min-w-0 items-center gap-2 rounded-full md:order-none border border-google-border bg-google-canvas px-3 py-1.5">
            <Building2 className="h-4 w-4 text-google-textMuted" aria-hidden="true" />
            <label htmlFor="global-company-select" className="visually-hidden">
              Active client firm
            </label>
            <select
              id="global-company-select"
              value={selectedCompanyId}
              onChange={(e) => setSelectedCompanyId(e.target.value)}
              className="max-w-[115px] sm:max-w-[220px] bg-transparent text-sm font-medium text-google-text focus:outline-none"
            >
              {companies.length === 0 ? (
                <option value="">No firms available</option>
              ) : (
                companies.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))
              )}
            </select>
          </div>

          <div className="order-last flex items-center gap-1.5 md:order-none rounded-full border border-google-border bg-google-canvas px-3 py-1.5">
            <CalendarDays className="h-4 w-4 text-google-textMuted" aria-hidden="true" />
            <label htmlFor="global-month-select" className="visually-hidden">
              Payroll month
            </label>
            <select
              id="global-month-select"
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(Number(e.target.value))}
              className="bg-transparent text-sm font-medium text-google-text focus:outline-none"
            >
              {MONTHS.map((m, idx) => (
                <option key={m} value={idx + 1}>
                  {m}
                </option>
              ))}
            </select>
            <label htmlFor="global-year-select" className="visually-hidden">
              Payroll year
            </label>
            <select
              id="global-year-select"
              value={selectedYear}
              onChange={(e) => setSelectedYear(Number(e.target.value))}
              className="bg-transparent text-sm font-medium text-google-text focus:outline-none"
            >
              {[2024, 2025, 2026, 2027].map((yr) => (
                <option key={yr} value={yr}>
                  {yr}
                </option>
              ))}
            </select>
          </div>

          {selectedCompanyId && period.isSuccess && (
            <div className="order-last md:order-none">
              <StatusPill tone={status === 'LOCKED' ? 'green' : 'blue'}>
                {status.toLowerCase()}
              </StatusPill>
            </div>
          )}
          <button
            type="button"
            onClick={toggleTheme}
            aria-pressed={theme === 'dark'}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            className="ml-auto inline-flex h-9 w-9 md:ml-0 items-center justify-center rounded-full border border-google-border bg-google-surface text-google-textMuted hover:bg-google-surfaceAlt hover:text-google-text"
          >
            {theme === 'dark' ? (
              <Sun className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Moon className="h-4 w-4" aria-hidden="true" />
            )}
          </button>

          <div className="flex items-center gap-2 pl-1">
            <div className="hidden text-right sm:block">
              <div className="text-xs font-medium text-google-text">{user?.fullName}</div>
              <div className="text-[11px] text-google-textMuted">{user?.role}</div>
            </div>
            <button
              type="button"
              onClick={() => void logout()}
              aria-label="Sign out"
              title="Sign out"
              className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-google-border bg-google-surface text-google-textMuted hover:bg-google-surfaceAlt hover:text-google-red"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      <div className="flex flex-1 flex-col md:flex-row">
        {sidebarOpen && (
          <aside className="shrink-0 border-b border-google-border bg-google-surface p-3 md:w-48 md:border-b-0 md:border-r lg:w-56">
            <nav
              aria-label="Primary"
              className="flex flex-col gap-1 md:sticky md:top-20 md:min-h-[calc(100dvh-6rem)]"
            >
              {navItems.map(({ to, label, icon, child }) => {
                const Icon = icon;
                const active =
                  pathname === to || child === pathname || (to === '/settings' && setting);
                return (
                  <Link
                    key={to}
                    to={to}
                    aria-current={active ? 'page' : undefined}
                    onClick={() => {
                      if (!window.matchMedia('(min-width: 768px)').matches) setSidebarOpen(false);
                    }}
                    className={cn(
                      'flex items-center gap-3 rounded-xl px-4 py-3 text-sm font-medium',
                      to === '/settings' && 'mt-3 md:mt-auto',
                      active
                        ? 'bg-google-blueSoft text-google-blueText'
                        : 'text-google-textMuted hover:bg-google-surfaceAlt',
                    )}
                  >
                    <Icon size={18} aria-hidden="true" />
                    {label}
                  </Link>
                );
              })}
            </nav>
          </aside>
        )}
        <main
          id="main-content"
          tabIndex={-1}
          key={`${selectedCompanyId}-${selectedYear}-${selectedMonth}`}
          className="min-w-0 flex-1 p-4 sm:p-6 lg:p-8"
        >
          {new URLSearchParams(search).get('from') === 'verification' ? (
            <Link to="/verification" className="flow-link mb-3">
              <ArrowLeft size={15} />
              Back to verification
            </Link>
          ) : (
            setting && (
              <Link to="/settings" className="flow-link mb-3">
                <ArrowLeft size={15} />
                Settings
              </Link>
            )
          )}
          {children}
        </main>
      </div>
    </div>
  );
}
