import {
  CalendarCheck2,
  Building2,
  CalendarDays,
  ChevronDown,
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
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import { useTheme } from '../../hooks/useTheme';
import { useWorkspace } from '../../hooks/useWorkspace';
import { cn } from '../../lib/apiClient';
import { settingsGroups } from '../../lib/navigation';
import { formatPayrollPeriod, payrollMonths } from '../../lib/payrollWorkflow';
import { Button } from '../ui/Primitives';

const periodPages = new Set([
  '/',
  '/attendance',
  '/adjustments',
  '/payroll',
  '/verification',
  '/reports',
  '/statutory',
]);
const payrollYears = Array.from({ length: 101 }, (_, index) => 2000 + index);

function HeaderDisclosure({ trigger, label, onClose, children }) {
  const details = useRef(null);
  useEffect(() => {
    const element = details.current;
    const closeOutside = (event) => {
      if (!element.contains(event.target)) element.open = false;
    };
    document.addEventListener('pointerdown', closeOutside);
    return () => document.removeEventListener('pointerdown', closeOutside);
  }, []);

  const close = () => {
    details.current.open = false;
    details.current.querySelector('summary').focus();
  };

  return (
    <details
      ref={details}
      className="relative"
      onToggle={(event) => {
        if (!event.currentTarget.open) onClose?.();
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && details.current.open) {
          event.preventDefault();
          close();
        }
      }}
    >
      <summary
        aria-label={label}
        className="flex min-h-10 cursor-pointer list-none items-center gap-2 rounded-lg border border-google-border bg-google-surface px-3 py-2 text-sm font-medium hover:bg-google-surfaceAlt [&::-webkit-details-marker]:hidden"
      >
        {trigger}
        <ChevronDown size={14} className="shrink-0 text-google-textMuted" aria-hidden="true" />
      </summary>
      <div className="absolute right-0 top-full z-40 mt-2 w-60 rounded-xl border border-google-border bg-google-surface p-3 shadow-elevated">
        {children(close)}
      </div>
    </details>
  );
}

