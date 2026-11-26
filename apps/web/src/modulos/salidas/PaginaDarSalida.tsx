import React, { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Search,
  Plus,
  Minus,
  Trash2,
  Printer,
  Receipt,
  CheckCircle2,
  MapPin,
  AlertTriangle,
  Clock,
  FileSpreadsheet,
  Package,
  UserCheck,
  X,
} from 'lucide-react';
import { REMISSION_AREA_FORMATS } from '@sanmartin/shared';
import clsx from 'clsx';
import { api, ApiError, type ProductDTO, type RemissionDTO } from '../../servicios';
import { useAuth } from '../../contextos/SesionContexto';
import {
  formatDateShort,
  formatLocationCompact,
  formatQty,
  formatQtyWithUnit,
  formatUnitHuman,
  formatZoneShort,
} from '../../utilidades/formato';
import { invalidateOperationalCaches, QUERY_KEYS } from '../../configuracion/claves-consulta';
import { agruparTalonariosPorArea } from '../../utilidades/talonarios';
import { OctagonButton, PageHeader, StatusBadge } from '../../componentes/interfaz/Primitivos';
import { SignaturePad } from '../../componentes/interfaz/PanelFirma';

interface CartLine {
  key: string;
  product: ProductDTO;
  batchId: string;
  quantity: number;
  itemNote: string;
}

function defaultStepFor(product: ProductDTO): number {
  const factor = Number(product.presentationFactor ?? 1);
  return factor > 1 ? factor : 1;
}

