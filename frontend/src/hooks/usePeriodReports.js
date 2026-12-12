import { useQuery } from '@tanstack/react-query';
import { useWorkspace } from './useWorkspace';
import { apiRequest } from '../lib/apiClient';

export function usePeriodReports() {
  const { selectedCompanyId, selectedMonth, selectedYear } = useWorkspace();
  return useQuery({
    queryKey: ['reports', selectedCompanyId, selectedMonth, selectedYear],
    queryFn: () =>
      apiRequest(
        `/companies/${selectedCompanyId}/reports?month=${selectedMonth}&year=${selectedYear}`,
      ),
    enabled: Boolean(selectedCompanyId),
  });
}
