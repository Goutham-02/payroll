import { payrollPeriodSchema } from '@payroll/shared';
import { useQuery } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { apiRequest } from '../lib/apiClient';
import { useAuth } from './useAuth';

const WorkspaceContext = createContext(null);

function loadWorkspace(key) {
  try {
    const saved = JSON.parse(sessionStorage.getItem(key));
    const period = payrollPeriodSchema.safeParse(saved);
    if (period.success) return { ...period.data, companyId: saved.companyId };
  } catch {
    // Storage may be blocked or contain invalid JSON.
  }
  const now = new Date();
  return { month: now.getMonth() + 1, year: now.getFullYear(), companyId: '' };
}

export function WorkspaceProvider({ children }) {
  const { user } = useAuth();
  const storageKey = `payroll.workspace.${user.id}`;
  const [initial] = useState(() => loadWorkspace(storageKey));
  const [preferredCompanyId, setSelectedCompanyId] = useState(initial.companyId);
  const [selectedMonth, setSelectedMonth] = useState(initial.month);
  const [selectedYear, setSelectedYear] = useState(initial.year);
  const changeGuard = useRef(null);
  const registerChangeGuard = useCallback((guard) => {
    changeGuard.current = guard;
    return () => {
      changeGuard.current = null;
    };
  }, []);
  const requestWorkspaceChange = (change) => {
    if (changeGuard.current) changeGuard.current(change);
    else change();
  };

  const { data: companies = [], isLoading: isLoadingCompanies } = useQuery({
    queryKey: ['companies'],
    queryFn: () => apiRequest('/companies'),
    enabled: Boolean(user),
  });

  const selectedCompanyId = companies.some((company) => company.id === preferredCompanyId)
    ? preferredCompanyId
    : (companies[0]?.id ?? '');

  useEffect(() => {
    if (!selectedCompanyId) return;
    try {
      sessionStorage.setItem(
        storageKey,
        JSON.stringify({ companyId: selectedCompanyId, month: selectedMonth, year: selectedYear }),
      );
    } catch {
      // Keep the workspace usable when browser storage is unavailable.
    }
  }, [storageKey, selectedCompanyId, selectedMonth, selectedYear]);

  return (
    <WorkspaceContext.Provider
      value={{
        companies,
        selectedCompanyId,
        setSelectedCompanyId,
        selectedMonth,
        setSelectedMonth,
        selectedYear,
        setSelectedYear,
        isLoadingCompanies,
        registerChangeGuard,
        requestWorkspaceChange,
      }}
    >
      {children}
    </WorkspaceContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useWorkspace() {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) {
    throw new Error('useWorkspace must be used inside WorkspaceProvider');
  }
  return ctx;
}
