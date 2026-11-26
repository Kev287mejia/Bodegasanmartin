import React, { useEffect, useState } from 'react';
import { api, ApiError, type ProductBatchDTO, type ProductDTO } from '../../../servicios';
import { formatQty, formatQtyWithUnit, formatUnitHuman } from '../../../utilidades/formato';
import { Modal, OctagonButton } from '../../../componentes/interfaz/Primitivos';

interface LocationOption {
  id: string;
  code: string;
}

export function StockEntryModal({
  product,
  locations,
  onClose,
  onCreated,
}: {
  product: ProductDTO | null;
  locations: LocationOption[];
  onClose: () => void;
  onCreated: () => void;
}) {
  const [lotNumber, setLotNumber] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [entryMode, setEntryMode] = useState<'PRESENTATION' | 'BASE'>('PRESENTATION');
  const [quantity, setQuantity] = useState(1);
  const [unitCost, setUnitCost] = useState<string>('');
  const [supplier, setSupplier] = useState('');
  const [documentRef, setDocumentRef] = useState('');
  const [locationId, setLocationId] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!product) return;
    const hasFactor = (product.presentationFactor ?? 1) > 1;
    setEntryMode(hasFactor ? 'PRESENTATION' : 'BASE');
    setUnitCost(
      product.unitPrice !== null && product.unitPrice > 0 ? product.unitPrice.toFixed(2) : ''
    );
    setError(null);
  }, [product]);

  if (!product) return null;

  const factor = Math.max(0.001, Number(product.presentationFactor ?? 1));
  const presUnit = product.presentationUnit ?? product.unit;
  const hasConversion = factor > 1;
  const computedBaseQty =
    entryMode === 'PRESENTATION' && hasConversion
      ? Number((quantity * factor).toFixed(3))
      : Number(quantity.toFixed(3));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const parsedCost = unitCost.trim() !== '' ? Number(unitCost) : undefined;
      await api.inventory.stockEntry({
        productId: product.id,
        locationId: locationId || product.defaultLocationId,
        lotNumber: lotNumber.trim(),
        expiryDate: expiryDate || undefined,
        entryMode: hasConversion ? entryMode : 'BASE',
        quantity,
        ...(parsedCost !== undefined && !Number.isNaN(parsedCost) ? { unitCost: parsedCost } : {}),
        supplier: supplier.trim(),
        documentRef: documentRef.trim(),
      });
      setLotNumber('');
      setExpiryDate('');
      setQuantity(1);
      setUnitCost('');
      setSupplier('');
      setDocumentRef('');
      onCreated();
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Error al registrar entrada.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={Boolean(product)}
      onClose={onClose}
      title="Registrar entrada"
      subtitle={product.name}
      maxWidth="max-w-lg"
    >
      <form onSubmit={handleSubmit} className="space-y-3.5">
        {hasConversion && (
          <div className="p-3 rounded-xl bg-[#FAF9F6] border border-[#E6E2D9] space-y-2">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-xs font-semibold text-[#171614]">
                Ingresar por:
              </span>
              <div className="inline-flex p-0.5 rounded-lg bg-[#EAE6DD] border border-[#DCD7CC]">
                <button
                  type="button"
                  onClick={() => setEntryMode('PRESENTATION')}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer ${
                    entryMode === 'PRESENTATION'
                      ? 'bg-[#171614] text-white'
                      : 'text-[#5C574F]'
                  }`}
                >
                  Por {presUnit} ({formatQty(factor)} {product.unit})
                </button>
                <button
                  type="button"
                  onClick={() => setEntryMode('BASE')}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer ${
                    entryMode === 'BASE' ? 'bg-[#171614] text-white' : 'text-[#5C574F]'
                  }`}
                >
                  Directo en {product.unit}
                </button>
              </div>
            </div>
            <div className="text-xs text-[#047857] font-mono">
              Ingreso total:{' '}
              <strong>+{formatQtyWithUnit(computedBaseQty, product.unit)}</strong>
            </div>
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-[#3C3934] mb-1.5">
              Número de lote *
            </label>
            <input
              required
              value={lotNumber}
              onChange={(e) => setLotNumber(e.target.value)}
              placeholder="Ej. LOT-2026-09"
              className="w-full px-3 py-2 sm-input font-mono text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#3C3934] mb-1.5">
              ¿Cuánto ingresa? (
              {formatUnitHuman(
                entryMode === 'PRESENTATION' && hasConversion ? presUnit : product.unit,
                quantity
              )}
              ) *
            </label>
            <input
              required
              type="number"
              step="any"
              min="0.01"
              value={quantity}
              onChange={(e) => setQuantity(Number(e.target.value))}
              className="w-full px-3 py-2 sm-input font-mono text-sm font-bold"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-[#3C3934] mb-1.5">
              Vencimiento {product.requiresLotExpiry ? '*' : '(opcional)'}
            </label>
            <input
              type="date"
              required={product.requiresLotExpiry}
              value={expiryDate}
              onChange={(e) => setExpiryDate(e.target.value)}
              className="w-full px-3 py-2 sm-input text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#3C3934] mb-1.5">
              Ubicación
            </label>
            <select
              value={locationId || product.defaultLocationId}
              onChange={(e) => setLocationId(e.target.value)}
              className="w-full px-2.5 py-2 sm-input font-mono text-xs"
            >
              {locations.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.code}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-semibold text-[#3C3934] mb-1.5">
              Costo / {presUnit.toLowerCase()} (US$)
            </label>
            <input
              type="number"
              min="0"
              step="0.01"
              value={unitCost}
              onChange={(e) => setUnitCost(e.target.value)}
              placeholder="Ej. 24.50"
              className="w-full px-3 py-2 sm-input font-mono text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#69645C] mb-1.5">Proveedor</label>
            <input
              value={supplier}
              onChange={(e) => setSupplier(e.target.value)}
              placeholder="Nombre del proveedor"
              className="w-full px-3 py-2 sm-input text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#69645C] mb-1.5">
              Factura o remisión
            </label>
            <input
              value={documentRef}
              onChange={(e) => setDocumentRef(e.target.value)}
              placeholder="Ej. FAC-00124"
              className="w-full px-3 py-2 sm-input font-mono text-sm"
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
          <OctagonButton type="submit" disabled={saving}>
            {saving ? 'Guardando...' : 'Guardar entrada'}
          </OctagonButton>
        </div>
      </form>
    </Modal>
  );
}

export function StockAdjustModal({
  target,
  onClose,
  onAdjusted,
}: {
  target: { product: ProductDTO; batch: ProductBatchDTO } | null;
  onClose: () => void;
  onAdjusted: () => void;
}) {
  const [newQuantity, setNewQuantity] = useState(0);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!target) return;
    setNewQuantity(target.batch.currentQty);
    setReason('');
    setError(null);
  }, [target]);

  if (!target) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      await api.inventory.stockAdjustment({
        productId: target.product.id,
        batchId: target.batch.id,
        newQuantity,
        reason: reason.trim(),
      });
      onAdjusted();
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Error al ajustar existencia.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={Boolean(target)}
      onClose={onClose}
      title={`Ajustar lote ${target.batch.lotNumber}`}
      subtitle={target.product.name}
      maxWidth="max-w-md"
    >
      <form onSubmit={handleSubmit} className="space-y-3.5">
        <div className="p-3 rounded-xl bg-[#FAF9F6] border border-[#E6E2D9] text-xs flex justify-between">
          <span className="text-[#69645C]">Existencia registrada actualmente:</span>
          <strong className="text-[#171614]">
            {formatQtyWithUnit(target.batch.currentQty, target.product.unit)}
          </strong>
        </div>

        <div>
          <label className="block text-xs font-semibold text-[#3C3934] mb-1.5">
            Existencia física real en bodega ({target.product.unit}) *
          </label>
          <input
            type="number"
            min="0"
            step="any"
            required
            value={newQuantity}
            onChange={(e) => setNewQuantity(Number(e.target.value))}
            className="w-full px-3 py-2 sm-input font-mono text-sm font-bold"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-[#3C3934] mb-1.5">
            Motivo del ajuste *
          </label>
          <textarea
            rows={3}
            required
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Ej. Conteo físico mensual; ajuste por medición en probeta..."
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
          <OctagonButton type="submit" disabled={saving}>
            {saving ? 'Guardando...' : 'Guardar ajuste'}
          </OctagonButton>
        </div>
      </form>
    </Modal>
  );
}
