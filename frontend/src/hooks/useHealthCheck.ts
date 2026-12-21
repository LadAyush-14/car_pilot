import { useQuery } from '@tanstack/react-query';
import { HealthStatusDTO } from '@motorledger/shared';
import { apiClient } from '../api/client';

export function useHealthCheck() {
  return useQuery({
    queryKey: ['system-health'],
    queryFn: async (): Promise<HealthStatusDTO> => {
      const response = await apiClient.get<HealthStatusDTO>('/api/health', {
        validateStatus: (status) => status === 200 || status === 503,
      });
      return response.data;
    },
    retry: 1,
    refetchInterval: (query) => {
      const data = query.state.data;
      if (!data || data.database !== 'connected') return 5000;
      return false;
    },
  });
}
