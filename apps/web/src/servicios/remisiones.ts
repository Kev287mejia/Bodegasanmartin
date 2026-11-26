import type { DeletionCategory } from '@sanmartin/shared';
import { ApiError, apiRequest, construirQuery } from './cliente-http';
import type { RemissionDTO, RemissionReturnDTO } from './tipos';

export const servicioRemisiones = {
  list: (params?: Record<string, string>) =>
    apiRequest<{ items: RemissionDTO[]; total: number }>(
      `/api/remissions${construirQuery(params)}`
    ),
  get: (id: string) => apiRequest<RemissionDTO>(`/api/remissions/${id}`),
  create: (body: unknown) =>
    apiRequest<RemissionDTO>('/api/remissions', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  createReturn: (id: string, body: unknown) =>
    apiRequest<RemissionReturnDTO>(`/api/remissions/${id}/returns`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  delete: (id: string, body: { category: DeletionCategory; reason: string }) =>
    apiRequest<RemissionDTO>(`/api/remissions/${id}`, {
      method: 'DELETE',
      body: JSON.stringify(body),
    }),
  pdfUrl: (id: string, format: string, checks?: string[]) => {
    const sp = new URLSearchParams({ format });
    if (checks && checks.length > 0) sp.set('checks', checks.join(','));
    return `/api/remissions/${id}/pdf?${sp.toString()}`;
  },
  listOperationalActas: (params?: Record<string, string>) =>
    apiRequest<{
      items: Array<{
        id: string;
        folio: string;
        formatId: string;
        actaDate: string;
        location: string;
        summary: string;
        createdByName: string;
        createdAt: string;
      }>;
      total: number;
    }>(`/api/remissions/operational-forms${construirQuery(params)}`),
  createOperationalActa: (payload: Record<string, unknown>) =>
    apiRequest<{ id: string; folio: string }>('/api/remissions/operational-forms', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  operationalActaPdfUrl: (id: string) => `/api/remissions/operational-forms/${id}/pdf`,
  downloadOperationalActaPdf: async (payload: Record<string, unknown>): Promise<Blob> => {
    const res = await fetch('/api/remissions/operational-forms/pdf', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      throw new ApiError('No se pudo generar el PDF del formato.', res.status, 'PDF_ERROR');
    }
    return res.blob();
  },
};
