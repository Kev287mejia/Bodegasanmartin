import { apiRequest } from './cliente-http';
import type { SessionUser } from './tipos';

export const servicioAutenticacion = {
  me: () => apiRequest<{ user: SessionUser }>('/api/auth/me'),
  login: (body: { username: string; password: string }) =>
    apiRequest<{ user: SessionUser }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  logout: () => apiRequest<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),
};
