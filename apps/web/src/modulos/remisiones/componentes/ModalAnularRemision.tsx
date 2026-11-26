import React, { useState } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import {
  DELETION_CATEGORIES,
  DELETION_CATEGORY_LABELS,
  type DeletionCategory,
} from '@sanmartin/shared';
import { api, ApiError, type RemissionDTO } from '../../../servicios';
import { formatQtyWithUnit } from '../../../utilidades/formato';
import { Modal, OctagonButton } from '../../../componentes/interfaz/Primitivos';

export function DeleteRemissionModal({
  remission,
  onClose,
  onDeleted,
}: {
  remission: RemissionDTO | null;
  onClose: () => void;
  onDeleted: () => void;
}) {
  const [category, setCategory] = useState<DeletionCategory>('ERROR_CAPTURA');
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!remission) return null;

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (reason.trim().length < 8) {
      setError('Debe indicar un motivo detallado de al menos 8 caracteres para la auditoría.');
      return;
    }

    setSubmitting(true);
    try {
      await api.remissions.delete(remission.id, { category, reason: reason.trim() });
      setReason('');
      onDeleted();
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo eliminar la remisión.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={Boolean(remission)}
      onClose={onClose}
      title={`Eliminar Remisión ${remission.folio}`}
      maxWidth="max-w-xl"
    >
      <form onSubmit={handleConfirm} className="space-y-4">
        <div className="p-3.5 bg-[#FEF2F2] border-l-4 border-[#E60000] flex gap-3">
          <AlertTriangle className="w-5 h-5 text-[#E60000] shrink-0 mt-0.5" />
          <div className="text-xs text-[#7F1D1D]">
            Al eliminar esta remisión, las cantidades volverán automáticamente a sus lotes
            originales y el movimiento quedará registrado en auditoría.
          </div>
        </div>

        <div className="border border-[#DCD9D0] bg-[#FAF9F6] p-3">
          <div className="text-[11px] font-mono uppercase tracking-wider text-[#52525B] mb-2 flex items-center gap-1.5">
            <RotateCcw className="w-3.5 h-3.5 text-[#15803D]" /> Productos que regresan a bodega:
          </div>
          <ul className="space-y-1.5 text-xs">
            {remission.items.map((it) => (
              <li
                key={it.id}
                className="flex items-center justify-between border-b border-dashed border-[#DCD9D0] pb-1.5 last:border-0 last:pb-0"
              >
                <span className="truncate pr-2 text-[#0C0C0E]">
                  {it.productNameSnapshot}{' '}
                  <span className="text-[#52525B]">(Lote {it.lotNumberSnapshot})</span>
                </span>
                <span className="font-bold text-[#15803D] shrink-0">
                  +{formatQtyWithUnit(it.quantity, it.unitSnapshot)}
                </span>
              </li>
            ))}
          </ul>
        </div>

        <div>
          <label className="block text-xs font-mono font-semibold uppercase tracking-wider text-[#0C0C0E] mb-1.5">
            Motivo de la anulación
          </label>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value as DeletionCategory)}
            className="w-full px-3 py-2.5 bg-white border border-[#0C0C0E] text-sm focus:outline-none focus:border-[#E60000]"
          >
            {DELETION_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {DELETION_CATEGORY_LABELS[c]}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-mono font-semibold uppercase tracking-wider text-[#0C0C0E] mb-1.5">
            Motivo Obligatorio para Registro de la anulación
          </label>
          <textarea
            rows={3}
            required
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Ej: Despacho duplicado por error de digitación; el capataz devolvió el material sellado a estante Z-VET-P01..."
            className="w-full px-3 py-2 bg-white border border-[#0C0C0E] text-sm focus:outline-none focus:border-[#E60000]"
          />
        </div>

        {error && (
          <div className="p-2.5 bg-[#FEF2F2] border border-[#FECACA] text-xs font-mono text-[#B91C1C]">
            {error}
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#DCD9D0]">
          <OctagonButton type="button" variant="ghost" onClick={onClose}>
            Cancelar
          </OctagonButton>
          <OctagonButton type="submit" variant="danger" disabled={submitting}>
            {submitting ? 'Revirtiendo stock...' : 'Confirmar Eliminación y Reversión'}
          </OctagonButton>
        </div>
      </form>
    </Modal>
  );
}
