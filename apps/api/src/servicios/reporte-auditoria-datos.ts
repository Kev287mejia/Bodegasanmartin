import {
  AUDIT_ACTION_LABELS,
  DELETION_CATEGORY_LABELS,
  ROLE_META,
  type AuditAction,
  type DeletionCategory,
  type Role,
} from '@sanmartin/shared';

export interface RawAuditRow {
  id: number;
  action: AuditAction;
  entityType: string;
  entityId: string;
  entityLabel: string;
  actorUserId: string | null;
  actorUsername: string;
  actorFullName: string;
  actorRole: string;
  ipAddress: string;
  userAgent: string;
  beforeData: unknown;
  afterData: unknown;
  metadata: unknown;
  createdAt: Date | string;
}

export type CorporateStatus = 'REGULAR' | 'INCIDENCIA';

export interface CorporateAuditRow {
  id: number;
  formattedDate: string;
  moduleLabel: string;
  actionLabel: string;
  referenceLabel: string;
  actorName: string;
  actorUsername: string;
  actorRoleLabel: string;
  description: string;
  originIp: string;
  status: CorporateStatus;
  statusLabel: string;
}

export interface CorporateAuditReportModel {
  docCode: string;
  docVersion: string;
  emissionDateShort: string;
  emissionDateTime: string;
  leaderFullName: string;
  leaderUsername: string;
  leaderTitle: string;
  periodAndScope: string;
  totalRecords: number;
  incidentCount: number;
  regularCount: number;
  rows: CorporateAuditRow[];
  summaryByModule: Array<{ module: string; regular: number; incidents: number; total: number }>;
  summaryByUser: Array<{ actor: string; username: string; role: string; total: number; incidents: number }>;
}

export interface AuditFilterInput {
  action?: string;
  actor?: string;
  q?: string;
  from?: string;
  to?: string;
}

