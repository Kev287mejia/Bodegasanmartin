import type { FastifyRequest } from 'fastify';
import type { AuditAction } from '@sanmartin/shared';
import { getDb, type Database } from '../base-datos/cliente.js';
import { auditLogs } from '../base-datos/esquema.js';

export interface AuditActor {
  userId?: string | null;
  username: string;
  fullName: string;
  role: string;
}

export interface AuditEntryInput {
  action: AuditAction;
  entityType: string;
  entityId: string;
  entityLabel?: string;
  actor: AuditActor;
  ipAddress?: string;
  userAgent?: string;
  beforeData?: unknown;
  afterData?: unknown;
  metadata?: Record<string, unknown>;
}

export function extractRequestMeta(req: FastifyRequest): {
  ipAddress: string;
  userAgent: string;
} {
  const forwarded = req.headers['x-forwarded-for'];
  const ip =
    typeof forwarded === 'string'
      ? forwarded.split(',')[0].trim()
      : req.ip || '127.0.0.1';
  const userAgent = String(req.headers['user-agent'] ?? 'desconocido').slice(0, 300);
  return { ipAddress: ip, userAgent };
}

export async function recordAudit(
  entry: AuditEntryInput,
  tx?: Pick<Database, 'insert'>
): Promise<void> {
  const executor = tx ?? getDb();
  await executor.insert(auditLogs).values({
    action: entry.action,
    entityType: entry.entityType,
    entityId: entry.entityId,
    entityLabel: entry.entityLabel ?? '',
    actorUserId: entry.actor.userId ?? null,
    actorUsername: entry.actor.username,
    actorFullName: entry.actor.fullName,
    actorRole: entry.actor.role,
    ipAddress: entry.ipAddress ?? 'sistema',
    userAgent: entry.userAgent ?? 'servidor-local',
    beforeData: entry.beforeData ?? null,
    afterData: entry.afterData ?? null,
    metadata: entry.metadata ?? null,
  });
}
