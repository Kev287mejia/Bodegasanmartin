import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download, Printer, Database, Search } from 'lucide-react';
import clsx from 'clsx';
import { PERMISSIONS } from '@sanmartin/shared';
import { api } from '../../servicios';
import { useAuth } from '../../contextos/SesionContexto';
import {
  formatCurrencyUsd,
  formatDateTime,
  formatQty,
  formatQtyWithUnit,
  formatZoneShort,
} from '../../utilidades/formato';
import { PageHeader } from '../../componentes/interfaz/Primitivos';

type ReportTab = 'productos' | 'valorizacion' | 'areas' | 'personas' | 'bajas';

export function ReportsPage() {
  const { can } = useAuth();
  const [tab, setTab] = useState<ReportTab>('productos');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [countZoneId, setCountZoneId] = useState('ALL');
  const [productSearch, setProductSearch] = useState('');

  const reportsQuery = useQuery({
    queryKey: ['reports-overview', from, to],
    queryFn: () =>
      api.reports.overview({
        ...(from ? { from } : {}),
        ...(to ? { to } : {}),
      }),
  });

  const warehouseQuery = useQuery({
    queryKey: ['warehouse-overview'],
    queryFn: api.warehouse.overview,
  });

  const data = reportsQuery.data;

  const filteredProducts = useMemo(() => {
    const list = data?.productConsumption ?? [];
    const q = productSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (p) => p.sku.toLowerCase().includes(q) || p.name.toLowerCase().includes(q)
    );
  }, [data?.productConsumption, productSearch]);

  const top10Consumed = useMemo(
    () => (data?.productConsumption ?? []).slice(0, 10),
    [data?.productConsumption]
  );
  const maxDropQty = top10Consumed[0]?.netConsumedQty || 1;

  const applyPreset = (days: number | null) => {
    if (days === null) {
      setFrom('');
      setTo('');
      return;
    }
    const end = new Date();
    const start = new Date(Date.now() - days * 86_400_000);
    setFrom(start.toISOString().slice(0, 10));
    setTo(end.toISOString().slice(0, 10));
  };

  return (
    <div>
      <PageHeader
        title="Reportes y respaldos"
        actions={
          <>
            <a
              href={api.reports.exportCsvUrl('consumption', from, to)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#D8D3C8] bg-white text-xs font-semibold text-[#171614] hover:border-[#171614]"
            >
              <Download className="w-3.5 h-3.5 text-[#DC141A]" /> Consumo (Excel)
            </a>
            <a
              href={api.reports.exportCsvUrl('inventory')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#D8D3C8] bg-white text-xs font-semibold text-[#171614] hover:border-[#171614]"
            >
              <Download className="w-3.5 h-3.5" /> Inventario (Excel)
            </a>
            {can(PERMISSIONS.BACKUP_EXPORT) && (
              <a
                href={api.reports.backupJsonUrl()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#171614] text-white text-xs font-semibold hover:bg-[#DC141A] transition-colors"
              >
                <Database className="w-3.5 h-3.5" /> Copia de seguridad
              </a>
            )}
          </>
        }
      />

      {/* Hoja de Conteo Físico imprimible + Filtros de fechas */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 mb-6">
        <div className="xl:col-span-7 sm-card p-4 flex flex-wrap items-end justify-between gap-3">
          <div className="flex flex-wrap items-end gap-2.5">
            <div>
              <label className="block text-[11px] font-medium text-[#69645C] mb-1">Desde</label>
              <input
                type="date"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
                className="px-3 py-1.5 sm-input text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[#69645C] mb-1">Hasta</label>
              <input
                type="date"
                value={to}
                onChange={(e) => setTo(e.target.value)}
                className="px-3 py-1.5 sm-input text-xs"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { label: '7 días', days: 7 },
              { label: '30 días', days: 30 },
              { label: 'Todo', days: null },
            ].map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => applyPreset(p.days)}
                className="px-2.5 py-1.5 rounded-lg bg-[#F5F3EF] hover:bg-[#EAE6DD] text-xs font-medium text-[#3C3934] cursor-pointer"
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        <div className="xl:col-span-5 sm-card p-4 flex flex-wrap items-end justify-between gap-3">
          <div className="flex-1 min-w-[160px]">
            <label className="block text-[11px] font-medium text-[#69645C] mb-1">
              Hoja de conteo físico (PDF)
            </label>
            <select
              value={countZoneId}
              onChange={(e) => setCountZoneId(e.target.value)}
              className="w-full px-3 py-1.5 sm-input text-xs"
            >
              <option value="ALL">Toda la bodega</option>
              {(warehouseQuery.data?.zones ?? []).map((z) => (
                <option key={z.id} value={z.id}>
                  {z.code} — {formatZoneShort(z.code, z.name)}
                </option>
              ))}
            </select>
          </div>
          <a
            href={api.reports.countSheetPdfUrl(countZoneId)}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#DC141A] text-white text-xs font-semibold hover:bg-[#B80F14]"
          >
            <Printer className="w-3.5 h-3.5" /> Imprimir conteo
          </a>
        </div>
      </div>

      {/* Totales del período */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4 mb-6">
        <div className="sm-card p-4 border-l-4 border-l-[#DC141A]">
          <div className="text-xs text-[#69645C]">Valor actual en bodega</div>
          <div className="mt-1.5 font-display text-2xl font-bold text-[#171614] tabular-nums">
            {formatCurrencyUsd(data?.totals.totalWarehouseValue ?? 0)}
          </div>
        </div>
        <div className="sm-card p-4">
          <div className="text-xs text-[#69645C]">Entregado en período (US$)</div>
          <div className="mt-1.5 font-display text-2xl font-bold text-[#171614] tabular-nums">
            {formatCurrencyUsd(data?.totals.netValueDelivered ?? 0)}
          </div>
        </div>
        <div className="sm-card p-4">
          <div className="text-xs text-[#69645C]">Remisiones activas</div>
          <div className="mt-1.5 font-display text-2xl font-bold text-[#171614] tabular-nums">
            {data?.totals.activeRemissions ?? 0}
          </div>
        </div>
        <div className="sm-card p-4">
          <div className="text-xs text-[#69645C]">Devoluciones parciales</div>
          <div className="mt-1.5 font-display text-2xl font-bold text-[#047857] tabular-nums">
            {formatQty(data?.totals.returnedUnits ?? 0)} uds
          </div>
        </div>
        <div className="sm-card p-4">
          <div className="text-xs text-[#69645C]">Bajas / merma</div>
          <div className="mt-1.5 font-display text-2xl font-bold text-[#DC141A] tabular-nums">
            {data?.totals.writeoffsCount ?? 0}
          </div>
        </div>
      </div>

      {/* Pestañas de detalle */}
      <div className="flex flex-wrap items-center gap-1.5 mb-4 border-b border-[#E5E7EB] pb-3">
        {(
          [
            {
              id: 'productos',
              label: `Consumo por producto (${data?.productConsumption?.length ?? 0})`,
            },
            { id: 'valorizacion', label: 'Valor por área de bodega' },
            { id: 'areas', label: 'Consumo por área' },
            { id: 'personas', label: 'Por persona y despachador' },
            { id: 'bajas', label: `Bajas y mermas (${data?.writeoffs.length ?? 0})` },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={clsx(
              'px-3.5 py-2 rounded-md text-xs font-semibold transition-colors cursor-pointer',
              tab === t.id
                ? 'bg-[#111827] text-white'
                : 'bg-white border border-[#D1D5DB] text-[#374151] hover:border-[#111827]'
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'productos' && (
        <div className="space-y-4">
          {top10Consumed.length > 0 && (
            <div className="sm-card p-4">
              <div className="flex items-center justify-between border-b border-[#E5E7EB] pb-2.5 mb-3">
                <div>
                  <h3 className="text-sm font-bold text-[#111827]">
                    Top 10 productos con mayor salida / baja en el período
                  </h3>
                  <p className="text-xs text-[#6B7280]">
                    Salidas netas por remisión más bajas o mermas registradas.
                  </p>
                </div>
              </div>
              <div className="space-y-2.5">
                {top10Consumed.map((item) => {
                  const pctWidth = Math.max(
                    3,
                    Math.round((item.netConsumedQty / maxDropQty) * 100)
                  );
                  return (
                    <div
                      key={item.productId}
                      className="grid grid-cols-12 items-center gap-3 text-xs"
                    >
                      <div className="col-span-12 sm:col-span-4 truncate">
                        <span className="font-mono text-[11px] text-[#6B7280] mr-2">
                          {item.sku}
                        </span>
                        <span className="font-semibold text-[#111827]">{item.name}</span>
                      </div>
                      <div className="col-span-8 sm:col-span-6">
                        <div className="w-full h-3 bg-[#F3F4F6] sm-chart-track rounded-sm overflow-hidden border border-[#E5E7EB]">
                          <div
                            className="h-full bg-[#111827] sm-chart-bar"
                            style={{ width: `${pctWidth}%` }}
                          />
                        </div>
                      </div>
                      <div className="col-span-4 sm:col-span-2 text-right font-mono font-bold text-[#111827] tabular-nums">
                        -{formatQtyWithUnit(item.netConsumedQty, item.unit)}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="sm-card overflow-hidden">
            <div className="px-4 py-3 border-b border-[#E5E7EB] flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#F9FAFB]">
              <div className="text-xs font-semibold text-[#111827]">
                Detalle estadístico de consumo por producto ({filteredProducts.length})
              </div>
              <div className="relative w-full sm:w-72">
                <Search className="w-3.5 h-3.5 text-[#6B7280] absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  value={productSearch}
                  onChange={(e) => setProductSearch(e.target.value)}
                  placeholder="Filtrar por código o producto..."
                  className="w-full pl-8 pr-3 py-1.5 sm-input text-xs"
                />
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#F3F4F6] text-[#4B5563] border-b border-[#E5E7EB] text-[11px] font-semibold uppercase">
                    <th className="px-4 py-2.5">Código</th>
                    <th className="px-4 py-2.5">Producto</th>
                    <th className="px-4 py-2.5 text-right">Salidas</th>
                    <th className="px-4 py-2.5 text-right">Devuelto</th>
                    <th className="px-4 py-2.5 text-right">Mermas</th>
                    <th className="px-4 py-2.5 text-right">Total Bajado</th>
                    <th className="px-4 py-2.5 text-right">Stock Actual</th>
                    <th className="px-4 py-2.5 text-right">% Bajado</th>
                    <th className="px-4 py-2.5 text-right">Remisiones</th>
                    <th className="px-4 py-2.5 text-right">Valor (US$)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E7EB] text-xs">
                  {filteredProducts.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="px-4 py-10 text-center text-[#6B7280]">
                        No hay salidas o mermas registradas en el rango de fechas seleccionado.
                      </td>
                    </tr>
                  ) : (
                    filteredProducts.map((p) => (
                      <tr key={p.productId} className="hover:bg-[#F9FAFB]">
                        <td className="px-4 py-2.5 font-mono text-[#4B5563] whitespace-nowrap">
                          {p.sku}
                        </td>
                        <td className="px-4 py-2.5 font-semibold text-[#111827]">
                          {p.name}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                          {formatQty(p.dispatchedQty)} {p.unit}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums text-[#047857]">
                          {p.returnedQty > 0 ? `+${formatQty(p.returnedQty)}` : '0'}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums text-[#DC141A]">
                          {p.writeoffQty > 0 ? `-${formatQty(p.writeoffQty)}` : '0'}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono font-bold text-[#111827] tabular-nums whitespace-nowrap">
                          -{formatQtyWithUnit(p.netConsumedQty, p.unit)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums text-[#374151] whitespace-nowrap">
                          {formatQtyWithUnit(p.currentStock, p.unit)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono font-semibold tabular-nums">
                          <span
                            className={
                              p.dropPct >= 50
                                ? 'text-[#DC141A]'
                                : p.dropPct >= 20
                                  ? 'text-[#B45309]'
                                  : 'text-[#374151]'
                            }
                          >
                            {p.dropPct}%
                          </span>
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                          {p.remissionsCount}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono font-semibold tabular-nums whitespace-nowrap">
                          {formatCurrencyUsd(p.consumedValue)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {tab === 'valorizacion' && (
        <div className="sm-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#F8F6F2] text-[#69645C] border-b border-[#E6E2D9] text-xs font-semibold">
                  <th className="px-4 py-3">Zona</th>
                  <th className="px-4 py-3 text-right">Productos</th>
                  <th className="px-4 py-3 text-right">Existencia</th>
                  <th className="px-4 py-3 text-right">Valor en bodega (US$)</th>
                  <th className="px-4 py-3 text-right">Participación</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFECE5] text-sm">
                {(data?.valuationByZone ?? []).map((z) => (
                  <tr key={z.zoneId} className="hover:bg-[#FAF9F6]">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-[#171614]">{z.zoneName}</div>
                      <div className="font-mono text-[11px] text-[#7D776E]">{z.zoneCode}</div>
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs">{z.productsCount}</td>
                    <td className="px-4 py-3 text-right font-semibold tabular-nums">
                      {formatQty(z.totalUnits)} uds
                    </td>
                    <td className="px-4 py-3 text-right font-display font-bold text-[#171614] tabular-nums whitespace-nowrap">
                      {formatCurrencyUsd(z.totalValue)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs text-[#69645C] tabular-nums">
                      {z.sharePct.toFixed(1)}%
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-[#F8F6F2] border-t-2 border-[#DCD7CC] font-bold text-[#171614]">
                  <td colSpan={3} className="px-4 py-3.5 text-right text-xs">
                    Valor total de bodega
                  </td>
                  <td className="px-4 py-3.5 text-right font-display text-base font-bold text-[#DC141A] tabular-nums whitespace-nowrap">
                    {formatCurrencyUsd(data?.totals.totalWarehouseValue ?? 0)}
                  </td>
                  <td className="px-4 py-3.5 text-right font-mono text-xs text-[#69645C]">100%</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}

      {tab === 'areas' && (
        <div className="sm-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#F8F6F2] text-[#69645C] border-b border-[#E6E2D9] text-xs font-semibold">
                  <th className="px-4 py-3">Área / Destino</th>
                  <th className="px-4 py-3 text-right">Remisiones</th>
                  <th className="px-4 py-3 text-right">Neto entregado</th>
                  <th className="px-4 py-3 text-right">Monto (US$)</th>
                  <th className="px-4 py-3">Principales productos</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFECE5] text-sm">
                {(data?.byDestination ?? []).length === 0 ? (
                  <tr>
                    <td colSpan={5} className="p-8 text-center text-[#69645C]">
                      Sin salidas en el período seleccionado.
                    </td>
                  </tr>
                ) : (
                  (data?.byDestination ?? []).map((row) => (
                    <tr key={row.destinationLabel} className="hover:bg-[#FAF9F6]">
                      <td className="px-4 py-3 font-semibold text-[#171614]">
                        {row.destinationLabel}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs">
                        {row.remissionsCount}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums">
                        {formatQty(row.netUnits)} uds
                        {row.returnedUnits > 0 && (
                          <div className="text-[11px] font-normal text-[#047857]">
                            ({formatQty(row.returnedUnits)} dev.)
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-bold text-[#171614] tabular-nums whitespace-nowrap">
                        {formatCurrencyUsd(row.netValue)}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1.5">
                          {row.topProducts.map((p) => (
                            <span
                              key={p.sku}
                              className="px-2 py-0.5 rounded-md bg-[#F5F3EF] text-xs text-[#3C3934]"
                            >
                              {p.name}: <strong>{formatQtyWithUnit(p.qty, p.unit)}</strong>
                            </span>
                          ))}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'personas' && (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
          <div className="sm-card overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#EFECE5] font-display text-sm font-bold text-[#171614]">
              Entregas por persona que retira
            </div>
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-[#F8F6F2] text-[#69645C] border-b border-[#E6E2D9] text-xs font-semibold">
                  <th className="px-4 py-2.5">Persona</th>
                  <th className="px-4 py-2.5 text-right">Salidas</th>
                  <th className="px-4 py-2.5 text-right">Unidades</th>
                  <th className="px-4 py-2.5">Última fecha</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFECE5]">
                {(data?.byRecipient ?? []).map((r) => (
                  <tr key={r.recipientName} className="hover:bg-[#FAF9F6]">
                    <td className="px-4 py-2.5">
                      <div className="font-semibold text-[#171614]">{r.recipientName}</div>
                      <div className="text-[11px] text-[#69645C] truncate max-w-[200px]">
                        {r.destinations.join(', ')}
                      </div>
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-xs">
                      {r.remissionsCount}
                    </td>
                    <td className="px-4 py-2.5 text-right font-semibold tabular-nums">
                      {formatQty(r.netUnits)}
                    </td>
                    <td className="px-4 py-2.5 text-xs text-[#69645C] whitespace-nowrap">
                      {formatDateTime(r.lastIssuedAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="sm-card overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#EFECE5] font-display text-sm font-bold text-[#171614]">
              Actividad por despachador
            </div>
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-[#F8F6F2] text-[#69645C] border-b border-[#E6E2D9] text-xs font-semibold">
                  <th className="px-4 py-2.5">Despachador</th>
                  <th className="px-4 py-2.5 text-right">Remisiones</th>
                  <th className="px-4 py-2.5 text-right">Líneas</th>
                  <th className="px-4 py-2.5 text-right">Unidades</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFECE5]">
                {(data?.byIssuer ?? []).map((i) => (
                  <tr key={i.issuedByName} className="hover:bg-[#FAF9F6]">
                    <td className="px-4 py-2.5 font-semibold text-[#171614]">
                      {i.issuedByName}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-xs">
                      {i.remissionsCount}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-xs">{i.totalLines}</td>
                    <td className="px-4 py-2.5 text-right font-semibold tabular-nums">
                      {formatQty(i.netUnits)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'bajas' && (
        <div className="sm-card overflow-hidden">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-[#F8F6F2] text-[#69645C] border-b border-[#E6E2D9] text-xs font-semibold">
                <th className="px-4 py-3">Fecha</th>
                <th className="px-4 py-3">Producto</th>
                <th className="px-4 py-3">Motivo</th>
                <th className="px-4 py-3">Registró</th>
                <th className="px-4 py-3 text-right">Cantidad</th>
                <th className="px-4 py-3 text-right">Valor (US$)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFECE5]">
              {(data?.writeoffs ?? []).length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-8 text-center text-[#69645C]">
                    No se han registrado bajas por vencimiento o merma en este período.
                  </td>
                </tr>
              ) : (
                (data?.writeoffs ?? []).map((w) => (
                  <tr key={w.id} className="hover:bg-[#FAF9F6]">
                    <td className="px-4 py-3 text-xs text-[#69645C] whitespace-nowrap">
                      {formatDateTime(w.performedAt)}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-[#171614]">{w.productName}</div>
                      <div className="font-mono text-[11px] text-[#69645C]">
                        {w.productSku} · {w.referenceFolio}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs text-[#4C4842]">{w.reason}</td>
                    <td className="px-4 py-3 text-xs text-[#69645C]">{w.performedByName}</td>
                    <td className="px-4 py-3 text-right font-semibold text-[#DC141A] tabular-nums">
                      -{formatQtyWithUnit(w.quantity, w.unit)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs font-semibold text-[#171614] tabular-nums whitespace-nowrap">
                      {formatCurrencyUsd(w.estimatedValue)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
