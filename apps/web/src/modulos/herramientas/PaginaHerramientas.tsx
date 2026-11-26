import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  CheckCircle2,
  MapPin,
  Plus,
  RefreshCw,
  Search,
  Wrench,
  X,
} from 'lucide-react';
import clsx from 'clsx';
import { api, ApiError, type ToolLoanDTO } from '../../servicios';
import { formatDateShort, formatDateTime, obtenerIniciales } from '../../utilidades/formato';
import {
  KpiTile,
  Modal,
  OctagonButton,
  PageHeader,
  StatusBadge,
} from '../../componentes/interfaz/Primitivos';

function defaultReturnDate(): string {
  const d = new Date(Date.now() + 2 * 86_400_000);
  return d.toISOString().slice(0, 10);
}

export function ToolsPage() {
  const queryClient = useQueryClient();
  const [statusTab, setStatusTab] = useState<'PRESTADO' | 'DEVUELTO' | 'ALL'>('PRESTADO');
  const [search, setSearch] = useState('');
  const [newOpen, setNewOpen] = useState(false);
  const [returnTarget, setReturnTarget] = useState<ToolLoanDTO | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [form, setForm] = useState({
    toolName: '',
    serialOrTag: '',
    quantity: 1,
    borrowerName: '',
    borrowerDoc: '',
    destinationId: '',
    expectedReturnDate: defaultReturnDate(),
    conditionOut: 'Buen estado',
    notes: '',
  });

  const [returnForm, setReturnForm] = useState({
    conditionIn: 'Devuelta en buen estado',
    notes: '',
  });

  const loansQuery = useQuery({
    queryKey: ['tool-loans', statusTab, search],
    queryFn: () =>
      api.tools.list({
        status: statusTab,
        ...(search ? { q: search } : {}),
      }),
  });

  const warehouseQuery = useQuery({
    queryKey: ['warehouse-overview'],
    queryFn: api.warehouse.overview,
  });

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ['tool-loans'] });
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await api.tools.create(form);
      setForm({
        toolName: '',
        serialOrTag: '',
        quantity: 1,
        borrowerName: '',
        borrowerDoc: '',
        destinationId: '',
        expectedReturnDate: defaultReturnDate(),
        conditionOut: 'Buen estado',
        notes: '',
      });
      setNewOpen(false);
      await refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo registrar el préstamo.');
    }
  };

  const handleReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!returnTarget) return;
    setError(null);
    try {
      await api.tools.returnLoan(returnTarget.id, returnForm);
      setReturnTarget(null);
      setReturnForm({ conditionIn: 'Devuelta en buen estado', notes: '' });
      await refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo registrar la devolución.');
    }
  };

  const summary = loansQuery.data?.summary ?? {
    activeCount: 0,
    overdueCount: 0,
    returnedCount: 0,
  };

  const items = loansQuery.data?.items ?? [];

  return (
    <div>
      <PageHeader
        eyebrow="Control de Equipos Retornables"
        title="Herramientas en préstamo"
        description="Seguimiento de equipos y herramientas retornables entregadas al personal de la finca."
        actions={
          <>
            <OctagonButton
              variant="outline"
              size="sm"
              onClick={() => void refresh()}
              disabled={loansQuery.isFetching}
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${loansQuery.isFetching ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              Actualizar
            </OctagonButton>
            <OctagonButton
              variant="primary"
              size="sm"
              onClick={() => {
                setError(null);
                setNewOpen(true);
              }}
            >
              <Plus className="w-4 h-4" aria-hidden="true" /> Prestar herramienta
            </OctagonButton>
          </>
        }
      />

      {/* Resumen KPI */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-5">
        <KpiTile
          label="Actualmente prestadas"
          value={summary.activeCount}
          sublabel="Equipos activos fuera de bodega"
          accent={summary.activeCount > 0 ? 'amber' : 'ink'}
          icon={<Wrench className="w-4 h-4" />}
        />
        <KpiTile
          label="Con atraso de devolución"
          value={summary.overdueCount}
          sublabel={
            summary.overdueCount > 0
              ? 'Superaron fecha estimada de regreso'
              : 'Sin préstamos vencidos'
          }
          accent={summary.overdueCount > 0 ? 'red' : 'green'}
          icon={<AlertTriangle className="w-4 h-4" />}
        />
        <KpiTile
          label="Devueltas registradas"
          value={summary.returnedCount}
          sublabel="Entregas cerradas y verificadas"
          accent={summary.returnedCount > 0 ? 'green' : 'ink'}
          icon={<CheckCircle2 className="w-4 h-4" />}
        />
      </div>

      {/* Barra unificada de pestañas y búsqueda */}
      <div className="sm-card !rounded-xl p-3 mb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Filtrar préstamos de herramientas por estado"
          className="inline-flex items-center p-1 rounded-lg bg-[#F3F4F6] border border-[#E5E7EB] self-start"
        >
          {(
            [
              { id: 'PRESTADO', label: 'En préstamo', count: summary.activeCount },
              { id: 'DEVUELTO', label: 'Devueltas', count: summary.returnedCount },
              { id: 'ALL', label: 'Todas', count: null },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={statusTab === t.id}
              onClick={() => setStatusTab(t.id)}
              className={clsx(
                'px-3.5 py-1.5 rounded-md text-xs font-semibold transition-all cursor-pointer',
                statusTab === t.id
                  ? 'bg-white text-[#111827] shadow-xs'
                  : 'text-[#6B7280] hover:text-[#111827]'
              )}
            >
              {t.label}
              {t.count !== null && (
                <span className="ml-1.5 px-1.5 py-0.25 rounded-full bg-[#F3F4F6] text-[#374151] text-[10.5px] tabular-nums">
                  {t.count}
                </span>
              )}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-80">
          <Search
            className="w-3.5 h-3.5 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            aria-label="Buscar herramienta, serie o responsable"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar herramienta, serie o responsable..."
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
      </div>

      {/* Tabla */}
      <div className="sm-card !rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#F9FAFB] text-[#6B7280] border-b border-[#E5E7EB] text-[11px] font-semibold uppercase tracking-[0.04em]">
                <th className="px-4 py-3">Herramienta</th>
                <th className="px-4 py-3">A cargo de</th>
                <th className="px-4 py-3">Salida</th>
                <th className="px-4 py-3">Devolución</th>
                <th className="px-4 py-3">Estado</th>
                <th className="px-4 py-3 text-right">Acción</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFECE5] text-sm">
              {loansQuery.isLoading ? (
                Array.from({ length: 5 }).map((_, idx) => (
                  <tr key={idx}>
                    {Array.from({ length: 6 }).map((__, c) => (
                      <td key={c} className="px-4 py-3.5">
                        <div className="h-4 w-24 rounded bg-[#EAE6DD] animate-pulse" />
                      </td>
                    ))}
                  </tr>
                ))
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-12 text-center text-sm text-[#6B7280]">
                    No hay préstamos en esta vista.
                  </td>
                </tr>
              ) : (
                items.map((loan) => (
                  <tr key={loan.id} className="hover:bg-[#F9FAFB] transition-colors">
                    <td className="px-4 py-3.5">
                      <div className="font-semibold text-[13.5px] text-[#111827] flex items-center gap-1.5 flex-wrap">
                        <span>{loan.toolName}</span>
                        {loan.quantity > 1 && (
                          <span className="px-1.5 py-0.25 rounded-full bg-[#F3F4F6] text-[11px] font-semibold text-[#374151] tabular-nums">
                            × {loan.quantity}
                          </span>
                        )}
                      </div>
                      <div className="mt-1 flex items-center gap-1.5 flex-wrap text-[11.5px] text-[#6B7280] tabular-nums">
                        <span className="px-1.5 py-0.25 rounded bg-[#F3F4F6] border border-[#E5E7EB] text-[10.5px] font-medium text-[#4B5563]">
                          {loan.code}
                        </span>
                        {loan.serialOrTag && <span>Serie: {loan.serialOrTag}</span>}
                      </div>
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex items-center gap-2.5">
                        <span
                          aria-hidden="true"
                          className="w-7 h-7 rounded-full bg-[#F3F4F6] border border-[#E5E7EB] text-[11px] font-semibold text-[#374151] inline-flex items-center justify-center shrink-0"
                        >
                          {obtenerIniciales(loan.borrowerName)}
                        </span>
                        <div className="min-w-0">
                          <div className="font-semibold text-[#111827] text-[13px] truncate">
                            {loan.borrowerName}
                          </div>
                          <div className="text-[11.5px] text-[#6B7280] inline-flex items-center gap-1 mt-0.5">
                            <MapPin className="w-3 h-3 text-[#DC141A] shrink-0" aria-hidden="true" />
                            <span>{loan.destinationLabel || 'Sin área especificada'}</span>
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-xs text-[#4B5563] whitespace-nowrap tabular-nums">
                      <div className="font-medium text-[#111827]">
                        {formatDateTime(loan.loanedAt)}
                      </div>
                      <div className="text-[11.5px] text-[#6B7280] mt-0.5">
                        Entregó: {loan.loanedByName}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-xs whitespace-nowrap tabular-nums">
                      {loan.status === 'DEVUELTO' ? (
                        <div>
                          <div className="text-[#047857] font-semibold">
                            {formatDateTime(loan.returnedAt)}
                          </div>
                          <div className="text-[11.5px] text-[#6B7280] mt-0.5">
                            {loan.conditionIn}
                          </div>
                        </div>
                      ) : (
                        <div>
                          <div className="font-semibold text-[#111827]">
                            {formatDateShort(loan.expectedReturnDate)}
                          </div>
                          <div className="text-[11.5px] text-[#6B7280] mt-0.5">
                            Lleva {loan.daysOut} {loan.daysOut === 1 ? 'día' : 'días'} fuera
                          </div>
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3.5 whitespace-nowrap">
                      {loan.status === 'DEVUELTO' ? (
                        <StatusBadge dot tone="green">
                          Devuelta
                        </StatusBadge>
                      ) : loan.isOverdue ? (
                        <StatusBadge dot tone="red">
                          Atraso {loan.daysOverdue} {loan.daysOverdue === 1 ? 'día' : 'días'}
                        </StatusBadge>
                      ) : (
                        <StatusBadge dot tone="amber">
                          En préstamo
                        </StatusBadge>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-right whitespace-nowrap">
                      {loan.status === 'PRESTADO' ? (
                        <button
                          type="button"
                          onClick={() => {
                            setError(null);
                            setReturnTarget(loan);
                          }}
                          className="h-8 px-3 rounded-lg border border-[#E5E7EB] bg-white text-xs font-semibold text-[#111827] hover:border-[#059669] hover:text-[#047857] hover:bg-[#ECFDF5] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" /> Recibir
                        </button>
                      ) : (
                        <span className="text-xs text-[#9CA3AF]">Cerrado</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Prestar Herramienta */}
      <Modal
        open={newOpen}
        onClose={() => setNewOpen(false)}
        title="Prestar herramienta o equipo"
        maxWidth="max-w-lg"
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-[#374151] mb-1.5">
                Herramienta / Equipo *
              </label>
              <input
                required
                value={form.toolName}
                onChange={(e) => setForm({ ...form, toolName: e.target.value })}
                placeholder="Ej. Motosierra Stihl MS-382"
                className="w-full px-3 py-2 sm-input text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#374151] mb-1.5">
                Cantidad
              </label>
              <input
                type="number"
                min="1"
                required
                value={form.quantity}
                onChange={(e) => setForm({ ...form, quantity: Number(e.target.value) })}
                className="w-full px-3 py-2 sm-input text-sm tabular-nums"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#6B7280] mb-1.5">
                Serie / Código de inventario
              </label>
              <input
                value={form.serialOrTag}
                onChange={(e) => setForm({ ...form, serialOrTag: e.target.value })}
                placeholder="Ej. HER-MOT-02"
                className="w-full px-3 py-2 sm-input text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#374151] mb-1.5">
                Fecha estimada de regreso *
              </label>
              <input
                type="date"
                required
                value={form.expectedReturnDate}
                onChange={(e) => setForm({ ...form, expectedReturnDate: e.target.value })}
                className="w-full px-3 py-2 sm-input text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#374151] mb-1.5">
                ¿Quién se la lleva? *
              </label>
              <input
                required
                value={form.borrowerName}
                onChange={(e) => setForm({ ...form, borrowerName: e.target.value })}
                placeholder="Nombre completo"
                className="w-full px-3 py-2 sm-input text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#6B7280] mb-1.5">
                Área de la finca
              </label>
              <select
                value={form.destinationId}
                onChange={(e) => setForm({ ...form, destinationId: e.target.value })}
                className="w-full px-3 py-2 sm-input text-xs"
              >
                <option value="">Seleccionar área (opcional)</option>
                {(warehouseQuery.data?.destinations ?? []).map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#6B7280] mb-1.5">
                Estado al entregar
              </label>
              <input
                value={form.conditionOut}
                onChange={(e) => setForm({ ...form, conditionOut: e.target.value })}
                className="w-full px-3 py-2 sm-input text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#6B7280] mb-1.5">
                Nota adicional
              </label>
              <input
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                placeholder="Accesorios, cadena, cargador..."
                className="w-full px-3 py-2 sm-input text-sm"
              />
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#B91C1C]"
            >
              {error}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2 border-t border-[#EFECE5]">
            <OctagonButton type="button" variant="ghost" onClick={() => setNewOpen(false)}>
              Cancelar
            </OctagonButton>
            <OctagonButton type="submit">Registrar préstamo</OctagonButton>
          </div>
        </form>
      </Modal>

      {/* Modal Recibir Devolución */}
      <Modal
        open={Boolean(returnTarget)}
        onClose={() => setReturnTarget(null)}
        title="Recibir herramienta devuelta"
        subtitle={returnTarget ? `${returnTarget.toolName} · ${returnTarget.borrowerName}` : ''}
        maxWidth="max-w-md"
      >
        <form onSubmit={handleReturn} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-[#374151] mb-1.5">
              ¿En qué estado regresa? *
            </label>
            <input
              required
              value={returnForm.conditionIn}
              onChange={(e) => setReturnForm({ ...returnForm, conditionIn: e.target.value })}
              placeholder="Ej. Buen estado, limpia y completa"
              className="w-full px-3 py-2 sm-input text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#6B7280] mb-1.5">
              Observaciones (opcional)
            </label>
            <textarea
              rows={2}
              value={returnForm.notes}
              onChange={(e) => setReturnForm({ ...returnForm, notes: e.target.value })}
              placeholder="Ej. Requiere afilar cadena o cambio de bujía..."
              className="w-full px-3 py-2 sm-input text-sm"
            />
          </div>
          {error && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#B91C1C]"
            >
              {error}
            </div>
          )}
          <div className="flex justify-end gap-2 pt-2 border-t border-[#EFECE5]">
            <OctagonButton type="button" variant="ghost" onClick={() => setReturnTarget(null)}>
              Cancelar
            </OctagonButton>
            <OctagonButton type="submit">Confirmar devolución</OctagonButton>
          </div>
        </form>
      </Modal>
    </div>
  );
}