function PeriodPicker({ month, year, onChange }) {
  const formRef = useRef(null);
  const label = formatPayrollPeriod(month, year);
  return (
    <HeaderDisclosure
      label={`Payroll period, ${label}`}
      onClose={() => formRef.current?.reset()}
      trigger={
        <>
          <CalendarDays
            size={16}
            className="hidden shrink-0 text-google-textMuted sm:block"
            aria-hidden="true"
          />
          <span className="whitespace-nowrap">{label}</span>
        </>
      }
    >
      {(close) => (
        <form
          ref={formRef}
          onSubmit={(event) => {
            event.preventDefault();
            const form = event.currentTarget;
            const values = new FormData(form);
            close();
            form.reset();
            onChange(Number(values.get('month')), Number(values.get('year')));
          }}
        >
          <div className="mb-3 grid grid-cols-[minmax(0,1fr)_5rem] gap-2">
            <label className="text-xs font-medium text-google-textMuted">
              Month
              <select
                name="month"
                defaultValue={month}
                className="mt-1 w-full rounded-lg border border-google-border bg-google-canvas px-2 py-2 text-sm text-google-text"
              >
                {payrollMonths.map((item, index) => (
                  <option key={item} value={index + 1}>
                    {item}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs font-medium text-google-textMuted">
              Year
              <select
                name="year"
                defaultValue={year}
                className="mt-1 w-full rounded-lg border border-google-border bg-google-canvas px-2 py-2 text-sm text-google-text"
              >
                {payrollYears.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <Button className="w-full" type="submit">
            Apply period
          </Button>
        </form>
      )}
    </HeaderDisclosure>
  );
}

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
    isLoadingCompanies,
    requestWorkspaceChange,
  } = useWorkspace();
  const [sidebarOpen, setSidebarOpen] = useState(
    () => window.matchMedia('(min-width: 768px)').matches,
  );
  useEffect(() => {
    const layout = window.matchMedia('(min-width: 768px)');
    const syncSidebar = (event) => setSidebarOpen(event.matches);
    layout.addEventListener('change', syncSidebar);
    return () => layout.removeEventListener('change', syncSidebar);
  }, []);
  const { pathname, search } = useLocation();
  const firmName = companies.find((company) => company.id === selectedCompanyId)?.name;
  const initials = user.fullName
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word[0])
    .join('')
    .toUpperCase();
  const setting = settingsGroups
    .flatMap((group) => group.items)
    .find((item) => item.to === pathname || pathname.startsWith(`${item.to}/`));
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
        onClick={(event) => {
          event.preventDefault();
          document.getElementById('main-content')?.focus();
        }}
        className="visually-hidden fixed left-3 top-3 z-50 rounded-full bg-google-blue px-4 py-2 text-sm font-medium text-google-onBlue shadow-elevated"
      >
        Skip to main content
      </a>

      <header className="sticky top-0 z-30 grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 border-b border-google-border bg-google-surface px-3 py-2 sm:px-4">
        <div className="col-start-1 row-start-1 flex items-center gap-2 md:w-40 lg:w-48">
          <button
            type="button"
            onClick={() => setSidebarOpen((open) => !open)}
            aria-expanded={sidebarOpen}
            aria-label={sidebarOpen ? 'Collapse navigation' : 'Expand navigation'}
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-google-textMuted hover:bg-google-surfaceAlt"
          >
            <Menu size={19} aria-hidden="true" />
          </button>
          <Link
            to="/"
            className="flex items-center gap-2 rounded-lg font-semibold tracking-tight text-google-text"
          >
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-google-blueSoft text-google-blueText">
              <FileSpreadsheet size={17} aria-hidden="true" />
            </span>
            Payroll
          </Link>
        </div>

        <div className="col-span-3 row-start-2 flex min-w-0 items-center gap-2 md:col-span-1 md:col-start-2 md:row-start-1">
          <div className="relative flex min-h-10 min-w-0 max-w-lg flex-1 items-center gap-2 rounded-lg border border-google-border bg-google-surface px-3 py-2 hover:bg-google-surfaceAlt focus-within:outline focus-within:outline-2 focus-within:outline-google-blue md:flex-initial">
            <Building2
              size={16}
              className="hidden shrink-0 text-google-textMuted sm:block"
              aria-hidden="true"
            />
            <span aria-hidden="true" className="min-w-0 flex-1 break-words text-sm font-medium">
              {firmName ?? (isLoadingCompanies ? 'Loading firms…' : 'Select a client firm')}
            </span>
            <ChevronDown size={14} className="shrink-0 text-google-textMuted" aria-hidden="true" />
            <select
              id="global-company-select"
              aria-label="Client firm"
              value={selectedCompanyId}
              disabled={companies.length === 0}
              onChange={(event) => {
                const companyId = event.target.value;
                requestWorkspaceChange(() => setSelectedCompanyId(companyId));
              }}
              className="absolute inset-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-default"
            >
              {!selectedCompanyId && <option value="">Select a firm</option>}
              {companies.map((company) => (
                <option key={company.id} value={company.id}>
                  {company.name}
                </option>
              ))}
            </select>
          </div>

          {periodPages.has(pathname) && (
            <PeriodPicker
              key={`${selectedMonth}-${selectedYear}`}
              month={selectedMonth}
              year={selectedYear}
              onChange={(month, year) => {
                if (month === selectedMonth && year === selectedYear) return;
                requestWorkspaceChange(() => {
                  setSelectedMonth(month);
                  setSelectedYear(year);
                });
              }}
            />
          )}
        </div>

        <div className="col-start-3 row-start-1 justify-self-end">
          <HeaderDisclosure
            label={`Account menu for ${user.fullName}`}
            trigger={
              <>
                <span
                  className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-google-blueSoft text-xs font-semibold text-google-blueText"
                  aria-hidden="true"
                >
                  {initials}
                </span>
                <span className="hidden max-w-36 truncate sm:block">{user.fullName}</span>
              </>
            }
          >
            {(close) => (
              <div className="space-y-1">
                <p className="break-words border-b border-google-border px-2 pb-3 text-sm font-medium">
                  {user.fullName}
                </p>
                <button
                  type="button"
                  className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-sm hover:bg-google-surfaceAlt"
                  onClick={() => {
                    toggleTheme();
                    close();
                  }}
                >
                  {theme === 'dark' ? (
                    <Sun size={16} aria-hidden="true" />
                  ) : (
                    <Moon size={16} aria-hidden="true" />
                  )}
                  {theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
                </button>
                <button
                  type="button"
                  className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-sm hover:bg-google-surfaceAlt"
                  onClick={() => {
                    close();
                    requestWorkspaceChange(() => void logout());
                  }}
                >
                  <LogOut size={16} aria-hidden="true" />
                  Sign out
                </button>
              </div>
            )}
          </HeaderDisclosure>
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
