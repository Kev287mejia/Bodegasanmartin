import type { FastifyReply, FastifyRequest } from 'fastify';
import { hasPermission, type Permission } from '@sanmartin/shared';
import { env } from '../configuracion/entorno.js';
import { resolveSession, type AuthUser } from '../servicios/autenticacion.js';

declare module 'fastify' {
  interface FastifyRequest {
    authUser?: AuthUser;
  }
}

export async function requireAuth(
  req: FastifyRequest,
  reply: FastifyReply
): Promise<void> {
  const token = req.cookies[env.SESSION_COOKIE_NAME];
  const user = await resolveSession(token);
  if (!user) {
    return reply.status(401).send({
      error: 'UNAUTHORIZED',
      message: 'Sesión inválida o expirada. Inicie sesión nuevamente.',
    });
  }
  req.authUser = user;
}

export function requirePermission(permission: Permission) {
  return async function permissionGuard(
    req: FastifyRequest,
    reply: FastifyReply
  ): Promise<void> {
    if (!req.authUser) {
      await requireAuth(req, reply);
      if (reply.sent) return;
    }
    if (!req.authUser || !hasPermission(req.authUser.role, permission)) {
      return reply.status(403).send({
        error: 'FORBIDDEN',
        message:
          'Permisos insuficientes para ejecutar esta acción. Control restringido por política de roles.',
      });
    }
  };
}
