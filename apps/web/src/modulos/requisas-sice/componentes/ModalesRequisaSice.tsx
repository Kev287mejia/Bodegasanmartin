import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Trash2 } from 'lucide-react';
import { SICE_AREAS, type RequisitionStatus } from '@sanmartin/shared';
import {
  api,
  ApiError,
  type SiceAvailabilityItemDTO,
  type SiceRequisitionDTO,
  type SiceRequisitionLineDTO,
} from '../../../servicios';
import {
  formatDateShort,
  formatLocationCompact,
  formatPresentationEquiv,
  formatQty,
  formatQtyWithUnit,
} from '../../../utilidades/formato';
import { Modal, OctagonButton } from '../../../componentes/interfaz/Primitivos';

interface AllocationRowState {
  key: string;
  detailId: number;
  batchId: string;
  dispatchedQtyBase: number;
}

export function DispatchRequisitionModal({
  requisition,
  onClose,
  onDispatched,
}: {
  requisition: SiceRequisitionDTO | null;
  onClose: () => void;
  onDispatched: (info: {
    folio: string;
    remissionId: string;
    remissionFolio: string;
    status: RequisitionStatus;
  }) => void;
}) {
  const [rows, setRows] = useState<AllocationRowState[]>([]);
  const [dispatchNotes, setDispatchNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!requisition) return;
    setError(null);
    setDispatchNotes('');

    const initialRows: AllocationRowState[] = [];
    for (const line of requisition.items) {
      if (line.pendingQtyBase <= 0) continue;
      let remaining = line.pendingQtyBase;

      if (line.fefoLots.length === 0) {
        initialRows.push({
          key: `${line.id}-empty`,
          detailId: line.id,
          batchId: '',
          dispatchedQtyBase: 0,
        });
        continue;
      }

      for (const lot of line.fefoLots) {
        if (remaining <= 0) break;
        const take = Number(Math.min(lot.availableQtyBase, remaining).toFixed(3));
        initialRows.push({
          key: `${line.id}-${lot.batchId}`,
          detailId: line.id,
          batchId: lot.batchId,
          dispatchedQtyBase: take,
        });
        remaining = Number((remaining - take).toFixed(3));
      }
    }
    setRows(initialRows);
  }, [requisition]);

  const partialSummary = useMemo(() => {
    if (!requisition) return { hasPartial: false, totalToDispatch: 0 };
    let hasPartial = false;
    let totalToDispatch = 0;

    for (const line of requisition.items) {
      if (line.pendingQtyBase <= 0) continue;
      const sumForLine = rows
        .filter((r) => r.detailId === line.id)
        .reduce((s, r) => s + Number(r.dispatchedQtyBase || 0), 0);
      totalToDispatch += sumForLine;
      if (sumForLine < line.pendingQtyBase) {
        hasPartial = true;
      }
    }
    return { hasPartial, totalToDispatch };
  }, [requisition, rows]);

  if (!requisition) return null;

  const addLotSplit = (line: SiceRequisitionLineDTO) => {
    const usedIds = new Set(rows.filter((r) => r.detailId === line.id).map((r) => r.batchId));
    const nextLot = line.fefoLots.find((l) => !usedIds.has(l.batchId)) ?? line.fefoLots[0];
    if (!nextLot) return;
    setRows([
      ...rows,
      {
        key: `${line.id}-${Date.now()}`,
        detailId: line.id,
        batchId: nextLot.batchId,
        dispatchedQtyBase: 0,
      },
    ]);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const validAllocs = rows
        .filter((r) => r.batchId && r.dispatchedQtyBase > 0)
        .map((r) => ({
          detailId: r.detailId,
          batchId: r.batchId,
          dispatchedQtyBase: Number(r.dispatchedQtyBase),
        }));

      const res = await api.sice.dispatchRequisition(requisition.id, {
        dispatchNotes: dispatchNotes.trim(),
        allocations: validAllocs,
      });

      onDispatched({
        folio: requisition.folio,
        remissionId: res.remissionId,
        remissionFolio: res.remissionFolio,
        status: res.status,
      });
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo completar el despacho.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={Boolean(requisition)}
      onClose={onClose}
      title={`Despachar requisa ${requisition.folio}`}
      subtitle={`Área ${requisition.areaName}${requisition.corralCode ? ` · Corral ${requisition.corralCode}` : ''} · Solicitó: ${requisition.requesterName}`}
      maxWidth="max-w-3xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-4">
          {requisition.items
            .filter((l) => l.pendingQtyBase > 0)
            .map((line) => {
              const lineRows = rows.filter((r) => r.detailId === line.id);
              const lineAllocated = lineRows.reduce(
                (s, r) => s + Number(r.dispatchedQtyBase || 0),
                0
              );
              const equiv = formatPresentationEquiv(
                line.pendingQtyBase,
                line.baseUnit,
                line.presentationUnit,
                line.presentationFactor
              );

              return (
                <div
                  key={line.id}
                  className="p-4 rounded-xl border border-[#DCD7CC] bg-white space-y-3"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <div className="font-semibold text-sm text-[#171614]">
                        {line.productName}
                      </div>
                      <div className="font-mono text-xs text-[#69645C]">
                        {line.productSku} · Pendiente:{' '}
                        <strong className="text-[#171614]">
                          {formatQtyWithUnit(line.pendingQtyBase, line.baseUnit)}
                        </strong>
                        {equiv ? ` (${equiv})` : ''}
                      </div>
                    </div>
                    <div className="text-right text-xs">
                      <span className="text-[#69645C]">A entregar: </span>
                      <strong
                        className={
                          lineAllocated > line.pendingQtyBase
                            ? 'font-mono text-[#B91C1C]'
                            : lineAllocated === line.pendingQtyBase
                              ? 'font-mono text-[#047857]'
                              : 'font-mono text-[#B45309]'
                        }
                      >
                        {formatQtyWithUnit(lineAllocated, line.baseUnit)}
                      </strong>
                    </div>
                  </div>

                  {line.fefoLots.length === 0 ? (
                    <div className="p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#B91C1C]">
                      No hay lotes vigentes disponibles en bodega para este producto.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {lineRows.map((r) => (
                        <div
                          key={r.key}
                          className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center"
                        >
                          <div className="sm:col-span-8">
                            <label className="block text-[11px] text-[#69645C] mb-1">
                              Lote físico
                            </label>
                            <select
                              value={r.batchId}
                              onChange={(e) =>
                                setRows(
                                  rows.map((x) =>
                                    x.key === r.key ? { ...x, batchId: e.target.value } : x
                                  )
                                )
                              }
                              className="w-full px-2.5 py-2 sm-input font-mono text-xs"
                            >
                              {line.fefoLots.map((lot) => (
                                <option key={lot.batchId} value={lot.batchId}>
                                  {lot.isSuggestedFefo ? '★ ' : ''}Lote {lot.lotNumber} · Disponible:{' '}
                                  {formatQty(lot.availableQtyBase)} {line.baseUnit} ·{' '}
                                  {lot.expiryDate
                                    ? `Vence ${formatDateShort(lot.expiryDate)}`
                                    : 'Sin venc.'}{' '}
                                  ({formatLocationCompact(lot.locationCode)})
                                </option>
                              ))}
                            </select>
                          </div>
                          <div className="sm:col-span-3">
                            <label className="block text-[11px] text-[#69645C] mb-1">
                              Cantidad ({line.baseUnit})
                            </label>
                            <input
                              type="number"
                              min="0"
                              max={line.pendingQtyBase}
                              step="any"
                              value={r.dispatchedQtyBase}
                              onChange={(e) =>
                                setRows(
                                  rows.map((x) =>
                                    x.key === r.key
                                      ? { ...x, dispatchedQtyBase: Number(e.target.value) }
                                      : x
                                  )
                                )
                              }
                              className="w-full px-3 py-2 sm-input font-mono text-xs font-bold"
                            />
                          </div>
                          <div className="sm:col-span-1 pt-5 flex justify-end">
                            {lineRows.length > 1 && (
                              <button
                                type="button"
                                onClick={() => setRows(rows.filter((x) => x.key !== r.key))}
                                className="p-2 rounded-lg text-[#B91C1C] hover:bg-[#FEF2F2] cursor-pointer"
                                title="Quitar lote"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      ))}

                      {line.fefoLots.length > 1 && (
                        <button
                          type="button"
                          onClick={() => addLotSplit(line)}
                          className="text-xs font-semibold text-[#DC141A] hover:underline cursor-pointer"
                        >
                          + Agregar otro lote
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
        </div>

        {partialSummary.hasPartial && partialSummary.totalToDispatch > 0 && (
          <div className="p-3.5 rounded-xl bg-[#FFFBEB] border border-[#FDE68A] flex items-start gap-2.5 text-xs text-[#92400E]">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#D97706]" />
            <div>
              <strong>Entrega parcial:</strong> Se descontarán{' '}
              <strong>{formatQty(partialSummary.totalToDispatch)}</strong> unidades del inventario y
              la requisa permanecerá abierta con el saldo pendiente.
            </div>
          </div>
        )}

        <div>
          <label className="block text-xs font-semibold text-[#3C3934] mb-1.5">
            Observaciones de entrega (opcional)
          </label>
          <input
            value={dispatchNotes}
            onChange={(e) => setDispatchNotes(e.target.value)}
            placeholder="Notas adicionales del despacho..."
            className="w-full px-3 py-2 sm-input text-xs"
          />
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#B91C1C]">
            {error}
          </div>
        )}

        <div className="flex justify-end gap-2 pt-2 border-t border-[#EFECE5]">
          <OctagonButton type="button" variant="ghost" onClick={onClose}>
            Cancelar
          </OctagonButton>
          <OctagonButton
            type="submit"
            disabled={saving || partialSummary.totalToDispatch <= 0}
          >
            {saving
              ? 'Registrando...'
              : partialSummary.hasPartial
                ? 'Confirmar entrega parcial'
                : 'Confirmar despacho'}
          </OctagonButton>
        </div>
      </form>
    </Modal>
  );
}

export function CancelRequisitionModal({
  requisition,
  onClose,
  onCancelled,
}: {
  requisition: SiceRequisitionDTO | null;
  onClose: () => void;
  onCancelled: () => void;
}) {
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!requisition) return;
    setReason('');
    setError(null);
  }, [requisition]);

  if (!requisition) return null;

  const wasDispatched =
    requisition.status === 'DESPACHADA' || requisition.status === 'PARCIAL';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      await api.sice.cancelRequisition(requisition.id, reason.trim());
      onCancelled();
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo anular la requisa.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={Boolean(requisition)}
      onClose={onClose}
      title={
        wasDispatched
          ? `Revertir entrega ${requisition.folio}`
          : `Anular requisa ${requisition.folio}`
      }
      subtitle={`Área ${requisition.areaName} · Solicitó ${requisition.requesterName}`}
      maxWidth="max-w-lg"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="p-3.5 rounded-xl bg-[#FAF9F6] border border-[#E6E2D9] text-xs text-[#4C4842]">
          {wasDispatched
            ? `Se registrará una devolución reintegrando ${formatQty(requisition.totalDispatchedBase)} unidades a sus lotes originales.`
            : 'Se anulará la solicitud y se liberará lo reservado.'}
        </div>

        <div>
          <label className="block text-xs font-semibold text-[#3C3934] mb-1.5">
            Motivo de anulación *
          </label>
          <textarea
            rows={3}
            required
            minLength={6}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Indique el motivo de la anulación o devolución..."
            className="w-full px-3 py-2 sm-input text-sm"
          />
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#B91C1C]">
            {error}
          </div>
        )}

        <div className="flex justify-end gap-2 pt-2 border-t border-[#EFECE5]">
          <OctagonButton type="button" variant="ghost" onClick={onClose}>
            Volver
          </OctagonButton>
          <OctagonButton type="submit" variant="danger" disabled={saving}>
            {saving ? 'Procesando...' : 'Confirmar anulación'}
          </OctagonButton>
        </div>
      </form>
    </Modal>
  );
}

export function CreateSiceRequisitionModal({
  open,
  availability,
  onClose,
  onCreated,
}: {
  open: boolean;
  availability: SiceAvailabilityItemDTO[];
  onClose: () => void;
  onCreated: () => void;
}) {
  const [requesterCode, setRequesterCode] = useState('jefe.manejo');
  const [requesterName, setRequesterName] = useState('Jefe de Área de Manejo');
  const [areaCode, setAreaCode] = useState<string>('MANEJO');
  const [corralCode, setCorralCode] = useState('');
  const [notes, setNotes] = useState('');
  const [enforceAvailableStock, setEnforceAvailableStock] = useState(true);
  const [lines, setLines] = useState<
    Array<{ productSku: string; requestedQtyBase: number; lineNote: string }>
  >([{ productSku: '', requestedQtyBase: 0, lineNote: '' }]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const availBySku = useMemo(
    () => new Map(availability.map((a) => [a.sku, a])),
    [availability]
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const selectedArea = SICE_AREAS.find((a) => a.code === areaCode);
      await api.sice.createRequisition({
        requesterCode: requesterCode.trim(),
        requesterName: requesterName.trim(),
        areaCode,
        areaName: selectedArea?.name ?? areaCode,
        corralCode: corralCode.trim(),
        notes: notes.trim(),
        sourceSystem: 'SICE_DESKTOP',
        enforceAvailableStock,
        items: lines,
      });
      onCreated();
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo registrar la requisa.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Nueva requisa"
      subtitle="Registra una solicitud de insumos para despacho en almacén."
      maxWidth="max-w-2xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-[#3C3934] mb-1.5">
              Área destino *
            </label>
            <select
              value={areaCode}
              onChange={(e) => setAreaCode(e.target.value)}
              className="w-full px-2.5 py-2 sm-input text-xs font-semibold"
            >
              {SICE_AREAS.map((a) => (
                <option key={a.code} value={a.code}>
                  {a.code} · {a.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#69645C] mb-1.5">
              Corral (opcional)
            </label>
            <input
              value={corralCode}
              onChange={(e) => setCorralCode(e.target.value.toUpperCase())}
              placeholder="Ej. COR-M04"
              className="w-full px-3 py-2 sm-input font-mono text-xs"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-[#3C3934] mb-1.5">
              Solicitante *
            </label>
            <input
              required
              value={requesterName}
              onChange={(e) => setRequesterName(e.target.value)}
              className="w-full px-3 py-2 sm-input text-xs"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#69645C] mb-1.5">
              Usuario *
            </label>
            <input
              required
              value={requesterCode}
              onChange={(e) => setRequesterCode(e.target.value)}
              className="w-full px-3 py-2 sm-input font-mono text-xs"
            />
          </div>
        </div>

        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <label className="text-xs font-semibold text-[#3C3934]">
              Productos solicitados
            </label>
            <button
              type="button"
              onClick={() =>
                setLines([
                  ...lines,
                  {
                    productSku: availability[0]?.sku ?? 'VET-IVM-500',
                    requestedQtyBase: 500,
                    lineNote: '',
                  },
                ])
              }
              className="text-xs font-semibold text-[#DC141A] hover:underline cursor-pointer"
            >
              + Agregar producto
            </button>
          </div>

          {lines.map((line, idx) => {
            const info = availBySku.get(line.productSku);
            const equiv = info
              ? formatPresentationEquiv(
                  line.requestedQtyBase,
                  info.baseUnit,
                  info.presentationUnit,
                  info.presentationFactor
                )
              : null;

            return (
              <div
                key={idx}
                className="p-3 rounded-xl bg-[#FAF9F6] border border-[#E6E2D9] space-y-2"
              >
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                  <div className="sm:col-span-7">
                    <label className="block text-[11px] text-[#69645C] mb-1">Producto</label>
                    <select
                      value={line.productSku}
                      onChange={(e) =>
                        setLines(
                          lines.map((x, i) =>
                            i === idx ? { ...x, productSku: e.target.value } : x
                          )
                        )
                      }
                      className="w-full px-2.5 py-2 sm-input bg-white text-xs"
                    >
                      {availability.map((p) => (
                        <option key={p.sku} value={p.sku}>
                          {p.sku} · {p.name} ({formatQty(p.freeRequestableBase)} {p.baseUnit}{' '}
                          disp.)
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-4">
                    <label className="block text-[11px] text-[#69645C] mb-1">
                      Cantidad ({info?.baseUnit ?? 'ML'}) *
                    </label>
                    <input
                      type="number"
                      min="1"
                      step="any"
                      required
                      value={line.requestedQtyBase}
                      onChange={(e) =>
                        setLines(
                          lines.map((x, i) =>
                            i === idx
                              ? { ...x, requestedQtyBase: Number(e.target.value) }
                              : x
                          )
                        )
                      }
                      className="w-full px-3 py-2 sm-input bg-white font-mono text-xs font-bold"
                    />
                  </div>
                  <div className="sm:col-span-1 flex justify-end">
                    {lines.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setLines(lines.filter((_, i) => i !== idx))}
                        className="p-2 rounded-lg text-[#B91C1C] hover:bg-[#FEF2F2] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {info && (
                  <div className="flex flex-wrap items-center justify-between text-[11px] text-[#5C574F]">
                    <span>
                      Físico: <strong>{formatQty(info.usableStockBase)} {info.baseUnit}</strong> ·
                      Comprometido: <strong>{formatQty(info.committedStockBase)} {info.baseUnit}</strong> ·
                      Libre:{' '}
                      <strong className="text-[#047857]">
                        {formatQty(info.freeRequestableBase)} {info.baseUnit}
                      </strong>
                    </span>
                    {equiv && <span className="font-mono text-[#171614]">{equiv}</span>}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div>
          <label className="block text-xs font-semibold text-[#69645C] mb-1.5">
            Observaciones
          </label>
          <input
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Motivo o aplicación..."
            className="w-full px-3 py-2 sm-input text-xs"
          />
        </div>

        <label className="flex items-center gap-2 text-xs text-[#3C3934] cursor-pointer">
          <input
            type="checkbox"
            checked={enforceAvailableStock}
            onChange={(e) => setEnforceAvailableStock(e.target.checked)}
          />
          Validar disponibilidad libre antes de registrar
        </label>

        {error && (
          <div className="p-3 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#B91C1C]">
            {error}
          </div>
        )}

        <div className="flex justify-end gap-2 pt-2 border-t border-[#EFECE5]">
          <OctagonButton type="button" variant="ghost" onClick={onClose}>
            Cancelar
          </OctagonButton>
          <OctagonButton type="submit" disabled={saving}>
            {saving ? 'Guardando...' : 'Registrar requisa'}
          </OctagonButton>
        </div>
      </form>
    </Modal>
  );
}
