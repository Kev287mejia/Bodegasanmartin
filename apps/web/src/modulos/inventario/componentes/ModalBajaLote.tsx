import React, { useEffect, useState } from 'react';
import {
  WRITEOFF_REASONS,
  WRITEOFF_REASON_LABELS,
  type WriteoffReason,
} from '@sanmartin/shared';
import { api, ApiError, type ProductBatchDTO, type ProductDTO } from '../../../servicios';
import { formatQtyWithUnit } from '../../../utilidades/formato';
import { Modal, OctagonButton } from '../../../componentes/interfaz/Primitivos';

export function BatchWriteoffModal({
  target,
  onClose,
  onCompleted,
}: {
  target: { product: ProductDTO; batch: ProductBatchDTO } | null;
  onClose: () => void;
  onCompleted: () => void;
}) {
  const [quantity, setQuantity] = useState(0);
  const [category, setCategory] = useState<WriteoffReason>('VENCIMIENTO');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (target) {
      setQuantity(target.batch.currentQty);
      setCategory(target.batch.isExpired ? 'VENCIMIENTO' : 'DANO_ROTURA');
      setReason('');
      setError(null);
    }
  }, [target]);

  if (!target) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      await api.inventory.writeOff({
        batchId: target.batch.id,
        quantity,
        category,
        reason: reason.trim(),
      });
      onCompleted();
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo registrar la baja.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={Boolean(target)}
      onClose={onClose}
      title={`Dar de baja · Lote ${target.batch.lotNumber}`}
      subtitle={target.product.name}
      maxWidth="max-w-md"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-[#3C3934] mb-1.5">
              Motivo *
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as WriteoffReason)}
              className="w-full px-2.5 py-2 sm-input text-xs"
            >
              {WRITEOFF_REASONS.map((r) => (
                <option key={r} value={r}>
                  {WRITEOFF_REASON_LABELS[r]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#3C3934] mb-1.5">
              Cantidad a dar de baja *
            </label>
            <input
              type="number"
              required
              min="0.01"
              max={target.batch.currentQty}
              step="any"
              value={quantity}
              onChange={(e) => setQuantity(Number(e.target.value))}
              className="w-full px-3 py-2 sm-input font-mono text-sm font-bold"
            />
            <div className="text-[11px] text-[#7D776E] mt-1">
              Disponible en lote: {formatQtyWithUnit(target.batch.currentQty, target.product.unit)}
            </div>
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-[#3C3934] mb-1.5">
            Detalle / Acta de baja *
          </label>
          <textarea
            rows={3}
            required
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Ej. Lote vencido retirado de farmacia veterinaria para descarte seguro..."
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
            Cancelar
          </OctagonButton>
          <OctagonButton type="submit" variant="danger" disabled={saving}>
            {saving ? 'Registrando...' : 'Confirmar baja'}
          </OctagonButton>
        </div>
      </form>
    </Modal>
  );
}
