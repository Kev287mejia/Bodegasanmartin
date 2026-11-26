import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import {
  ArrowUpRight,
  Printer,
  Receipt,
  MapPin,
} from 'lucide-react';
import {
  CatalogRackIcon,
  ExpiryCalendarIcon,
  PalletStackIcon,
  RemissionOutIcon,
  ReorderGaugeIcon,
} from '../../componentes/interfaz/IconosBodega';
import { PERMISSIONS } from '@sanmartin/shared';
import { api } from '../../servicios';
import { useAuth } from '../../contextos/SesionContexto';
import {
  formatCurrencyUsd,
  formatDateShort,
  formatDateTime,
  formatDaysRemaining,
  formatLocationCompact,
  formatQty,
  formatQtyWithUnit,
  formatZoneShort,
} from '../../utilidades/formato';
import { KpiTile, OctagonButton, PageHeader, StatusBadge } from '../../componentes/interfaz/Primitivos';

export function DashboardPage() {
  const { can } = useAuth();
  const { data, isLoading, refetch } = useQuery({
    queryKey: ['dashboard-summary'],
    queryFn: api.dashboard.summary,
    refetchInterval: 30_000,
  });

  if (isLoading || !data) {
    return (
      <div aria-busy="true" aria-label="Cargando resumen de bodega">
        <div className="h-9 w-64 rounded-lg bg-[#EAE6DD] animate-pulse mb-6" />
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4 mb-6">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="sm-card p-5 h-28 animate-pulse">
              <div className="h-3.5 w-24 rounded bg-[#EAE6DD]" />
              <div className="h-8 w-16 rounded bg-[#EAE6DD] mt-4" />
              <div className="h-3 w-32 rounded bg-[#EAE6DD] mt-3" />
            </div>
          ))}
        </div>
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
          <div className="sm-card h-64 animate-pulse" />
          <div className="sm-card h-64 animate-pulse" />
        </div>
      </div>
    );
  }

  const maxZoneUnits = Math.max(1, ...data.zones.map((z) => z.totalUnits));
  const criticalAlertCount =
    data.kpis.expiredBatchCount + data.kpis.lowStockCount + (data.kpis.pendingRequisitionsCount ?? 0);

  return (
    <div>
      <PageHeader
        eyebrow="Control Operativo · Finca El Paraíso"
        title="Resumen de Bodega"
        description="Existencias en tiempo real, alertas de vencimiento y salidas del día."
        actions={
          <>
            <OctagonButton variant="outline" size="sm" onClick={() => void refetch()}>
              Actualizar
            </OctagonButton>
            {can(PERMISSIONS.REQUISITION_VIEW) && (
              <Link to="/requisas-sice">
                <OctagonButton variant="dark" size="sm">
                  Requisas SICE
                  {data.kpis.pendingRequisitionsCount
                    ? ` (${data.kpis.pendingRequisitionsCount})`
                    : ''}
                </OctagonButton>
              </Link>
            )}
            {can(PERMISSIONS.REMISSION_ISSUE) && (
              <Link to="/salidas">
                <OctagonButton variant="primary" size="sm">
                  Dar salida <ArrowUpRight className="w-4 h-4" />
                </OctagonButton>
              </Link>
            )}
          </>
        }
      />

      {/* Métricas principales */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4 mb-6">
        <KpiTile
          label="Productos"
          value={data.kpis.activeProducts}
          sublabel={`${data.kpis.totalZones} áreas · ${data.kpis.totalLocations} ubicaciones`}
          icon={<CatalogRackIcon className="w-5 h-5" />}
        />
        <KpiTile
          label="En bodega"
          value={formatQty(data.kpis.totalUnitsInStock)}
          sublabel={
            data.kpis.totalWarehouseValue !== null
              ? `Valor: ${formatCurrencyUsd(data.kpis.totalWarehouseValue)}`
              : 'Existencia total acumulada'
          }
          icon={<PalletStackIcon className="w-5 h-5" />}
        />
        <KpiTile
          label="Salidas hoy"
          value={data.kpis.todayRemissionsCount}
          sublabel={`${data.kpis.activeRemissionsCount} remisiones activas`}
          icon={<RemissionOutIcon className="w-5 h-5" />}
        />
        <KpiTile
          label="Poca existencia"
          value={data.kpis.lowStockCount}
          sublabel="Por reabastecer"
          accent={data.kpis.lowStockCount > 0 ? 'amber' : 'ink'}
          icon={<ReorderGaugeIcon className="w-5 h-5" />}
        />
        <KpiTile
          label="Por vencer (30d)"
          value={data.kpis.expiredBatchCount + data.kpis.expiringSoonCount}
          sublabel={
            data.kpis.expiredBatchCount > 0
              ? `${data.kpis.expiredBatchCount} vencido(s) · ${data.kpis.expiringSoonCount} por vencer`
              : `${data.kpis.expiringSoonCount} lote(s) próximos`
          }
          accent={
            data.kpis.expiredBatchCount > 0
              ? 'red'
              : data.kpis.expiringSoonCount > 0
                ? 'amber'
                : 'ink'
          }
          icon={<ExpiryCalendarIcon className="w-5 h-5" />}
        />
      </div>

      {/* Alertas: Vencimientos y Poca Existencia */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 mb-6">
        <section className="sm-card overflow-hidden">
          <div className="px-5 py-4 border-b border-[#EFECE5] flex items-center justify-between">
            <h2 className="font-display text-base font-bold text-[#171614]">
              Lotes vencidos y próximos a vencer
            </h2>
            <Link
              to="/inventario"
              className="text-xs font-semibold text-[#DC141A] hover:underline"
            >
              Ver inventario
            </Link>
          </div>
          <div className="divide-y divide-[#F2EFE9]">
            {data.expiringBatches.length === 0 ? (
              <div className="p-8 text-center text-sm text-[#047857]">
                No hay lotes próximos a vencer.
              </div>
            ) : (
              data.expiringBatches.map((b) => (
                <div
                  key={b.batchId}
                  className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-[#FAF9F6] transition-colors"
                >
                  <div className="min-w-0">
                    <div className="text-[14px] font-semibold text-[#171614] truncate">
                      {b.productName}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-3 text-xs text-[#69645C]">
                      <span>Lote {b.lotNumber}</span>
                      <span>Vence {formatDateShort(b.expiryDate)}</span>
                      <span className="inline-flex items-center gap-1 font-mono text-[11px] text-[#7D776E]">
                        <MapPin className="w-3 h-3 text-[#DC141A]" />{' '}
                        {formatLocationCompact(b.locationCode)}
                      </span>
                    </div>
                  </div>
                  <div className="text-right shrink-0 space-y-1">
                    <StatusBadge
                      tone={
                        b.status === 'VENCIDO' || b.status === 'CRITICO_15D'
                          ? 'red'
                          : 'amber'
                      }
                    >
                      {formatDaysRemaining(b.daysRemaining)}
                    </StatusBadge>
                    <div className="text-xs font-semibold text-[#171614] tabular-nums">
                      {formatQtyWithUnit(b.currentQty, b.unit)}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>

        <section className="sm-card overflow-hidden">
          <div className="px-5 py-4 border-b border-[#EFECE5] flex items-center justify-between">
            <h2 className="font-display text-base font-bold text-[#171614]">
              Productos con stock bajo o agotado
            </h2>
            <Link
              to="/inventario"
              className="text-xs font-semibold text-[#DC141A] hover:underline"
            >
              Reabastecer
            </Link>
          </div>
          {data.lowStockProducts.length === 0 ? (
            <div className="p-8 text-center text-sm text-[#047857]">
              Todos los productos están por encima de su mínimo.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#F8F6F2] text-[#69645C] border-b border-[#E6E2D9] text-xs font-semibold">
                    <th className="px-5 py-2.5">Producto</th>
                    <th className="px-3 py-2.5 text-right">Existencia</th>
                    <th className="px-3 py-2.5 text-right">Mínimo</th>
                    <th className="px-5 py-2.5 text-right">Estado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E7EB] text-xs">
                  {data.lowStockProducts.map((p) => (
                    <tr key={p.id} className="hover:bg-[#F9FAFB]">
                      <td className="px-4 py-2.5">
                        <div className="font-semibold text-[#111827]">{p.name}</div>
                        <div className="text-[11px] text-[#6B7280] font-mono">
                          {formatZoneShort(p.zoneCode)} · {formatLocationCompact(p.locationCode)}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono font-semibold tabular-nums whitespace-nowrap text-[#111827]">
                        {formatQtyWithUnit(p.currentStock, p.unit)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums whitespace-nowrap text-[#6B7280]">
                        {formatQtyWithUnit(p.minStock, p.unit)}
                      </td>
                      <td className="px-4 py-2.5 text-right whitespace-nowrap">
                        <StatusBadge tone={p.currentStock <= 0 ? 'red' : 'amber'}>
                          {p.currentStock <= 0 ? 'Agotado' : 'Stock bajo'}
                        </StatusBadge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {/* Áreas de Bodega */}
      <section className="mb-6">
        <div className="flex items-center justify-between mb-3">
          <h2 className="font-display text-base font-bold text-[#171614]">
            Áreas de la bodega
          </h2>
          <Link
            to="/mapa-bodega"
            className="text-xs font-semibold text-[#DC141A] hover:underline"
          >
            Ver ubicaciones →
          </Link>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3.5">
          {data.zones.map((z) => {
            const pct = Math.min(100, Math.max(4, Math.round((z.totalUnits / maxZoneUnits) * 100)));
            return (
              <Link
                key={z.zoneId}
                to="/mapa-bodega"
                className="sm-card p-4 hover:border-[#DC141A]/50 hover:shadow-md hover:-translate-y-0.5 transition-all block group"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-display text-sm font-bold text-[#171614] group-hover:text-[#DC141A] transition-colors truncate">
                    {formatZoneShort(z.code, z.name)}
                  </span>
                  <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-[#F5F3EF] text-[#69645C]">
                    {z.code}
                  </span>
                </div>
                <div className="mt-3 h-1.5 w-full rounded-full bg-[#EFECE5] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#DC141A]/80 transition-all"
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <div className="mt-2.5 pt-2 border-t border-[#F0EDE6] flex items-baseline justify-between">
                  <span className="text-xs text-[#69645C]">
                    {z.skuCount} {z.skuCount === 1 ? 'prod.' : 'prods.'}
                  </span>
                  <span className="font-display text-base font-bold text-[#171614] tabular-nums">
                    {formatQty(z.totalUnits)}{' '}
                    <span className="text-[11px] font-sans font-normal text-[#69645C]">uds</span>
                  </span>
                </div>
                {z.totalValue !== null && (
                  <div className="mt-1.5 text-right font-mono text-xs font-semibold text-[#DC141A] tabular-nums">
                    {formatCurrencyUsd(z.totalValue)}
                  </div>
                )}
              </Link>
            );
          })}
        </div>
      </section>

      {/* Últimas Salidas */}
      <section className="sm-card overflow-hidden">
        <div className="px-5 py-4 border-b border-[#EFECE5] flex items-center justify-between">
          <h2 className="font-display text-base font-bold text-[#171614]">
            Últimas salidas
          </h2>
          <Link
            to="/remisiones"
            className="text-xs font-semibold text-[#DC141A] hover:underline"
          >
            Ver todas
          </Link>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#F8F6F2] border-b border-[#E6E2D9] text-xs font-semibold text-[#69645C]">
                <th className="px-5 py-3">Remisión</th>
                <th className="px-5 py-3">Estado</th>
                <th className="px-5 py-3">Entregó</th>
                <th className="px-5 py-3">Retiró y destino</th>
                <th className="px-5 py-3">Fecha</th>
                <th className="px-5 py-3 text-right">Imprimir</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFECE5] text-sm">
              {data.recentOutputs.map((rem) => (
                <tr key={rem.id} className="hover:bg-[#FAF9F6] transition-colors">
                  <td className="px-5 py-3 font-mono text-xs font-semibold text-[#171614]">
                    {rem.folio}
                  </td>
                  <td className="px-5 py-3">
                    <StatusBadge tone={rem.status === 'ACTIVA' ? 'green' : 'red'}>
                      {rem.status === 'ACTIVA' ? 'Activa' : 'Eliminada'}
                    </StatusBadge>
                  </td>
                  <td className="px-5 py-3 font-medium text-[13px] text-[#171614]">
                    {rem.issuedByName}
                  </td>
                  <td className="px-5 py-3">
                    <div className="text-[13px] font-semibold text-[#171614]">
                      {rem.recipientName}
                    </div>
                    <div className="text-xs text-[#69645C]">
                      {rem.destinationLabel} · {rem.itemCount}{' '}
                      {rem.itemCount === 1 ? 'producto' : 'productos'}
                    </div>
                  </td>
                  <td className="px-5 py-3 text-xs text-[#69645C] whitespace-nowrap tabular-nums">
                    {formatDateTime(rem.issuedAt)}
                  </td>
                  <td className="px-5 py-3 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5">
                      <a
                        href={api.remissions.pdfUrl(rem.id, 'carta')}
                        target="_blank"
                        rel="noreferrer"
                        title="Imprimir en tamaño Carta"
                        aria-label={`Imprimir remisión ${rem.folio} en tamaño Carta`}
                        className="p-2 rounded-lg border border-[#E6E2D9] text-[#4C4842] hover:border-[#171614] hover:text-[#171614] bg-white transition-colors"
                      >
                        <Printer className="w-3.5 h-3.5" aria-hidden="true" />
                      </a>
                      <a
                        href={api.remissions.pdfUrl(rem.id, 'ticket80')}
                        target="_blank"
                        rel="noreferrer"
                        title="Imprimir Ticket 80mm"
                        aria-label={`Imprimir remisión ${rem.folio} en Ticket 80mm`}
                        className="p-2 rounded-lg border border-[#E6E2D9] text-[#4C4842] hover:border-[#DC141A] hover:text-[#DC141A] bg-white transition-colors"
                      >
                        <Receipt className="w-3.5 h-3.5" aria-hidden="true" />
                      </a>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
