import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState } from 'react';
import {
  createBrowserRouter,
  createHashRouter,
  createRoutesFromElements,
  Navigate,
  Outlet,
  Route,
  RouterProvider,
  useLocation,
} from 'react-router-dom';
import { AppShell } from './components/layout/AppShell';
import { AuthProvider, useAuth } from './hooks/useAuth';
import { ThemeProvider } from './hooks/useTheme';
import { WorkspaceProvider } from './hooks/useWorkspace';
import { AdjustmentsPage } from './pages/AdjustmentsPage';
import { AttendancePage } from './pages/AttendancePage';
import { AuditLogsPage } from './pages/AuditLogsPage';
import { CompaniesPage } from './pages/CompaniesPage';
import { DashboardPage } from './pages/DashboardPage';
import { LoginPage } from './pages/LoginPage';
import { MasterRollPage } from './pages/MasterRollPage';
import { PayrollHistoryPage } from './pages/PayrollHistoryPage';
import { PayrollRunPage } from './pages/PayrollRunPage';
import { ReportsPage } from './pages/ReportsPage';
import { StatutoryPage } from './pages/StatutoryPage';
import { SettingsPage } from './pages/SettingsPage';
import { UsersPage } from './pages/UsersPage';
import { VerificationPage } from './pages/VerificationPage';
import { masterRollPath } from './lib/navigation';

function AuthenticatedWorkspace() {
  // Keep cached data and late mutation callbacks local to this signed-in session.
  const [queryClient] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: 1, staleTime: 30_000 } } }),
  );

  return (
    <QueryClientProvider client={queryClient}>
      <WorkspaceProvider>
        <AppShell>
          <Outlet />
        </AppShell>
      </WorkspaceProvider>
    </QueryClientProvider>
  );
}

function MasterRollRedirect({ section = '' }) {
  const { search, hash } = useLocation();
  return <Navigate to={{ pathname: masterRollPath + section, search, hash }} replace />;
}

function ProtectedRoutes() {
  const { user, isLoading } = useAuth();

  if (isLoading) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-google-canvas text-sm text-google-textMuted">
        Loading workspace...
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  return <AuthenticatedWorkspace key={user.id} />;
}

function AdminUsersRoute() {
  const { user } = useAuth();
  return user?.role === 'ADMIN' ? <UsersPage /> : <Navigate to="/" replace />;
}

const createRouter = window.desktopUpdates ? createHashRouter : createBrowserRouter;
const router = createRouter(
  createRoutesFromElements(
    <>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/" element={<ProtectedRoutes />}>
        <Route index element={<DashboardPage />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="companies" element={<CompaniesPage />} />
        <Route path={`${masterRollPath}/*`} element={<MasterRollPage />} />
        <Route path="employees" element={<MasterRollRedirect />} />
        <Route path="salary" element={<MasterRollRedirect section="/salary-revisions" />} />
        <Route path="statutory" element={<StatutoryPage />} />
        <Route path="attendance" element={<AttendancePage />} />
        <Route path="adjustments" element={<AdjustmentsPage />} />
        <Route path="payroll" element={<PayrollRunPage />} />
        <Route path="verification" element={<VerificationPage />} />
        <Route path="reports" element={<ReportsPage />} />
        <Route path="history" element={<PayrollHistoryPage />} />
        <Route path="audit" element={<AuditLogsPage />} />
        <Route path="users" element={<AdminUsersRoute />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </>,
  ),
);

export function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <RouterProvider router={router} />
      </AuthProvider>
    </ThemeProvider>
  );
}