function formatNicDateTime(value: Date | string): string {
  const d = typeof value === 'string' ? new Date(value) : value;
  const datePart = new Intl.DateTimeFormat('es-NI', {
    timeZone: 'America/Managua',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(d);
  const timePart = new Intl.DateTimeFormat('es-NI', {
    timeZone: 'America/Managua',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(d);
  return `${datePart} ${timePart}`;
}

function formatNicDateShort(value: Date): string {
  return new Intl.DateTimeFormat('es-NI', {
    timeZone: 'America/Managua',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(value);
}

function fmtQty(val: unknown): string {
  const n = Number(val ?? 0);
  if (!Number.isFinite(n)) return '0';
  return Number.isInteger(n) ? String(n) : n.toFixed(2);
}

function fmtUsd(val: unknown): string {
  const n = Number(val ?? 0);
  if (!Number.isFinite(n)) return '$0.00';
  return `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function isIncidentAction(action: AuditAction): boolean {
  return (
    action === 'AUTH_LOGIN_FAILED' ||
    action === 'REMISSION_DELETED' ||
    action === 'SESSION_REVOKED' ||
    action === 'BATCH_WRITEOFF' ||
    action === 'REQUISITION_CANCELLED' ||
    action === 'PRODUCT_DELETED' ||
    action === 'INVENTORY_PURGED'
  );
}

function resolveModuleName(action: AuditAction): string {
  if (
    action === 'AUTH_LOGIN' ||
    action === 'AUTH_LOGIN_FAILED' ||
    action === 'AUTH_LOGOUT' ||
    action === 'SESSION_REVOKED'
  ) {
    return 'Acceso y Sesiones';
  }
  if (
    action === 'USER_CREATED' ||
    action === 'USER_UPDATED' ||
    action === 'USER_PASSWORD_RESET'
  ) {
    return 'Usuarios';
  }
  if (
    action === 'REMISSION_ISSUED' ||
    action === 'REMISSION_RETURNED' ||
    action === 'REMISSION_DELETED'
  ) {
    return 'Remisiones';
  }
  if (
    action === 'REQUISITION_CREATED' ||
    action === 'REQUISITION_DISPATCHED' ||
    action === 'REQUISITION_CANCELLED'
  ) {
    return 'Requisas SICE';
  }
  if (action === 'TOOL_LOANED' || action === 'TOOL_RETURNED') {
    return 'Herramientas';
  }
  if (
    action === 'ZONE_CREATED' ||
    action === 'LOCATION_CREATED' ||
    action === 'DESTINATION_CREATED' ||
    action === 'BACKUP_EXPORTED'
  ) {
    return 'Configuración Bodega';
  }
  return 'Inventario';
}

function cleanReference(row: RawAuditRow): string {
  const base = (row.entityLabel || '')
    .replace(/\s*\((SUPER_ADMIN|ADMIN|DESPACHADOR|AUDITOR)\)\s*$/i, '')
    .trim();

  if (row.action === 'AUTH_LOGIN' || row.action === 'AUTH_LOGOUT' || row.action === 'AUTH_LOGIN_FAILED') {
    return base || row.actorUsername || '—';
  }
  return base || row.entityId || '—';
}

function cleanOriginIp(ip: string): string {
  const trimmed = (ip || '').trim();
  if (!trimmed || trimmed === 'desconocida') return '—';
  if (trimmed === '::1' || trimmed === '::ffff:127.0.0.1') return '127.0.0.1';
  return trimmed.replace(/^::ffff:/, '');
}

function buildCorporateDescription(row: RawAuditRow, ref: string): string {
  const after = (row.afterData ?? {}) as Record<string, unknown>;
  const before = (row.beforeData ?? {}) as Record<string, unknown>;
  const meta = (row.metadata ?? {}) as Record<string, unknown>;

  switch (row.action) {
    case 'AUTH_LOGIN':
      return `Ingreso al sistema con usuario "${ref}".`;
    case 'AUTH_LOGOUT':
      return `Cierre de sesión de usuario "${ref}".`;
    case 'AUTH_LOGIN_FAILED': {
      const reason = meta.reason ? String(meta.reason) : 'Credenciales incorrectas';
      return `Intento de ingreso rechazado para usuario "${ref}" (${reason}).`;
    }
    case 'SESSION_REVOKED':
      return `Sesión revocada por administración (${ref}).`;
    case 'REMISSION_ISSUED': {
      const items = Array.isArray(after.items) ? after.items.length : 0;
      return `Salida ${ref} entregada a ${String(after.recipientName ?? '—')} — Destino: ${String(after.destination ?? '—')} (${items} ítem(s)).`;
    }
    case 'REMISSION_RETURNED': {
      const items = Array.isArray(after.items) ? after.items.length : 0;
      return `Devolución parcial sobre ${ref} por ${String(after.returnedByName ?? '—')} (${items} ítem(s)). Motivo: ${String(after.reason ?? '—')}.`;
    }
    case 'REMISSION_DELETED': {
      const cat = String(after.deletionCategory ?? '');
      const catLabel =
        cat in DELETION_CATEGORY_LABELS
          ? DELETION_CATEGORY_LABELS[cat as DeletionCategory]
          : cat || 'Anulación';
      return `Anulación de remisión ${ref} (${catLabel}). Motivo: ${String(after.deletionReason ?? '—')}.`;
    }
    case 'STOCK_ENTRY':
      return `Entrada de +${fmtQty(after.quantityAdded)} en lote ${String(after.lotNumber ?? '—')}. Saldo: ${fmtQty(before.totalStock)} a ${fmtQty(after.totalStock)}.`;
    case 'STOCK_ADJUSTED':
      return `Ajuste de lote (${fmtQty(before.batchQty)} a ${fmtQty(after.batchQty)}). Motivo: ${String(after.reason ?? '—')}.`;
    case 'BATCH_WRITEOFF':
      return `Baja de -${fmtQty(after.writtenOffQty)} ${String(after.unit ?? 'UND')} (${String(after.productName ?? ref)}). Motivo: ${String(after.reason ?? '—')}.`;
    case 'PRODUCT_CREATED':
      return `Registro de producto en catálogo: ${ref}.`;
    case 'PRODUCT_UPDATED':
      return `Actualización de datos maestros del producto ${ref}.`;
    case 'PRODUCT_PRICE_UPDATED':
      return `Cambio de precio unitario en ${ref}: ${fmtUsd(before.unitPrice)} a ${fmtUsd(after.unitPrice)}.`;
    case 'PRODUCT_IMPORTED':
      return `Carga masiva: ${String(after.createdProductsCount ?? 0)} productos y ${String(after.createdBatchesCount ?? 0)} lotes.`;
    case 'PRODUCT_DELETED':
      return `Eliminación definitiva del producto ${ref} y sus lotes asociados.`;
    case 'INVENTORY_PURGED':
      return `Vaciado total de inventario (${String(before.deletedProductsCount ?? 0)} productos y ${String(before.deletedBatchesCount ?? 0)} lotes eliminados).`;
    case 'REQUISITION_CREATED':
      return `Registro de requisa SICE ${ref}.`;
    case 'REQUISITION_DISPATCHED':
      return `Despacho de requisa SICE ${ref}.`;
    case 'REQUISITION_CANCELLED':
      return `Anulación de requisa SICE ${ref} con reversión de stock.`;
    case 'TOOL_LOANED':
      return `Préstamo de herramienta "${String(after.toolName ?? ref)}" a ${String(after.borrowerName ?? '—')}.`;
    case 'TOOL_RETURNED':
      return `Devolución de herramienta "${String(after.toolName ?? ref)}" por ${String(after.borrowerName ?? '—')}.`;
    case 'USER_CREATED':
      return `Alta de usuario del sistema: ${ref}.`;
    case 'USER_UPDATED':
      return `Modificación de cuenta de usuario: ${ref}.`;
    case 'USER_PASSWORD_RESET':
      return `Restablecimiento de contraseña para usuario: ${ref}.`;
    case 'BACKUP_EXPORTED':
      return `Descarga de respaldo de base de datos.`;
    case 'ZONE_CREATED':
      return `Creación de zona de bodega: ${ref}.`;
    case 'LOCATION_CREATED':
      return `Creación de ubicación física: ${ref}.`;
    case 'DESTINATION_CREATED':
      return `Creación de destino operativo: ${ref}.`;
    default:
      return `Registro sobre ${ref}.`;
  }
}

export function buildAuditExecutiveReportModel(params: {
  rows: RawAuditRow[];
  filters: AuditFilterInput;
  leaderFullName: string;
  leaderUsername: string;
}): CorporateAuditReportModel {
  const now = new Date();
  let incidentCount = 0;

  const moduleMap = new Map<string, { module: string; regular: number; incidents: number; total: number }>();
  const userMap = new Map<string, { actor: string; username: string; role: string; total: number; incidents: number }>();

  const rows: CorporateAuditRow[] = params.rows.map((row) => {
    const incident = isIncidentAction(row.action);
    if (incident) incidentCount++;

    const actorName =
      row.actorFullName === 'Usuario no autenticado'
        ? 'No autenticado'
        : row.actorFullName || row.actorUsername;
    const actorRoleLabel =
      row.actorRole in ROLE_META
        ? ROLE_META[row.actorRole as Role].label
        : row.actorRole === 'DESCONOCIDO'
          ? 'Sin sesión'
          : row.actorRole;

    const moduleLabel = resolveModuleName(row.action);
    const referenceLabel = cleanReference(row);

    const modStat = moduleMap.get(moduleLabel) ?? {
      module: moduleLabel,
      regular: 0,
      incidents: 0,
      total: 0,
    };
    modStat.total++;
    if (incident) modStat.incidents++;
    else modStat.regular++;
    moduleMap.set(moduleLabel, modStat);

    const uKey = `${actorName}|${row.actorUsername}`;
    const uStat = userMap.get(uKey) ?? {
      actor: actorName,
      username: row.actorUsername || '—',
      role: actorRoleLabel,
      total: 0,
      incidents: 0,
    };
    uStat.total++;
    if (incident) uStat.incidents++;
    userMap.set(uKey, uStat);

    return {
      id: row.id,
      formattedDate: formatNicDateTime(row.createdAt),
      moduleLabel,
      actionLabel: AUDIT_ACTION_LABELS[row.action] ?? row.action,
      referenceLabel,
      actorName,
      actorUsername: row.actorUsername || '—',
      actorRoleLabel,
      description: buildCorporateDescription(row, referenceLabel),
      originIp: cleanOriginIp(row.ipAddress),
      status: incident ? 'INCIDENCIA' : 'REGULAR',
      statusLabel: incident ? 'INCIDENCIA' : 'REGULAR',
    };
  });

  const filterParts: string[] = [];
  if (params.filters.from || params.filters.to) {
    filterParts.push(`Del ${params.filters.from || 'inicio'} al ${params.filters.to || 'corte actual'}`);
  }
  if (params.filters.action && params.filters.action !== 'ALL') {
    filterParts.push(
      `Operación: ${AUDIT_ACTION_LABELS[params.filters.action as AuditAction] ?? params.filters.action}`
    );
  }
  if (params.filters.actor) filterParts.push(`Usuario: ${params.filters.actor}`);
  if (params.filters.q) filterParts.push(`Filtro: "${params.filters.q}"`);

  return {
    docCode: 'SGC-TI-AUD-01',
    docVersion: '01',
    emissionDateShort: formatNicDateShort(now),
    emissionDateTime: formatNicDateTime(now),
    leaderFullName: params.leaderFullName,
    leaderUsername: params.leaderUsername,
    leaderTitle: 'Software Project Leader',
    periodAndScope: filterParts.length > 0 ? filterParts.join(' | ') : 'General — Bitácora completa',
    totalRecords: rows.length,
    incidentCount,
    regularCount: rows.length - incidentCount,
    rows,
    summaryByModule: Array.from(moduleMap.values()).sort((a, b) => b.total - a.total),
    summaryByUser: Array.from(userMap.values()).sort((a, b) => b.total - a.total),
  };
}
