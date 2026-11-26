import crypto from 'node:crypto';
import { and, eq, gt, isNull } from 'drizzle-orm';
import type { Role } from '@sanmartin/shared';
import { getDb } from '../base-datos/cliente.js';
import { sessions, users } from '../base-datos/esquema.js';
import { env } from '../configuracion/entorno.js';

const SCRYPT_KEYLEN = 64;

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, SCRYPT_KEYLEN).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, originalHex] = parts;
  const derived = crypto.scryptSync(password, salt, SCRYPT_KEYLEN);
  const original = Buffer.from(originalHex, 'hex');
  if (derived.length !== original.length) return false;
  return crypto.timingSafeEqual(derived, original);
}

export function hashSessionToken(token: string): string {
  return crypto
    .createHmac('sha256', env.APP_SECRET)
    .update(token)
    .digest('hex');
}

export function computeRemissionHash(payload: {
  folio: string;
  issuedAt: string;
  issuedBy: string;
  recipientName: string;
  itemCount: number;
}): string {
  return crypto
    .createHmac('sha256', env.APP_SECRET)
    .update(JSON.stringify(payload))
    .digest('hex')
    .slice(0, 16)
    .toUpperCase();
}

export interface AuthUser {
  id: string;
  username: string;
  fullName: string;
  email: string | null;
  role: Role;
  isActive: boolean;
  sessionId: string;
}

export async function createSession(params: {
  userId: string;
  ipAddress: string;
  userAgent: string;
}): Promise<{ token: string; sessionId: string; expiresAt: Date }> {
  const db = getDb();
  const token = crypto.randomBytes(32).toString('base64url');
  const tokenHash = hashSessionToken(token);
  const expiresAt = new Date(Date.now() + env.SESSION_TTL_HOURS * 3600 * 1000);

  const [created] = await db
    .insert(sessions)
    .values({
      userId: params.userId,
      tokenHash,
      ipAddress: params.ipAddress,
      userAgent: params.userAgent.slice(0, 300),
      expiresAt,
    })
    .returning({ id: sessions.id });

  return { token, sessionId: created.id, expiresAt };
}

export async function resolveSession(rawToken: string | undefined): Promise<AuthUser | null> {
  if (!rawToken) return null;
  const db = getDb();
  const tokenHash = hashSessionToken(rawToken);
  const now = new Date();

  const rows = await db
    .select({
      sessionId: sessions.id,
      userId: users.id,
      username: users.username,
      fullName: users.fullName,
      email: users.email,
      role: users.role,
      isActive: users.isActive,
    })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .where(
      and(
        eq(sessions.tokenHash, tokenHash),
        isNull(sessions.revokedAt),
        gt(sessions.expiresAt, now)
      )
    )
    .limit(1);

  const row = rows[0];
  if (!row || !row.isActive) return null;

  return {
    id: row.userId,
    username: row.username,
    fullName: row.fullName,
    email: row.email,
    role: row.role,
    isActive: row.isActive,
    sessionId: row.sessionId,
  };
}
