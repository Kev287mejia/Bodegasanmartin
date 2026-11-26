import type { FastifyInstance } from 'fastify';
import { desc, eq } from 'drizzle-orm';
import {
  createToolLoanSchema,
  PERMISSIONS,
  returnToolLoanSchema,
} from '@sanmartin/shared';
import { DomainError } from '../nucleo/errores.js';
import { parsePayload } from '../nucleo/http.js';
import { getDb, nextToolLoanCode } from '../base-datos/cliente.js';
import { farmDestinations, toolLoans } from '../base-datos/esquema.js';
import { daysBetweenDates } from '../dominio/reglas-inventario.js';
import { extractRequestMeta, recordAudit } from '../servicios/auditoria.js';
import { requirePermission } from '../intermediarios/autenticacion.js';

export async function toolRoutes(app: FastifyInstance): Promise<void> {
  app.get(
    '/api/tools/loans',
    { preHandler: [requirePermission(PERMISSIONS.TOOLS_MANAGE)] },
    async (req) => {
      const query = req.query as { status?: 'PRESTADO' | 'DEVUELTO' | 'ALL'; q?: string };
      const db = getDb();
      const rows = await db
        .select()
        .from(toolLoans)
        .orderBy(desc(toolLoans.loanedAt))
        .limit(300);

      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const searchTerm = query.q?.trim().toLowerCase();
      const statusFilter = query.status ?? 'PRESTADO';

      const items = rows
        .map((r) => {
          const expected = new Date(`${r.expectedReturnDate}T00:00:00`);
          const daysOverdue =
            r.status === 'PRESTADO' && today > expected
              ? daysBetweenDates(expected, today)
              : 0;
          const daysOut = Math.max(
            0,
            daysBetweenDates(r.loanedAt, r.returnedAt ? new Date(r.returnedAt) : new Date())
          );
          return {
            ...r,
            daysOut,
            daysOverdue,
            isOverdue: daysOverdue > 0,
          };
        })
        .filter((r) => {
          if (statusFilter !== 'ALL' && r.status !== statusFilter) return false;
          if (searchTerm) {
            const searchable = [
              r.code,
              r.toolName,
              r.serialOrTag,
              r.borrowerName,
              r.destinationLabel,
              r.loanedByName,
            ]
              .join(' ')
              .toLowerCase();
            if (!searchable.includes(searchTerm)) return false;
          }
          return true;
        });

      const activeCount = rows.filter((r) => r.status === 'PRESTADO').length;
      const overdueCount = rows.filter((r) => {
        if (r.status !== 'PRESTADO') return false;
        return today > new Date(`${r.expectedReturnDate}T00:00:00`);
      }).length;

      return {
        items,
        summary: {
          activeCount,
          overdueCount,
          returnedCount: rows.length - activeCount,
        },
      };
    }
  );

  app.post(
    '/api/tools/loans',
    { preHandler: [requirePermission(PERMISSIONS.TOOLS_MANAGE)] },
    async (req, reply) => {
      const data = parsePayload(createToolLoanSchema, req.body);
      const user = req.authUser!;
      const meta = extractRequestMeta(req);
      const db = getDb();

      let destinationLabel = '';
      let destId: string | null = null;
      if (data.destinationId) {
        const [dest] = await db
          .select()
          .from(farmDestinations)
          .where(eq(farmDestinations.id, data.destinationId))
          .limit(1);
        if (dest) {
          destId = dest.id;
          destinationLabel = dest.name;
        }
      }

      const created = await db.transaction(async (tx) => {
        const code = await nextToolLoanCode(tx);
        const [loan] = await tx
          .insert(toolLoans)
          .values({
            code,
            toolName: data.toolName,
            serialOrTag: data.serialOrTag,
            quantity: data.quantity,
            borrowerName: data.borrowerName,
            borrowerDoc: data.borrowerDoc,
            destinationId: destId,
            destinationLabel,
            conditionOut: data.conditionOut,
            status: 'PRESTADO',
            loanedBy: user.id,
            loanedByName: user.fullName,
            expectedReturnDate: data.expectedReturnDate,
            notes: data.notes,
          })
          .returning();

        await recordAudit(
          {
            action: 'TOOL_LOANED',
            entityType: 'TOOL_LOAN',
            entityId: loan.id,
            entityLabel: `${loan.code} · ${loan.toolName}`,
            actor: {
              userId: user.id,
              username: user.username,
              fullName: user.fullName,
              role: user.role,
            },
            ...meta,
            afterData: {
              code: loan.code,
              toolName: loan.toolName,
              quantity: loan.quantity,
              borrowerName: loan.borrowerName,
              expectedReturnDate: loan.expectedReturnDate,
              destinationLabel: loan.destinationLabel,
            },
          },
          tx
        );

        return loan;
      });

      return reply.status(201).send(created);
    }
  );

  app.post(
    '/api/tools/loans/:id/return',
    { preHandler: [requirePermission(PERMISSIONS.TOOLS_MANAGE)] },
    async (req) => {
      const { id } = req.params as { id: string };
      const data = parsePayload(returnToolLoanSchema, req.body);
      const user = req.authUser!;
      const meta = extractRequestMeta(req);
      const db = getDb();

      const [existing] = await db.select().from(toolLoans).where(eq(toolLoans.id, id)).limit(1);
      if (!existing) {
        throw DomainError.notFound('NOT_FOUND', 'Préstamo no encontrado.');
      }
      if (existing.status === 'DEVUELTO') {
        throw DomainError.conflict(
          'ALREADY_RETURNED',
          'Esta herramienta ya fue marcada como devuelta.'
        );
      }

      const [updated] = await db
        .update(toolLoans)
        .set({
          status: 'DEVUELTO',
          conditionIn: data.conditionIn,
          notes: data.notes
            ? existing.notes
              ? `${existing.notes} | Devolución: ${data.notes}`
              : data.notes
            : existing.notes,
          returnedBy: user.id,
          returnedByName: user.fullName,
          returnedAt: new Date(),
        })
        .where(eq(toolLoans.id, id))
        .returning();

      await recordAudit({
        action: 'TOOL_RETURNED',
        entityType: 'TOOL_LOAN',
        entityId: updated.id,
        entityLabel: `${updated.code} · ${updated.toolName}`,
        actor: {
          userId: user.id,
          username: user.username,
          fullName: user.fullName,
          role: user.role,
        },
        ...meta,
        beforeData: { status: 'PRESTADO', borrowerName: existing.borrowerName },
        afterData: {
          status: 'DEVUELTO',
          conditionIn: updated.conditionIn,
          returnedByName: user.fullName,
        },
      });

      return updated;
    }
  );
}
