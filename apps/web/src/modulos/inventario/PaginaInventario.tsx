import React, { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import {
  AlertTriangle,
  Boxes,
  Clock,
  History,
  Layers,
  MapPin,
  PackagePlus,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { CATEGORY_LABELS, PERMISSIONS, PRODUCT_CATEGORIES } from '@sanmartin/shared';
import { BulkImportModal } from './componentes/ModalImportacionMasiva';
import { BatchWriteoffModal } from './componentes/ModalBajaLote';
import { KardexDrawer } from './componentes/PanelKardex';
import { EditProductModal, NewProductModal } from './componentes/ModalesProducto';
import { StockAdjustModal, StockEntryModal } from './componentes/ModalesMovimientoStock';
import { DataTable } from '../../componentes/interfaz/TablaDatos';
import { KpiTile, Modal, OctagonButton, PageHeader, StatusBadge } from '../../componentes/interfaz/Primitivos';
import { api, ApiError, type ProductBatchDTO, type ProductDTO } from '../../servicios';
import { useAuth } from '../../contextos/SesionContexto';
import {
  formatDateShort,
  formatDaysRemaining,
  formatLocationCompact,
  formatPresentationEquiv,
  formatQty,
  formatQtyWithUnit,
  formatZoneShort,
} from '../../utilidades/formato';
import { invalidateOperationalCaches, QUERY_KEYS } from '../../configuracion/claves-consulta';

const STOCK_STATUS_LABELS: Record<ProductDTO['stockStatus'], string> = {
  AGOTADO: 'Agotado',
  CRITICO: 'Stock bajo',
  OPTIMO: 'Disponible',
  EXCEDENTE: 'Sobre máximo',
};

export function InventoryPage() {
  const { can, user } = useAuth();
  const isSuperAdmin = user?.role === 'SUPER_ADMIN';
  const queryClient = useQueryClient();

  const [q, setQ] = useState('');
  const [category, setCategory] = useState('ALL');
  const [zoneId, setZoneId] = useState('ALL');
  const [stockStatus, setStockStatus] = useState('ALL');
  const [expiryStatus, setExpiryStatus] = useState('ALL');
  const [showInactive, setShowInactive] = useState(false);

  const [selectedProductId, setSelectedProductId] = useState<string | null>(null);
  const [newProductOpen, setNewProductOpen] = useState(false);
  const [bulkImportOpen, setBulkImportOpen] = useState(false);
  const [editModalProduct, setEditModalProduct] = useState<ProductDTO | null>(null);
  const [entryModalProduct, setEntryModalProduct] = useState<ProductDTO | null>(null);
  const [adjustTarget, setAdjustTarget] = useState<{
    product: ProductDTO;
    batch: ProductBatchDTO;
  } | null>(null);
  const [writeoffTarget, setWriteoffTarget] = useState<{
    product: ProductDTO;
    batch: ProductBatchDTO;
  } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ProductDTO | null>(null);
  const [purgeOpen, setPurgeOpen] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const productsQuery = useQuery({
    queryKey: [
      ...QUERY_KEYS.inventoryProducts,
      q,
      category,
      zoneId,
      stockStatus,
      expiryStatus,
      showInactive,
    ],
    queryFn: () =>
      api.inventory.products({
        ...(q ? { q } : {}),
        ...(category !== 'ALL' ? { category } : {}),
        ...(zoneId !== 'ALL' ? { zoneId } : {}),
        ...(stockStatus !== 'ALL' ? { stockStatus } : {}),
        ...(expiryStatus !== 'ALL' ? { expiryStatus } : {}),
        ...(showInactive ? { includeInactive: 'true' } : {}),
      }),
  });

  const warehouseQuery = useQuery({
    queryKey: QUERY_KEYS.warehouseOverview,
    queryFn: api.warehouse.overview,
  });

  const kardexQuery = useQuery({
    queryKey: QUERY_KEYS.productKardex(selectedProductId),
    queryFn: () => api.inventory.kardex(selectedProductId!),
    enabled: Boolean(selectedProductId),
  });

  const refreshInventory = () => invalidateOperationalCaches(queryClient);

  const items = productsQuery.data?.items ?? [];

  const summary = useMemo(() => {
    let lowOrOut = 0;
    let outCount = 0;
    let expiryAlert = 0;
    let expiredCount = 0;
    let totalBatches = 0;
    let totalUnits = 0;

    for (const p of items) {
      if (p.stockStatus === 'AGOTADO') {
        lowOrOut += 1;
        outCount += 1;
      } else if (p.stockStatus === 'CRITICO') {
        lowOrOut += 1;
      }
      if (p.expiryStatus === 'VENCIDO') {
        expiryAlert += 1;
        expiredCount += 1;
      } else if (p.expiryStatus === 'POR_VENCER') {
        expiryAlert += 1;
      }
      totalBatches += p.batchCount;
      totalUnits += p.totalStock;
    }

    return {
      total: items.length,
      lowOrOut,
      outCount,
      expiryAlert,
      expiredCount,
      totalBatches,
      totalUnits,
    };
  }, [items]);

  const hasFilters =
    Boolean(q.trim()) ||
    category !== 'ALL' ||
    zoneId !== 'ALL' ||
    stockStatus !== 'ALL' ||
    expiryStatus !== 'ALL' ||
    showInactive;

  const selectedCatalogProduct = useMemo(
    () =>
      selectedProductId
        ? (productsQuery.data?.items.find((p) => p.id === selectedProductId) ?? null)
        : null,
    [productsQuery.data, selectedProductId]
  );

  const columns = useMemo<ColumnDef<ProductDTO, unknown>[]>(
    () => [
      {
        accessorKey: 'name',
        header: 'Producto',
        cell: ({ row }) => (
          <div className="max-w-[280px]">
            <div className="font-semibold text-[13.5px] text-[#111827] leading-snug group-hover:text-[#DC141A] transition-colors">
              {row.original.name}
            </div>
            <div className="text-[11.5px] text-[#6B7280] mt-1 flex flex-wrap items-center gap-1.5 tabular-nums">
              <span className="px-1.5 py-0.25 rounded bg-[#F3F4F6] border border-[#E5E7EB] text-[10.5px] font-medium text-[#4B5563] whitespace-nowrap">
                {row.original.sku}
              </span>
              <span>{CATEGORY_LABELS[row.original.category]}</span>
            </div>
          </div>
        ),
      },
      {
        accessorKey: 'locationCode',
        header: 'Ubicación',
        cell: ({ row }) => (
          <div className="whitespace-nowrap">
            <div className="text-[13px] font-medium text-[#111827]">
              {formatZoneShort(row.original.zoneCode, row.original.zoneName)}
            </div>
            <div className="mt-1 inline-flex items-center gap-1 px-1.5 py-0.25 rounded bg-[#F3F4F6] border border-[#E5E7EB] text-[11px] text-[#4B5563] tabular-nums">
              <MapPin className="w-3 h-3 text-[#DC141A] shrink-0" aria-hidden="true" />
              <span>{formatLocationCompact(row.original.locationCode)}</span>
            </div>
          </div>
        ),
      },
      {
        accessorKey: 'totalStock',
        header: 'Existencia',
        cell: ({ row }) => {
          const p = row.original;
          const equiv = formatPresentationEquiv(
            p.totalStock,
            p.unit,
            p.presentationUnit,
            p.presentationFactor
          );
          return (
            <div className="tabular-nums whitespace-nowrap">
              <div className="text-[13.5px] font-semibold text-[#111827]">
                {formatQtyWithUnit(p.totalStock, p.unit)}
              </div>
              {equiv && <div className="text-[11px] text-[#4B5563]">{equiv}</div>}
              <div className="text-[11.5px] text-[#6B7280] mt-0.5">
                Mín. {formatQty(p.minStock)} · {p.batchCount}{' '}
                {p.batchCount === 1 ? 'lote' : 'lotes'}
              </div>
              {(p.committedStock ?? 0) > 0 && (
                <div className="text-[11px] font-semibold text-[#B45309] mt-0.5">
                  Reservado: {formatQtyWithUnit(p.committedStock ?? 0, p.unit)} · Libre:{' '}
                  {formatQtyWithUnit(p.freeStock ?? 0, p.unit)}
                </div>
              )}
            </div>
          );
        },
      },
      {
        accessorKey: 'stockStatus',
        header: 'Estado',
        cell: ({ row }) => {
          const st = row.original.stockStatus;
          return (
            <StatusBadge
              dot
              tone={
                st === 'AGOTADO'
                  ? 'red'
                  : st === 'CRITICO'
                    ? 'amber'
                    : st === 'OPTIMO'
                      ? 'green'
                      : 'dark'
              }
            >
              {STOCK_STATUS_LABELS[st]}
            </StatusBadge>
          );
        },
      },
      {
        accessorKey: 'nextExpiryDate',
        header: 'Vencimiento',
        cell: ({ row }) => {
          const p = row.original;
          if (!p.nextExpiryDate) {
            return <span className="text-xs text-[#9CA3AF]">—</span>;
          }
          const isWarning = p.expiryStatus === 'VENCIDO' || p.expiryStatus === 'POR_VENCER';
          return (
            <div className="whitespace-nowrap tabular-nums">
              {isWarning ? (
                <StatusBadge dot tone={p.expiryStatus === 'VENCIDO' ? 'red' : 'amber'}>
                  {formatDateShort(p.nextExpiryDate)}
                </StatusBadge>
              ) : (
                <span className="text-[13px] font-medium text-[#374151]">
                  {formatDateShort(p.nextExpiryDate)}
                </span>
              )}
              {isWarning && (
                <div className="text-[11px] text-[#6B7280] mt-1">
                  {formatDaysRemaining(p.nextExpiryDays)}
                </div>
              )}
            </div>
          );
        },
      },
      {
        id: 'actions',
        header: () => <span className="block w-full text-right">Acciones</span>,
        enableSorting: false,
        cell: ({ row }) => (
          <div
            className="flex items-center justify-end gap-1.5 whitespace-nowrap"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setSelectedProductId(row.original.id)}
              title="Ver lotes y movimientos"
              aria-label={`Ver historial de ${row.original.name}`}
              className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border border-[#E5E7EB] bg-white text-xs font-medium text-[#111827] hover:border-[#111827] hover:bg-[#111827] hover:text-white cursor-pointer transition-colors"
            >
              <History className="w-3.5 h-3.5" aria-hidden="true" /> Kardex
            </button>
            {can(PERMISSIONS.INVENTORY_MANAGE) && (
              <button
                type="button"
                onClick={() => setEntryModalProduct(row.original)}
                title="Registrar entrada de lote"
                aria-label={`Registrar entrada para ${row.original.name}`}
                className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border border-[#E5E7EB] bg-white text-[#111827] hover:border-[#DC141A] hover:text-[#DC141A] hover:bg-[#FEF2F2] text-xs font-semibold cursor-pointer transition-colors"
              >
                <PackagePlus className="w-3.5 h-3.5" aria-hidden="true" /> Entrada
              </button>
            )}
            {isSuperAdmin && (
              <button
                type="button"
                onClick={() => {
                  setDeleteError(null);
                  setDeleteTarget(row.original);
                }}
                title="Eliminar producto del catálogo"
                aria-label={`Eliminar ${row.original.name}`}
                className="inline-flex items-center justify-center h-8 w-8 rounded-lg border border-[#E5E7EB] bg-white text-[#6B7280] hover:border-[#DC141A] hover:text-[#DC141A] hover:bg-[#FEF2F2] cursor-pointer transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        ),
      },
    ],
    [can, isSuperAdmin]
  );

  return (
    <div>
      <PageHeader
        eyebrow="Catálogo de Bodega"
        title="Inventario"
        description="Existencias por lote, control de vencimientos y acceso rápido al Kardex por producto."
        actions={
          <>
            <OctagonButton
              variant="outline"
              size="sm"
              onClick={() => void refreshInventory()}
              disabled={productsQuery.isFetching}
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${productsQuery.isFetching ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              Actualizar
            </OctagonButton>
            {can(PERMISSIONS.INVENTORY_MANAGE) && (
              <>
                {isSuperAdmin && summary.total > 0 && (
                  <OctagonButton
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setDeleteError(null);
                      setPurgeOpen(true);
                    }}
                  >
                    <Trash2 className="w-3.5 h-3.5 text-[#DC141A]" aria-hidden="true" /> Vaciar inventario
                  </OctagonButton>
                )}
                <OctagonButton
                  variant="outline"
                  size="sm"
                  onClick={() => setBulkImportOpen(true)}
                >
                  <Upload className="w-3.5 h-3.5" aria-hidden="true" /> Importar Excel
                </OctagonButton>
                <OctagonButton
                  variant="primary"
                  size="sm"
                  onClick={() => setNewProductOpen(true)}
                >
                  <Plus className="w-4 h-4" aria-hidden="true" /> Nuevo Producto
                </OctagonButton>
              </>
            )}
          </>
        }
      />

      {/* Resumen rápido */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 mb-5">
        <KpiTile
          label="Productos mostrados"
          value={summary.total}
          sublabel={`${summary.totalBatches} ${summary.totalBatches === 1 ? 'lote activo' : 'lotes activos'}`}
          accent="ink"
          icon={<Boxes className="w-4 h-4" />}
        />
        <KpiTile
          label="Unidades en vista"
          value={formatQty(summary.totalUnits)}
          sublabel="Existencia acumulada filtrada"
          accent="ink"
          icon={<Layers className="w-4 h-4" />}
        />
        <KpiTile
          label="Stock bajo o agotado"
          value={summary.lowOrOut}
          sublabel={
            summary.outCount > 0
              ? `${summary.outCount} agotado(s) · Requiere reposición`
              : 'Productos bajo nivel mínimo'
          }
          accent={summary.outCount > 0 ? 'red' : summary.lowOrOut > 0 ? 'amber' : 'green'}
          icon={<AlertTriangle className="w-4 h-4" />}
        />
        <KpiTile
          label="Alertas de vencimiento"
          value={summary.expiryAlert}
          sublabel={
            summary.expiredCount > 0
              ? `${summary.expiredCount} vencido(s) · Revisar lotes`
              : 'Próximos a vencer (≤30d)'
          }
          accent={summary.expiredCount > 0 ? 'red' : summary.expiryAlert > 0 ? 'amber' : 'green'}
          icon={<Clock className="w-4 h-4" />}
        />
      </div>

      {/* Barra de filtros unificada */}
      <div className="sm-card !rounded-xl p-3.5 mb-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5 items-center">
          <div className="lg:col-span-4 relative">
            <Search
              className="w-3.5 h-3.5 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              aria-label="Buscar producto, código o lote"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Buscar producto, código o lote..."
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
          <select
            aria-label="Filtrar por categoría"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="lg:col-span-2 px-2.5 py-2 sm-input text-xs font-medium"
          >
            <option value="ALL">Todas las categorías</option>
            {PRODUCT_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {CATEGORY_LABELS[c]}
              </option>
            ))}
          </select>
          <select
            aria-label="Filtrar por área"
            value={zoneId}
            onChange={(e) => setZoneId(e.target.value)}
            className="lg:col-span-2 px-2.5 py-2 sm-input text-xs font-medium"
          >
            <option value="ALL">Todas las áreas</option>
            {(warehouseQuery.data?.zones ?? []).map((z) => (
              <option key={z.id} value={z.id}>
                {formatZoneShort(z.code, z.name)}
              </option>
            ))}
          </select>
          <select
            aria-label="Filtrar por nivel de stock"
            value={stockStatus}
            onChange={(e) => setStockStatus(e.target.value)}
            className="lg:col-span-2 px-2.5 py-2 sm-input text-xs font-medium"
          >
            <option value="ALL">Todos los stocks</option>
            <option value="AGOTADO">Agotados</option>
            <option value="CRITICO">Stock bajo</option>
            <option value="OPTIMO">Disponibles</option>
          </select>
          <select
            aria-label="Filtrar por vencimiento"
            value={expiryStatus}
            onChange={(e) => setExpiryStatus(e.target.value)}
            className="lg:col-span-2 px-2.5 py-2 sm-input text-xs font-medium"
          >
            <option value="ALL">Todo vencimiento</option>
            <option value="VENCIDO">Vencidos</option>
            <option value="POR_VENCER">Próximos (≤30d)</option>
            <option value="VIGENTE">Vigentes</option>
            <option value="SIN_VENCIMIENTO">Sin vencimiento</option>
          </select>
        </div>

        {(can(PERMISSIONS.INVENTORY_MANAGE) || hasFilters) && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#EFECE5] text-xs">
            <span className="text-[#6B7280]">
              Haz clic en cualquier fila para consultar lotes y movimientos en el Kardex.
            </span>
            <div className="flex items-center gap-3">
              {can(PERMISSIONS.INVENTORY_MANAGE) && (
                <label className="inline-flex items-center gap-2 text-xs text-[#4B5563] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={showInactive}
                    onChange={(e) => setShowInactive(e.target.checked)}
                    className="rounded border-[#D1D5DB]"
                  />
                  Mostrar archivados
                </label>
              )}
              {hasFilters && (
                <button
                  type="button"
                  onClick={() => {
                    setQ('');
                    setCategory('ALL');
                    setZoneId('ALL');
                    setStockStatus('ALL');
                    setExpiryStatus('ALL');
                    setShowInactive(false);
                  }}
                  className="px-2.5 py-1 rounded-md text-xs font-medium text-[#DC141A] hover:bg-[#FEF2F2] transition-colors cursor-pointer"
                >
                  Limpiar filtros
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      <DataTable
        data={items}
        columns={columns}
        loading={productsQuery.isLoading}
        onRowClick={(p) => setSelectedProductId(p.id)}
        emptyMessage={
          hasFilters
            ? 'No hay productos que coincidan con los filtros seleccionados.'
            : 'No hay productos registrados en el inventario.'
        }
      />

      <KardexDrawer
        data={selectedProductId && kardexQuery.data ? kardexQuery.data : null}
        onClose={() => setSelectedProductId(null)}
        onEditProduct={() => {
          if (selectedCatalogProduct) setEditModalProduct(selectedCatalogProduct);
        }}
        onOpenStockEntry={() => {
          if (selectedCatalogProduct) setEntryModalProduct(selectedCatalogProduct);
        }}
        onSelectBatchAdjust={(batch) => {
          if (selectedCatalogProduct) {
            setAdjustTarget({ product: selectedCatalogProduct, batch });
          }
        }}
        onSelectBatchWriteoff={(batch) => {
          if (selectedCatalogProduct) {
            setWriteoffTarget({ product: selectedCatalogProduct, batch });
          }
        }}
      />

      <NewProductModal
        open={newProductOpen}
        locations={warehouseQuery.data?.locations ?? []}
        onClose={() => setNewProductOpen(false)}
        onCreated={() => void refreshInventory()}
      />

      <EditProductModal
        product={editModalProduct}
        locations={warehouseQuery.data?.locations ?? []}
        onClose={() => setEditModalProduct(null)}
        onUpdated={() => void refreshInventory()}
      />

      <StockEntryModal
        product={entryModalProduct}
        locations={warehouseQuery.data?.locations ?? []}
        onClose={() => setEntryModalProduct(null)}
        onCreated={() => void refreshInventory()}
      />

      <BulkImportModal
        open={bulkImportOpen}
        onClose={() => setBulkImportOpen(false)}
        onImported={() => void refreshInventory()}
      />

      <BatchWriteoffModal
        target={writeoffTarget}
        onClose={() => setWriteoffTarget(null)}
        onCompleted={() => void refreshInventory()}
      />

      <StockAdjustModal
        target={adjustTarget}
        onClose={() => setAdjustTarget(null)}
        onAdjusted={() => void refreshInventory()}
      />

      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => {
          if (!deleteBusy) setDeleteTarget(null);
        }}
        title="Eliminar producto del inventario"
        subtitle="Esta acción es irreversible y quedará registrada en Auditoría."
        maxWidth="max-w-md"
      >
        {deleteTarget && (
          <div className="space-y-4">
            <div className="p-3.5 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#991B1B] space-y-1">
              <div>
                Se eliminará permanentemente <strong>{deleteTarget.name}</strong> (
                <span className="font-mono">{deleteTarget.sku}</span>) junto con sus{' '}
                <strong>{deleteTarget.batchCount}</strong> lote(s) y su historial de Kardex.
              </div>
            </div>
            {deleteError && (
              <div className="text-xs text-[#B91C1C] font-medium">{deleteError}</div>
            )}
            <div className="flex justify-end gap-2 pt-2 border-t border-[#EFECE5]">
              <OctagonButton
                type="button"
                variant="ghost"
                disabled={deleteBusy}
                onClick={() => setDeleteTarget(null)}
              >
                Cancelar
              </OctagonButton>
              <OctagonButton
                type="button"
                disabled={deleteBusy}
                onClick={async () => {
                  setDeleteBusy(true);
                  setDeleteError(null);
                  try {
                    await api.inventory.deleteProduct(deleteTarget.id);
                    if (selectedProductId === deleteTarget.id) setSelectedProductId(null);
                    setDeleteTarget(null);
                    void refreshInventory();
                  } catch (err) {
                    setDeleteError(
                      err instanceof ApiError ? err.message : 'No se pudo eliminar el producto.'
                    );
                  } finally {
                    setDeleteBusy(false);
                  }
                }}
              >
                {deleteBusy ? 'Eliminando...' : 'Sí, eliminar producto'}
              </OctagonButton>
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={purgeOpen}
        onClose={() => {
          if (!deleteBusy) setPurgeOpen(false);
        }}
        title="Vaciar todo el inventario"
        subtitle="Acción exclusiva de Super Administrador."
        maxWidth="max-w-md"
      >
        <div className="space-y-4">
          <div className="p-3.5 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#991B1B] space-y-1.5">
            <div className="font-semibold">Atención: eliminación irreversible</div>
            <div>
              Se borrarán todos los productos, lotes activos, existencias y Kardex cargados actualmente en la bodega para dejar el catálogo en cero.
            </div>
          </div>
          {deleteError && (
            <div className="text-xs text-[#B91C1C] font-medium">{deleteError}</div>
          )}
          <div className="flex justify-end gap-2 pt-2 border-t border-[#EFECE5]">
            <OctagonButton
              type="button"
              variant="ghost"
              disabled={deleteBusy}
              onClick={() => setPurgeOpen(false)}
            >
              Cancelar
            </OctagonButton>
            <OctagonButton
              type="button"
              disabled={deleteBusy}
              onClick={async () => {
                setDeleteBusy(true);
                setDeleteError(null);
                try {
                  await api.inventory.purgeAll();
                  setSelectedProductId(null);
                  setPurgeOpen(false);
                  void refreshInventory();
                } catch (err) {
                  setDeleteError(
                    err instanceof ApiError ? err.message : 'No se pudo vaciar el inventario.'
                  );
                } finally {
                  setDeleteBusy(false);
                }
              }}
            >
              {deleteBusy ? 'Vaciando...' : 'Sí, vaciar todo el inventario'}
            </OctagonButton>
          </div>
        </div>
      </Modal>
    </div>
  );
}
