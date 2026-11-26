import type { RequisitionStatus } from '@sanmartin/shared';
import { apiRequest, construirQuery } from './cliente-http';
import type {
  SiceAvailabilityItemDTO,
  SiceRequisitionDTO,
  SiceStatusDTO,
} from './tipos';

export const servicioRequisasSice = {
  status: () => apiRequest<SiceStatusDTO>('/api/sice/status'),
  availability: (params?: Record<string, string>) =>
    apiRequest<{ items: SiceAvailabilityItemDTO[]; total: number }>(
      `/api/sice/availability${construirQuery(params)}`
    ),
  listRequisitions: (params?: Record<string, string>) =>
    apiRequest<{ items: SiceRequisitionDTO[]; total: number }>(
      `/api/sice/requisitions${construirQuery(params)}`
    ),
  createRequisition: (body: unknown) =>
    apiRequest<SiceRequisitionDTO>('/api/sice/requisitions', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  dispatchRequisition: (id: number, body: unknown) =>
    apiRequest<{
      requisition: SiceRequisitionDTO;
      remissionId: string;
      remissionFolio: string;
      status: RequisitionStatus;
    }>(`/api/sice/requisitions/${id}/dispatch`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  cancelRequisition: (id: number, reason: string) =>
    apiRequest<{ requisition: SiceRequisitionDTO }>(`/api/sice/requisitions/${id}/cancel`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }),
};
