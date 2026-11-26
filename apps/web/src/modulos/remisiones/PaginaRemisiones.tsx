import React, { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import type { ColumnDef } from '@tanstack/react-table';
import {
  ArrowUpRight,
  CalendarClock,
  Eye,
  FileText,
  MapPin,
  Package,
  Printer,
  Receipt,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { PERMISSIONS } from '@sanmartin/shared';
import { api, type RemissionDTO } from '../../servicios';
import { useAuth } from '../../contextos/SesionContexto';
import {
  dividirFechaHora,
  esMismoDiaLocal,
  normalizarNombrePersona,
  obtenerIniciales,
  separarDestino,
} from '../../utilidades/formato';
import { DataTable } from '../../componentes/interfaz/TablaDatos';
import { KpiTile, OctagonButton, PageHeader, StatusBadge } from '../../componentes/interfaz/Primitivos';
import { RemissionDetailDrawer } from './componentes/PanelDetalleRemision';
import { DeleteRemissionModal } from './componentes/ModalAnularRemision';
import { PartialReturnModal } from './componentes/ModalDevolucionParcial';

export function RemissionsPage() {
  const { can } = useAuth();
  const queryClient = useQueryClient();
  const canViewDeleted = can(PERMISSIONS.REMISSION_VIEW_DELETED);
  const canDelete = can(PERMISSIONS.REMISSION_DELETE);
  const canIssue = can(PERMISSIONS.REMISSION_ISSUE);

  const [statusTab, setStatusTab] = useState<'ACTIVA' | 'ELIMINADA' | 'ALL'>('ACTIVA');
  const [destinationFilter, setDestinationFilter] = useState<string>('ALL');
  const [search, setSearch] = useState('');
  const [selectedRemission, setSelectedRemission] = useState<RemissionDTO | null>(null);
  const [returnTarget, setReturnTarget] = useState<RemissionDTO | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<RemissionDTO | null>(null);

  const query = useQuery({
    queryKey: ['remissions', statusTab, search],
    queryFn: () =>
      api.remissions.list({
        status: canViewDeleted ? statusTab : 'ACTIVA',
        ...(search.trim() ? { q: search.trim() } : {}),
      }),
  });

  const allItems = query.data?.items ?? [];

  const destinationOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of allItems) {
      const { detail } = separarDestino(r.destinationLabel);
      if (!map.has(r.destinationLabel)) {
        map.set(r.destinationLabel, detail);
      }
    }
    return Array.from(map.entries()).sort((a, b) => a[1].localeCompare(b[1], 'es'));
  }, [allItems]);

  const filteredItems = useMemo(() => {
    if (destinationFilter === 'ALL') return allItems;
    return allItems.filter((r) => r.destinationLabel === destinationFilter);
  }, [allItems, destinationFilter]);

  const summary = useMemo(() => {
    const now = new Date();
    let todayCount = 0;
    let totalItemsCount = 0;
    let partialReturnsCount = 0;
    const uniqueDestinations = new Set<string>();

    for (const r of filteredItems) {
      if (esMismoDiaLocal(r.issuedAt, now)) todayCount += 1;
      totalItemsCount += r.itemCount ?? r.items.length;
      if ((r.totalReturned ?? 0) > 0) partialReturnsCount += 1;
      uniqueDestinations.add(r.destinationLabel);
    }

    return {
      total: filteredItems.length,
      todayCount,
      totalItemsCount,
      partialReturnsCount,
      uniqueDestinations: uniqueDestinations.size,
    };
  }, [filteredItems]);

  const hasActiveFilters = Boolean(search.trim()) || destinationFilter !== 'ALL';

  const handleAfterDelete = async () => {
    setSelectedRemission(null);
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['remissions'] }),
      queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] }),
      queryClient.invalidateQueries({ queryKey: ['inventory-products'] }),
      queryClient.invalidateQueries({ queryKey: ['audit-logs'] }),
    ]);
  };

  const columns = useMemo<ColumnDef<RemissionDTO, unknown>[]>(
    () => [
      {
        accessorKey: 'folio',
        header: 'Remisión',
        cell: ({ row }) => {
          const r = row.original;
          const count = r.itemCount ?? r.items.length;
          const hasReturn = (r.totalReturned ?? 0) > 0;
          return (
            <div className="min-w-[160px]">
              <div className="text-[13.5px] font-semibold tracking-tight text-[#111827] tabular-nums group-hover:text-[#DC141A] transition-colors">
                {r.folio}
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11.5px] text-[#6B7280]">
                <span className="inline-flex items-center gap-1">
                  <Package className="w-3 h-3 text-[#9CA3AF]" aria-hidden="true" />
                  {count} {count === 1 ? 'producto' : 'productos'}
                </span>
                {hasReturn && (
                  <span className="inline-flex items-center gap-0.5 px-1.5 py-0.25 rounded-full bg-[#FFFBEB] text-[#B45309] ring-1 ring-inset ring-[#FDE68A] text-[10.5px] font-medium">
                    <RotateCcw className="w-2.5 h-2.5" aria-hidden="true" /> Dev. parcial
                  </span>
                )}
              </div>
            </div>
          );
        },
      },
      {
        accessorKey: 'status',
        header: 'Estado',
        cell: ({ row }) => (
          <StatusBadge dot tone={row.original.status === 'ACTIVA' ? 'green' : 'red'}>
            {row.original.status === 'ACTIVA' ? 'Activa' : 'Eliminada'}
          </StatusBadge>
        ),
      },
      {
        accessorKey: 'issuedByName',
        header: 'Entregó',
        cell: ({ row }) => (
          <div className="flex items-center gap-2.5 whitespace-nowrap">
            <span
              aria-hidden="true"
              className="w-7 h-7 rounded-full bg-[#F3F4F6] border border-[#E5E7EB] text-[11px] font-semibold text-[#374151] inline-flex items-center justify-center shrink-0"
            >
              {obtenerIniciales(row.original.issuedByName)}
            </span>
            <span className="text-[13px] font-medium text-[#111827]">
              {row.original.issuedByName}
            </span>
          </div>
        ),
      },
      {
        accessorKey: 'destinationLabel',
        header: 'Retiró y destino',
        cell: ({ row }) => {
          const { area, detail } = separarDestino(row.original.destinationLabel);
          return (
            <div className="min-w-[230px] max-w-[380px]">
              <div className="text-[13px] font-semibold text-[#111827] truncate">
                {normalizarNombrePersona(row.original.recipientName)}
              </div>
              <div className="mt-1 flex items-center gap-1.5 text-[11.5px] text-[#6B7280] min-w-0">
                <MapPin className="w-3 h-3 text-[#DC141A] shrink-0" aria-hidden="true" />
                {area && (
                  <span className="px-1.5 py-0.25 rounded bg-[#F3F4F6] border border-[#E5E7EB] text-[10.5px] font-medium text-[#4B5563] shrink-0">
                    {area}
                  </span>
                )}
                <span className="truncate" title={detail}>
                  {detail}
                </span>
              </div>
            </div>
          );
        },
      },
      {
        accessorKey: 'issuedAt',
        header: 'Fecha y hora',
        cell: ({ row }) => {
          const { date, time } = dividirFechaHora(row.original.issuedAt);
          return (
            <div className="whitespace-nowrap tabular-nums">
              <div className="text-[13px] font-medium text-[#111827]">{date}</div>
              {time && <div className="text-[11.5px] text-[#6B7280] mt-0.5">{time}</div>}
            </div>
          );
        },
      },
      {
        id: 'actions',
        header: () => <span className="block w-full text-right">Acciones</span>,
        enableSorting: false,
        cell: ({ row }) => {
          const r = row.original;
          return (
            <div
              className="flex items-center justify-end gap-1.5 whitespace-nowrap"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                onClick={() => setSelectedRemission(r)}
                title="Ver detalle de remisión"
                aria-label={`Ver detalle de ${r.folio}`}
                className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border border-[#E5E7EB] bg-white text-xs font-medium text-[#111827] hover:border-[#111827] hover:bg-[#111827] hover:text-white transition-colors cursor-pointer"
              >
                <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Ver</span>
              </button>

              <div className="inline-flex items-center rounded-lg border border-[#E5E7EB] bg-white overflow-hidden divide-x divide-[#E5E7EB]">
                <a
                  href={api.remissions.pdfUrl(r.id, 'carta')}
                  target="_blank"
                  rel="noreferrer"
                  title="Imprimir en tamaño Carta"
                  aria-label={`Imprimir ${r.folio} en tamaño Carta`}
                  className="inline-flex items-center justify-center h-8 w-8 text-[#4B5563] hover:bg-[#F3F4F6] hover:text-[#111827] transition-colors"
                >
                  <Printer className="w-3.5 h-3.5" aria-hidden="true" />
                </a>
                <a
                  href={api.remissions.pdfUrl(r.id, 'ticket80')}
                  target="_blank"
                  rel="noreferrer"
                  title="Imprimir Ticket 80mm"
                  aria-label={`Imprimir ${r.folio} en Ticket 80mm`}
                  className="inline-flex items-center justify-center h-8 w-8 text-[#4B5563] hover:bg-[#FEF2F2] hover:text-[#DC141A] transition-colors"
                >
                  <Receipt className="w-3.5 h-3.5" aria-hidden="true" />
                </a>
              </div>

              {canDelete && r.status === 'ACTIVA' && (
                <button
                  type="button"
                  onClick={() => setDeleteTarget(r)}
                  title="Anular o eliminar remisión"
                  aria-label={`Eliminar remisión ${r.folio}`}
                  className="inline-flex items-center justify-center h-8 w-8 rounded-lg border border-transparent text-[#9CA3AF] hover:border-[#FECACA] hover:bg-[#FEF2F2] hover:text-[#DC141A] transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          );
        },
      },
    ],
    [canDelete]
  );

  const statusLabel =
    statusTab === 'ACTIVA' ? 'Activas' : statusTab === 'ELIMINADA' ? 'Eliminadas' : 'Todas';

  return (
    <div>
      <PageHeader
        eyebrow="Control de Despachos"
        title="Remisiones de salida"
        description="Historial de entregas firmadas, reimpresión de comprobantes y trazabilidad por área destino."
        actions={
          <>
            <OctagonButton
              variant="outline"
              size="sm"
              onClick={() => void query.refetch()}
              disabled={query.isFetching}
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${query.isFetching ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              Actualizar
            </OctagonButton>
            {canIssue && (
              <Link to="/salidas">
                <OctagonButton variant="primary" size="sm">
                  Nueva salida <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
                </OctagonButton>
              </Link>
            )}
          </>
        }
      />

      {/* Resumen rápido */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 mb-5">
        <KpiTile
          label="Remisiones listadas"
          value={summary.total}
          sublabel={`Filtro de estado: ${statusLabel}`}
          accent="ink"
          icon={<FileText className="w-4 h-4" />}
        />
        <KpiTile
          label="Emitidas hoy"
          value={summary.todayCount}
          sublabel="Despachos registrados en la jornada"
          accent={summary.todayCount > 0 ? 'green' : 'ink'}
          icon={<CalendarClock className="w-4 h-4" />}
        />
        <KpiTile
          label="Ítems despachados"
          value={summary.totalItemsCount}
          sublabel={
            summary.partialReturnsCount > 0
              ? `${summary.partialReturnsCount} con devolución parcial`
              : 'Líneas de producto en esta vista'
          }
          accent={summary.partialReturnsCount > 0 ? 'amber' : 'ink'}
          icon={<Package className="w-4 h-4" />}
        />
        <KpiTile
          label="Destinos atendidos"
          value={summary.uniqueDestinations}
          sublabel="Áreas o sectores con entregas"
          accent="ink"
          icon={<MapPin className="w-4 h-4" />}
        />
      </div>

      {/* Barra de filtros unificada */}
      <div className="sm-card !rounded-xl p-3 mb-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Filtrar remisiones por estado"
          className="inline-flex items-center p-1 rounded-lg bg-[#F3F4F6] border border-[#E5E7EB] self-start"
        >
          <button
            type="button"
            role="tab"
            aria-selected={statusTab === 'ACTIVA'}
            onClick={() => setStatusTab('ACTIVA')}
            className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-all cursor-pointer ${
              statusTab === 'ACTIVA'
                ? 'bg-white text-[#111827] shadow-xs'
                : 'text-[#6B7280] hover:text-[#111827]'
            }`}
          >
            Activas
            {statusTab === 'ACTIVA' && !query.isLoading && (
              <span className="ml-1.5 px-1.5 py-0.25 rounded-full bg-[#ECFDF5] text-[#047857] text-[10.5px] tabular-nums">
                {filteredItems.length}
              </span>
            )}
          </button>

          {canViewDeleted && (
            <>
              <button
                type="button"
                role="tab"
                aria-selected={statusTab === 'ELIMINADA'}
                onClick={() => setStatusTab('ELIMINADA')}
                className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-all cursor-pointer ${
                  statusTab === 'ELIMINADA'
                    ? 'bg-white text-[#B91C1C] shadow-xs'
                    : 'text-[#6B7280] hover:text-[#B91C1C]'
                }`}
              >
                Eliminadas
                {statusTab === 'ELIMINADA' && !query.isLoading && (
                  <span className="ml-1.5 px-1.5 py-0.25 rounded-full bg-[#FEF2F2] text-[#B91C1C] text-[10.5px] tabular-nums">
                    {filteredItems.length}
                  </span>
                )}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={statusTab === 'ALL'}
                onClick={() => setStatusTab('ALL')}
                className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-all cursor-pointer ${
                  statusTab === 'ALL'
                    ? 'bg-white text-[#111827] shadow-xs'
                    : 'text-[#6B7280] hover:text-[#111827]'
                }`}
              >
                Todas
                {statusTab === 'ALL' && !query.isLoading && (
                  <span className="ml-1.5 px-1.5 py-0.25 rounded-full bg-[#F3F4F6] text-[#374151] text-[10.5px] tabular-nums">
                    {filteredItems.length}
                  </span>
                )}
              </button>
            </>
          )}
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 flex-1 lg:justify-end">
          <select
            aria-label="Filtrar por destino"
            value={destinationFilter}
            onChange={(e) => setDestinationFilter(e.target.value)}
            className="sm:w-56 px-3 py-2 sm-input text-xs font-medium"
          >
            <option value="ALL">Todos los destinos</option>
            {destinationOptions.map(([raw, clean]) => (
              <option key={raw} value={raw}>
                {clean}
              </option>
            ))}
          </select>

          <div className="relative flex-1 sm:max-w-sm">
            <Search
              className="w-3.5 h-3.5 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              aria-label="Buscar por folio, quién entregó, quién retiró o destino"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar folio, entregó, retiró o producto..."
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

          {hasActiveFilters && (
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setDestinationFilter('ALL');
              }}
              className="px-3 py-2 rounded-lg text-xs font-medium text-[#DC141A] hover:bg-[#FEF2F2] transition-colors cursor-pointer whitespace-nowrap"
            >
              Limpiar
            </button>
          )}
        </div>
      </div>

      <DataTable
        data={filteredItems}
        columns={columns}
        loading={query.isLoading}
        onRowClick={(r) => setSelectedRemission(r)}
        emptyMessage={
          hasActiveFilters
            ? 'No hay remisiones que coincidan con los filtros actuales.'
            : statusTab === 'ELIMINADA'
              ? 'No hay remisiones eliminadas.'
              : 'No se encontraron remisiones registradas.'
        }
      />

      <RemissionDetailDrawer
        remission={selectedRemission}
        onClose={() => setSelectedRemission(null)}
        onRequestReturn={(r) => setReturnTarget(r)}
        onRequestDelete={(r) => setDeleteTarget(r)}
      />

      <PartialReturnModal
        remission={returnTarget}
        onClose={() => setReturnTarget(null)}
        onReturned={() => void handleAfterDelete()}
      />

      <DeleteRemissionModal
        remission={deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onDeleted={() => void handleAfterDelete()}
      />
    </div>
  );
}
