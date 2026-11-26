import type { FastifyInstance } from 'fastify';
import { and, asc, desc, eq, gt, isNull } from 'drizzle-orm';
import {
  createUserSchema,
  PERMISSIONS,
  resetPasswordSchema,
  updateUserSchema,
} from '@sanmartin/shared';
import { getDb } from '../base-datos/cliente.js';
import { sessions, users } from '../base-datos/esquema.js';
import { hashPassword } from '../servicios/autenticacion.js';
import { extractRequestMeta, recordAudit } from '../servicios/auditoria.js';
import { requirePermission } from '../intermediarios/autenticacion.js';

export async function userRoutes(app: FastifyInstance): Promise<void> {
  app.get(
    '/api/users',
    { preHandler: [requirePermission(PERMISSIONS.USERS_MANAGE)] },
    async () => {
      const db = getDb();
      const now = new Date();
      const [allUsers, activeSessions] = await Promise.all([
        db.select().from(users).orderBy(asc(users.createdAt)),
        db
          .select()
          .from(sessions)
          .where(and(isNull(sessions.revokedAt), gt(sessions.expiresAt, now)))
          .orderBy(desc(sessions.createdAt)),
      ]);

      const sessionCountByUser = new Map<string, number>();
      for (const s of activeSessions) {
        sessionCountByUser.set(s.userId, (sessionCountByUser.get(s.userId) ?? 0) + 1);
      }

      const userMap = new Map(allUsers.map((u) => [u.id, u]));

      return {
        users: allUsers.map((u) => ({
          id: u.id,
          username: u.username,
          fullName: u.fullName,
          email: u.email,
          role: u.role,
          isActive: u.isActive,
          lastLoginAt: u.lastLoginAt,
          createdAt: u.createdAt,
          activeSessionsCount: sessionCountByUser.get(u.id) ?? 0,
        })),
        activeSessions: activeSessions.map((s) => ({
          id: s.id,
          userId: s.userId,
          username: userMap.get(s.userId)?.username ?? '—',
          fullName: userMap.get(s.userId)?.fullName ?? '—',
          role: userMap.get(s.userId)?.role ?? '—',
          ipAddress: s.ipAddress,
          userAgent: s.userAgent,
          createdAt: s.createdAt,
          expiresAt: s.expiresAt,
        })),
      };
    }
  );

  app.post(
    '/api/users',
    { preHandler: [requirePermission(PERMISSIONS.USERS_MANAGE)] },
    async (req, reply) => {
      const parsed = createUserSchema.safeParse(req.body);
      if (!parsed.success) {
        return reply.status(400).send({
          error: 'VALIDATION_ERROR',
          message: parsed.error.issues[0]?.message ?? 'Datos de usuario inválidos',
        });
      }

      const d = parsed.data;
      const actor = req.authUser!;
      const meta = extractRequestMeta(req);
      const db = getDb();

      try {
        const [created] = await db
          .insert(users)
          .values({
            username: d.username.toLowerCase(),
            fullName: d.fullName,
            email: d.email ? d.email : null,
            passwordHash: hashPassword(d.password),
            role: d.role,
            isActive: true,
          })
          .returning();

        await recordAudit({
          action: 'USER_CREATED',
          entityType: 'USER',
          entityId: created.id,
          entityLabel: `${created.username} (${created.role})`,
          actor: {
            userId: actor.id,
            username: actor.username,
            fullName: actor.fullName,
            role: actor.role,
          },
          ...meta,
          afterData: {
            username: created.username,
            fullName: created.fullName,
            email: created.email,
            role: created.role,
          },
        });

        return reply.status(201).send({
          id: created.id,
          username: created.username,
          fullName: created.fullName,
          email: created.email,
          role: created.role,
          isActive: created.isActive,
        });
      } catch {
        return reply.status(409).send({
          error: 'DUPLICATE_USERNAME',
          message: `El usuario "${d.username}" ya está registrado.`,
        });
      }
    }
  );

  app.patch(
    '/api/users/:id',
    { preHandler: [requirePermission(PERMISSIONS.USERS_MANAGE)] },
    async (req, reply) => {
      const { id } = req.params as { id: string };
      const parsed = updateUserSchema.safeParse(req.body);
      if (!parsed.success) {
        return reply.status(400).send({
          error: 'VALIDATION_ERROR',
          message: parsed.error.issues[0]?.message ?? 'Datos inválidos',
        });
      }

      const actor = req.authUser!;
      const meta = extractRequestMeta(req);
      const db = getDb();

      const [existing] = await db.select().from(users).where(eq(users.id, id)).limit(1);
      if (!existing) {
        return reply.status(404).send({ error: 'NOT_FOUND', message: 'Usuario no encontrado.' });
      }

      if (existing.id === actor.id && parsed.data.isActive === false) {
        return reply.status(400).send({
          error: 'SELF_DEACTIVATE',
          message: 'No puedes desactivar tu propia cuenta de Super Administrador.',
        });
      }
      if (existing.id === actor.id && parsed.data.role && parsed.data.role !== 'SUPER_ADMIN') {
        return reply.status(400).send({
          error: 'SELF_DEMOTE',
          message: 'No puedes retirar tu propio rol de Super Administrador.',
        });
      }

      const d = parsed.data;
      const [updated] = await db
        .update(users)
        .set({
          ...(d.fullName !== undefined ? { fullName: d.fullName } : {}),
          ...(d.email !== undefined ? { email: d.email ? d.email : null } : {}),
          ...(d.role !== undefined ? { role: d.role } : {}),
          ...(d.isActive !== undefined ? { isActive: d.isActive } : {}),
          updatedAt: new Date(),
        })
        .where(eq(users.id, id))
        .returning();

      // Si fue desactivado o cambió de rol, revocar sus sesiones activas de inmediato
      if (d.isActive === false || (d.role && d.role !== existing.role)) {
        await db
          .update(sessions)
          .set({ revokedAt: new Date(), revokedBy: actor.id })
          .where(and(eq(sessions.userId, id), isNull(sessions.revokedAt)));
      }

      await recordAudit({
        action: 'USER_UPDATED',
        entityType: 'USER',
        entityId: updated.id,
        entityLabel: `${updated.username} (${updated.role})`,
        actor: {
          userId: actor.id,
          username: actor.username,
          fullName: actor.fullName,
          role: actor.role,
        },
        ...meta,
        beforeData: {
          fullName: existing.fullName,
          email: existing.email,
          role: existing.role,
          isActive: existing.isActive,
        },
        afterData: {
          fullName: updated.fullName,
          email: updated.email,
          role: updated.role,
          isActive: updated.isActive,
        },
      });

      return {
        id: updated.id,
        username: updated.username,
        fullName: updated.fullName,
        email: updated.email,
        role: updated.role,
        isActive: updated.isActive,
      };
    }
  );

  app.post(
    '/api/users/:id/reset-password',
    { preHandler: [requirePermission(PERMISSIONS.USERS_MANAGE)] },
    async (req, reply) => {
      const { id } = req.params as { id: string };
      const parsed = resetPasswordSchema.safeParse(req.body);
      if (!parsed.success) {
        return reply.status(400).send({
          error: 'VALIDATION_ERROR',
          message: parsed.error.issues[0]?.message ?? 'Contraseña inválida',
        });
      }

      const actor = req.authUser!;
      const meta = extractRequestMeta(req);
      const db = getDb();

      const [existing] = await db.select().from(users).where(eq(users.id, id)).limit(1);
      if (!existing) {
        return reply.status(404).send({ error: 'NOT_FOUND', message: 'Usuario no encontrado.' });
      }

      await db
        .update(users)
        .set({ passwordHash: hashPassword(parsed.data.newPassword), updatedAt: new Date() })
        .where(eq(users.id, id));

      await db
        .update(sessions)
        .set({ revokedAt: new Date(), revokedBy: actor.id })
        .where(and(eq(sessions.userId, id), isNull(sessions.revokedAt)));

      await recordAudit({
        action: 'USER_PASSWORD_RESET',
        entityType: 'USER',
        entityId: existing.id,
        entityLabel: existing.username,
        actor: {
          userId: actor.id,
          username: actor.username,
          fullName: actor.fullName,
          role: actor.role,
        },
        ...meta,
        metadata: { sessionsRevoked: true },
      });

      return { ok: true };
    }
  );

  app.post(
    '/api/users/sessions/:sessionId/revoke',
    { preHandler: [requirePermission(PERMISSIONS.USERS_MANAGE)] },
    async (req, reply) => {
      const { sessionId } = req.params as { sessionId: string };
      const actor = req.authUser!;
      const meta = extractRequestMeta(req);
      const db = getDb();

      const [target] = await db
        .select()
        .from(sessions)
        .where(eq(sessions.id, sessionId))
        .limit(1);

      if (!target) {
        return reply.status(404).send({ error: 'NOT_FOUND', message: 'Sesión no encontrada.' });
      }

      await db
        .update(sessions)
        .set({ revokedAt: new Date(), revokedBy: actor.id })
        .where(eq(sessions.id, sessionId));

      await recordAudit({
        action: 'SESSION_REVOKED',
        entityType: 'SESSION',
        entityId: sessionId,
        entityLabel: `Sesión ${sessionId.slice(0, 8)}`,
        actor: {
          userId: actor.id,
          username: actor.username,
          fullName: actor.fullName,
          role: actor.role,
        },
        ...meta,
        metadata: { targetUserId: target.userId, targetIp: target.ipAddress },
      });

      return { ok: true };
    }
  );
}
