import React, { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { Search, Package, FileText, MapPin, ArrowRight } from 'lucide-react';
import { api } from '../../servicios';
import { formatQtyWithUnit } from '../../utilidades/formato';

export function CommandPalette({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const navigate = useNavigate();

  const productsQuery = useQuery({
    queryKey: ['cmd-products'],
    queryFn: () => api.inventory.products(),
    enabled: open,
  });

  const remissionsQuery = useQuery({
    queryKey: ['cmd-remissions'],
    queryFn: () => api.remissions.list({ status: 'ACTIVA' }),
    enabled: open,
  });

  useEffect(() => {
    if (!open) {
      setQuery('');
      setActiveIndex(0);
    }
  }, [open]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const prods = (productsQuery.data?.items ?? [])
      .filter((p) => {
        if (!q) return true;
        return (
          p.sku.toLowerCase().includes(q) ||
          p.name.toLowerCase().includes(q) ||
          p.locationCode.toLowerCase().includes(q) ||
          (p.barcode ?? '').includes(q)
        );
      })
      .slice(0, 6);

    const rems = (remissionsQuery.data?.items ?? [])
      .filter((r) => {
        if (!q) return true;
        return (
          r.folio.toLowerCase().includes(q) ||
          r.recipientName.toLowerCase().includes(q) ||
          r.issuedByName.toLowerCase().includes(q)
        );
      })
      .slice(0, 4);

    return { prods, rems };
  }, [query, productsQuery.data, remissionsQuery.data]);

  const totalItems = results.prods.length + results.rems.length;

  useEffect(() => {
    setActiveIndex(0);
  }, [query, open]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (totalItems === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % totalItems);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (prev - 1 + totalItems) % totalItems);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (activeIndex < results.prods.length) {
        void navigate({ to: '/inventario' });
      } else {
        void navigate({ to: '/remisiones' });
      }
      onClose();
    }
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/65 flex items-start justify-center pt-[12vh] p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Búsqueda rápida de bodega"
        className="w-full max-w-2xl bg-white border border-[#E6E2D9] rounded-2xl shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        <div className="flex items-center gap-3 px-5 py-4 bg-white border-b border-[#EFECE5]">
          <Search className="w-4 h-4 text-[#DC141A]" aria-hidden="true" />
          <input
            autoFocus
            aria-label="Buscar producto, código, ubicación, lote o folio de remisión"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar producto, código, ubicación, lote o folio de remisión..."
            className="w-full bg-transparent text-sm text-[#171614] placeholder-[#8A847A] focus:outline-none"
          />
          <kbd className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[#F5F3EF] text-[#69645C] border border-[#E6E2D9]">
            ESC
          </kbd>
        </div>

        <div aria-live="polite" className="sr-only">
          {totalItems} resultados encontrados
        </div>

        <div className="max-h-[60vh] overflow-y-auto divide-y divide-[#EAE7DF]">
          <div className="p-2">
            <div className="px-2.5 py-1 text-[10px] font-mono uppercase tracking-[0.15em] text-[#52525B]">
              Insumos en Bodega Finca El Paraíso
            </div>
            {results.prods.length === 0 ? (
              <p className="px-2.5 py-2 text-xs text-zinc-500 font-mono">
                Sin coincidencias en inventario.
              </p>
            ) : (
              results.prods.map((p, idx) => (
                <button
                  type="button"
                  key={p.id}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => {
                    void navigate({ to: '/inventario' });
                    onClose();
                  }}
                  className={`w-full flex items-center justify-between gap-3 px-2.5 py-2 rounded-lg text-left transition-colors cursor-pointer ${
                    activeIndex === idx ? 'bg-[#FAF8F4]' : 'hover:bg-[#FAF8F4]'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Package className="w-4 h-4 text-[#E60000] shrink-0" aria-hidden="true" />
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#0C0C0E] truncate">
                        {p.name}
                      </div>
                      <div className="text-[11px] font-mono text-[#52525B] flex items-center gap-2">
                        <span>{p.sku}</span>
                        <span>·</span>
                        <span className="inline-flex items-center gap-0.5">
                          <MapPin className="w-3 h-3" aria-hidden="true" /> {p.locationCode}
                        </span>
                      </div>
                    </div>
                  </div>
                  <div className="text-right text-xs shrink-0">
                    <div className="font-bold text-[#0C0C0E]">
                      {formatQtyWithUnit(p.totalStock, p.unit)}
                    </div>
                  </div>
                </button>
              ))
            )}
          </div>

          <div className="p-2">
            <div className="px-2.5 py-1 text-[10px] font-mono uppercase tracking-[0.15em] text-[#52525B]">
              Remisiones de Salida Recientes
            </div>
            {results.rems.length === 0 ? (
              <p className="px-2.5 py-2 text-xs text-zinc-500 font-mono">
                Sin coincidencias en remisiones.
              </p>
            ) : (
              results.rems.map((r, rIdx) => {
                const flatIdx = results.prods.length + rIdx;
                return (
                  <button
                    type="button"
                    key={r.id}
                    onMouseEnter={() => setActiveIndex(flatIdx)}
                    onClick={() => {
                      void navigate({ to: '/remisiones' });
                      onClose();
                    }}
                    className={`w-full flex items-center justify-between gap-3 px-2.5 py-2 rounded-lg text-left transition-colors cursor-pointer ${
                      activeIndex === flatIdx ? 'bg-[#FAF8F4]' : 'hover:bg-[#FAF8F4]'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <FileText className="w-4 h-4 text-[#0C0C0E] shrink-0" aria-hidden="true" />
                      <div className="min-w-0">
                        <div className="text-xs font-mono font-bold text-[#0C0C0E]">
                          {r.folio}
                        </div>
                        <div className="text-xs text-[#52525B] truncate">
                          Entregó: {r.issuedByName} · Retiró: {r.recipientName}
                        </div>
                      </div>
                    </div>
                    <ArrowRight className="w-4 h-4 text-zinc-400 shrink-0" aria-hidden="true" />
                  </button>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
