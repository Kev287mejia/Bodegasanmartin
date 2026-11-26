import type { FastifyInstance } from 'fastify';
import { eq } from 'drizzle-orm';
import { loginSchema, ROLE_PERMISSIONS } from '@sanmartin/shared';
import { getDb } from '../base-datos/cliente.js';
import { sessions, users } from '../base-datos/esquema.js';
import { env } from '../configuracion/entorno.js';
import { createSession, verifyPassword } from '../servicios/autenticacion.js';
import { extractRequestMeta, recordAudit } from '../servicios/auditoria.js';
import { requireAuth } from '../intermediarios/autenticacion.js';

export async function authRoutes(app: FastifyInstance): Promise<void> {
  app.post('/api/auth/login', async (req, reply) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({
        error: 'VALIDATION_ERROR',
        message: parsed.error.issues[0]?.message ?? 'Credenciales incompletas',
      });
    }

    const { username, password } = parsed.data;
    const { ipAddress, userAgent } = extractRequestMeta(req);
    const db = getDb();

    const found = await db
      .select()
      .from(users)
      .where(eq(users.username, username.toLowerCase()))
      .limit(1);

    const user = found[0];
    if (!user || !user.isActive || !verifyPassword(password, user.passwordHash)) {
      await recordAudit({
        action: 'AUTH_LOGIN_FAILED',
        entityType: 'AUTH',
        entityId: user?.id ?? username,
        entityLabel: username,
        actor: {
          userId: user?.id ?? null,
          username: username.toLowerCase(),
          fullName: user?.fullName ?? 'Usuario no autenticado',
          role: user?.role ?? 'DESCONOCIDO',
        },
        ipAddress,
        userAgent,
        metadata: {
          reason: !user
            ? 'Usuario inexistente'
            : !user.isActive
              ? 'Cuenta desactivada'
              : 'Contraseña incorrecta',
        },
      });

      return reply.status(401).send({
        error: 'INVALID_CREDENTIALS',
        message: 'Usuario o contraseña incorrectos, o cuenta desactivada.',
      });
    }

    const { token, sessionId, expiresAt } = await createSession({
      userId: user.id,
      ipAddress,
      userAgent,
    });

    await db
      .update(users)
      .set({ lastLoginAt: new Date(), updatedAt: new Date() })
      .where(eq(users.id, user.id));

    await recordAudit({
      action: 'AUTH_LOGIN',
      entityType: 'SESSION',
      entityId: sessionId,
      entityLabel: `${user.username} (${user.role})`,
      actor: {
        userId: user.id,
        username: user.username,
        fullName: user.fullName,
        role: user.role,
      },
      ipAddress,
      userAgent,
    });

    reply.setCookie(env.SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      secure: false, // Servidor local HTTP/LAN compatible
      expires: expiresAt,
    });

    return {
      user: {
        id: user.id,
        username: user.username,
        fullName: user.fullName,
        email: user.email,
        role: user.role,
        permissions: ROLE_PERMISSIONS[user.role],
      },
    };
  });

  app.post('/api/auth/logout', { preHandler: [requireAuth] }, async (req, reply) => {
    const authUser = req.authUser!;
    const { ipAddress, userAgent } = extractRequestMeta(req);
    const db = getDb();

    await db
      .update(sessions)
      .set({ revokedAt: new Date(), revokedBy: authUser.id })
      .where(eq(sessions.id, authUser.sessionId));

    await recordAudit({
      action: 'AUTH_LOGOUT',
      entityType: 'SESSION',
      entityId: authUser.sessionId,
      entityLabel: authUser.username,
      actor: {
        userId: authUser.id,
        username: authUser.username,
        fullName: authUser.fullName,
        role: authUser.role,
      },
      ipAddress,
      userAgent,
    });

    reply.clearCookie(env.SESSION_COOKIE_NAME, { path: '/' });
    return { ok: true };
  });

  app.get('/api/auth/me', { preHandler: [requireAuth] }, async (req) => {
    const authUser = req.authUser!;
    return {
      user: {
        id: authUser.id,
        username: authUser.username,
        fullName: authUser.fullName,
        email: authUser.email,
        role: authUser.role,
        permissions: ROLE_PERMISSIONS[authUser.role],
      },
    };
  });
}
