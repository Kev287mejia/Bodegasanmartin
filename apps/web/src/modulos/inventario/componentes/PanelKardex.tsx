import React from 'react';
import { Pencil, SlidersHorizontal, Trash2, X } from 'lucide-react';
import { PERMISSIONS } from '@sanmartin/shared';
import type { KardexEntryDTO, ProductBatchDTO, ProductDTO } from '../../../servicios';
import { useAuth } from '../../../contextos/SesionContexto';
import {
  formatCurrencyUsd,
  formatDateShort,
  formatDateTime,
  formatDaysRemaining,
  formatLocationCompact,
  formatMovementType,
  formatQty,
  formatQtyWithUnit,
  formatUnitHuman,
} from '../../../utilidades/formato';
import { StatusBadge } from '../../../componentes/interfaz/Primitivos';

interface KardexDrawerProps {
  data: {
    product: ProductDTO;
    batches: ProductBatchDTO[];
    ledger: KardexEntryDTO[];
  } | null;
  onClose: () => void;
  onEditProduct: () => void;
  onOpenStockEntry: () => void;
  onSelectBatchAdjust: (batch: ProductBatchDTO) => void;
  onSelectBatchWriteoff: (batch: ProductBatchDTO) => void;
}

function movementBadgeTone(
  type: KardexEntryDTO['movementType']
): 'red' | 'amber' | 'green' {
  if (
    type === 'SALIDA' ||
    type === 'SALIDA_REQUISA' ||
    type === 'BAJA_MERMA' ||
    type === 'AJUSTE_NEGATIVO'
  ) {
    return 'red';
  }
  if (type === 'REVERSION_ELIMINACION' || type === 'DEVOLUCION_REQUISA') {
    return 'amber';
  }
  return 'green';
}

