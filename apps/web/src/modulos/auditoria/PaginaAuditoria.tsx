import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download, FileText, ChevronDown, ChevronRight } from 'lucide-react';
import {
  AUDIT_ACTIONS,
  AUDIT_ACTION_LABELS,
  DELETION_CATEGORY_LABELS,
  PERMISSIONS,
  ROLE_META,
  type AuditAction,
  type DeletionCategory,
  type Role,
} from '@sanmartin/shared';
import { api, type AuditLogDTO } from '../../servicios';
import { useAuth } from '../../contextos/SesionContexto';
import { formatCurrencyUsd, formatDateTime, formatQty, formatQtyWithUnit } from '../../utilidades/formato';
import { PageHeader, StatusBadge } from '../../componentes/interfaz/Primitivos';

function AuditDetailsPanel({ row }: { row: AuditLogDTO }) {
  const after = (row.afterData ?? {}) as Record<string, unknown>;
  const before = (row.beforeData ?? {}) as Record<string, unknown>;

  const renderHumanSummary = () => {
    if (row.action === 'REMISSION_ISSUED') {
      const items = (after.items as Array<Record<string, unknown>> | undefined) ?? [];
      return (
        <div className="space-y-2 text-xs">
          <div className="flex flex-wrap gap-x-6 gap-y-1 text-[#0C0C0E]">
            <span>
              <strong>Retiró:</strong> {String(after.recipientName ?? '—')}
            </span>
            <span>
              <strong>Destino:</strong> {String(after.destination ?? '—')}
            </span>
          </div>
          {items.length > 0 && (
            <div className="bg-white border border-[#DCD9D0] divide-y divide-[#EAE7DF]">
              {items.map((it, idx) => (
                <div key={idx} className="px-3 py-2 flex items-start justify-between gap-2">
                  <div>
                    <div>
                      <strong>{String(it.name ?? it.sku ?? '')}</strong>{' '}
                      <span className="text-[#52525B]">(Lote {String(it.lot ?? '—')})</span>
                    </div>
                    {Boolean(it.itemNote) && (
                      <div className="text-[11px] text-[#52525B] mt-0.5">
                        Obs: {String(it.itemNote)}
                      </div>
                    )}
                  </div>
                  <span className="font-mono font-bold text-[#0C0C0E] shrink-0">
                    {it.unit
                      ? formatQtyWithUnit(Number(it.quantity ?? it.qty ?? 0), String(it.unit))
                      : formatQty(Number(it.quantity ?? it.qty ?? 0))}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      );
    }

    if (row.action === 'REMISSION_DELETED') {
      const cat = String(after.deletionCategory ?? '');
      const catLabel =
        cat in DELETION_CATEGORY_LABELS
          ? DELETION_CATEGORY_LABELS[cat as DeletionCategory]
          : cat;
      const reverted = (after.revertedStock as Array<Record<string, unknown>> | undefined) ?? [];
      return (
        <div className="space-y-2 text-xs">
          <div className="text-[#B91C1C]">
            <strong>Motivo:</strong> {String(after.deletionReason ?? '—')}
            {catLabel ? ` (${catLabel})` : ''}
          </div>
          {Boolean(before.issuedByName) && (
            <div className="text-[#52525B]">
              Salida original entregada por <strong>{String(before.issuedByName)}</strong> a{' '}
              <strong>{String(before.recipientName ?? '—')}</strong>.
            </div>
          )}
          {reverted.length > 0 && (
            <div className="bg-white border border-[#DCD9D0] divide-y divide-[#EAE7DF]">
              {reverted.map((r, idx) => (
                <div key={idx} className="px-3 py-1.5 flex items-center justify-between">
                  <span className="font-mono">
                    {String(r.sku)} · Lote {String(r.lot)}
                  </span>
                  <span className="font-mono font-bold text-[#15803D]">
                    +{formatQty(Number(r.restoredQty ?? 0))} reintegrado (saldo:{' '}
                    {formatQty(Number(r.totalAfter ?? 0))})
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      );
    }

    if (row.action === 'STOCK_ENTRY') {
      return (
        <div className="text-xs text-[#0C0C0E] flex flex-wrap gap-x-6 gap-y-1">
          <span>
            <strong>Cantidad ingresada:</strong> +{formatQty(Number(after.quantityAdded ?? 0))}
          </span>
          <span>
            <strong>Lote:</strong> {String(after.lotNumber ?? '—')}
          </span>
          {Boolean(after.supplier) && (
            <span>
              <strong>Proveedor:</strong> {String(after.supplier)}
            </span>
          )}
          <span>
            <strong>Existencia:</strong> {formatQty(Number(before.totalStock ?? 0))} →{' '}
            {formatQty(Number(after.totalStock ?? 0))}
          </span>
        </div>
      );
    }

    if (row.action === 'STOCK_ADJUSTED') {
      return (
        <div className="text-xs text-[#0C0C0E] space-y-1">
          <div>
            <strong>Ajuste en lote:</strong> {formatQty(Number(before.batchQty ?? 0))} →{' '}
            {formatQty(Number(after.batchQty ?? 0))}
          </div>
          <div>
            <strong>Motivo:</strong> {String(after.reason ?? '—')}
          </div>
        </div>
      );
    }

    if (row.action === 'REMISSION_RETURNED') {
      const items = (after.items as Array<Record<string, unknown>> | undefined) ?? [];
      return (
        <div className="space-y-2 text-xs">
          <div className="text-[#047857]">
            <strong>Devolvió:</strong> {String(after.returnedByName ?? '—')} ·{' '}
            <strong>Motivo:</strong> {String(after.reason ?? '—')}
          </div>
          {items.length > 0 && (
            <div className="bg-white border border-[#A7F3D0] divide-y divide-[#EFECE5]">
              {items.map((it, idx) => (
                <div key={idx} className="px-3 py-1.5 flex items-center justify-between">
                  <span>
                    <strong>{String(it.productName ?? it.sku ?? '')}</strong> (Lote{' '}
                    {String(it.lotNumber ?? '—')})
                  </span>
                  <span className="font-mono font-bold text-[#047857]">
                    +{formatQtyWithUnit(Number(it.quantityReturned ?? 0), String(it.unit ?? 'UND'))}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      );
    }

    if (row.action === 'BATCH_WRITEOFF') {
      return (
        <div className="text-xs text-[#B91C1C] space-y-1">
          <div>
            <strong>Baja registrada:</strong> -
            {formatQtyWithUnit(Number(after.writtenOffQty ?? 0), String(after.unit ?? 'UND'))}{' '}
            ({String(after.productName ?? '')})
          </div>
          <div className="text-[#3C3934]">
            <strong>Motivo:</strong> {String(after.reason ?? '—')}
          </div>
        </div>
      );
    }

    if (row.action === 'TOOL_LOANED' || row.action === 'TOOL_RETURNED') {
      return (
        <div className="text-xs text-[#171614] flex flex-wrap gap-x-5 gap-y-1">
          {Boolean(after.toolName) && (
            <span>
              <strong>Equipo:</strong> {String(after.toolName)}
            </span>
          )}
          {Boolean(after.borrowerName) && (
            <span>
              <strong>Responsable:</strong> {String(after.borrowerName)}
            </span>
          )}
          {Boolean(after.conditionIn) && (
            <span>
              <strong>Estado regreso:</strong> {String(after.conditionIn)}
            </span>
          )}
        </div>
      );
    }

    if (row.action === 'PRODUCT_PRICE_UPDATED') {
      return (
        <div className="text-xs text-[#171614] flex flex-wrap gap-x-5 gap-y-1">
          <span>
            <strong>Precio unitario:</strong> {formatCurrencyUsd(Number(before.unitPrice ?? 0))} →{' '}
            <strong className="text-[#DC141A]">
              {formatCurrencyUsd(Number(after.unitPrice ?? 0))}
            </strong>
          </span>
          <span>
            <strong>Valor actual:</strong> {formatCurrencyUsd(Number(after.totalValue ?? 0))}
          </span>
        </div>
      );
    }

    if (
      row.action === 'REQUISITION_CREATED' ||
      row.action === 'REQUISITION_DISPATCHED' ||
      row.action === 'REQUISITION_CANCELLED'
    ) {
      const verb =
        row.action === 'REQUISITION_CREATED'
          ? 'fue solicitada por el área'
          : row.action === 'REQUISITION_DISPATCHED'
            ? 'fue entregada desde bodega'
            : 'fue anulada y lo entregado regresó a bodega';
      return (
        <div className="text-xs text-[#52525B]">
          La requisa <strong>{row.entityLabel || row.entityType}</strong> {verb}.
        </div>
      );
    }

    if (row.action === 'AUTH_LOGIN') {
      return (
        <div className="text-xs text-[#52525B]">
          Inicio de sesión exitoso de <strong>{row.actorFullName}</strong>.
        </div>
      );
    }

    if (row.action === 'AUTH_LOGOUT') {
      return (
        <div className="text-xs text-[#52525B]">
          Cierre de sesión registrado para <strong>{row.actorFullName}</strong>.
        </div>
      );
    }

    if (row.action === 'AUTH_LOGIN_FAILED') {
      const triedUser = row.entityLabel || row.actorUsername || 'desconocido';
      return (
        <div className="text-xs text-[#B91C1C]">
          Se rechazó el intento de acceso con el usuario <strong>{triedUser}</strong> (credenciales incorrectas o cuenta inactiva).
        </div>
      );
    }

    if (row.action === 'PRODUCT_DELETED') {
      return (
        <div className="text-xs text-[#B91C1C]">
          Se eliminó permanentemente el producto <strong>{row.entityLabel}</strong> junto con sus lotes asociados.
        </div>
      );
    }

    if (row.action === 'INVENTORY_PURGED') {
      return (
        <div className="text-xs text-[#B91C1C]">
          Vaciado general de inventario: <strong>{String(before.deletedProductsCount ?? 0)}</strong> productos y{' '}
          <strong>{String(before.deletedBatchesCount ?? 0)}</strong> lotes eliminados.
        </div>
      );
    }

    if (row.action === 'PRODUCT_IMPORTED') {
      return (
        <div className="text-xs text-[#171614]">
          Carga masiva: <strong>{String(after.createdProductsCount ?? 0)}</strong> productos y{' '}
          <strong>{String(after.createdBatchesCount ?? 0)}</strong> lotes iniciales creados.
        </div>
      );
    }

    return (
      <div className="text-xs text-[#52525B]">
        Evento registrado sobre <strong>{row.entityLabel || row.entityType}</strong>.
      </div>
    );
  };

  return (
    <div className="space-y-3">
      {renderHumanSummary()}
    </div>
  );
}

export function AuditPage() {
  const { can } = useAuth();
  const isFull = can(PERMISSIONS.AUDIT_VIEW_FULL);

  const [action, setAction] = useState('ALL');
  const [actor, setActor] = useState('');
  const [q, setQ] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [expandedId, setExpandedId] = useState<number | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['audit-logs', action, actor, q, from, to],
    queryFn: () =>
      api.audit.list({
        ...(action !== 'ALL' ? { action } : {}),
        ...(actor ? { actor } : {}),
        ...(q ? { q } : {}),
        ...(from ? { from } : {}),
        ...(to ? { to } : {}),
      }),
  });

  const toneForAction = (act: AuditAction): 'red' | 'green' | 'amber' | 'dark' | 'neutral' => {
    if (
      act === 'REMISSION_DELETED' ||
      act === 'AUTH_LOGIN_FAILED' ||
      act === 'SESSION_REVOKED' ||
      act === 'PRODUCT_DELETED' ||
      act === 'INVENTORY_PURGED'
    )
      return 'red';
    if (act === 'REMISSION_ISSUED') return 'dark';
    if (act === 'STOCK_ENTRY' || act === 'PRODUCT_CREATED') return 'green';
    if (act === 'STOCK_ADJUSTED' || act === 'USER_UPDATED' || act === 'USER_PASSWORD_RESET')
      return 'amber';
    return 'neutral';
  };

  const activeFilterParams: Record<string, string> = {
    ...(action !== 'ALL' ? { action } : {}),
    ...(actor ? { actor } : {}),
    ...(q ? { q } : {}),
    ...(from ? { from } : {}),
    ...(to ? { to } : {}),
  };

  return (
    <div>
      <PageHeader
        title="Auditoría"
        actions={
          isFull ? (
            <div className="flex flex-wrap items-center gap-2">
              <a
                href={api.audit.exportXlsxUrl(activeFilterParams)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0C0C0E] text-white text-xs font-semibold hover:bg-[#DC141A] transition-colors"
              >
                <Download className="w-3.5 h-3.5" /> Exportar Excel (.xlsx)
              </a>
              <a
                href={api.audit.exportPdfUrl(activeFilterParams)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-[#D4CFC5] bg-white text-[#171614] text-xs font-semibold hover:border-[#0C0C0E] hover:bg-[#FAF9F6] transition-colors"
              >
                <FileText className="w-3.5 h-3.5 text-[#DC141A]" /> Reporte Oficial (PDF)
              </a>
            </div>
          ) : undefined
        }
      />

      <div className="sm-card p-3.5 mb-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Buscar folio, producto o motivo..."
          className="px-3.5 py-2 sm-input text-sm"
        />
        <select
          value={action}
          onChange={(e) => setAction(e.target.value)}
          className="px-3 py-2 sm-input text-xs"
        >
          <option value="ALL">Todas las acciones</option>
          {AUDIT_ACTIONS.map((a) => (
            <option key={a} value={a}>
              {AUDIT_ACTION_LABELS[a]}
            </option>
          ))}
        </select>
        <input
          value={actor}
          onChange={(e) => setActor(e.target.value)}
          placeholder="Filtrar por usuario"
          className="px-3.5 py-2 sm-input text-sm"
        />
        <input
          type="date"
          value={from}
          onChange={(e) => setFrom(e.target.value)}
          className="px-3 py-2 sm-input text-xs"
        />
        <input
          type="date"
          value={to}
          onChange={(e) => setTo(e.target.value)}
          className="px-3 py-2 sm-input text-xs"
        />
      </div>

      <div className="sm-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#F8F6F2] text-[#69645C] border-b border-[#E6E2D9] text-xs font-semibold">
                <th className="px-4 py-3 w-8"></th>
                <th className="px-4 py-3">Fecha</th>
                <th className="px-4 py-3">Acción</th>
                <th className="px-4 py-3">Referencia</th>
                <th className="px-4 py-3">Realizado por</th>
              </tr>
            </thead>
          <tbody className="divide-y divide-[#EAE7DF] text-xs">
            {isLoading ? (
              <tr>
                <td colSpan={5} className="p-8 text-center text-[#52525B]">
                  Cargando...
                </td>
              </tr>
            ) : (data?.items ?? []).length === 0 ? (
              <tr>
                <td colSpan={5} className="p-8 text-center text-[#52525B]">
                  Sin movimientos registrados.
                </td>
              </tr>
            ) : (
              (data?.items ?? []).map((row: AuditLogDTO) => {
                const open = expandedId === row.id;
                const roleLabel =
                  row.actorRole in ROLE_META
                    ? ROLE_META[row.actorRole as Role].label
                    : row.actorRole === 'DESCONOCIDO'
                      ? 'Sin autenticar'
                      : row.actorRole;
                const actorName =
                  row.actorFullName === 'Usuario no autenticado'
                    ? 'Usuario no verificado'
                    : row.actorFullName;
                const cleanRef = (row.entityLabel || '').replace(/\s*\((SUPER_ADMIN|ADMIN|DESPACHADOR|AUDITOR)\)\s*$/i, '').trim();
                const referenceText =
                  row.action === 'AUTH_LOGIN'
                    ? `Cuenta: ${cleanRef || row.actorUsername}`
                    : row.action === 'AUTH_LOGOUT'
                      ? `Sesión cerrada: ${cleanRef || row.actorUsername}`
                      : row.action === 'AUTH_LOGIN_FAILED'
                        ? `Usuario intentado: ${cleanRef || row.actorUsername || '—'}`
                        : row.entityLabel || '—';
                return (
                  <React.Fragment key={row.id}>
                    <tr
                      onClick={() => setExpandedId(open ? null : row.id)}
                      className="hover:bg-[#FAF9F6] cursor-pointer"
                    >
                      <td className="px-3 py-2.5 text-[#52525B]">
                        {open ? (
                          <ChevronDown className="w-4 h-4 text-[#E60000]" />
                        ) : (
                          <ChevronRight className="w-4 h-4" />
                        )}
                      </td>
                      <td className="px-3 py-2.5 font-mono whitespace-nowrap text-[#52525B]">
                        {formatDateTime(row.createdAt)}
                      </td>
                      <td className="px-3 py-2.5">
                        <StatusBadge tone={toneForAction(row.action)}>
                          {AUDIT_ACTION_LABELS[row.action] ?? row.action}
                        </StatusBadge>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="font-semibold text-[#0C0C0E]">
                          {referenceText}
                        </div>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="font-semibold text-[#0C0C0E]">{actorName}</div>
                        <div className="text-[11px] text-[#52525B]">{roleLabel}</div>
                      </td>
                    </tr>
                    {open && (
                      <tr className="bg-[#FAF9F6]">
                        <td colSpan={5} className="px-5 py-4 border-t border-[#DCD9D0]">
                          <AuditDetailsPanel row={row} />
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })
            )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
