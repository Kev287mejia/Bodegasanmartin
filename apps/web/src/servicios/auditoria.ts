import { apiRequest, construirQuery } from './cliente-http';
import type { AuditLogDTO } from './tipos';

export const servicioAuditoria = {
  list: (params?: Record<string, string>) =>
    apiRequest<{ isFullAudit: boolean; items: AuditLogDTO[]; total: number }>(
      `/api/audit${construirQuery(params)}`
    ),
  exportXlsxUrl: (params?: Record<string, string>) =>
    `/api/audit/export.xlsx${construirQuery(params)}`,
  exportPdfUrl: (params?: Record<string, string>) =>
    `/api/audit/export.pdf${construirQuery(params)}`,
  exportCsvUrl: (params?: Record<string, string>) =>
    `/api/audit/export.csv${construirQuery(params)}`,
};
