import { useQuery } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { apiRequest } from '../lib/apiClient';
import { useAuth } from './useAuth';

const WorkspaceContext = createContext(null);

export function WorkspaceProvider({ children }) {
  const { user } = useAuth();
  const now = new Date();
  const [selectedCompanyId, setSelectedCompanyId] = useState('');
  const [selectedMonth, setSelectedMonth] = useState(now.getMonth() + 1);
  const [selectedYear, setSelectedYear] = useState(now.getFullYear());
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

  useEffect(() => {
    if (companies.length > 0 && !companies.some((c) => c.id === selectedCompanyId)) {
      setSelectedCompanyId(companies[0].id);
    }
  }, [companies, selectedCompanyId]);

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
