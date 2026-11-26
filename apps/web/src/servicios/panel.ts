import { apiRequest } from './cliente-http';
import type { DashboardSummaryDTO } from './tipos';

export const servicioPanel = {
  summary: () => apiRequest<DashboardSummaryDTO>('/api/dashboard/summary'),
};
