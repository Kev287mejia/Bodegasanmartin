import React, { useMemo, useState } from 'react';
import { Printer, Receipt, Trash2, RotateCcw, X, MapPin, FileSpreadsheet } from 'lucide-react';
import {
  DELETION_CATEGORY_LABELS,
  PERMISSIONS,
  REMISSION_AREA_FORMATS,
  type DeletionCategory,
} from '@sanmartin/shared';
import { api, type RemissionDTO } from '../../../servicios';
import { useAuth } from '../../../contextos/SesionContexto';
import {
  formatDateShort,
  formatDateTime,
  formatLocationCompact,
  formatQty,
  formatQtyWithUnit,
} from '../../../utilidades/formato';
import { OctagonButton, StatusBadge } from '../../../componentes/interfaz/Primitivos';
import { agruparTalonariosPorArea } from '../../../utilidades/talonarios';

export function RemissionDetailDrawer({
  remission,
  onClose,
  onRequestReturn,
  onRequestDelete,
}: {
  remission: RemissionDTO | null;
  onClose: () => void;
  onRequestReturn?: (remission: RemissionDTO) => void;
  onRequestDelete?: (remission: RemissionDTO) => void;
}) {
  const { can } = useAuth();
  const [areaFormatId, setAreaFormatId] = useState<string>(
    REMISSION_AREA_FORMATS?.[0]?.id ?? 'VET_SANIDAD'
  );

  const areaGroups = useMemo(() => agruparTalonariosPorArea(), []);

  React.useEffect(() => {
    if (!remission) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [remission, onClose]);

  if (!remission) return null;

  const isDeleted = remission.status === 'ELIMINADA';
  const hasPendingReturnable = remission.items.some(
    (it) => it.quantity - (it.returnedQty ?? 0) > 0
  );

  return (
    <div
      className="fixed inset-0 z-40 bg-black/55 flex justify-end"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Detalle de remisión ${remission.folio}`}
        className="w-full max-w-2xl bg-white h-full border-l-2 border-[#0C0C0E] flex flex-col shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 bg-[#FAF9F6] border-b border-[#E6E2D9] flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <span className="font-mono text-base font-bold text-[#171614]">
              {remission.folio}
            </span>
            <StatusBadge tone={isDeleted ? 'red' : 'green'}>
              {isDeleted ? 'Eliminada' : 'Activa'}
            </StatusBadge>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar detalle de remisión"
            className="p-2 rounded-lg text-[#69645C] hover:text-[#171614] hover:bg-[#ECE8E0] cursor-pointer transition-colors"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="px-6 py-3 bg-white border-b border-[#EFECE5] flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <a
              href={api.remissions.pdfUrl(remission.id, 'carta')}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#171614] text-white text-xs font-semibold hover:bg-[#2C2A27]"
            >
              <Printer className="w-3.5 h-3.5 text-[#DC141A]" /> Imprimir Carta
            </a>
            <a
              href={api.remissions.pdfUrl(remission.id, 'ticket80')}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white border border-[#D8D3C8] text-[#171614] text-xs font-semibold hover:border-[#171614]"
            >
              <Receipt className="w-3.5 h-3.5" /> Ticket 80mm
            </a>
            <div className="inline-flex items-center rounded-lg border border-[#D8D3C8] bg-[#FAF9F6] overflow-hidden">
              <select
                value={areaFormatId}
                onChange={(e) => setAreaFormatId(e.target.value)}
                aria-label="Formato de talonario por área"
                className="bg-transparent px-2.5 py-1.5 text-xs font-medium text-[#171614] focus:outline-none max-w-[200px]"
              >
                {areaGroups.map(([areaName, list]) => (
                  <optgroup key={areaName} label={areaName}>
                    {list.map((fmt) => (
                      <option key={fmt.id} value={fmt.id}>
                        {fmt.title}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
              <a
                href={api.remissions.pdfUrl(remission.id, areaFormatId)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#171614] text-white text-xs font-semibold hover:bg-[#2C2A27] border-l border-[#D8D3C8] shrink-0"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" /> Talonario
              </a>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!isDeleted &&
              hasPendingReturnable &&
              can(PERMISSIONS.REMISSION_RETURN) &&
              onRequestReturn && (
                <OctagonButton
                  variant="outline"
                  size="sm"
                  onClick={() => onRequestReturn(remission)}
                >
                  <RotateCcw className="w-3.5 h-3.5" /> Devolución parcial
                </OctagonButton>
              )}
            {!isDeleted && can(PERMISSIONS.REMISSION_DELETE) && onRequestDelete && (
              <OctagonButton
                variant="danger"
                size="sm"
                onClick={() => onRequestDelete(remission)}
              >
                <Trash2 className="w-3.5 h-3.5" /> Eliminar Remisión
              </OctagonButton>
            )}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {isDeleted && (
            <div className="p-4 bg-[#FEF2F2] border border-[#FECACA] space-y-1.5 text-xs">
              <div className="font-bold text-[#B91C1C]">
                Remisión eliminada — productos devueltos a bodega
              </div>
              <div className="text-[#0C0C0E]">
                Eliminada por <strong>{remission.deletedByName}</strong> el{' '}
                {formatDateTime(remission.deletedAt)}
              </div>
              {remission.deletionCategory && (
                <div className="text-[#52525B]">
                  Motivo:{' '}
                  {DELETION_CATEGORY_LABELS[remission.deletionCategory as DeletionCategory] ??
                    remission.deletionCategory}
                </div>
              )}
              <div className="text-[#7F1D1D] bg-white p-2.5 border border-[#FECACA]">
                {remission.deletionReason}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="p-3.5 border border-[#DCD9D0] bg-[#FAF9F6]">
              <div className="text-[11px] font-semibold text-[#52525B]">Entregado por</div>
              <div className="mt-1 font-display font-bold text-sm text-[#0C0C0E]">
                {remission.issuedByName}
              </div>
              <div className="text-xs text-[#52525B] mt-0.5">
                {formatDateTime(remission.issuedAt)}
              </div>
            </div>

            <div className="p-3.5 border border-[#DCD9D0] bg-[#FAF9F6]">
              <div className="text-[11px] font-semibold text-[#52525B]">
                Retirado por / Destino
              </div>
              <div className="mt-1 font-display font-bold text-sm text-[#0C0C0E]">
                {remission.recipientName}
              </div>
              <div className="text-xs text-[#52525B] mt-0.5">
                {remission.recipientIdDoc ? `Doc: ${remission.recipientIdDoc} · ` : ''}
                {remission.destinationLabel}
              </div>
            </div>
          </div>

          {remission.notes && (
            <div className="p-3 border border-[#DCD9D0] text-xs text-[#3F3F46] bg-white">
              <span className="font-semibold text-[#0C0C0E] mr-1.5">Nota:</span>
              {remission.notes}
            </div>
          )}

          <div>
            <h4 className="font-display text-xs font-bold uppercase tracking-widest text-[#0C0C0E] mb-2">
              Productos ({remission.items.length})
            </h4>
            <div className="border border-[#DCD9D0] divide-y divide-[#EAE7DF]">
              {remission.items.map((item) => (
                <div key={item.id} className="p-3.5 flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[#0C0C0E]">
                      {item.productNameSnapshot}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#52525B]">
                      <span>Lote {item.lotNumberSnapshot}</span>
                      {item.expiryDateSnapshot && (
                        <span>Vence {formatDateShort(item.expiryDateSnapshot)}</span>
                      )}
                      <span className="inline-flex items-center gap-0.5 font-mono text-[11px]">
                        <MapPin className="w-3 h-3 text-[#DC141A]" />{' '}
                        {formatLocationCompact(item.locationCodeSnapshot)}
                      </span>
                    </div>
                    <div className="mt-1 text-[11px] text-zinc-500">
                      Existencia: de {formatQty(item.stockBefore)} pasó a{' '}
                      {formatQty(item.stockAfter)}
                      {(item.returnedQty ?? 0) > 0 && (
                        <span className="ml-2 font-semibold text-[#047857]">
                          · Devuelto: {formatQtyWithUnit(item.returnedQty!, item.unitSnapshot)}
                        </span>
                      )}
                    </div>
                    {item.itemNote && (
                      <div className="mt-1.5 px-2.5 py-1 bg-[#FAF9F6] border-l-2 border-[#E60000] text-xs text-[#3F3F46]">
                        <span className="font-semibold text-[#0C0C0E]">Obs:</span> {item.itemNote}
                      </div>
                    )}
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-sm font-bold text-[#0C0C0E] tabular-nums">
                      {formatQtyWithUnit(item.quantity, item.unitSnapshot)}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {remission.returns && remission.returns.length > 0 && (
            <div>
              <h4 className="font-display text-xs font-bold uppercase tracking-widest text-[#171614] mb-2">
                Devoluciones parciales ({remission.returns.length})
              </h4>
              <div className="rounded-xl border border-[#A7F3D0] bg-[#ECFDF5]/60 divide-y divide-[#A7F3D0]">
                {remission.returns.map((ret) => (
                  <div key={ret.id} className="p-3.5 text-xs space-y-1">
                    <div className="font-semibold text-[#047857]">
                      Devuelto por {ret.returnedByName} · Recibió {ret.receivedByName} (
                      {formatDateTime(ret.returnedAt)})
                    </div>
                    <div className="text-[#3F3F46]">{ret.reason}</div>
                    <div className="flex flex-wrap gap-2 pt-1">
                      {ret.itemsSnapshot.map((it, idx) => (
                        <span
                          key={idx}
                          className="px-2 py-0.5 rounded bg-white border border-[#A7F3D0] text-[#047857] font-medium"
                        >
                          +{formatQtyWithUnit(it.quantityReturned, it.unit)} · {it.productName}
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {remission.recipientSignature && (
            <div>
              <h4 className="font-display text-xs font-bold uppercase tracking-widest text-[#171614] mb-2">
                Firma de recepción
              </h4>
              <div
                className="p-3 rounded-xl border border-[#E6E2D9] inline-block"
                style={{ backgroundColor: '#FFFFFF' }}
              >
                <img
                  src={remission.recipientSignature}
                  alt="Firma de quien retiró"
                  className="h-20 object-contain"
                />
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