export function KardexDrawer({
  data,
  onClose,
  onEditProduct,
  onOpenStockEntry,
  onSelectBatchAdjust,
  onSelectBatchWriteoff,
}: KardexDrawerProps) {
  const { can } = useAuth();

  React.useEffect(() => {
    if (!data) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [data, onClose]);

  if (!data) return null;

  const { product, batches, ledger } = data;
  const canManage = can(PERMISSIONS.INVENTORY_MANAGE);
  const canSeePricing = can(PERMISSIONS.PRICING_VIEW);
  const factor = Math.max(0.001, Number(product.presentationFactor ?? 1));

  return (
    <div
      className="fixed inset-0 z-40 bg-black/55 flex justify-end"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Kardex de ${product.name}`}
        className="w-full max-w-2xl bg-white h-full border-l border-[#E6E2D9] flex flex-col shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 bg-[#FAF9F6] border-b border-[#E6E2D9] flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h3 className="font-display text-lg font-bold text-[#171614]">
              {product.name}
            </h3>
            <div className="font-mono text-xs text-[#69645C] mt-0.5 flex flex-wrap items-center gap-x-2">
              <span>
                {product.sku} · {formatLocationCompact(product.locationCode)}
              </span>
              {canSeePricing && product.unitPrice !== null && (
                <span className="text-[#171614] font-semibold">
                  · {formatCurrencyUsd(product.unitPrice)} /{' '}
                  {(product.presentationUnit ?? product.unit).toLowerCase()} · Valor:{' '}
                  {formatCurrencyUsd(product.totalValue ?? 0)}
                </span>
              )}
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {canManage && (
              <button
                onClick={onEditProduct}
                className="px-2.5 py-1.5 rounded-lg border border-[#DCD7CC] bg-white text-xs font-medium text-[#171614] hover:border-[#171614] inline-flex items-center gap-1 cursor-pointer"
              >
                <Pencil className="w-3.5 h-3.5" /> Editar
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar panel de Kardex"
              className="p-2 rounded-lg text-[#69645C] hover:text-[#171614] hover:bg-[#ECE8E0] cursor-pointer transition-colors"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          <div>
            <div className="flex items-center justify-between mb-2">
              <h4 className="font-display text-xs font-extrabold uppercase tracking-widest">
                Lotes físicos en bodega
              </h4>
              {canManage && (
                <button
                  onClick={onOpenStockEntry}
                  className="text-xs font-semibold text-[#E60000] hover:underline cursor-pointer"
                >
                  + Registrar entrada
                </button>
              )}
            </div>
            <div className="border border-[#DCD9D0] divide-y divide-[#EAE7DF]">
              {batches.map((b) => {
                const isExpired = b.daysRemaining !== null && b.daysRemaining < 0;
                const isSoon =
                  b.daysRemaining !== null && b.daysRemaining >= 0 && b.daysRemaining <= 30;
                const lotValueUsd =
                  b.unitCost !== null ? (b.currentQty / factor) * b.unitCost : 0;

                return (
                  <div
                    key={b.id}
                    className="p-3.5 flex items-center justify-between gap-3 text-xs"
                  >
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <strong className="font-mono text-[#0C0C0E]">
                          Lote {b.lotNumber}
                        </strong>
                        {b.expiryDate && (
                          <StatusBadge tone={isExpired ? 'red' : isSoon ? 'amber' : 'neutral'}>
                            {isExpired
                              ? formatDaysRemaining(b.daysRemaining)
                              : `Vence ${formatDateShort(b.expiryDate)}`}
                          </StatusBadge>
                        )}
                      </div>
                      <div className="text-[11px] text-[#52525B] mt-1">
                        Ubicación <span className="font-mono">{b.locationCode}</span>
                        {b.supplier ? ` · ${b.supplier}` : ''}
                        {b.documentRef ? ` · Doc: ${b.documentRef}` : ''}
                        {canSeePricing && b.unitCost !== null && (
                          <span className="font-mono font-semibold text-[#171614]">
                            {' '}
                            · {formatCurrencyUsd(lotValueUsd)}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <div className="text-right">
                        <div className="font-bold text-sm text-[#0C0C0E] tabular-nums">
                          {formatQtyWithUnit(b.currentQty, product.unit)}
                        </div>
                        <div className="text-[11px] text-[#52525B]">
                          de {formatQty(b.initialQty)} iniciales
                        </div>
                      </div>
                      {canManage && (
                        <div className="flex items-center gap-1">
                          <button
                            onClick={() => onSelectBatchAdjust(b)}
                            title="Ajustar existencia física"
                            className="p-1.5 rounded-lg border border-[#DCD7CC] hover:border-[#171614] cursor-pointer"
                          >
                            <SlidersHorizontal className="w-3.5 h-3.5" />
                          </button>
                          {b.currentQty > 0 && (
                            <button
                              onClick={() => onSelectBatchWriteoff(b)}
                              title="Dar de baja por vencimiento o merma"
                              className="p-1.5 rounded-lg border border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C] hover:bg-[#DC141A] hover:text-white cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div>
            <h4 className="font-display text-xs font-extrabold uppercase tracking-widest mb-2">
              Entradas y salidas del producto
            </h4>
            <div className="border border-[#DCD9D0] divide-y divide-[#EAE7DF]">
              {ledger.map((row) => (
                <div
                  key={row.id}
                  className="p-3.5 text-xs flex items-start justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <StatusBadge tone={movementBadgeTone(row.movementType)}>
                        {formatMovementType(row.movementType)}
                      </StatusBadge>
                      {row.referenceFolio && (
                        <span className="font-mono font-bold text-[#0C0C0E]">
                          {row.referenceFolio}
                        </span>
                      )}
                      {row.lotNumber !== '—' && (
                        <span className="text-[11px] text-[#52525B]">
                          Lote {row.lotNumber}
                        </span>
                      )}
                    </div>
                    <div className="text-[#3F3F46] mt-1">{row.reason}</div>
                    <div className="text-[11px] text-[#52525B] mt-0.5">
                      {row.performedByName} · {formatDateTime(row.performedAt)}
                    </div>
                  </div>
                  <div className="text-right shrink-0 tabular-nums">
                    <div
                      className={
                        row.quantityDelta > 0
                          ? 'font-bold text-sm text-[#15803D]'
                          : 'font-bold text-sm text-[#B91C1C]'
                      }
                    >
                      {row.quantityDelta > 0 ? '+' : ''}
                      {formatQty(row.quantityDelta)}{' '}
                      {formatUnitHuman(product.unit, row.quantityDelta)}
                    </div>
                    <div className="text-[11px] text-[#52525B]">
                      Saldo: {formatQty(row.balanceBefore)} → {formatQty(row.balanceAfter)}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
