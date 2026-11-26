import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  Layers,
  MapPin,
  Plus,
  Printer,
  Receipt,
  RefreshCw,
  RotateCcw,
  Search,
  Syringe,
  X,
} from 'lucide-react';
import {
  CATEGORY_LABELS,
  PERMISSIONS,
  SICE_AREAS,
  type RequisitionStatus,
} from '@sanmartin/shared';
import {
  CancelRequisitionModal,
  CreateSiceRequisitionModal,
  DispatchRequisitionModal,
} from './componentes/ModalesRequisaSice';
import { KpiTile, OctagonButton, PageHeader, StatusBadge } from '../../componentes/interfaz/Primitivos';
import {
  api,
  type SiceAvailabilityItemDTO,
  type SiceRequisitionDTO,
} from '../../servicios';
import { useAuth } from '../../contextos/SesionContexto';
import {
  formatDateShort,
  formatDateTime,
  formatDaysRemaining,
  formatLocationCompact,
  formatPresentationEquiv,
  formatQty,
  formatQtyWithUnit,
} from '../../utilidades/formato';
import { invalidateOperationalCaches, QUERY_KEYS } from '../../configuracion/claves-consulta';

const REQ_STATUS_META: Record<
  RequisitionStatus,
  { label: string; tone: 'amber' | 'green' | 'dark' | 'red'; border: string }
> = {
  PENDIENTE: { label: 'Pendiente', tone: 'amber', border: 'border-l-[#D97706]' },
  PARCIAL: { label: 'Parcial', tone: 'dark', border: 'border-l-[#374151]' },
  DESPACHADA: { label: 'Despachada', tone: 'green', border: 'border-l-[#059669]' },
  ANULADA: { label: 'Anulada', tone: 'red', border: 'border-l-[#DC141A]' },
};

