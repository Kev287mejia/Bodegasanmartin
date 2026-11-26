import React, { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Plus,
  Pencil,
  ChevronDown,
  ChevronRight,
  Check,
  DollarSign,
  Layers,
  MapPin,
  RefreshCw,
  Search,
  Tag,
  X,
} from 'lucide-react';
import clsx from 'clsx';
import { PERMISSIONS } from '@sanmartin/shared';
import { api, ApiError, type WarehouseOverviewDTO } from '../../servicios';
import { useAuth } from '../../contextos/SesionContexto';
import {
  formatCurrencyUsd,
  formatLocationCompact,
  formatQty,
  formatQtyWithUnit,
  formatZoneShort,
  obtenerIniciales,
} from '../../utilidades/formato';
import { KpiTile, Modal, OctagonButton, PageHeader } from '../../componentes/interfaz/Primitivos';

type Tab = 'zonas' | 'ubicaciones' | 'destinos';

export function WarehouseMapPage() {
  const { can } = useAuth();
  const queryClient = useQueryClient();
  const canManage = can(PERMISSIONS.WAREHOUSE_MANAGE);
  const canViewPricing = can(PERMISSIONS.PRICING_VIEW);
  const canManagePricing = can(PERMISSIONS.PRICING_MANAGE);

  const [tab, setTab] = useState<Tab>(canViewPricing ? 'zonas' : 'ubicaciones');
  const [zoneFilter, setZoneFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [expandedZones, setExpandedZones] = useState<Record<string, boolean>>({});
  const [priceDrafts, setPriceDrafts] = useState<Record<string, string>>({});
  const [savingPriceId, setSavingPriceId] = useState<string | null>(null);
  const [savedPriceId, setSavedPriceId] = useState<string | null>(null);
  const [priceError, setPriceError] = useState<string | null>(null);

  const [zoneModal, setZoneModal] = useState<{
    mode: 'create' | 'edit';
    id?: string;
    code: string;
    name: string;
    temperatureControl: string;
    description: string;
  } | null>(null);

  const [locModal, setLocModal] = useState<{
    mode: 'create' | 'edit';
    id?: string;
    zoneId: string;
    aisle: string;
    rack: string;
    level: string;
    capacityNote: string;
  } | null>(null);

  const [destModal, setDestModal] = useState<{
    mode: 'create' | 'edit';
    id?: string;
    code: string;
    name: string;
    supervisor: string;
  } | null>(null);

  const [error, setError] = useState<string | null>(null);

  const overviewQuery = useQuery({
    queryKey: ['warehouse-overview'],
    queryFn: api.warehouse.overview,
  });

  const data = overviewQuery.data;
  const zones = data?.zones ?? [];
  const locations = data?.locations ?? [];
  const destinations = data?.destinations ?? [];
  const valuation = data?.valuation ?? null;

  const grandTotalUnits = useMemo(
    () => zones.reduce((acc, z) => acc + z.totalUnits, 0),
    [zones]
  );

  const topZone = useMemo(
    () => [...zones].sort((a, b) => (b.totalValue ?? 0) - (a.totalValue ?? 0))[0] ?? null,
    [zones]
  );

  const filteredLocations = useMemo(() => {
    const q = search.trim().toLowerCase();
    return locations.filter((l) => {
      if (zoneFilter !== 'ALL' && l.zoneId !== zoneFilter) return false;
      if (!q) return true;
      return (
        l.code.toLowerCase().includes(q) ||
        l.zoneName.toLowerCase().includes(q) ||
        l.capacityNote.toLowerCase().includes(q)
      );
    });
  }, [locations, zoneFilter, search]);

  const hasLocFilters = Boolean(search.trim()) || zoneFilter !== 'ALL';

  const refresh = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['warehouse-overview'] }),
      queryClient.invalidateQueries({ queryKey: ['inventory-products'] }),
      queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] }),
      queryClient.invalidateQueries({ queryKey: ['reports-overview'] }),
    ]);
  };

  const toggleZone = (zoneId: string) => {
    setExpandedZones((prev) => ({ ...prev, [zoneId]: !prev[zoneId] }));
  };

  const handleSaveUnitPrice = async (productId: string, currentVal: number) => {
    const raw = priceDrafts[productId];
    const parsed = raw !== undefined ? Number(raw) : currentVal;
    if (Number.isNaN(parsed) || parsed < 0) {
      setPriceError('Ingrese un precio válido mayor o igual a 0.');
      return;
    }
    setPriceError(null);
    setSavingPriceId(productId);
    try {
      await api.inventory.updatePrice(productId, parsed, true);
      setPriceDrafts((prev) => {
        const next = { ...prev };
        delete next[productId];
        return next;
      });
      setSavedPriceId(productId);
      setTimeout(() => {
        setSavedPriceId((curr) => (curr === productId ? null : curr));
      }, 1800);
      await refresh();
    } catch (err) {
      setPriceError(err instanceof ApiError ? err.message : 'No se pudo actualizar el precio.');
    } finally {
      setSavingPriceId(null);
    }
  };

  const handleSaveZone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!zoneModal) return;
    setError(null);
    try {
      if (zoneModal.mode === 'create') {
        await api.warehouse.createZone({
          code: zoneModal.code,
          name: zoneModal.name,
          temperatureControl: zoneModal.temperatureControl,
          description: zoneModal.description,
        });
      } else if (zoneModal.id) {
        await api.warehouse.updateZone(zoneModal.id, {
          name: zoneModal.name,
          temperatureControl: zoneModal.temperatureControl,
          description: zoneModal.description,
        });
      }
      setZoneModal(null);
      await refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo guardar la zona.');
    }
  };

  const handleSaveLocation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!locModal) return;
    setError(null);
    try {
      if (locModal.mode === 'create') {
        await api.warehouse.createLocation({
          zoneId: locModal.zoneId || zones[0]?.id,
          aisle: locModal.aisle,
          rack: locModal.rack,
          level: locModal.level,
          capacityNote: locModal.capacityNote,
        });
      } else if (locModal.id) {
        await api.warehouse.updateLocation(locModal.id, {
          aisle: locModal.aisle,
          rack: locModal.rack,
          level: locModal.level,
          capacityNote: locModal.capacityNote,
        });
      }
      setLocModal(null);
      await refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo guardar la ubicación.');
    }
  };

  const handleSaveDest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!destModal) return;
    setError(null);
    try {
      if (destModal.mode === 'create') {
        await api.warehouse.createDestination({
          code: destModal.code,
          name: destModal.name,
          supervisor: destModal.supervisor,
        });
      } else if (destModal.id) {
        await api.warehouse.updateDestination(destModal.id, {
          name: destModal.name,
          supervisor: destModal.supervisor,
        });
      }
      setDestModal(null);
      await refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo guardar el destino.');
    }
  };

  const openNewForCurrentTab = () => {
    setError(null);
    if (tab === 'ubicaciones') {
      setLocModal({
        mode: 'create',
        zoneId: zones[0]?.id ?? '',
        aisle: 'P01',
        rack: 'E01',
        level: 'N1',
        capacityNote: '',
      });
    } else if (tab === 'zonas') {
      setZoneModal({
        mode: 'create',
        code: '',
        name: '',
        temperatureControl: 'Ambiente',
        description: '',
      });
    } else {
      setDestModal({
        mode: 'create',
        code: '',
        name: '',
        supervisor: '',
      });
    }
  };

  const ctaLabel =
    tab === 'ubicaciones'
      ? 'Nuevo Estante'
      : tab === 'zonas'
        ? 'Nueva Área'
        : 'Nuevo Destino';

  return (
    <div>
      <PageHeader
        eyebrow="Estructura Física y Valorización"
        title="Áreas y estantes"
        description="Distribución de zonas de almacenamiento, estantes por pasillo/nivel y destinos operativos de la finca."
        actions={
          <>
            <OctagonButton
              variant="outline"
              size="sm"
              onClick={() => void refresh()}
              disabled={overviewQuery.isFetching}
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${overviewQuery.isFetching ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              Actualizar
            </OctagonButton>
            {canManage && (
              <OctagonButton variant="primary" size="sm" onClick={openNewForCurrentTab}>
                <Plus className="w-3.5 h-3.5" aria-hidden="true" /> {ctaLabel}
              </OctagonButton>
            )}
          </>
        }
      />

      {/* Resumen consolidado en dinero */}
      {canViewPricing && valuation && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-5">
          <KpiTile
            label="Valor total en bodega"
            value={formatCurrencyUsd(valuation.totalWarehouseValue)}
            sublabel={`${zones.length} zonas · ${formatQty(grandTotalUnits)} unidades en existencia`}
            accent="red"
            icon={<DollarSign className="w-4 h-4" />}
          />
          <KpiTile
            label="Área de mayor valor"
            value={topZone ? formatCurrencyUsd(topZone.totalValue ?? 0) : '—'}
            sublabel={
              topZone ? `${formatZoneShort(topZone.code, topZone.name)} (${topZone.code})` : 'Sin datos'
            }
            accent="ink"
            icon={<Layers className="w-4 h-4" />}
          />
          <KpiTile
            label="Productos con precio"
            value={`${valuation.valuedProductsCount} / ${valuation.valuedProductsCount + valuation.unpricedProductsCount}`}
            sublabel={
              valuation.unpricedProductsCount > 0
                ? `${valuation.unpricedProductsCount} producto(s) sin precio asignado`
                : 'Todos los productos activos tienen precio unitario'
            }
            accent={valuation.unpricedProductsCount > 0 ? 'amber' : 'green'}
            icon={<Tag className="w-4 h-4" />}
          />
        </div>
      )}

      {/* Barra unificada de pestañas y filtros */}
      <div className="sm-card !rounded-xl p-3 mb-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Secciones de áreas y estantes"
          className="inline-flex flex-wrap items-center p-1 rounded-lg bg-[#F3F4F6] border border-[#E5E7EB] self-start"
        >
          {(
            [
              {
                id: 'zonas',
                label: canViewPricing ? 'Áreas y precios' : 'Zonas',
                count: zones.length,
              },
              { id: 'ubicaciones', label: 'Ubicaciones', count: locations.length },
              { id: 'destinos', label: 'Destinos', count: destinations.length },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className={clsx(
                'px-3.5 py-1.5 rounded-md text-xs font-semibold transition-all cursor-pointer',
                tab === t.id
                  ? 'bg-white text-[#111827] shadow-xs'
                  : 'text-[#6B7280] hover:text-[#111827]'
              )}
            >
              {t.label}
              <span className="ml-1.5 px-1.5 py-0.25 rounded-full bg-[#F3F4F6] text-[#374151] text-[10.5px] tabular-nums">
                {t.count}
              </span>
            </button>
          ))}
        </div>

        {tab === 'ubicaciones' && (
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 flex-1 lg:justify-end">
            <select
              aria-label="Filtrar ubicaciones por área"
              value={zoneFilter}
              onChange={(e) => setZoneFilter(e.target.value)}
              className="px-3 py-2 sm-input text-xs font-medium"
            >
              <option value="ALL">Todas las áreas</option>
              {zones.map((z) => (
                <option key={z.id} value={z.id}>
                  {z.code} — {formatZoneShort(z.code, z.name)}
                </option>
              ))}
            </select>
            <div className="relative sm:w-64">
              <Search
                className="w-3.5 h-3.5 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                aria-label="Filtrar ubicación o referencia"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filtrar ubicación o referencia..."
                className="w-full pl-8 pr-8 py-2 sm-input text-xs"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  aria-label="Limpiar búsqueda"
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-[#6B7280] hover:text-[#111827] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
            {hasLocFilters && (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setZoneFilter('ALL');
                }}
                className="px-3 py-2 rounded-lg text-xs font-medium text-[#DC141A] hover:bg-[#FEF2F2] transition-colors cursor-pointer whitespace-nowrap"
              >
                Limpiar
              </button>
            )}
          </div>
        )}
      </div>

      {priceError && (
        <div
          role="alert"
          className="mb-4 p-3 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#B91C1C]"
        >
          {priceError}
        </div>
      )}

      {/* TAB 1: ZONAS Y CONSOLIDADO EN DINERO */}
      {tab === 'zonas' && (
        <div className="sm-card !rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#F9FAFB] text-[#6B7280] border-b border-[#E5E7EB] text-[11px] font-semibold uppercase tracking-[0.04em]">
                  <th className="px-4 py-3 w-8"></th>
                  <th className="px-4 py-3">Zona</th>
                  <th className="px-4 py-3">Condición</th>
                  <th className="px-4 py-3 text-right">Productos</th>
                  <th className="px-4 py-3 text-right">Existencia</th>
                  {canViewPricing && (
                    <>
                      <th className="px-4 py-3 text-right">Valor (US$)</th>
                      <th className="px-4 py-3 text-right">Participación</th>
                    </>
                  )}
                  {canManage && <th className="px-4 py-3 text-right">Acciones</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFECE5] text-sm">
                {overviewQuery.isLoading ? (
                  Array.from({ length: 5 }).map((_, idx) => (
                    <tr key={idx}>
                      {Array.from({ length: 5 + (canViewPricing ? 2 : 0) + (canManage ? 1 : 0) }).map(
                        (__, c) => (
                          <td key={c} className="px-4 py-3.5">
                            <div className="h-4 w-20 rounded bg-[#EAE6DD] animate-pulse" />
                          </td>
                        )
                      )}
                    </tr>
                  ))
                ) : (
                  zones.map((z) => {
                    const isOpen = Boolean(expandedZones[z.id]);
                    const shareNum =
                      valuation && valuation.totalWarehouseValue > 0 && z.totalValue !== null
                        ? (z.totalValue / valuation.totalWarehouseValue) * 100
                        : 0;
                    const share = shareNum.toFixed(1);
                    const colSpan = 5 + (canViewPricing ? 2 : 0) + (canManage ? 1 : 0);

                    return (
                      <React.Fragment key={z.id}>
                        <tr
                          onClick={() => toggleZone(z.id)}
                          className="group hover:bg-[#F9FAFB] transition-colors cursor-pointer"
                        >
                          <td className="px-4 py-3.5 text-[#6B7280]">
                            {isOpen ? (
                              <ChevronDown className="w-4 h-4 text-[#DC141A]" aria-hidden="true" />
                            ) : (
                              <ChevronRight className="w-4 h-4" aria-hidden="true" />
                            )}
                          </td>
                          <td className="px-4 py-3.5">
                            <div className="font-semibold text-[13.5px] text-[#111827] group-hover:text-[#DC141A] transition-colors">
                              {z.name}
                            </div>
                            <div className="mt-1 flex items-center gap-1.5 text-[11.5px] text-[#6B7280] tabular-nums">
                              <span className="px-1.5 py-0.25 rounded bg-[#F3F4F6] border border-[#E5E7EB] text-[10.5px] font-medium text-[#4B5563]">
                                {z.code}
                              </span>
                              <span>
                                {z.locationCount}{' '}
                                {z.locationCount === 1 ? 'ubicación' : 'ubicaciones'}
                              </span>
                            </div>
                          </td>
                          <td className="px-4 py-3.5 text-xs text-[#4B5563]">
                            {z.temperatureControl}
                          </td>
                          <td className="px-4 py-3.5 text-right text-[13px] text-[#4B5563] tabular-nums">
                            {z.productCount}
                          </td>
                          <td className="px-4 py-3.5 text-right text-[13px] font-semibold tabular-nums text-[#111827] whitespace-nowrap">
                            {formatQty(z.totalUnits)} uds
                          </td>
                          {canViewPricing && (
                            <>
                              <td className="px-4 py-3.5 text-right text-[13.5px] font-bold text-[#111827] tabular-nums whitespace-nowrap">
                                {formatCurrencyUsd(z.totalValue ?? 0)}
                              </td>
                              <td className="px-4 py-3.5 text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-2">
                                  <div className="w-14 h-1.5 rounded-full bg-[#EFECE5] overflow-hidden hidden sm:block">
                                    <div
                                      className="h-full rounded-full bg-[#DC141A]/80"
                                      style={{ width: `${Math.min(100, Math.max(2, shareNum))}%` }}
                                    />
                                  </div>
                                  <span className="text-xs font-medium text-[#6B7280] tabular-nums w-11 text-right">
                                    {share}%
                                  </span>
                                </div>
                              </td>
                            </>
                          )}
                          {canManage && (
                            <td
                              className="px-4 py-3.5 text-right whitespace-nowrap"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <div className="inline-flex items-center gap-1.5">
                                {canViewPricing && (
                                  <button
                                    type="button"
                                    onClick={() => toggleZone(z.id)}
                                    className="h-8 px-2.5 rounded-lg border border-[#E5E7EB] bg-white hover:border-[#111827] hover:bg-[#111827] hover:text-white text-xs font-medium text-[#111827] cursor-pointer transition-colors"
                                  >
                                    {isOpen ? 'Ocultar' : 'Precios'}
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => {
                                    setError(null);
                                    setZoneModal({
                                      mode: 'edit',
                                      id: z.id,
                                      code: z.code,
                                      name: z.name,
                                      temperatureControl: z.temperatureControl,
                                      description: z.description,
                                    });
                                  }}
                                  title="Editar área"
                                  aria-label={`Editar área ${z.name}`}
                                  className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-[#E5E7EB] text-[#4B5563] hover:border-[#111827] hover:text-[#111827] bg-white cursor-pointer transition-colors"
                                >
                                  <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                                </button>
                              </div>
                            </td>
                          )}
                        </tr>

                        {isOpen && (
                          <tr className="bg-[#F9FAFB]">
                            <td colSpan={colSpan} className="px-4 sm:px-6 py-4 border-t border-[#E5E7EB]">
                              <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                                <div className="text-xs font-semibold text-[#111827]">
                                  Productos en {formatZoneShort(z.code, z.name)} ({z.products.length})
                                </div>
                                {canManagePricing && (
                                  <div className="text-[11.5px] text-[#6B7280]">
                                    Edita el precio unitario (US$) y presiona Guardar para actualizar el valor total.
                                  </div>
                                )}
                              </div>

                              {z.products.length === 0 ? (
                                <div className="text-xs text-[#6B7280] py-3">
                                  No hay productos registrados en esta zona.
                                </div>
                              ) : (
                                <div className="bg-white rounded-xl border border-[#E5E7EB] overflow-hidden">
                                  <table className="w-full text-left border-collapse text-xs">
                                    <thead>
                                      <tr className="bg-[#F9FAFB] text-[#6B7280] border-b border-[#E5E7EB] text-[11px] font-semibold uppercase tracking-[0.04em]">
                                        <th className="px-4 py-2.5">Producto</th>
                                        <th className="px-4 py-2.5">Ubicación</th>
                                        <th className="px-4 py-2.5 text-right">Existencia</th>
                                        {canViewPricing && (
                                          <>
                                            <th className="px-4 py-2.5 text-right">
                                              Precio unitario (US$)
                                            </th>
                                            <th className="px-4 py-2.5 text-right">
                                              Subtotal (US$)
                                            </th>
                                          </>
                                        )}
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-[#EFECE5]">
                                      {z.products.map((prod) => {
                                        const basePrice = prod.unitPrice ?? 0;
                                        const draftStr =
                                          priceDrafts[prod.id] !== undefined
                                            ? priceDrafts[prod.id]
                                            : basePrice.toFixed(2);
                                        const previewPrice = Number(draftStr);
                                        const isDirty =
                                          priceDrafts[prod.id] !== undefined &&
                                          !Number.isNaN(previewPrice) &&
                                          Math.abs(previewPrice - basePrice) > 0.001;
                                        const liveTotal =
                                          !Number.isNaN(previewPrice) && isDirty
                                            ? prod.totalStock * previewPrice
                                            : prod.totalValue ?? 0;

                                        return (
                                          <tr key={prod.id} className="hover:bg-[#F9FAFB]">
                                            <td className="px-4 py-2.5">
                                              <div className="font-semibold text-[#111827]">
                                                {prod.name}
                                              </div>
                                              <div className="text-[11px] text-[#6B7280] tabular-nums">
                                                {prod.sku}
                                              </div>
                                            </td>
                                            <td className="px-4 py-2.5 text-[11.5px] text-[#4B5563] whitespace-nowrap tabular-nums">
                                              {formatLocationCompact(prod.locationCode)}
                                            </td>
                                            <td className="px-4 py-2.5 text-right font-semibold text-[#111827] tabular-nums whitespace-nowrap">
                                              {formatQtyWithUnit(prod.totalStock, prod.unit)}
                                            </td>
                                            {canViewPricing && (
                                              <>
                                                <td className="px-4 py-2.5 text-right whitespace-nowrap">
                                                  {canManagePricing ? (
                                                    <div className="inline-flex items-center justify-end gap-1.5">
                                                      <div className="relative">
                                                        <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[11px] text-[#6B7280]">
                                                          $
                                                        </span>
                                                        <input
                                                          type="number"
                                                          step="0.01"
                                                          min="0"
                                                          aria-label={`Precio unitario de ${prod.name}`}
                                                          value={draftStr}
                                                          onChange={(e) =>
                                                            setPriceDrafts((prev) => ({
                                                              ...prev,
                                                              [prod.id]: e.target.value,
                                                            }))
                                                          }
                                                          onKeyDown={(e) => {
                                                            if (e.key === 'Enter') {
                                                              e.preventDefault();
                                                              void handleSaveUnitPrice(
                                                                prod.id,
                                                                basePrice
                                                              );
                                                            }
                                                          }}
                                                          className="w-26 pl-6 pr-2 py-1.5 sm-input bg-white text-xs text-right tabular-nums"
                                                        />
                                                      </div>
                                                      <button
                                                        type="button"
                                                        disabled={
                                                          savingPriceId === prod.id || !isDirty
                                                        }
                                                        onClick={() =>
                                                          void handleSaveUnitPrice(prod.id, basePrice)
                                                        }
                                                        className={clsx(
                                                          'px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer',
                                                          savedPriceId === prod.id
                                                            ? 'bg-[#ECFDF5] text-[#047857] border border-[#A7F3D0]'
                                                            : isDirty
                                                              ? 'bg-[#DC141A] text-white hover:bg-[#B80F14]'
                                                              : 'bg-[#F3F4F6] text-[#9CA3AF] cursor-not-allowed'
                                                        )}
                                                      >
                                                        {savedPriceId === prod.id ? (
                                                          <span className="inline-flex items-center gap-1">
                                                            <Check className="w-3 h-3" aria-hidden="true" /> Listo
                                                          </span>
                                                        ) : savingPriceId === prod.id ? (
                                                          '...'
                                                        ) : (
                                                          'Guardar'
                                                        )}
                                                      </button>
                                                    </div>
                                                  ) : (
                                                    <span className="font-semibold text-[#111827] tabular-nums">
                                                      {formatCurrencyUsd(basePrice)}
                                                    </span>
                                                  )}
                                                </td>
                                                <td className="px-4 py-2.5 text-right font-bold text-[#111827] tabular-nums whitespace-nowrap">
                                                  {formatCurrencyUsd(liveTotal)}
                                                </td>
                                              </>
                                            )}
                                          </tr>
                                        );
                                      })}
                                    </tbody>
                                    {canViewPricing && (
                                      <tfoot>
                                        <tr className="bg-[#F9FAFB] border-t border-[#E5E7EB] font-semibold text-[#111827]">
                                          <td colSpan={4} className="px-4 py-2.5 text-right text-xs">
                                            Subtotal área {z.code}
                                          </td>
                                          <td className="px-4 py-2.5 text-right font-bold text-sm tabular-nums whitespace-nowrap">
                                            {formatCurrencyUsd(z.totalValue ?? 0)}
                                          </td>
                                        </tr>
                                      </tfoot>
                                    )}
                                  </table>
                                </div>
                              )}
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })
                )}
              </tbody>
              {canViewPricing && valuation && (
                <tfoot>
                  <tr className="bg-[#F9FAFB] border-t-2 border-[#E5E7EB] font-bold text-[#111827]">
                    <td colSpan={4} className="px-4 py-3.5 text-right text-xs uppercase tracking-[0.03em] text-[#4B5563]">
                      Valor total en bodega
                    </td>
                    <td className="px-4 py-3.5 text-right text-sm tabular-nums whitespace-nowrap">
                      {formatQty(grandTotalUnits)} uds
                    </td>
                    <td className="px-4 py-3.5 text-right text-base font-bold text-[#DC141A] tabular-nums whitespace-nowrap">
                      {formatCurrencyUsd(valuation.totalWarehouseValue)}
                    </td>
                    <td className="px-4 py-3.5 text-right text-xs text-[#6B7280] tabular-nums">
                      100%
                    </td>
                    {canManage && <td></td>}
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: UBICACIONES */}
      {tab === 'ubicaciones' && (
        <div className="sm-card !rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#F9FAFB] text-[#6B7280] border-b border-[#E5E7EB] text-[11px] font-semibold uppercase tracking-[0.04em]">
                  <th className="px-4 py-3">Ubicación</th>
                  <th className="px-4 py-3">Zona</th>
                  <th className="px-4 py-3">Pasillo / Estante / Nivel</th>
                  <th className="px-4 py-3">Referencia</th>
                  <th className="px-4 py-3 text-right">Existencia</th>
                  {canViewPricing && <th className="px-4 py-3 text-right">Valor (US$)</th>}
                  {canManage && <th className="px-4 py-3 text-right">Acción</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFECE5] text-sm">
                {filteredLocations.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5 + (canViewPricing ? 1 : 0) + (canManage ? 1 : 0)}
                      className="px-4 py-12 text-center text-sm text-[#6B7280]"
                    >
                      No hay ubicaciones que coincidan con el filtro.
                    </td>
                  </tr>
                ) : (
                  filteredLocations.map((loc: WarehouseOverviewDTO['locations'][number]) => (
                    <tr key={loc.id} className="hover:bg-[#F9FAFB] transition-colors">
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#111827] tabular-nums">
                          <MapPin className="w-3.5 h-3.5 text-[#DC141A]" aria-hidden="true" />
                          {loc.code}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-[13px] font-medium text-[#111827] whitespace-nowrap">
                        {formatZoneShort(loc.zoneCode, loc.zoneName)}
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap tabular-nums">
                        <div className="inline-flex items-center gap-1 text-[11px] font-medium text-[#4B5563]">
                          <span className="px-1.5 py-0.5 rounded bg-[#F3F4F6] border border-[#E5E7EB]">
                            {loc.aisle}
                          </span>
                          <span className="px-1.5 py-0.5 rounded bg-[#F3F4F6] border border-[#E5E7EB]">
                            {loc.rack}
                          </span>
                          <span className="px-1.5 py-0.5 rounded bg-[#F3F4F6] border border-[#E5E7EB]">
                            {loc.level}
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-xs text-[#4B5563]">{loc.capacityNote || '—'}</td>
                      <td className="px-4 py-3.5 text-right tabular-nums whitespace-nowrap text-xs">
                        <span className="font-semibold text-[13px] text-[#111827]">
                          {formatQty(loc.totalUnits)}
                        </span>{' '}
                        <span className="text-[#6B7280]">
                          ({loc.activeBatchesCount}{' '}
                          {loc.activeBatchesCount === 1 ? 'lote' : 'lotes'})
                        </span>
                      </td>
                      {canViewPricing && (
                        <td className="px-4 py-3.5 text-right text-[13px] font-semibold text-[#111827] tabular-nums whitespace-nowrap">
                          {formatCurrencyUsd(loc.totalValue ?? 0)}
                        </td>
                      )}
                      {canManage && (
                        <td className="px-4 py-3.5 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              setError(null);
                              setLocModal({
                                mode: 'edit',
                                id: loc.id,
                                zoneId: loc.zoneId,
                                aisle: loc.aisle,
                                rack: loc.rack,
                                level: loc.level,
                                capacityNote: loc.capacityNote,
                              });
                            }}
                            title="Editar estante"
                            aria-label={`Editar estante ${loc.code}`}
                            className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-[#E5E7EB] text-[#4B5563] hover:border-[#111827] hover:text-[#111827] bg-white cursor-pointer transition-colors"
                          >
                            <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: DESTINOS DE LA FINCA */}
      {tab === 'destinos' && (
        <div className="sm-card !rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#F9FAFB] text-[#6B7280] border-b border-[#E5E7EB] text-[11px] font-semibold uppercase tracking-[0.04em]">
                  <th className="px-4 py-3">Código</th>
                  <th className="px-4 py-3">Área / Destino</th>
                  <th className="px-4 py-3">Responsable</th>
                  {canManage && <th className="px-4 py-3 text-right">Acción</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFECE5] text-sm">
                {destinations.map((d) => (
                  <tr key={d.id} className="hover:bg-[#F9FAFB] transition-colors">
                    <td className="px-4 py-3.5 whitespace-nowrap">
                      <span className="px-2 py-0.5 rounded bg-[#F3F4F6] border border-[#E5E7EB] text-xs font-semibold text-[#374151] tabular-nums">
                        {d.code}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 font-semibold text-[13.5px] text-[#111827]">
                      {d.name}
                    </td>
                    <td className="px-4 py-3.5">
                      {d.supervisor ? (
                        <div className="inline-flex items-center gap-2 text-[13px] text-[#374151]">
                          <span
                            aria-hidden="true"
                            className="w-6 h-6 rounded-full bg-[#F3F4F6] border border-[#E5E7EB] text-[10px] font-semibold text-[#374151] inline-flex items-center justify-center shrink-0"
                          >
                            {obtenerIniciales(d.supervisor)}
                          </span>
                          <span>{d.supervisor}</span>
                        </div>
                      ) : (
                        <span className="text-xs text-[#9CA3AF]">—</span>
                      )}
                    </td>
                    {canManage && (
                      <td className="px-4 py-3.5 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            setError(null);
                            setDestModal({
                              mode: 'edit',
                              id: d.id,
                              code: d.code,
                              name: d.name,
                              supervisor: d.supervisor,
                            });
                          }}
                          title="Editar destino"
                          aria-label={`Editar destino ${d.name}`}
                          className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-[#E5E7EB] text-[#4B5563] hover:border-[#111827] hover:text-[#111827] bg-white cursor-pointer transition-colors"
                        >
                          <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal Zona */}
      <Modal
        open={Boolean(zoneModal)}
        onClose={() => setZoneModal(null)}
        title={zoneModal?.mode === 'edit' ? `Editar Área ${zoneModal.code}` : 'Nueva Área'}
        maxWidth="max-w-md"
      >
        {zoneModal && (
          <form onSubmit={handleSaveZone} className="space-y-3">
            {zoneModal.mode === 'create' && (
              <div>
                <label className="block text-xs font-semibold mb-1">Código *</label>
                <input
                  required
                  placeholder="Ej. Z-TALLER"
                  value={zoneModal.code}
                  onChange={(e) =>
                    setZoneModal({ ...zoneModal, code: e.target.value.toUpperCase() })
                  }
                  className="w-full px-3 py-2 sm-input text-sm"
                />
              </div>
            )}
            <div>
              <label className="block text-xs font-semibold mb-1">Nombre *</label>
              <input
                required
                value={zoneModal.name}
                onChange={(e) => setZoneModal({ ...zoneModal, name: e.target.value })}
                className="w-full px-3 py-2 sm-input text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Condición del lugar</label>
              <input
                value={zoneModal.temperatureControl}
                onChange={(e) =>
                  setZoneModal({ ...zoneModal, temperatureControl: e.target.value })
                }
                placeholder="Ambiente, Seca, Refrigerada..."
                className="w-full px-3 py-2 sm-input text-sm"
              />
            </div>
            {error && <div className="text-xs text-[#B91C1C]">{error}</div>}
            <div className="flex justify-end gap-2 pt-2">
              <OctagonButton type="button" variant="ghost" onClick={() => setZoneModal(null)}>
                Cancelar
              </OctagonButton>
              <OctagonButton type="submit">Guardar</OctagonButton>
            </div>
          </form>
        )}
      </Modal>

      {/* Modal Ubicación */}
      <Modal
        open={Boolean(locModal)}
        onClose={() => setLocModal(null)}
        title={locModal?.mode === 'edit' ? 'Editar Estante' : 'Nuevo Estante'}
        maxWidth="max-w-md"
      >
        {locModal && (
          <form onSubmit={handleSaveLocation} className="space-y-3">
            {locModal.mode === 'create' && (
              <div>
                <label className="block text-xs font-semibold mb-1">Zona *</label>
                <select
                  value={locModal.zoneId || zones[0]?.id || ''}
                  onChange={(e) => setLocModal({ ...locModal, zoneId: e.target.value })}
                  className="w-full px-3 py-2 sm-input text-xs"
                >
                  {zones.map((z) => (
                    <option key={z.id} value={z.id}>
                      {z.code} — {z.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-xs font-semibold mb-1">Pasillo</label>
                <input
                  required
                  value={locModal.aisle}
                  onChange={(e) =>
                    setLocModal({ ...locModal, aisle: e.target.value.toUpperCase() })
                  }
                  className="w-full px-2.5 py-2 sm-input text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Estante</label>
                <input
                  required
                  value={locModal.rack}
                  onChange={(e) =>
                    setLocModal({ ...locModal, rack: e.target.value.toUpperCase() })
                  }
                  className="w-full px-2.5 py-2 sm-input text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Nivel</label>
                <input
                  required
                  value={locModal.level}
                  onChange={(e) =>
                    setLocModal({ ...locModal, level: e.target.value.toUpperCase() })
                  }
                  className="w-full px-2.5 py-2 sm-input text-xs"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Referencia</label>
              <input
                value={locModal.capacityNote}
                onChange={(e) => setLocModal({ ...locModal, capacityNote: e.target.value })}
                placeholder="Ej. Cámara fría, tarima de sacos..."
                className="w-full px-3 py-2 sm-input text-sm"
              />
            </div>
            {error && <div className="text-xs text-[#B91C1C]">{error}</div>}
            <div className="flex justify-end gap-2 pt-2">
              <OctagonButton type="button" variant="ghost" onClick={() => setLocModal(null)}>
                Cancelar
              </OctagonButton>
              <OctagonButton type="submit">Guardar</OctagonButton>
            </div>
          </form>
        )}
      </Modal>

      {/* Modal Destino */}
      <Modal
        open={Boolean(destModal)}
        onClose={() => setDestModal(null)}
        title={destModal?.mode === 'edit' ? `Editar Destino ${destModal.code}` : 'Nuevo Destino'}
        maxWidth="max-w-md"
      >
        {destModal && (
          <form onSubmit={handleSaveDest} className="space-y-3">
            {destModal.mode === 'create' && (
              <div>
                <label className="block text-xs font-semibold mb-1">Código *</label>
                <input
                  required
                  placeholder="Ej. FP-POT-01"
                  value={destModal.code}
                  onChange={(e) =>
                    setDestModal({ ...destModal, code: e.target.value.toUpperCase() })
                  }
                  className="w-full px-3 py-2 sm-input text-sm"
                />
              </div>
            )}
            <div>
              <label className="block text-xs font-semibold mb-1">Área / Destino *</label>
              <input
                required
                value={destModal.name}
                onChange={(e) => setDestModal({ ...destModal, name: e.target.value })}
                className="w-full px-3 py-2 sm-input text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Responsable</label>
              <input
                value={destModal.supervisor}
                onChange={(e) => setDestModal({ ...destModal, supervisor: e.target.value })}
                placeholder="Nombre del encargado"
                className="w-full px-3 py-2 sm-input text-sm"
              />
            </div>
            {error && <div className="text-xs text-[#B91C1C]">{error}</div>}
            <div className="flex justify-end gap-2 pt-2">
              <OctagonButton type="button" variant="ghost" onClick={() => setDestModal(null)}>
                Cancelar
              </OctagonButton>
              <OctagonButton type="submit">Guardar</OctagonButton>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
