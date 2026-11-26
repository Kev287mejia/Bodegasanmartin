import { apiRequest } from './cliente-http';
import type { WarehouseOverviewDTO } from './tipos';

export const servicioBodega = {
  overview: () => apiRequest<WarehouseOverviewDTO>('/api/warehouse/overview'),
  createZone: (body: unknown) =>
    apiRequest('/api/warehouse/zones', { method: 'POST', body: JSON.stringify(body) }),
  updateZone: (id: string, body: unknown) =>
    apiRequest(`/api/warehouse/zones/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  createLocation: (body: unknown) =>
    apiRequest('/api/warehouse/locations', { method: 'POST', body: JSON.stringify(body) }),
  updateLocation: (id: string, body: unknown) =>
    apiRequest(`/api/warehouse/locations/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  createDestination: (body: unknown) =>
    apiRequest('/api/warehouse/destinations', { method: 'POST', body: JSON.stringify(body) }),
  updateDestination: (id: string, body: unknown) =>
    apiRequest(`/api/warehouse/destinations/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
};
