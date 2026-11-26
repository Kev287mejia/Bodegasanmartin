import React, { useEffect, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { api, ApiError, type RemissionDTO } from '../../../servicios';
import { formatQty, formatQtyWithUnit } from '../../../utilidades/formato';
import { Modal, OctagonButton } from '../../../componentes/interfaz/Primitivos';

export function PartialReturnModal({
  remission,
  onClose,
  onReturned,
}: {
  remission: RemissionDTO | null;
  onClose: () => void;
  onReturned: () => void;
}) {
  const [returnedByName, setReturnedByName] = useState('');
  const [reason, setReason] = useState('');
  const [qtys, setQtys] = useState<Record<string, number>>({});
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (remission) {
      setReturnedByName(remission.recipientName);
      setReason('');
      setQtys({});
      setError(null);
    }
  }, [remission]);

  if (!remission) return null;

  const returnableItems = remission.items
    .map((it) => ({
      ...it,
      remaining: Number(Math.max(0, it.quantity - (it.returnedQty ?? 0)).toFixed(3)),
    }))
    .filter((it) => it.remaining > 0);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const selected = Object.entries(qtys)
      .filter(([, q]) => q > 0)
      .map(([remissionItemId, quantity]) => ({ remissionItemId, quantity }));

    if (selected.length === 0) {
      setError('Indique la cantidad a devolver en al menos un producto.');
      return;
    }

    setSubmitting(true);
    try {
      await api.remissions.createReturn(remission.id, {
        returnedByName: returnedByName.trim(),
        reason: reason.trim(),
        items: selected,
      });
      onReturned();
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo registrar la devolución.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={Boolean(remission)}
      onClose={onClose}
      title={`Devolución parcial · ${remission.folio}`}
      subtitle="Las unidades devueltas regresan automáticamente a su lote original."
      maxWidth="max-w-xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {returnableItems.length === 0 ? (
          <div className="p-4 rounded-xl bg-[#FAF9F6] text-sm text-[#69645C] text-center">
            Todos los productos de esta remisión ya fueron devueltos por completo.
          </div>
        ) : (
          <>
            <div className="space-y-2">
              <div className="text-xs font-semibold text-[#3C3934]">
                ¿Qué productos regresan a bodega?
              </div>
              <div className="rounded-xl border border-[#E6E2D9] divide-y divide-[#EFECE5]">
                {returnableItems.map((it) => (
                  <div
                    key={it.id}
                    className="p-3 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-[#171614]">{it.productNameSnapshot}</div>
                      <div className="text-[#69645C] mt-0.5">
                        Lote {it.lotNumberSnapshot} · Pendiente:{' '}
                        <strong>{formatQtyWithUnit(it.remaining, it.unitSnapshot)}</strong>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <input
                        type="number"
                        min="0"
                        max={it.remaining}
                        step="any"
                        placeholder="0"
                        value={qtys[it.id] ?? ''}
                        onChange={(e) =>
                          setQtys((prev) => ({
                            ...prev,
                            [it.id]: Number(e.target.value),
                          }))
                        }
                        className="w-20 px-2.5 py-1.5 sm-input font-mono text-xs text-right font-bold"
                      />
                      <span className="text-[#69645C] text-[11px] min-w-[3rem]">
                        / {formatQty(it.remaining)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#3C3934] mb-1.5">
                  ¿Quién devuelve? *
                </label>
                <input
                  required
                  value={returnedByName}
                  onChange={(e) => setReturnedByName(e.target.value)}
                  className="w-full px-3 py-2 sm-input text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#3C3934] mb-1.5">
                  Motivo de devolución *
                </label>
                <input
                  required
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Ej. Sobrante de jornada en potrero"
                  className="w-full px-3 py-2 sm-input text-sm"
                />
              </div>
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
              <OctagonButton type="submit" disabled={submitting}>
                <RotateCcw className="w-3.5 h-3.5" />
                {submitting ? 'Registrando...' : 'Registrar devolución'}
              </OctagonButton>
            </div>
          </>
        )}
      </form>
    </Modal>
  );
}
