import {
  Building2,
  CalendarCheck2,
  CalendarDays,
  Calculator,
  Download,
  FileSpreadsheet,
  History,
  IndianRupee,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Scale,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  Users,
} from 'lucide-react';
import { useState } from 'react';
import { NavLink } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import { useTheme } from '../../hooks/useTheme';
import { useWorkspace } from '../../hooks/useWorkspace';
import { cn } from '../../lib/apiClient';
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
  const [sidebarOpen, setSidebarOpen] = useState(true);

  const navItems = [
    { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
    { to: '/companies', label: 'Client Firms', icon: Building2, end: false },
    { to: '/employees', label: 'Employees', icon: Users, end: false },
    { to: '/salary', label: 'Salary & Revisions', icon: IndianRupee, end: false },
    { to: '/statutory', label: 'Statutory & PT', icon: Scale, end: false },
    { to: '/attendance', label: 'Attendance', icon: CalendarCheck2, end: false },
    { to: '/adjustments', label: 'Adjustments', icon: SlidersHorizontal, end: false },
    { to: '/payroll', label: 'Payroll Run', icon: Calculator, end: false },
    { to: '/verification', label: 'Verification', icon: ShieldAlert, end: false },
    { to: '/reports', label: 'Reports & ECR', icon: Download, end: false },
    { to: '/history', label: 'Payroll History', icon: History, end: false },
    { to: '/audit', label: 'Audit Logs', icon: ShieldCheck, end: false },
  ];

  return (
    <div className="flex min-h-dvh flex-col bg-google-canvas">
      <a
        href="#main-content"
        className="visually-hidden fixed left-3 top-3 z-50 rounded-full bg-google-blue px-4 py-2 text-sm font-medium text-google-onBlue shadow-elevated"
      >
        Skip to main content
      </a>

      <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-google-border bg-google-surface px-4 lg:px-6">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setSidebarOpen((v) => !v)}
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
              <span className="ml-2 hidden text-xs text-google-textMuted sm:inline">
                Statutory Compliance Suite
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-2 rounded-full border border-google-border bg-google-canvas px-3 py-1.5">
            <Building2 className="h-4 w-4 text-google-textMuted" aria-hidden="true" />
            <label htmlFor="global-company-select" className="visually-hidden">
              Active client firm
            </label>
            <select
              id="global-company-select"
              value={selectedCompanyId}
              onChange={(e) => setSelectedCompanyId(e.target.value)}
              className="max-w-[220px] bg-transparent text-sm font-medium text-google-text focus:outline-none"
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

          <div className="hidden items-center gap-1.5 rounded-full border border-google-border bg-google-canvas px-3 py-1.5 md:flex">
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

          <button
            type="button"
            onClick={toggleTheme}
            aria-pressed={theme === 'dark'}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-google-border bg-google-surface text-google-textMuted hover:bg-google-surfaceAlt hover:text-google-text"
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

      <div className="flex flex-1">
        {sidebarOpen && (
          <aside className="w-64 shrink-0 border-r border-google-border bg-google-surface px-3 py-4">
            <nav aria-label="Primary" className="space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    className={({ isActive }) =>
                      cn(
                        'flex items-center gap-3 rounded-full px-4 py-2.5 text-sm font-medium transition-colors',
                        isActive
                          ? 'bg-google-blueSoft text-google-blueText'
                          : 'text-google-textMuted hover:bg-google-surfaceAlt hover:text-google-text',
                      )
                    }
                  >
                    {({ isActive }) => (
                      <>
                        <Icon
                          className={cn(
                            'h-4 w-4',
                            isActive ? 'text-google-blueText' : 'text-google-textMuted',
                          )}
                          aria-hidden="true"
                        />
                        <span>{item.label}</span>
                      </>
                    )}
                  </NavLink>
                );
              })}
            </nav>

            <div className="mt-8 rounded-2xl border border-google-border bg-google-canvas p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-google-textMuted">
                  Phase 4
                </span>
                <StatusPill tone="blue">Payroll Engine</StatusPill>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-google-textMuted">
                Pure Decimal.js statutory engine, formula trail drill-down & run lock state machine
                active.
              </p>
            </div>
          </aside>
        )}

        <main id="main-content" tabIndex={-1} className="min-w-0 flex-1 p-6 lg:p-8">
          {children}
        </main>
      </div>
    </div>
  );
}
