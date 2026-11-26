export class ApiError extends Error {
  status: number;
  code: string;

  constructor(message: string, status: number, code = 'API_ERROR') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function construirQuery(params?: Record<string, string>): string {
  if (!params) return '';
  const qs = new URLSearchParams(params).toString();
  return qs ? `?${qs}` : '';
}

export async function apiRequest<T>(path: string, options?: RequestInit): Promise<T> {
  const hasBody = options?.body !== undefined;
  const res = await fetch(path, {
    credentials: 'include',
    ...options,
    headers: {
      ...(hasBody ? { 'Content-Type': 'application/json' } : {}),
      ...(options?.headers ?? {}),
    },
  });

  if (!res.ok) {
    let message = `Error HTTP ${res.status}`;
    let code = 'API_ERROR';
    try {
      const payload = (await res.json()) as { message?: string; error?: string };
      if (payload.message) message = payload.message;
      if (payload.error) code = payload.error;
    } catch {
      // Respuesta sin cuerpo JSON
    }
    throw new ApiError(message, res.status, code);
  }

  return (await res.json()) as T;
}
