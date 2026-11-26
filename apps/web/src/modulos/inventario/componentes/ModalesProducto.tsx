import React, { useEffect, useState } from 'react';
import {
  CATEGORY_LABELS,
  PRODUCT_CATEGORIES,
  PRODUCT_UNITS,
  type ProductCategory,
  type ProductUnit,
} from '@sanmartin/shared';
import { api, ApiError, type ProductDTO } from '../../../servicios';
import { Modal, OctagonButton } from '../../../componentes/interfaz/Primitivos';

interface LocationOption {
  id: string;
  code: string;
  zoneName?: string;
}

const DEFAULT_NEW_PRODUCT = {
  sku: '',
  barcode: '',
  name: '',
  description: '',
  category: 'FARMACIA_VETERINARIA' as ProductCategory,
  unit: 'ML' as ProductUnit,
  presentationUnit: 'FRASCO' as ProductUnit,
  presentationFactor: 500,
  unitPrice: 0,
  minStock: 1000,
  maxStock: 10000,
  defaultLocationId: '',
  requiresLotExpiry: true,
  initialStock: 0,
  initialLotNumber: '',
  initialExpiryDate: '',
  initialSupplier: '',
  initialDocumentRef: '',
};

export function NewProductModal({
  open,
  locations,
  onClose,
  onCreated,
}: {
  open: boolean;
  locations: LocationOption[];
  onClose: () => void;
  onCreated: () => void;
}) {
  const [form, setForm] = useState(DEFAULT_NEW_PRODUCT);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      await api.inventory.createProduct({
        ...form,
        defaultLocationId: form.defaultLocationId || locations[0]?.id,
      });
      setForm(DEFAULT_NEW_PRODUCT);
      onCreated();
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Error al registrar el producto.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Nuevo producto"
      subtitle="Registra el insumo en el catálogo y su equivalencia por presentación."
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-[#3C3934] mb-1.5">
              Código del producto *
            </label>
            <input
              required
              value={form.sku}
              onChange={(e) => setForm({ ...form, sku: e.target.value.toUpperCase() })}
              placeholder="Ej. VET-ANT-100"
              className="w-full px-3 py-2 sm-input font-mono text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#69645C] mb-1.5">
              Código de barras
            </label>
            <input
              value={form.barcode}
              onChange={(e) => setForm({ ...form, barcode: e.target.value })}
              placeholder="Opcional"
              className="w-full px-3 py-2 sm-input font-mono text-sm"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-[#3C3934] mb-1.5">
            Nombre del producto *
          </label>
          <input
            required
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            placeholder="Ej. Penicilina Benzatínica 100 ml"
            className="w-full px-3 py-2 sm-input text-sm"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-[#3C3934] mb-1.5">
              Categoría
            </label>
            <select
              value={form.category}
              onChange={(e) => {
                const cat = e.target.value as ProductCategory;
                setForm({
                  ...form,
                  category: cat,
                  ...(cat !== 'FARMACIA_VETERINARIA'
                    ? { unit: 'UND', presentationUnit: 'UND', presentationFactor: 1 }
                    : {}),
                });
              }}
              className="w-full px-2.5 py-2 sm-input text-xs"
            >
              {PRODUCT_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {CATEGORY_LABELS[c]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#3C3934] mb-1.5">
              Ubicación en almacén
            </label>
            <select
              required
              value={form.defaultLocationId || locations[0]?.id || ''}
              onChange={(e) => setForm({ ...form, defaultLocationId: e.target.value })}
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

        <div className="p-3 rounded-xl bg-[#FAF9F6] border border-[#E6E2D9] grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-[11px] font-semibold text-[#3C3934] mb-1">
              Unidad base
            </label>
            <select
              value={form.unit}
              onChange={(e) => setForm({ ...form, unit: e.target.value as ProductUnit })}
              className="w-full px-2.5 py-2 sm-input bg-white text-xs font-semibold"
            >
              {PRODUCT_UNITS.map((u) => (
                <option key={u} value={u}>
                  {u}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-[#3C3934] mb-1">
              Presentación
            </label>
            <select
              value={form.presentationUnit}
              onChange={(e) =>
                setForm({ ...form, presentationUnit: e.target.value as ProductUnit })
              }
              className="w-full px-2.5 py-2 sm-input bg-white text-xs"
            >
              {PRODUCT_UNITS.map((u) => (
                <option key={u} value={u}>
                  {u}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-[#3C3934] mb-1">
              Factor ({form.unit} por {form.presentationUnit})
            </label>
            <input
              type="number"
              min="0.001"
              step="any"
              value={form.presentationFactor}
              onChange={(e) => setForm({ ...form, presentationFactor: Number(e.target.value) })}
              className="w-full px-3 py-2 sm-input bg-white font-mono text-xs font-bold"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 items-end">
          <div>
            <label className="block text-xs font-semibold text-[#3C3934] mb-1.5">
              Precio / {form.presentationUnit.toLowerCase()} (US$)
            </label>
            <input
              type="number"
              min="0"
              step="0.01"
              value={form.unitPrice}
              onChange={(e) => setForm({ ...form, unitPrice: Number(e.target.value) })}
              className="w-full px-3 py-2 sm-input font-mono text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#3C3934] mb-1.5">
              Mínimo ({form.unit})
            </label>
            <input
              type="number"
              min="0"
              value={form.minStock}
              onChange={(e) => setForm({ ...form, minStock: Number(e.target.value) })}
              className="w-full px-3 py-2 sm-input font-mono text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#3C3934] mb-1.5">
              Máximo ({form.unit})
            </label>
            <input
              type="number"
              min="0"
              value={form.maxStock}
              onChange={(e) => setForm({ ...form, maxStock: Number(e.target.value) })}
              className="w-full px-3 py-2 sm-input font-mono text-sm"
            />
          </div>
          <label className="flex items-center gap-2 py-2.5 text-xs text-[#3C3934] cursor-pointer">
            <input
              type="checkbox"
              checked={form.requiresLotExpiry}
              onChange={(e) => setForm({ ...form, requiresLotExpiry: e.target.checked })}
            />
            Vencimiento
          </label>
        </div>

        <div className="p-4 rounded-xl bg-[#FAF9F6] border border-[#E6E2D9] space-y-3">
          <div className="text-xs font-semibold text-[#3C3934]">
            Existencia inicial en {form.unit} (opcional)
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div>
              <label className="block text-[11px] text-[#69645C] mb-1">
                Cantidad inicial ({form.unit})
              </label>
              <input
                type="number"
                min="0"
                step="any"
                value={form.initialStock}
                onChange={(e) => setForm({ ...form, initialStock: Number(e.target.value) })}
                className="w-full px-3 py-2 sm-input bg-white font-mono text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] text-[#69645C] mb-1">Número de lote</label>
              <input
                placeholder="Ej. LOT-2026-01"
                value={form.initialLotNumber}
                onChange={(e) => setForm({ ...form, initialLotNumber: e.target.value })}
                className="w-full px-3 py-2 sm-input bg-white font-mono text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] text-[#69645C] mb-1">Vencimiento</label>
              <input
                type="date"
                value={form.initialExpiryDate}
                onChange={(e) => setForm({ ...form, initialExpiryDate: e.target.value })}
                className="w-full px-3 py-2 sm-input bg-white text-xs"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <input
              placeholder="Proveedor (opcional)"
              value={form.initialSupplier}
              onChange={(e) => setForm({ ...form, initialSupplier: e.target.value })}
              className="w-full px-3 py-2 sm-input bg-white text-xs"
            />
            <input
              placeholder="Factura / documento (opcional)"
              value={form.initialDocumentRef}
              onChange={(e) => setForm({ ...form, initialDocumentRef: e.target.value })}
              className="w-full px-3 py-2 sm-input bg-white font-mono text-xs"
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
            {saving ? 'Guardando...' : 'Guardar producto'}
          </OctagonButton>
        </div>
      </form>
    </Modal>
  );
}

export function EditProductModal({
  product,
  locations,
  onClose,
  onUpdated,
}: {
  product: ProductDTO | null;
  locations: LocationOption[];
  onClose: () => void;
  onUpdated: () => void;
}) {
  const [name, setName] = useState('');
  const [barcode, setBarcode] = useState('');
  const [category, setCategory] = useState<ProductCategory>('FARMACIA_VETERINARIA');
  const [unit, setUnit] = useState<ProductUnit>('UND');
  const [presentationUnit, setPresentationUnit] = useState<ProductUnit>('UND');
  const [presentationFactor, setPresentationFactor] = useState(1);
  const [unitPrice, setUnitPrice] = useState(0);
  const [minStock, setMinStock] = useState(0);
  const [maxStock, setMaxStock] = useState(0);
  const [defaultLocationId, setDefaultLocationId] = useState('');
  const [requiresLotExpiry, setRequiresLotExpiry] = useState(true);
  const [isActive, setIsActive] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!product) return;
    setName(product.name);
    setBarcode(product.barcode ?? '');
    setCategory(product.category);
    setUnit(product.unit);
    setPresentationUnit(product.presentationUnit ?? product.unit);
    setPresentationFactor(product.presentationFactor ?? 1);
    setUnitPrice(product.unitPrice ?? 0);
    setMinStock(product.minStock);
    setMaxStock(product.maxStock);
    setDefaultLocationId(product.defaultLocationId);
    setRequiresLotExpiry(product.requiresLotExpiry);
    setIsActive(product.isActive);
    setError(null);
  }, [product]);

  if (!product) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      await api.inventory.updateProduct(product.id, {
        name,
        barcode,
        category,
        unit,
        presentationUnit,
        presentationFactor,
        unitPrice,
        minStock,
        maxStock,
        defaultLocationId,
        requiresLotExpiry,
        isActive,
      });
      onUpdated();
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo actualizar el producto.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={Boolean(product)}
      onClose={onClose}
      title="Editar producto"
      subtitle={product.sku}
      maxWidth="max-w-lg"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-xs font-semibold text-[#3C3934] mb-1.5">Nombre *</label>
          <input
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full px-3 py-2 sm-input text-sm"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-[#69645C] mb-1.5">
              Código de barras
            </label>
            <input
              value={barcode}
              onChange={(e) => setBarcode(e.target.value)}
              className="w-full px-3 py-2 sm-input font-mono text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#3C3934] mb-1.5">
              Ubicación
            </label>
            <select
              value={defaultLocationId}
              onChange={(e) => setDefaultLocationId(e.target.value)}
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

        <div>
          <label className="block text-xs font-semibold text-[#3C3934] mb-1.5">Categoría</label>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value as ProductCategory)}
            className="w-full px-2.5 py-2 sm-input text-xs"
          >
            {PRODUCT_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {CATEGORY_LABELS[c]}
              </option>
            ))}
          </select>
        </div>

        <div className="p-3 rounded-xl bg-[#FAF9F6] border border-[#E6E2D9] grid grid-cols-3 gap-2.5">
          <div>
            <label className="block text-[11px] font-semibold text-[#3C3934] mb-1">
              Unidad Base
            </label>
            <select
              value={unit}
              onChange={(e) => setUnit(e.target.value as ProductUnit)}
              className="w-full px-2 py-2 sm-input bg-white text-xs font-semibold"
            >
              {PRODUCT_UNITS.map((u) => (
                <option key={u} value={u}>
                  {u}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-[#3C3934] mb-1">
              Presentación
            </label>
            <select
              value={presentationUnit}
              onChange={(e) => setPresentationUnit(e.target.value as ProductUnit)}
              className="w-full px-2 py-2 sm-input bg-white text-xs"
            >
              {PRODUCT_UNITS.map((u) => (
                <option key={u} value={u}>
                  {u}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-[#3C3934] mb-1">
              Factor ({unit})
            </label>
            <input
              type="number"
              min="0.001"
              step="any"
              value={presentationFactor}
              onChange={(e) => setPresentationFactor(Number(e.target.value))}
              className="w-full px-2.5 py-2 sm-input bg-white font-mono text-xs font-bold"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 items-end">
          <div>
            <label className="block text-xs font-semibold text-[#3C3934] mb-1.5">
              Precio unit. (US$)
            </label>
            <input
              type="number"
              min="0"
              step="0.01"
              value={unitPrice}
              onChange={(e) => setUnitPrice(Number(e.target.value))}
              className="w-full px-3 py-2 sm-input font-mono text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#3C3934] mb-1.5">Mínimo</label>
            <input
              type="number"
              min="0"
              value={minStock}
              onChange={(e) => setMinStock(Number(e.target.value))}
              className="w-full px-3 py-2 sm-input font-mono text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#3C3934] mb-1.5">Máximo</label>
            <input
              type="number"
              min="0"
              value={maxStock}
              onChange={(e) => setMaxStock(Number(e.target.value))}
              className="w-full px-3 py-2 sm-input font-mono text-sm"
            />
          </div>
          <label className="flex items-center gap-2 py-2.5 text-xs text-[#3C3934] cursor-pointer">
            <input
              type="checkbox"
              checked={requiresLotExpiry}
              onChange={(e) => setRequiresLotExpiry(e.target.checked)}
            />
            Vencimiento
          </label>
        </div>

        <label className="flex items-center gap-2 p-3 rounded-xl bg-[#FAF9F6] border border-[#E6E2D9] text-xs text-[#3C3934] cursor-pointer">
          <input
            type="checkbox"
            checked={!isActive}
            onChange={(e) => setIsActive(!e.target.checked)}
          />
          Archivar producto (deja de aparecer en salidas pero conserva su historial)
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
            {saving ? 'Guardando...' : 'Guardar cambios'}
          </OctagonButton>
        </div>
      </form>
    </Modal>
  );
}
