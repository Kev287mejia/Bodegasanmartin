import type { FastifyInstance } from 'fastify';
import { desc } from 'drizzle-orm';
import { PERMISSIONS } from '@sanmartin/shared';
import { sendCsvDownload } from '../nucleo/http.js';
import { getDb } from '../base-datos/cliente.js';
import { auditLogs } from '../base-datos/esquema.js';
import { todayIsoDate } from '../dominio/reglas-inventario.js';
import { requirePermission } from '../intermediarios/autenticacion.js';
import {
  buildAuditExecutiveReportModel,
  type AuditFilterInput,
} from '../servicios/reporte-auditoria-datos.js';
import { generateExecutiveAuditXlsx } from '../servicios/reporte-auditoria-xlsx.js';
import { generateExecutiveAuditPdf } from '../servicios/reporte-auditoria-pdf.js';

interface AuditQuery extends AuditFilterInput {
  limit?: string;
}

async function queryFilteredAuditRows(query: AuditQuery, defaultLimit = 250, maxCap = 2000) {
  const db = getDb();
  const maxRows = Math.min(Number(query.limit ?? defaultLimit), maxCap);
  const rows = await db
    .select()
    .from(auditLogs)
    .orderBy(desc(auditLogs.createdAt))
    .limit(maxRows);

  const searchTerm = query.q?.trim().toLowerCase();
  const actorFilter = query.actor?.trim().toLowerCase();
  const fromDate = query.from ? new Date(`${query.from}T00:00:00`) : null;
  const toDate = query.to ? new Date(`${query.to}T23:59:59.999`) : null;

  return rows.filter((row) => {
    if (query.action && query.action !== 'ALL' && row.action !== query.action) return false;
    if (actorFilter && actorFilter !== 'all') {
      const matchesActor =
        row.actorUsername.toLowerCase() === actorFilter ||
        row.actorFullName.toLowerCase().includes(actorFilter);
      if (!matchesActor) return false;
    }
    if (fromDate && new Date(row.createdAt) < fromDate) return false;
    if (toDate && new Date(row.createdAt) > toDate) return false;
    if (searchTerm) {
      const searchable = [
        row.action,
        row.entityType,
        row.entityLabel,
        row.actorUsername,
        row.actorFullName,
        row.ipAddress,
        JSON.stringify(row.afterData ?? ''),
        JSON.stringify(row.beforeData ?? ''),
      ]
        .join(' ')
        .toLowerCase();
      if (!searchable.includes(searchTerm)) return false;
    }
    return true;
  });
}

export async function auditRoutes(app: FastifyInstance): Promise<void> {
  app.get(
    '/api/audit',
    { preHandler: [requirePermission(PERMISSIONS.AUDIT_VIEW_FULL)] },
    async (req) => {
      const query = req.query as AuditQuery;
      const filtered = await queryFilteredAuditRows(query, 250, 1000);

      return {
        isFullAudit: true,
        items: filtered,
        total: filtered.length,
      };
    }
  );

  app.get(
    '/api/audit/export.xlsx',
    { preHandler: [requirePermission(PERMISSIONS.AUDIT_VIEW_FULL)] },
    async (req, reply) => {
      const query = req.query as AuditQuery;
      const filtered = await queryFilteredAuditRows(query, 2000, 5000);
      const authUser = req.authUser!;

      const model = buildAuditExecutiveReportModel({
        rows: filtered,
        filters: query,
        leaderFullName: authUser.fullName,
        leaderUsername: authUser.username,
      });

      const xlsxBuffer = generateExecutiveAuditXlsx(model);
      const filename = `Informe-Ejecutivo-Auditoria-CSM-${todayIsoDate()}.xlsx`;

      reply.header(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      reply.header('Content-Disposition', `attachment; filename="${filename}"`);
      return reply.send(xlsxBuffer);
    }
  );

  app.get(
    '/api/audit/export.pdf',
    { preHandler: [requirePermission(PERMISSIONS.AUDIT_VIEW_FULL)] },
    async (req, reply) => {
      const query = req.query as AuditQuery;
      const filtered = await queryFilteredAuditRows(query, 2000, 5000);
      const authUser = req.authUser!;

      const model = buildAuditExecutiveReportModel({
        rows: filtered,
        filters: query,
        leaderFullName: authUser.fullName,
        leaderUsername: authUser.username,
      });

      const pdfBuffer = await generateExecutiveAuditPdf(model);
      const filename = `Informe-Ejecutivo-Auditoria-CSM-${todayIsoDate()}.pdf`;

      reply.header('Content-Type', 'application/pdf');
      reply.header('Content-Disposition', `attachment; filename="${filename}"`);
      return reply.send(pdfBuffer);
    }
  );

  app.get(
    '/api/audit/export.csv',
    { preHandler: [requirePermission(PERMISSIONS.AUDIT_VIEW_FULL)] },
    async (req, reply) => {
      const query = req.query as AuditQuery;
      const filtered = await queryFilteredAuditRows(query, 2000, 5000);
      const authUser = req.authUser!;

      const model = buildAuditExecutiveReportModel({
        rows: filtered,
        filters: query,
        leaderFullName: authUser.fullName,
        leaderUsername: authUser.username,
      });

      return sendCsvDownload(
        reply,
        `auditoria-finca-el-paraiso-${todayIsoDate()}.csv`,
        [
          'ID',
          'FechaHora',
          'Modulo',
          'Operacion',
          'Referencia',
          'Usuario',
          'Cargo',
          'Descripcion',
          'OrigenIP',
          'Estado',
        ],
        model.rows.map((r) => [
          r.id,
          r.formattedDate,
          r.moduleLabel,
          r.actionLabel,
          r.referenceLabel,
          r.actorName,
          r.actorRoleLabel,
          r.description,
          r.originIp,
          r.statusLabel,
        ])
      );
    }
  );
}