export function SiceRequisitionsPage() {
  const { can } = useAuth();
  const queryClient = useQueryClient();

  const [activeTab, setActiveTab] = useState<'REQUISITIONS' | 'AVAILABILITY'>('REQUISITIONS');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [areaFilter, setAreaFilter] = useState<string>('ALL');
  const [q, setQ] = useState('');

  const [createOpen, setCreateOpen] = useState(false);
  const [dispatchTarget, setDispatchTarget] = useState<SiceRequisitionDTO | null>(null);
  const [cancelTarget, setCancelTarget] = useState<SiceRequisitionDTO | null>(null);
  const [lastDispatchedRemission, setLastDispatchedRemission] = useState<{
    folio: string;
    remissionId: string;
    remissionFolio: string;
    status: RequisitionStatus;
  } | null>(null);

  const statusQuery = useQuery({
    queryKey: QUERY_KEYS.siceStatus,
    queryFn: api.sice.status,
    refetchInterval: 15_000,
  });

  const requisitionsQuery = useQuery({
    queryKey: [...QUERY_KEYS.siceRequisitions, statusFilter, areaFilter, q],
    queryFn: () =>
      api.sice.listRequisitions({
        ...(statusFilter !== 'ALL' ? { status: statusFilter } : {}),
        ...(areaFilter !== 'ALL' ? { areaCode: areaFilter } : {}),
        ...(q.trim() ? { q: q.trim() } : {}),
      }),
    refetchInterval: 15_000,
  });

  const availabilityQuery = useQuery({
    queryKey: [...QUERY_KEYS.siceAvailability, q],
    queryFn: () =>
      api.sice.availability({
        ...(q.trim() ? { q: q.trim() } : {}),
      }),
  });

  const refreshAll = () => invalidateOperationalCaches(queryClient);

  const conn = statusQuery.data?.connection;
  const summary = statusQuery.data?.summary;
  const isRefreshing =
    statusQuery.isFetching || requisitionsQuery.isFetching || availabilityQuery.isFetching;
  const hasFilters = Boolean(q.trim()) || statusFilter !== 'ALL' || areaFilter !== 'ALL';

  return (
    <div>
      <PageHeader
        eyebrow="Integración SICE · Despacho por Áreas"
        title="Requisas SICE"
        description="Recepción de solicitudes desde SICE Desktop, control de reservas y despacho con trazabilidad de lotes."
        actions={
          <>
            <OctagonButton
              variant="outline"
              size="sm"
              onClick={() => void refreshAll()}
              disabled={isRefreshing}
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              Actualizar
            </OctagonButton>
            <OctagonButton variant="primary" size="sm" onClick={() => setCreateOpen(true)}>
              <Plus className="w-4 h-4" aria-hidden="true" /> Nueva requisa
            </OctagonButton>
          </>
        }
      />

      {conn?.configured && !conn.connected && (
        <div
          role="alert"
          className="mb-5 p-3.5 rounded-xl bg-[#FEF2F2] border border-[#FECACA] flex items-center gap-2.5 text-xs text-[#B91C1C]"
        >
          <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>
            No hay conexión activa con el servidor SQL Server ({conn.database}). Verifique la red
            local o la configuración de enlace.
          </span>
        </div>
      )}

      {lastDispatchedRemission && (
        <div className="mb-5 p-4 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs text-[#065F46]">
            <CheckCircle2 className="w-4 h-4 shrink-0 text-[#059669]" aria-hidden="true" />
            <div className="tabular-nums">
              <strong>Requisa {lastDispatchedRemission.folio}</strong> · Remisión{' '}
              <strong className="font-bold">{lastDispatchedRemission.remissionFolio}</strong>{' '}
              emitida ({lastDispatchedRemission.status.toLowerCase()}).
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <a
              href={api.remissions.pdfUrl(lastDispatchedRemission.remissionId, 'carta')}
              target="_blank"
              rel="noreferrer"
              className="px-3 py-1.5 rounded-lg bg-white border border-[#A7F3D0] text-xs font-semibold text-[#065F46] inline-flex items-center gap-1.5 hover:border-[#059669] transition-colors"
            >
              <Printer className="w-3.5 h-3.5" aria-hidden="true" /> Carta PDF
            </a>
            <a
              href={api.remissions.pdfUrl(lastDispatchedRemission.remissionId, 'ticket80')}
              target="_blank"
              rel="noreferrer"
              className="px-3 py-1.5 rounded-lg bg-[#171614] text-xs font-semibold text-white inline-flex items-center gap-1.5 hover:bg-[#2C2A27] transition-colors"
            >
              <Receipt className="w-3.5 h-3.5" aria-hidden="true" /> Ticket 80mm
            </a>
            <button
              type="button"
              onClick={() => setLastDispatchedRemission(null)}
              aria-label="Cerrar notificación"
              className="p-1.5 rounded-lg text-[#065F46] hover:bg-[#D1FAE5] cursor-pointer transition-colors"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {/* Métricas */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 mb-5">
        <KpiTile
          label="Pendientes"
          value={summary?.pendingCount ?? 0}
          sublabel="Por despachar en almacén"
          accent={(summary?.pendingCount ?? 0) > 0 ? 'amber' : 'ink'}
          icon={<ClipboardList className="w-4 h-4" />}
        />
        <KpiTile
          label="Reservado para áreas"
          value={formatQty(summary?.committedUnitsBase ?? 0)}
          sublabel="Unidades comprometidas en requisas"
          accent={(summary?.committedUnitsBase ?? 0) > 0 ? 'red' : 'ink'}
          icon={<Syringe className="w-4 h-4" />}
        />
        <KpiTile
          label="Entregas parciales"
          value={summary?.partialCount ?? 0}
          sublabel="Con saldo pendiente por completar"
          accent={(summary?.partialCount ?? 0) > 0 ? 'amber' : 'ink'}
          icon={<Layers className="w-4 h-4" />}
        />
        <KpiTile
          label="Despachadas"
          value={summary?.dispatchedCount ?? 0}
          sublabel={
            summary?.cancelledCount
              ? `${summary.cancelledCount} anuladas`
              : 'Completadas y entregadas'
          }
          accent={(summary?.dispatchedCount ?? 0) > 0 ? 'green' : 'ink'}
          icon={<CheckCircle2 className="w-4 h-4" />}
        />
      </div>

      {/* Barra unificada de pestañas y filtros */}
      <div className="sm-card !rounded-xl p-3 mb-5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Vista de Requisas SICE"
          className="inline-flex items-center p-1 rounded-lg bg-[#F3F4F6] border border-[#E5E7EB] self-start"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'REQUISITIONS'}
            onClick={() => setActiveTab('REQUISITIONS')}
            className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-all cursor-pointer ${
              activeTab === 'REQUISITIONS'
                ? 'bg-white text-[#111827] shadow-xs'
                : 'text-[#6B7280] hover:text-[#111827]'
            }`}
          >
            Requisas
            <span className="ml-1.5 px-1.5 py-0.25 rounded-full bg-[#F3F4F6] text-[#374151] text-[10.5px] tabular-nums">
              {requisitionsQuery.data?.total ?? 0}
            </span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'AVAILABILITY'}
            onClick={() => setActiveTab('AVAILABILITY')}
            className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-all cursor-pointer ${
              activeTab === 'AVAILABILITY'
                ? 'bg-white text-[#111827] shadow-xs'
                : 'text-[#6B7280] hover:text-[#111827]'
            }`}
          >
            Disponibilidad y reservas
          </button>
        </div>

        <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-2 flex-1 lg:justify-end">
          <div className="relative flex-1 sm:max-w-xs">
            <Search
              className="w-3.5 h-3.5 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              aria-label="Buscar folio, área o producto"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Buscar folio, área o producto..."
              className="w-full pl-8 pr-8 py-2 sm-input text-xs"
            />
            {q && (
              <button
                type="button"
                onClick={() => setQ('')}
                aria-label="Limpiar búsqueda"
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-[#6B7280] hover:text-[#111827] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          {activeTab === 'REQUISITIONS' && (
            <>
              <select
                aria-label="Filtrar por estado"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="px-3 py-2 sm-input text-xs font-medium"
              >
                <option value="ALL">Todos los estados</option>
                <option value="PENDIENTE">Pendientes</option>
                <option value="PARCIAL">Parciales</option>
                <option value="DESPACHADA">Despachadas</option>
                <option value="ANULADA">Anuladas</option>
              </select>
              <select
                aria-label="Filtrar por área"
                value={areaFilter}
                onChange={(e) => setAreaFilter(e.target.value)}
                className="px-3 py-2 sm-input text-xs font-medium"
              >
                <option value="ALL">Todas las áreas</option>
                {SICE_AREAS.map((a) => (
                  <option key={a.code} value={a.code}>
                    {a.code} · {a.name}
                  </option>
                ))}
              </select>
            </>
          )}

          {hasFilters && (
            <button
              type="button"
              onClick={() => {
                setQ('');
                setStatusFilter('ALL');
                setAreaFilter('ALL');
              }}
              className="px-3 py-2 rounded-lg text-xs font-medium text-[#DC141A] hover:bg-[#FEF2F2] transition-colors cursor-pointer whitespace-nowrap"
            >
              Limpiar
            </button>
          )}
        </div>
      </div>

      {activeTab === 'REQUISITIONS' ? (
        <div className="space-y-4">
          {requisitionsQuery.isLoading ? (
            Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="sm-card !rounded-xl p-5 animate-pulse space-y-3">
                <div className="flex items-center justify-between">
                  <div className="h-5 w-48 rounded bg-[#EAE6DD]" />
                  <div className="h-8 w-28 rounded-lg bg-[#EAE6DD]" />
                </div>
                <div className="h-3.5 w-72 rounded bg-[#F2EFE9]" />
                <div className="h-20 w-full rounded-lg bg-[#F9FAFB]" />
              </div>
            ))
          ) : (requisitionsQuery.data?.items ?? []).length === 0 ? (
            <div className="sm-card !rounded-xl p-12 text-center text-sm text-[#6B7280]">
              No hay requisas registradas con los filtros seleccionados.
            </div>
          ) : (
            (requisitionsQuery.data?.items ?? []).map((reqItem) => {
              const stMeta = REQ_STATUS_META[reqItem.status];
              const canDispatch =
                can(PERMISSIONS.REQUISITION_DISPATCH) &&
                (reqItem.status === 'PENDIENTE' || reqItem.status === 'PARCIAL');
              const canCancel =
                can(PERMISSIONS.REQUISITION_CANCEL) && reqItem.status !== 'ANULADA';

              return (
                <article
                  key={reqItem.id}
                  className={`sm-card !rounded-xl border-l-4 ${stMeta.border} overflow-hidden transition-all hover:border-[#D1D5DB]`}
                >
                  <div className="px-5 py-4 bg-[#F9FAFB] border-b border-[#E5E7EB] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-[15px] font-bold tracking-tight text-[#111827] tabular-nums">
                          {reqItem.folio}
                        </span>
                        <StatusBadge dot tone={stMeta.tone}>
                          {stMeta.label}
                        </StatusBadge>
                        <span className="px-2 py-0.5 rounded-md bg-[#111827] text-white text-[11px] font-semibold">
                          {reqItem.areaCode}
                        </span>
                        {reqItem.corralCode && (
                          <span className="px-2 py-0.5 rounded-md bg-white border border-[#E5E7EB] text-[#374151] text-[11px] font-medium tabular-nums">
                            Corral {reqItem.corralCode}
                          </span>
                        )}
                      </div>

                      <div className="text-xs text-[#6B7280] flex flex-wrap items-center gap-x-2 gap-y-0.5 tabular-nums">
                        <span>
                          Solicitó:{' '}
                          <strong className="font-semibold text-[#111827]">
                            {reqItem.requesterName || reqItem.requesterCode}
                          </strong>
                        </span>
                        <span>·</span>
                        <span>{reqItem.areaName}</span>
                        <span>·</span>
                        <span>{formatDateTime(reqItem.requestedAt)}</span>
                        {reqItem.dispatchedByName && (
                          <>
                            <span>·</span>
                            <span>
                              Despachó:{' '}
                              <strong className="font-semibold text-[#111827]">
                                {reqItem.dispatchedByName}
                              </strong>{' '}
                              ({formatDateTime(reqItem.dispatchedAt)})
                            </span>
                          </>
                        )}
                      </div>

                      {reqItem.notes && (
                        <div className="text-xs text-[#6B7280] italic">{reqItem.notes}</div>
                      )}
                      {reqItem.status === 'ANULADA' && reqItem.cancelReason && (
                        <div className="text-xs text-[#B91C1C] font-medium">
                          Anulada por {reqItem.cancelledByName}: {reqItem.cancelReason}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {reqItem.remissionId && reqItem.status !== 'ANULADA' && (
                        <div className="inline-flex items-center rounded-lg border border-[#E5E7EB] bg-white overflow-hidden divide-x divide-[#E5E7EB]">
                          <a
                            href={api.remissions.pdfUrl(reqItem.remissionId, 'carta')}
                            target="_blank"
                            rel="noreferrer"
                            title="Imprimir comprobante Carta"
                            aria-label={`Imprimir remisión ${reqItem.remissionFolio} en tamaño Carta`}
                            className="inline-flex items-center gap-1.5 h-8 px-2.5 text-xs font-medium text-[#111827] hover:bg-[#F3F4F6] transition-colors tabular-nums"
                          >
                            <Printer className="w-3.5 h-3.5 text-[#6B7280]" aria-hidden="true" />
                            {reqItem.remissionFolio}
                          </a>
                          <a
                            href={api.remissions.pdfUrl(reqItem.remissionId, 'ticket80')}
                            target="_blank"
                            rel="noreferrer"
                            title="Imprimir Ticket 80mm"
                            aria-label={`Imprimir remisión ${reqItem.remissionFolio} en Ticket 80mm`}
                            className="inline-flex items-center justify-center h-8 w-8 text-[#4B5563] hover:bg-[#FEF2F2] hover:text-[#DC141A] transition-colors"
                          >
                            <Receipt className="w-3.5 h-3.5" aria-hidden="true" />
                          </a>
                        </div>
                      )}

                      {canCancel && (
                        <OctagonButton
                          variant="outline"
                          size="sm"
                          onClick={() => setCancelTarget(reqItem)}
                        >
                          <RotateCcw className="w-3.5 h-3.5 text-[#B91C1C]" aria-hidden="true" />
                          {reqItem.status === 'PENDIENTE' ? 'Anular' : 'Revertir entrega'}
                        </OctagonButton>
                      )}

                      {canDispatch && (
                        <OctagonButton
                          variant="primary"
                          size="sm"
                          onClick={() => setDispatchTarget(reqItem)}
                        >
                          Despachar
                        </OctagonButton>
                      )}
                    </div>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-[#E5E7EB] text-[#6B7280] bg-white text-[11px] font-semibold uppercase tracking-[0.04em]">
                          <th className="px-5 py-2.5">Producto</th>
                          <th className="px-4 py-2.5">Ubicación</th>
                          <th className="px-4 py-2.5 text-right">Solicitado</th>
                          <th className="px-4 py-2.5 text-right">Despachado</th>
                          <th className="px-4 py-2.5 text-right">Pendiente</th>
                          <th className="px-5 py-2.5">Lote asignado</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#EFECE5]">
                        {reqItem.items.map((line) => {
                          const equiv = formatPresentationEquiv(
                            line.requestedQtyBase,
                            line.baseUnit,
                            line.presentationUnit,
                            line.presentationFactor
                          );
                          const suggestedLot = line.fefoLots[0];
                          return (
                            <tr key={line.id} className="hover:bg-[#F9FAFB] transition-colors">
                              <td className="px-5 py-3">
                                <div className="font-semibold text-[#111827] text-[13px]">
                                  {line.productName}
                                </div>
                                <div className="text-[11.5px] text-[#6B7280] mt-0.5 tabular-nums">
                                  {line.productSku}
                                  {equiv ? ` · ${equiv}` : ''}
                                  {line.lineNote ? ` · ${line.lineNote}` : ''}
                                </div>
                              </td>
                              <td className="px-4 py-3 text-[11.5px] text-[#4B5563] whitespace-nowrap tabular-nums">
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#F3F4F6] border border-[#E5E7EB]">
                                  <MapPin className="w-3 h-3 text-[#DC141A]" aria-hidden="true" />
                                  {formatLocationCompact(line.locationCode)}
                                </span>
                              </td>
                              <td className="px-4 py-3 text-right font-semibold text-[#111827] tabular-nums whitespace-nowrap">
                                {formatQtyWithUnit(line.requestedQtyBase, line.baseUnit)}
                              </td>
                              <td className="px-4 py-3 text-right font-semibold text-[#047857] tabular-nums whitespace-nowrap">
                                {formatQtyWithUnit(line.dispatchedQtyBase, line.baseUnit)}
                              </td>
                              <td className="px-4 py-3 text-right tabular-nums whitespace-nowrap">
                                {line.pendingQtyBase > 0 ? (
                                  <span className="font-semibold text-[#B45309]">
                                    {formatQtyWithUnit(line.pendingQtyBase, line.baseUnit)}
                                  </span>
                                ) : (
                                  <span className="text-[#9CA3AF]">0</span>
                                )}
                              </td>
                              <td className="px-5 py-3 tabular-nums">
                                {line.lotNumberSnapshot ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#F3F4F6] text-xs font-semibold text-[#111827]">
                                    Lote {line.lotNumberSnapshot}
                                    {line.expiryDateSnapshot
                                      ? ` · ${formatDateShort(line.expiryDateSnapshot)}`
                                      : ''}
                                  </span>
                                ) : suggestedLot ? (
                                  <div className="text-[11.5px] text-[#4B5563]">
                                    Sugerido:{' '}
                                    <strong className="font-semibold text-[#111827]">
                                      {suggestedLot.lotNumber}
                                    </strong>{' '}
                                    ({formatQtyWithUnit(suggestedLot.availableQtyBase, line.baseUnit)}{' '}
                                    disp.
                                    {suggestedLot.expiryDate
                                      ? ` · ${formatDaysRemaining(suggestedLot.daysRemaining)}`
                                      : ''}
                                    )
                                  </div>
                                ) : (
                                  <StatusBadge dot tone="red">
                                    Sin lotes vigentes
                                  </StatusBadge>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </article>
              );
            })
          )}
        </div>
      ) : (
        <div className="sm-card !rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#F9FAFB] border-b border-[#E5E7EB] text-[#6B7280] text-[11px] font-semibold uppercase tracking-[0.04em]">
                  <th className="px-5 py-3">Producto</th>
                  <th className="px-4 py-3">Presentación</th>
                  <th className="px-4 py-3 text-right">Existencia física</th>
                  <th className="px-4 py-3 text-right">Comprometido</th>
                  <th className="px-4 py-3 text-right">Libre</th>
                  <th className="px-5 py-3">Próximo lote</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFECE5]">
                {availabilityQuery.isLoading ? (
                  Array.from({ length: 6 }).map((_, i) => (
                    <tr key={i}>
                      {Array.from({ length: 6 }).map((__, c) => (
                        <td key={c} className="px-4 py-3.5">
                          <div className="h-4 w-24 rounded bg-[#EAE6DD] animate-pulse" />
                        </td>
                      ))}
                    </tr>
                  ))
                ) : (availabilityQuery.data?.items ?? []).length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-5 py-12 text-center text-sm text-[#6B7280]">
                      No hay insumos que coincidan con la búsqueda.
                    </td>
                  </tr>
                ) : (
                  (availabilityQuery.data?.items ?? []).map((item: SiceAvailabilityItemDTO) => (
                    <tr key={item.productId} className="hover:bg-[#F9FAFB] transition-colors">
                      <td className="px-5 py-3.5">
                        <div className="font-semibold text-[13px] text-[#111827]">{item.name}</div>
                        <div className="text-[11.5px] text-[#6B7280] mt-0.5 tabular-nums">
                          {item.sku} · {CATEGORY_LABELS[item.category]} ·{' '}
                          {formatLocationCompact(item.locationCode)}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-[12px] text-[#4B5563] tabular-nums">
                        {item.presentationFactor > 1
                          ? `1 ${item.presentationUnit} = ${formatQty(item.presentationFactor)} ${item.baseUnit}`
                          : `1 ${item.baseUnit}`}
                      </td>
                      <td className="px-4 py-3.5 text-right tabular-nums">
                        <div className="font-semibold text-[13px] text-[#111827]">
                          {formatQtyWithUnit(item.usableStockBase, item.baseUnit)}
                        </div>
                        {item.presentationFactor > 1 && (
                          <div className="text-[11px] text-[#6B7280]">
                            ≈ {formatQty(item.equivalentPresentations)}{' '}
                            {item.presentationUnit.toLowerCase()}s
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-right tabular-nums">
                        {item.committedStockBase > 0 ? (
                          <StatusBadge dot tone="amber">
                            {formatQtyWithUnit(item.committedStockBase, item.baseUnit)}
                          </StatusBadge>
                        ) : (
                          <span className="text-[#9CA3AF]">0</span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-right font-semibold text-[13px] tabular-nums">
                        <span
                          className={
                            item.freeRequestableBase <= 0 ? 'text-[#B91C1C]' : 'text-[#047857]'
                          }
                        >
                          {formatQtyWithUnit(item.freeRequestableBase, item.baseUnit)}
                        </span>
                      </td>
                      <td className="px-5 py-3.5 text-[12px] text-[#4B5563] tabular-nums">
                        {item.nextFefoLot ? (
                          <span>
                            <strong className="font-semibold text-[#111827]">
                              {item.nextFefoLot}
                            </strong>
                            {item.nextFefoExpiry
                              ? ` · Vence ${formatDateShort(item.nextFefoExpiry)}`
                              : ''}
                          </span>
                        ) : (
                          <span className="text-[#9CA3AF]">Sin existencia</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <CreateSiceRequisitionModal
        open={createOpen}
        availability={availabilityQuery.data?.items ?? []}
        onClose={() => setCreateOpen(false)}
        onCreated={() => void refreshAll()}
      />

      <DispatchRequisitionModal
        requisition={dispatchTarget}
        onClose={() => setDispatchTarget(null)}
        onDispatched={(info) => {
          setLastDispatchedRemission(info);
          void refreshAll();
        }}
      />

      <CancelRequisitionModal
        requisition={cancelTarget}
        onClose={() => setCancelTarget(null)}
        onCancelled={() => void refreshAll()}
      />
    </div>
  );
}
