import type { FastifyReply } from 'fastify';
import type { z, ZodTypeAny } from 'zod';
import { DomainError } from './errores.js';

export function parsePayload<S extends ZodTypeAny>(schema: S, raw: unknown): z.output<S> {
  const result = schema.safeParse(raw);
  if (!result.success) {
    const firstIssue = result.error.issues[0];
    throw DomainError.badRequest(
      'VALIDATION_ERROR',
      firstIssue?.message ?? 'Datos de entrada inválidos.',
      result.error.issues.slice(0, 10)
    );
  }
  return result.data;
}

export function escapeCsvCell(value: unknown): string {
  const str = value === null || value === undefined ? '' : String(value);
  return `"${str.replace(/"/g, '""')}"`;
}

export function sendCsvDownload(
  reply: FastifyReply,
  filename: string,
  headers: string[],
  rows: unknown[][]
) {
  const body = [
    headers.join(','),
    ...rows.map((cols) => cols.map(escapeCsvCell).join(',')),
  ].join('\r\n');

  reply.header('Content-Type', 'text/csv; charset=utf-8');
  reply.header('Content-Disposition', `attachment; filename="${filename}"`);
  return reply.send(`\uFEFF${body}`);
}
