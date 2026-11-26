import { apiRequest } from './cliente-http';
import type { UsersOverviewDTO } from './tipos';

export const servicioUsuarios = {
  list: () => apiRequest<UsersOverviewDTO>('/api/users'),
  create: (body: unknown) =>
    apiRequest('/api/users', { method: 'POST', body: JSON.stringify(body) }),
  update: (id: string, body: unknown) =>
    apiRequest(`/api/users/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  resetPassword: (id: string, newPassword: string) =>
    apiRequest(`/api/users/${id}/reset-password`, {
      method: 'POST',
      body: JSON.stringify({ newPassword }),
    }),
  revokeSession: (sessionId: string) =>
    apiRequest(`/api/users/sessions/${sessionId}/revoke`, { method: 'POST' }),
};