export function DispatchPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const [search, setSearch] = useState('');
  const [zoneFilter, setZoneFilter] = useState('ALL');
  const [destinationId, setDestinationId] = useState('');
  const [recipientName, setRecipientName] = useState('');
  const [recipientIdDoc, setRecipientIdDoc] = useState('');
  const [recipientSignature, setRecipientSignature] = useState('');
  const [notes, setNotes] = useState('');
  const [cart, setCart] = useState<CartLine[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastRemission, setLastRemission] = useState<RemissionDTO | null>(null);
  const [areaFormatId, setAreaFormatId] = useState<string>(
    REMISSION_AREA_FORMATS?.[0]?.id ?? 'VET_SANIDAD'
  );

  const areaGroups = useMemo(() => agruparTalonariosPorArea(), []);

  const productsQuery = useQuery({
    queryKey: QUERY_KEYS.dispatchProducts,
    queryFn: () => api.inventory.products(),
  });

  const warehouseQuery = useQuery({
    queryKey: QUERY_KEYS.warehouseOverview,
    queryFn: api.warehouse.overview,
  });

  const products = productsQuery.data?.items ?? [];
  const zones = warehouseQuery.data?.zones ?? [];
  const destinations = warehouseQuery.data?.destinations ?? [];

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (!p.isActive) return false;
      if (zoneFilter !== 'ALL' && p.zoneId !== zoneFilter) return false;
      if (!q) return true;
      return (
        p.sku.toLowerCase().includes(q) ||
        (p.barcode ?? '').toLowerCase().includes(q) ||
        p.name.toLowerCase().includes(q) ||
        p.locationCode.toLowerCase().includes(q) ||
        p.zoneName.toLowerCase().includes(q)
      );
    });
  }, [products, search, zoneFilter]);

  const cartQtyByProduct = useMemo(() => {
    const map = new Map<string, number>();
    for (const line of cart) {
      map.set(line.product.id, (map.get(line.product.id) ?? 0) + line.quantity);
    }
    return map;
  }, [cart]);

  const addToCart = (product: ProductDTO) => {
    if (product.usableStock <= 0) {
      setError(`"${product.name}" no tiene existencia vigente disponible.`);
      return;
    }
    setError(null);
    const step = defaultStepFor(product);
    setCart((prev) => {
      const existing = prev.find((l) => l.product.id === product.id && l.batchId === '');
      if (existing) {
        if (existing.quantity >= product.usableStock) return prev;
        return prev.map((l) =>
          l.key === existing.key
            ? { ...l, quantity: Math.min(product.usableStock, l.quantity + step) }
            : l
        );
      }
      return [
        ...prev,
        {
          key: `${product.id}-${Date.now()}`,
          product,
          batchId: '',
          quantity: Math.min(product.usableStock, step),
          itemNote: '',
        },
      ];
    });
  };

  const decrementProduct = (productId: string) => {
    setCart((prev) => {
      const idx = prev.findIndex((l) => l.product.id === productId);
      if (idx === -1) return prev;
      const line = prev[idx];
      const step = defaultStepFor(line.product);
      if (line.quantity <= step) {
        return prev.filter((_, i) => i !== idx);
      }
      return prev.map((l, i) => (i === idx ? { ...l, quantity: l.quantity - step } : l));
    });
  };

  const updateLineQty = (key: string, nextQty: number, maxQty: number) => {
    if (Number.isNaN(nextQty)) return;
    const clamped = Math.max(0.01, Math.min(maxQty, nextQty));
    setCart((prev) => prev.map((l) => (l.key === key ? { ...l, quantity: clamped } : l)));
  };

  const handleScannerKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const q = search.trim().toLowerCase();
    if (!q) return;
    const exact = products.find(
      (p) =>
        p.sku.toLowerCase() === q || (p.barcode && p.barcode.toLowerCase() === q)
    );
    if (exact) {
      addToCart(exact);
      setSearch('');
    }
  };

  const handleEmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!destinationId) {
      setError('Seleccione hacia qué área de la finca va esta salida.');
      return;
    }
    if (recipientName.trim().length < 3) {
      setError('Escriba el nombre de la persona que retira el material.');
      return;
    }
    if (cart.length === 0) {
      setError('Agregue al menos un producto a la remisión.');
      return;
    }

    setSubmitting(true);
    try {
      const created = await api.remissions.create({
        destinationId,
        recipientName: recipientName.trim(),
        recipientIdDoc: recipientIdDoc.trim(),
        recipientSignature: recipientSignature || undefined,
        notes: notes.trim(),
        items: cart.map((line) => ({
          productId: line.product.id,
          ...(line.batchId ? { batchId: line.batchId } : {}),
          quantity: line.quantity,
          itemNote: line.itemNote.trim(),
        })),
      });

      setLastRemission(created);
      setCart([]);
      setRecipientName('');
      setRecipientIdDoc('');
      setRecipientSignature('');
      setNotes('');
      await invalidateOperationalCaches(queryClient);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo guardar la remisión.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div>
      <PageHeader
        eyebrow="Operación de Bodega"
        title="Dar salida"
        description="Selecciona insumos del catálogo o escanea el código de barras para emitir una remisión firmada."
        actions={
          user?.fullName ? (
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-white border border-[#E5E7EB] text-xs text-[#4B5563]">
              <UserCheck className="w-3.5 h-3.5 text-[#DC141A]" aria-hidden="true" />
              <span>
                Despacha: <strong className="font-semibold text-[#111827]">{user.fullName}</strong>
              </span>
            </div>
          ) : undefined
        }
      />

      {lastRemission && (
        <div className="mb-6 p-4 rounded-xl bg-white border border-[#E5E7EB] border-l-4 border-l-[#059669] flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-2xs">
          <div className="flex items-start gap-3 min-w-0">
            <CheckCircle2 className="w-5 h-5 text-[#059669] shrink-0 mt-0.5" aria-hidden="true" />
            <div className="min-w-0 tabular-nums">
              <div className="text-sm font-semibold text-[#111827]">
                Salida registrada ·{' '}
                <span className="font-bold text-[#047857]">{lastRemission.folio}</span>
              </div>
              <div className="text-xs text-[#6B7280] mt-0.5 truncate">
                Entregado a <strong className="text-[#111827]">{lastRemission.recipientName}</strong>{' '}
                · {lastRemission.destinationLabel}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="inline-flex items-center rounded-lg border border-[#E5E7EB] bg-[#F9FAFB] overflow-hidden">
              <select
                value={areaFormatId}
                onChange={(e) => setAreaFormatId(e.target.value)}
                aria-label="Formato de talonario por área"
                className="bg-transparent px-2.5 py-1.5 text-xs font-medium text-[#111827] focus:outline-none max-w-[210px]"
              >
                {areaGroups.map(([areaName, list]) => (
                  <optgroup key={areaName} label={areaName}>
                    {list.map((fmt) => (
                      <option key={fmt.id} value={fmt.id}>
                        {fmt.title}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
              <a
                href={api.remissions.pdfUrl(lastRemission.id, areaFormatId)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#111827] text-white text-xs font-semibold hover:bg-[#1F2937] border-l border-[#E5E7EB] transition-colors"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" /> Talonario
              </a>
            </div>
            <div className="inline-flex items-center rounded-lg border border-[#E5E7EB] bg-white overflow-hidden divide-x divide-[#E5E7EB]">
              <a
                href={api.remissions.pdfUrl(lastRemission.id, 'carta')}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[#111827] text-xs font-semibold hover:bg-[#F3F4F6] transition-colors"
              >
                <Printer className="w-3.5 h-3.5 text-[#6B7280]" aria-hidden="true" /> Carta
              </a>
              <a
                href={api.remissions.pdfUrl(lastRemission.id, 'ticket80')}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[#111827] text-xs font-semibold hover:bg-[#FEF2F2] hover:text-[#DC141A] transition-colors"
              >
                <Receipt className="w-3.5 h-3.5 text-[#6B7280]" aria-hidden="true" /> Ticket 80mm
              </a>
            </div>
            <button
              type="button"
              onClick={() => setLastRemission(null)}
              aria-label="Cerrar aviso de salida registrada"
              className="p-1.5 rounded-lg text-[#6B7280] hover:text-[#111827] hover:bg-[#F3F4F6] cursor-pointer transition-colors"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Catálogo de Productos */}
        <div className="xl:col-span-7 sm-card !rounded-xl overflow-hidden">
          <div className="p-4 border-b border-[#E5E7EB] bg-[#F9FAFB] space-y-3">
            <div className="relative">
              <Search
                className="w-4 h-4 text-[#6B7280] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                aria-label="Buscar por nombre, código o escanear código de barras"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={handleScannerKeyDown}
                placeholder="Buscar por nombre, código o pasar lector de barras..."
                className="w-full pl-10 pr-24 py-2.5 sm-input text-sm"
              />
              <div className="absolute right-2.5 top-1/2 -translate-y-1/2 flex items-center gap-1.5">
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch('')}
                    aria-label="Limpiar búsqueda"
                    className="p-1 rounded text-[#6B7280] hover:text-[#111827] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                )}
                <kbd className="hidden sm:inline text-[10px] px-1.5 py-0.5 rounded bg-[#F3F4F6] border border-[#E5E7EB] text-[#6B7280]">
                  Enter
                </kbd>
              </div>
            </div>

            {/* Pestañas rápidas por área de bodega */}
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                aria-pressed={zoneFilter === 'ALL'}
                onClick={() => setZoneFilter('ALL')}
                className={clsx(
                  'px-3 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer tabular-nums',
                  zoneFilter === 'ALL'
                    ? 'bg-[#111827] text-white shadow-2xs'
                    : 'bg-white border border-[#E5E7EB] text-[#4B5563] hover:border-[#111827] hover:text-[#111827]'
                )}
              >
                Todos ({products.filter((p) => p.isActive).length})
              </button>
              {zones.map((z) => (
                <button
                  key={z.id}
                  type="button"
                  aria-pressed={zoneFilter === z.id}
                  onClick={() => setZoneFilter(z.id)}
                  className={clsx(
                    'px-3 py-1.5 rounded-full text-xs font-medium transition-colors cursor-pointer',
                    zoneFilter === z.id
                      ? 'bg-[#111827] text-white shadow-2xs'
                      : 'bg-white border border-[#E5E7EB] text-[#4B5563] hover:border-[#111827] hover:text-[#111827]'
                  )}
                >
                  {formatZoneShort(z.code, z.name)}
                </button>
              ))}
            </div>
          </div>

          <div className="divide-y divide-[#EFECE5] max-h-[68vh] overflow-y-auto">
            {productsQuery.isLoading ? (
              Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="px-4 py-4 flex items-center justify-between gap-4 animate-pulse">
                  <div className="space-y-2 flex-1">
                    <div className="h-4 w-56 rounded bg-[#EAE6DD]" />
                    <div className="h-3 w-40 rounded bg-[#F2EFE9]" />
                  </div>
                  <div className="h-8 w-24 rounded-lg bg-[#EAE6DD]" />
                </div>
              ))
            ) : filteredProducts.length === 0 ? (
              <div className="p-12 text-center text-sm text-[#6B7280]">
                No encontramos productos con esa búsqueda.
              </div>
            ) : (
              filteredProducts.map((p) => {
                const noStock = p.usableStock <= 0;
                const inCart = cartQtyByProduct.get(p.id) ?? 0;
                const usableExpDate = p.nextUsableExpiryDate ?? null;
                const usableExpDays = p.nextUsableExpiryDays ?? null;
                const expiringSoon =
                  usableExpDays !== null && usableExpDays >= 0 && usableExpDays <= 45;
                const lowStock = !noStock && p.usableStock <= p.minStock;
                const areaLabel = formatZoneShort(p.zoneCode, p.zoneName);
                const committed = p.committedStock ?? 0;

                return (
                  <div
                    key={p.id}
                    className={clsx(
                      'px-4 py-3.5 flex items-center justify-between gap-4 transition-colors',
                      inCart > 0 ? 'bg-[#FEF2F2]/40' : 'hover:bg-[#F9FAFB]'
                    )}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="text-[14.5px] font-semibold text-[#111827] leading-snug">
                        {p.name}
                      </div>

                      <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-[#6B7280] tabular-nums">
                        <span
                          className={clsx(
                            'font-semibold',
                            noStock
                              ? 'text-[#B91C1C]'
                              : lowStock
                                ? 'text-[#B45309]'
                                : 'text-[#111827]'
                          )}
                        >
                          {noStock
                            ? 'Sin existencia'
                            : `${formatQtyWithUnit(p.usableStock, p.unit)} disponibles`}
                        </span>

                        {committed > 0 && (
                          <StatusBadge tone="amber">
                            Reservado: {formatQtyWithUnit(committed, p.unit)}
                          </StatusBadge>
                        )}

                        {lowStock && <StatusBadge dot tone="amber">Stock bajo</StatusBadge>}

                        {expiringSoon && usableExpDate && (
                          <StatusBadge tone="red">
                            <Clock className="w-3 h-3" aria-hidden="true" />
                            Vence {formatDateShort(usableExpDate)} ({usableExpDays}d)
                          </StatusBadge>
                        )}
                      </div>

                      <div className="mt-1.5 flex flex-wrap items-center gap-x-2 text-[11.5px] text-[#6B7280] tabular-nums">
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="w-3 h-3 text-[#DC141A]" aria-hidden="true" />
                          <span>{areaLabel}</span>
                          <span className="px-1.5 py-0.25 rounded bg-[#F3F4F6] border border-[#E5E7EB] text-[10.5px] text-[#4B5563]">
                            {formatLocationCompact(p.locationCode)}
                          </span>
                        </span>
                        <span>·</span>
                        <span>{p.sku}</span>
                      </div>
                    </div>

                    <div className="shrink-0">
                      {inCart > 0 ? (
                        <div className="inline-flex items-center rounded-lg border border-[#111827] bg-white overflow-hidden shadow-2xs">
                          <button
                            type="button"
                            onClick={() => decrementProduct(p.id)}
                            aria-label={`Quitar cantidad de ${p.name}`}
                            className="h-8 w-8 inline-flex items-center justify-center text-[#111827] hover:bg-[#F3F4F6] cursor-pointer transition-colors"
                          >
                            <Minus className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                          <span className="px-3 text-sm font-bold text-[#111827] tabular-nums min-w-[2.25rem] text-center">
                            {formatQty(inCart)}
                          </span>
                          <button
                            type="button"
                            disabled={inCart >= p.usableStock}
                            onClick={() => addToCart(p)}
                            aria-label={`Agregar más ${p.name}`}
                            className="h-8 w-8 inline-flex items-center justify-center bg-[#DC141A] text-white hover:bg-[#B80F14] disabled:opacity-40 cursor-pointer transition-colors"
                          >
                            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={noStock}
                          onClick={() => addToCart(p)}
                          className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-[#E5E7EB] bg-white text-xs font-semibold text-[#111827] hover:border-[#DC141A] hover:text-[#DC141A] hover:bg-[#FEF2F2] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
                        >
                          <Plus className="w-3.5 h-3.5" aria-hidden="true" /> Agregar
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Panel de la Remisión */}
        <form
          onSubmit={handleEmit}
          className="xl:col-span-5 sm-card !rounded-xl overflow-hidden xl:sticky xl:top-20"
        >
          <div className="px-5 py-4 border-b border-[#E5E7EB] bg-[#F9FAFB] flex items-center justify-between gap-2">
            <div>
              <h2 className="text-[15px] font-bold text-[#111827]">Nueva remisión</h2>
              <p className="text-[11.5px] text-[#6B7280] mt-0.5">
                Completa destino, receptor y firma de recibido
              </p>
            </div>
            <StatusBadge dot tone={cart.length > 0 ? 'green' : 'neutral'}>
              {cart.length === 0
                ? 'Sin ítems'
                : `${cart.length} ${cart.length === 1 ? 'producto' : 'productos'}`}
            </StatusBadge>
          </div>

          <div className="p-5 space-y-4">
            <div>
              <label
                htmlFor="dispatch-destination"
                className="block text-xs font-semibold text-[#374151] mb-1.5"
              >
                ¿Para qué área de la finca va? *
              </label>
              <select
                id="dispatch-destination"
                required
                value={destinationId}
                onChange={(e) => setDestinationId(e.target.value)}
                className="w-full px-3 py-2.5 sm-input text-sm"
              >
                <option value="">Seleccionar destino...</option>
                {destinations.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} {d.supervisor ? `— ${d.supervisor}` : ''}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="dispatch-recipient"
                  className="block text-xs font-semibold text-[#374151] mb-1.5"
                >
                  ¿Quién retira? *
                </label>
                <input
                  id="dispatch-recipient"
                  required
                  value={recipientName}
                  onChange={(e) => setRecipientName(e.target.value)}
                  placeholder="Nombre completo"
                  className="w-full px-3 py-2 sm-input text-sm"
                />
              </div>
              <div>
                <label
                  htmlFor="dispatch-doc"
                  className="block text-xs font-semibold text-[#6B7280] mb-1.5"
                >
                  Cédula o código
                </label>
                <input
                  id="dispatch-doc"
                  value={recipientIdDoc}
                  onChange={(e) => setRecipientIdDoc(e.target.value)}
                  placeholder="Opcional"
                  className="w-full px-3 py-2 sm-input text-sm"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="dispatch-notes"
                className="block text-xs font-semibold text-[#6B7280] mb-1.5"
              >
                Nota o trabajo a realizar
              </label>
              <input
                id="dispatch-notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Ej. Potrero #4, reparación cerca norte, servicio tractor..."
                className="w-full px-3 py-2 sm-input text-sm"
              />
            </div>

            {/* Lista de productos a entregar */}
            <div className="border-t border-[#E5E7EB] pt-4">
              <div className="flex items-center justify-between mb-2.5">
                <span className="text-xs font-semibold text-[#111827] inline-flex items-center gap-1.5">
                  <Package className="w-3.5 h-3.5 text-[#DC141A]" aria-hidden="true" />
                  Productos a entregar
                </span>
                {cart.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setCart([])}
                    className="text-xs font-medium text-[#6B7280] hover:text-[#DC141A] cursor-pointer transition-colors"
                  >
                    Limpiar lista
                  </button>
                )}
              </div>

              {cart.length === 0 ? (
                <div className="p-6 rounded-xl border border-dashed border-[#D1D5DB] bg-[#F9FAFB] text-center text-xs text-[#6B7280]">
                  Selecciona productos del catálogo de la izquierda para armar la remisión.
                </div>
              ) : (
                <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
                  {cart.map((line) => {
                    const usableBatches = line.product.batches.filter((b) => !b.isExpired);
                    const selectedBatch = usableBatches.find((b) => b.id === line.batchId);
                    const maxAllowed = selectedBatch
                      ? selectedBatch.currentQty
                      : line.product.usableStock;

                    return (
                      <div
                        key={line.key}
                        className="p-3 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] space-y-2.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-[#111827] leading-snug">
                              {line.product.name}
                            </div>
                            <div className="text-[11px] text-[#6B7280] tabular-nums">
                              {formatLocationCompact(line.product.locationCode)} · {line.product.sku}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setCart((prev) => prev.filter((l) => l.key !== line.key))
                            }
                            aria-label={`Quitar ${line.product.name}`}
                            className="p-1.5 rounded-lg text-[#9CA3AF] hover:bg-[#FEF2F2] hover:text-[#DC141A] cursor-pointer transition-colors"
                          >
                            <Trash2 className="w-4 h-4" aria-hidden="true" />
                          </button>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2">
                          {usableBatches.length > 1 ? (
                            <select
                              aria-label={`Lote para ${line.product.name}`}
                              value={line.batchId}
                              onChange={(e) =>
                                setCart((prev) =>
                                  prev.map((l) =>
                                    l.key === line.key
                                      ? { ...l, batchId: e.target.value }
                                      : l
                                  )
                                )
                              }
                              className="flex-1 min-w-[160px] px-2.5 py-1.5 sm-input text-xs"
                            >
                              <option value="">
                                Lote que vence antes (automático)
                              </option>
                              {usableBatches.map((b) => (
                                <option key={b.id} value={b.id}>
                                  Lote {b.lotNumber} ·{' '}
                                  {b.expiryDate
                                    ? `vence ${formatDateShort(b.expiryDate)}`
                                    : 'sin venc.'}{' '}
                                  ({formatQty(b.currentQty)} disp.)
                                </option>
                              ))}
                            </select>
                          ) : (
                            <span className="text-[11.5px] text-[#6B7280] tabular-nums">
                              {usableBatches[0]
                                ? `Lote ${usableBatches[0].lotNumber}${
                                    usableBatches[0].expiryDate
                                      ? ` · vence ${formatDateShort(usableBatches[0].expiryDate)}`
                                      : ''
                                  }`
                                : ''}
                            </span>
                          )}

                          <div className="flex items-center gap-1.5 ml-auto">
                            <div className="inline-flex items-center rounded-lg border border-[#D1D5DB] bg-white overflow-hidden">
                              <button
                                type="button"
                                aria-label="Disminuir cantidad"
                                onClick={() =>
                                  updateLineQty(line.key, line.quantity - 1, maxAllowed)
                                }
                                className="h-7 w-7 inline-flex items-center justify-center hover:bg-[#F3F4F6] cursor-pointer transition-colors"
                              >
                                <Minus className="w-3 h-3" aria-hidden="true" />
                              </button>
                              <input
                                type="number"
                                step="any"
                                min="0.01"
                                max={maxAllowed}
                                aria-label={`Cantidad para ${line.product.name}`}
                                value={line.quantity}
                                onChange={(e) =>
                                  updateLineQty(
                                    line.key,
                                    Number(e.target.value),
                                    maxAllowed
                                  )
                                }
                                className="w-14 h-7 text-xs font-bold text-center text-[#111827] tabular-nums focus:outline-none border-x border-[#E5E7EB]"
                              />
                              <button
                                type="button"
                                aria-label="Aumentar cantidad"
                                onClick={() =>
                                  updateLineQty(line.key, line.quantity + 1, maxAllowed)
                                }
                                className="h-7 w-7 inline-flex items-center justify-center hover:bg-[#F3F4F6] cursor-pointer transition-colors"
                              >
                                <Plus className="w-3 h-3" aria-hidden="true" />
                              </button>
                            </div>
                            <span className="text-xs text-[#6B7280] min-w-[3.5rem]">
                              {formatUnitHuman(line.product.unit, line.quantity)}
                            </span>
                          </div>
                        </div>

                        <div>
                          <input
                            type="text"
                            maxLength={240}
                            value={line.itemNote}
                            onChange={(e) =>
                              setCart((prev) =>
                                prev.map((l) =>
                                  l.key === line.key
                                    ? { ...l, itemNote: e.target.value }
                                    : l
                                )
                              )
                            }
                            placeholder="Observación de este producto (ej. Talla 42, reemplazo, equipo #3...)"
                            className="w-full px-2.5 py-1.5 sm-input text-xs"
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <SignaturePad
              value={recipientSignature}
              onChange={setRecipientSignature}
            />

            {error && (
              <div
                role="alert"
                className="p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] border-l-4 border-l-[#DC141A] text-xs text-[#B91C1C] flex items-start gap-2"
              >
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}

            <OctagonButton
              type="submit"
              variant="primary"
              size="lg"
              disabled={submitting || cart.length === 0}
              className="w-full"
            >
              {submitting ? 'Guardando remisión...' : 'Confirmar Salida'}
            </OctagonButton>
          </div>
        </form>
      </div>
    </div>
  );
}
