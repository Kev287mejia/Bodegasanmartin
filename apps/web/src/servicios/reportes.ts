import { apiRequest, construirQuery } from './cliente-http';
import type { ReportsOverviewDTO } from './tipos';

export const servicioReportes = {
  overview: (params?: Record<string, string>) =>
    apiRequest<ReportsOverviewDTO>(`/api/reports/overview${construirQuery(params)}`),
  exportCsvUrl: (type: 'consumption' | 'inventory', from?: string, to?: string) => {
    const sp = new URLSearchParams({ type });
    if (from) sp.set('from', from);
    if (to) sp.set('to', to);
    return `/api/reports/export.csv?${sp.toString()}`;
  },
  countSheetPdfUrl: (zoneId?: string) =>
    `/api/reports/count-sheet.pdf${zoneId && zoneId !== 'ALL' ? `?zoneId=${zoneId}` : ''}`,
  backupJsonUrl: () => '/api/reports/backup.json',
};
