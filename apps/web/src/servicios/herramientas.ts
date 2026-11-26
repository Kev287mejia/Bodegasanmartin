import { apiRequest, construirQuery } from './cliente-http';
import type { ToolLoanDTO } from './tipos';

export const servicioHerramientas = {
  list: (params?: Record<string, string>) =>
    apiRequest<{
      items: ToolLoanDTO[];
      summary: { activeCount: number; overdueCount: number; returnedCount: number };
    }>(`/api/tools/loans${construirQuery(params)}`),
  create: (body: unknown) =>
    apiRequest<ToolLoanDTO>('/api/tools/loans', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  returnLoan: (id: string, body: { conditionIn: string; notes?: string }) =>
    apiRequest<ToolLoanDTO>(`/api/tools/loans/${id}/return`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
};
