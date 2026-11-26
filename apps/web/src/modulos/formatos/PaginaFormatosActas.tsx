import React, { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  FileSpreadsheet,
  FileText,
  History,
  Printer,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import {
  OPERATIONAL_ACTA_FORMATS,
  REMISSION_AREA_FORMATS,
  type OperationalActaFormatDef,
} from '@sanmartin/shared';
import { api, ApiError } from '../../servicios';
import { QUERY_KEYS } from '../../configuracion/claves-consulta';
import { obtenerIniciales } from '../../utilidades/formato';
import { OctagonButton, PageHeader, StatusBadge } from '../../componentes/interfaz/Primitivos';

export function OperationalFormsPage() {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<'bodega' | 'ganado' | 'historial'>('bodega');

  // Filtros en Salidas de Bodega
  const [remissionDateFilter, setRemissionDateFilter] = useState('');
  const [remissionSearch, setRemissionSearch] = useState('');
  const [selectedRemissionId, setSelectedRemissionId] = useState<string>('');
  const [checkedByFormat, setCheckedByFormat] = useState<Record<string, string[]>>({});

  // Estado del formulario de Actas de Ganado y Traslado
  const [activeActaId, setActiveActaId] =
    useState<OperationalActaFormatDef['id']>('GANADO_SALIDAS');
  const [folio, setFolio] = useState('');
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [clause, setClause] = useState('');
  const [location, setLocation] = useState('Finca El Paraíso');
  const [subject, setSubject] = useState('');
  const [headCount, setHeadCount] = useState('');
  const [buyerName, setBuyerName] = useState('');
  const [buyerIdDoc, setBuyerIdDoc] = useState('');
  const [netWeightKg, setNetWeightKg] = useState('');
  const [notes, setNotes] = useState('');
  const [deathEartags, setDeathEartags] = useState(['', '', '', '']);
  const [saleEartags, setSaleEartags] = useState([
    { eartag: '', amount: '' },
    { eartag: '', amount: '' },
    { eartag: '', amount: '' },
    { eartag: '', amount: '' },
  ]);
  const [tableRows, setTableRows] = useState([
    { col1: '', col2: '', col3: '', col4: '', col5: '', col6: '' },
    { col1: '', col2: '', col3: '', col4: '', col5: '', col6: '' },
    { col1: '', col2: '', col3: '', col4: '', col5: '', col6: '' },
    { col1: '', col2: '', col3: '', col4: '', col5: '', col6: '' },
  ]);
  const [generating, setGenerating] = useState(false);
  const [formMsg, setFormMsg] = useState<string | null>(null);
  const [formErr, setFormErr] = useState<string | null>(null);

  // Filtros del Historial de Actas
  const [histFormatId, setHistFormatId] = useState('ALL');
  const [histFrom, setHistFrom] = useState('');
  const [histTo, setHistTo] = useState('');
  const [histSearch, setHistSearch] = useState('');

  const remissionsQ = useQuery({
    queryKey: [...QUERY_KEYS.remissions, 'operational-forms'],
    queryFn: () => api.remissions.list({ limit: '100' }),
  });

  const actasHistoryQ = useQuery({
    queryKey: ['operational-actas', histFormatId, histFrom, histTo, histSearch],
    queryFn: () =>
      api.remissions.listOperationalActas({
        ...(histFormatId !== 'ALL' ? { formatId: histFormatId } : {}),
        ...(histFrom ? { from: histFrom } : {}),
        ...(histTo ? { to: histTo } : {}),
        ...(histSearch.trim() ? { search: histSearch.trim() } : {}),
      }),
  });

  const activeRemissions = useMemo(() => {
    const q = remissionSearch.trim().toLowerCase();
    return (remissionsQ.data?.items ?? []).filter((r) => {
      if (r.status !== 'ACTIVA') return false;
      if (remissionDateFilter) {
        const day = new Date(r.issuedAt).toISOString().slice(0, 10);
        if (day !== remissionDateFilter) return false;
      }
      if (q) {
        const hay = `${r.folio} ${r.destinationLabel} ${r.recipientName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [remissionsQ.data, remissionDateFilter, remissionSearch]);

  const effectiveRemissionId = activeRemissions.some((r) => r.id === selectedRemissionId)
    ? selectedRemissionId
    : activeRemissions[0]?.id || '';

  const toggleCheck = (formatId: string, label: string) => {
    setCheckedByFormat((prev) => {
      const current = prev[formatId] ?? [];
      const next = current.includes(label)
        ? current.filter((x) => x !== label)
        : [...current, label];
      return { ...prev, [formatId]: next };
    });
  };

  const handlePrintActa = async (blank = false) => {
    setFormErr(null);
    setFormMsg(null);
    setGenerating(true);
    try {
      if (blank) {
        const blob = await api.remissions.downloadOperationalActaPdf({ formatId: activeActaId });
        const url = URL.createObjectURL(blob);
        window.open(url, '_blank', 'noopener,noreferrer');
        return;
      }

      const payload = {
        formatId: activeActaId,
        folio: folio.trim() || undefined,
        date: date || undefined,
        clause: clause.trim() || undefined,
        location: location.trim() || undefined,
        subject: subject.trim() || undefined,
        headCount: headCount.trim() || undefined,
        buyerName: buyerName.trim() || undefined,
        buyerIdDoc: buyerIdDoc.trim() || undefined,
        netWeightKg: netWeightKg.trim() || undefined,
        notes: notes.trim() || undefined,
        deathEartags,
        saleEartags,
        rows: tableRows,
      };

      const saved = await api.remissions.createOperationalActa(payload);
      await queryClient.invalidateQueries({ queryKey: ['operational-actas'] });
      setFormMsg(`Acta guardada con consecutivo ${saved.folio}.`);
      setFolio('');
      window.open(api.remissions.operationalActaPdfUrl(saved.id), '_blank', 'noopener,noreferrer');
    } catch (err) {
      setFormErr(err instanceof ApiError ? err.message : 'No se pudo guardar el acta.');
    } finally {
      setGenerating(false);
    }
  };

  const activeActaMeta =
    OPERATIONAL_ACTA_FORMATS.find((f) => f.id === activeActaId) ?? OPERATIONAL_ACTA_FORMATS[0];

  const formatTitleById = useMemo(
    () => new Map(OPERATIONAL_ACTA_FORMATS.map((f) => [f.id, f.title])),
    []
  );

  const hasBodegaFilters = Boolean(remissionDateFilter) || Boolean(remissionSearch.trim());
  const hasHistFilters =
    histFormatId !== 'ALL' || Boolean(histFrom) || Boolean(histTo) || Boolean(histSearch.trim());
  const isRefreshing = remissionsQ.isFetching || actasHistoryQ.isFetching;

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Documentación Oficial"
        title="Formatos y actas"
        description="Impresión de talonarios oficiales por área y registro de actas operativas por fecha y consecutivo."
        actions={
          <OctagonButton
            variant="outline"
            size="sm"
            onClick={() => {
              void remissionsQ.refetch();
              void actasHistoryQ.refetch();
            }}
            disabled={isRefreshing}
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            Actualizar
          </OctagonButton>
        }
      />

      {/* Pestañas segmentadas consistentes */}
      <div className="sm-card !rounded-xl p-2 flex flex-wrap items-center justify-between gap-2">
        <div
          role="tablist"
          aria-label="Secciones de formatos y actas"
          className="inline-flex flex-wrap items-center p-1 rounded-lg bg-[#F3F4F6] border border-[#E5E7EB]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'bodega'}
            onClick={() => setTab('bodega')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md text-xs font-semibold transition-all cursor-pointer ${
              tab === 'bodega'
                ? 'bg-white text-[#111827] shadow-xs'
                : 'text-[#6B7280] hover:text-[#111827]'
            }`}
          >
            <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
            Salidas de Bodega
            <span className="px-1.5 py-0.25 rounded-full bg-[#F3F4F6] text-[#374151] text-[10.5px] tabular-nums">
              {REMISSION_AREA_FORMATS.length}
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={tab === 'ganado'}
            onClick={() => setTab('ganado')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md text-xs font-semibold transition-all cursor-pointer ${
              tab === 'ganado'
                ? 'bg-white text-[#111827] shadow-xs'
                : 'text-[#6B7280] hover:text-[#111827]'
            }`}
          >
            <FileText className="w-3.5 h-3.5" aria-hidden="true" />
            Nueva Acta de Ganado / Traslado
            <span className="px-1.5 py-0.25 rounded-full bg-[#F3F4F6] text-[#374151] text-[10.5px] tabular-nums">
              {OPERATIONAL_ACTA_FORMATS.length}
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={tab === 'historial'}
            onClick={() => setTab('historial')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md text-xs font-semibold transition-all cursor-pointer ${
              tab === 'historial'
                ? 'bg-white text-[#111827] shadow-xs'
                : 'text-[#6B7280] hover:text-[#111827]'
            }`}
          >
            <History className="w-3.5 h-3.5" aria-hidden="true" />
            Historial de Actas
            <span className="px-1.5 py-0.25 rounded-full bg-[#F3F4F6] text-[#374151] text-[10.5px] tabular-nums">
              {actasHistoryQ.data?.total ?? 0}
            </span>
          </button>
        </div>
      </div>

      {tab === 'bodega' && (
        <div className="space-y-4">
          <div className="sm-card !rounded-xl p-4 grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
            <div className="md:col-span-3">
              <label
                htmlFor="forms-rem-date"
                className="block text-[11px] font-semibold text-[#374151] mb-1.5"
              >
                Filtrar por fecha
              </label>
              <input
                id="forms-rem-date"
                type="date"
                value={remissionDateFilter}
                onChange={(e) => setRemissionDateFilter(e.target.value)}
                className="w-full px-3 py-2 sm-input text-xs"
              />
            </div>
            <div className="md:col-span-4">
              <label
                htmlFor="forms-rem-search"
                className="block text-[11px] font-semibold text-[#374151] mb-1.5"
              >
                Buscar por consecutivo o destino
              </label>
              <div className="relative">
                <Search
                  className="w-3.5 h-3.5 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  id="forms-rem-search"
                  value={remissionSearch}
                  onChange={(e) => setRemissionSearch(e.target.value)}
                  placeholder="Ej. REM-FP-2026-00034..."
                  className="w-full pl-8 pr-8 py-2 sm-input text-xs"
                />
                {remissionSearch && (
                  <button
                    type="button"
                    onClick={() => setRemissionSearch('')}
                    aria-label="Limpiar búsqueda"
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-[#6B7280] hover:text-[#111827] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>
            <div className="md:col-span-5 flex items-end gap-2">
              <div className="flex-1 min-w-0">
                <label
                  htmlFor="forms-rem-select"
                  className="block text-[11px] font-semibold text-[#374151] mb-1.5"
                >
                  Remisión a imprimir ({activeRemissions.length})
                </label>
                <select
                  id="forms-rem-select"
                  value={effectiveRemissionId}
                  onChange={(e) => setSelectedRemissionId(e.target.value)}
                  className="w-full px-3 py-2 sm-input text-xs font-medium"
                >
                  {activeRemissions.length === 0 ? (
                    <option value="">Sin remisiones que coincidan con el filtro</option>
                  ) : (
                    activeRemissions.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.folio} · {new Date(r.issuedAt).toLocaleDateString('es-NI')} ·{' '}
                        {r.destinationLabel}
                      </option>
                    ))
                  )}
                </select>
              </div>
              {hasBodegaFilters && (
                <button
                  type="button"
                  onClick={() => {
                    setRemissionDateFilter('');
                    setRemissionSearch('');
                  }}
                  className="px-3 py-2 rounded-lg text-xs font-medium text-[#DC141A] hover:bg-[#FEF2F2] transition-colors cursor-pointer whitespace-nowrap"
                >
                  Limpiar
                </button>
              )}
            </div>
          </div>

          <div className="sm-card !rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#F9FAFB] text-[#6B7280] border-b border-[#E5E7EB] text-[11px] font-semibold uppercase tracking-[0.04em]">
                    <th className="px-4 py-3">Área de inventario</th>
                    <th className="px-4 py-3">Formato oficial</th>
                    <th className="px-4 py-3">Casillas del talonario</th>
                    <th className="px-4 py-3 text-right">Acción</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFECE5] text-xs">
                  {REMISSION_AREA_FORMATS.map((fmt) => {
                    const selectedChecks = checkedByFormat[fmt.id] ?? [];
                    return (
                      <tr key={fmt.id} className="hover:bg-[#F9FAFB] transition-colors">
                        <td className="px-4 py-3.5 text-[#374151] whitespace-nowrap font-semibold">
                          {fmt.inventoryArea}
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="font-semibold text-[13px] text-[#111827]">
                            {fmt.title}
                          </div>
                          <div className="mt-1">
                            <StatusBadge tone={fmt.paperTone === 'cream' ? 'amber' : 'neutral'}>
                              {fmt.paperTone === 'cream' ? 'Papel amarillo' : 'Talonario azul'}
                            </StatusBadge>
                          </div>
                        </td>
                        <td className="px-4 py-3.5">
                          {fmt.checkboxes.length === 0 ? (
                            <span className="text-[#9CA3AF]">—</span>
                          ) : (
                            <div className="flex flex-wrap gap-1.5">
                              {fmt.checkboxes.map((cb) => {
                                const isChecked = selectedChecks.includes(cb);
                                return (
                                  <label
                                    key={cb}
                                    className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-md border text-[11px] font-medium cursor-pointer transition-colors select-none ${
                                      isChecked
                                        ? 'bg-[#FEF2F2] border-[#FECACA] text-[#B91C1C]'
                                        : 'bg-white border-[#E5E7EB] text-[#374151] hover:border-[#D1D5DB]'
                                    }`}
                                  >
                                    <input
                                      type="checkbox"
                                      checked={isChecked}
                                      onChange={() => toggleCheck(fmt.id, cb)}
                                      className="rounded border-[#D1D5DB]"
                                    />
                                    <span>{cb}</span>
                                  </label>
                                );
                              })}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-right whitespace-nowrap">
                          {effectiveRemissionId ? (
                            <a
                              href={api.remissions.pdfUrl(
                                effectiveRemissionId,
                                fmt.id,
                                selectedChecks
                              )}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-[#111827] text-white text-xs font-semibold hover:bg-[#1F2937] transition-colors"
                            >
                              <Printer className="w-3.5 h-3.5" aria-hidden="true" /> Imprimir PDF
                            </a>
                          ) : (
                            <span className="text-[11.5px] text-[#9CA3AF]">Sin remisiones</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {tab === 'ganado' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-4 sm-card !rounded-xl overflow-hidden self-start">
            <div className="px-4 py-3 bg-[#F9FAFB] border-b border-[#E5E7EB] text-[11px] font-semibold uppercase tracking-[0.04em] text-[#6B7280]">
              Seleccione formato ({OPERATIONAL_ACTA_FORMATS.length})
            </div>
            <div className="divide-y divide-[#EFECE5]">
              {OPERATIONAL_ACTA_FORMATS.map((f) => {
                const active = f.id === activeActaId;
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setActiveActaId(f.id)}
                    className={`w-full text-left px-4 py-3.5 transition-colors cursor-pointer border-l-4 ${
                      active
                        ? 'bg-[#F9FAFB] border-l-[#DC141A] text-[#111827]'
                        : 'bg-white border-l-transparent text-[#4B5563] hover:bg-[#F9FAFB]'
                    }`}
                  >
                    <div className="text-[13px] font-semibold text-[#111827]">{f.title}</div>
                    <div className="text-[11.5px] text-[#6B7280] mt-0.5">{f.area}</div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="lg:col-span-8 sm-card !rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E5E7EB] pb-4">
              <div>
                <h3 className="text-[15px] font-bold text-[#111827]">{activeActaMeta.title}</h3>
                <p className="text-xs text-[#6B7280] mt-0.5">{activeActaMeta.description}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <OctagonButton
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={generating}
                  onClick={() => void handlePrintActa(true)}
                >
                  <Printer className="w-3.5 h-3.5" aria-hidden="true" /> En blanco
                </OctagonButton>
                <OctagonButton
                  type="button"
                  variant="primary"
                  size="sm"
                  disabled={generating}
                  onClick={() => void handlePrintActa(false)}
                >
                  <Printer className="w-3.5 h-3.5" aria-hidden="true" />{' '}
                  {generating ? 'Generando...' : 'Guardar y generar PDF'}
                </OctagonButton>
              </div>
            </div>

            {formMsg && (
              <div
                role="status"
                className="px-3.5 py-2.5 rounded-lg bg-[#ECFDF5] border border-[#A7F3D0] text-xs text-[#047857] font-medium"
              >
                {formMsg}
              </div>
            )}
            {formErr && (
              <div
                role="alert"
                className="px-3.5 py-2.5 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#B91C1C] font-medium"
              >
                {formErr}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-[#374151] mb-1">
                  Consecutivo / Folio N°
                </label>
                <input
                  value={folio}
                  onChange={(e) => setFolio(e.target.value)}
                  placeholder="Automático si queda vacío"
                  className="w-full px-3 py-2 sm-input text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#374151] mb-1">
                  Fecha
                </label>
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full px-3 py-2 sm-input text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#374151] mb-1">
                  Lugar / Finca
                </label>
                <input
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  className="w-full px-3 py-2 sm-input text-xs"
                />
              </div>
            </div>

            {activeActaId === 'GANADO_SALIDAS' ? (
              <div className="space-y-4">
                <div>
                  <div className="text-[11px] font-semibold text-[#374151] mb-1.5">
                    Muertes (# Arete)
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {deathEartags.map((val, i) => (
                      <input
                        key={i}
                        value={val}
                        onChange={(e) => {
                          const next = [...deathEartags];
                          next[i] = e.target.value;
                          setDeathEartags(next);
                        }}
                        placeholder={`#Arete ${i + 1}`}
                        className="px-2.5 py-2 sm-input text-xs"
                      />
                    ))}
                  </div>
                </div>

                <div>
                  <div className="text-[11px] font-semibold text-[#374151] mb-1.5">
                    Ventas - Caídos (# Arete y C$)
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {saleEartags.map((item, i) => (
                      <div key={i} className="flex gap-2">
                        <input
                          value={item.eartag}
                          onChange={(e) => {
                            const next = [...saleEartags];
                            next[i] = { ...next[i], eartag: e.target.value };
                            setSaleEartags(next);
                          }}
                          placeholder={`#Arete ${i + 1}`}
                          className="flex-1 px-2.5 py-2 sm-input text-xs"
                        />
                        <input
                          value={item.amount}
                          onChange={(e) => {
                            const next = [...saleEartags];
                            next[i] = { ...next[i], amount: e.target.value };
                            setSaleEartags(next);
                          }}
                          placeholder="C$"
                          className="w-24 px-2.5 py-2 sm-input text-xs tabular-nums"
                        />
                      </div>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <input
                    value={netWeightKg}
                    onChange={(e) => setNetWeightKg(e.target.value)}
                    placeholder="Peso neto báscula (kg)"
                    className="px-3 py-2 sm-input text-xs"
                  />
                  <input
                    value={buyerName}
                    onChange={(e) => setBuyerName(e.target.value)}
                    placeholder="Nombre del comprador"
                    className="px-3 py-2 sm-input text-xs"
                  />
                  <input
                    value={buyerIdDoc}
                    onChange={(e) => setBuyerIdDoc(e.target.value)}
                    placeholder="# Cédula comprador"
                    className="px-3 py-2 sm-input text-xs"
                  />
                </div>
                <input
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Observaciones"
                  className="w-full px-3 py-2 sm-input text-xs"
                />
              </div>
            ) : (
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <input
                    value={clause}
                    onChange={(e) => setClause(e.target.value)}
                    placeholder="Cláusula contrato"
                    className="px-3 py-2 sm-input text-xs"
                  />
                  <input
                    value={headCount}
                    onChange={(e) => setHeadCount(e.target.value)}
                    placeholder="Cantidad cabezas (CBZ)"
                    className="px-3 py-2 sm-input text-xs"
                  />
                  <input
                    value={
                      activeActaId === 'ACTA_HOTELERIA_MAQUILA' ? buyerName : subject
                    }
                    onChange={(e) =>
                      activeActaId === 'ACTA_HOTELERIA_MAQUILA'
                        ? setBuyerName(e.target.value)
                        : setSubject(e.target.value)
                    }
                    placeholder={
                      activeActaId === 'ACTA_HOTELERIA_MAQUILA'
                        ? 'Nombre / Finca'
                        : activeActaId === 'ACTA_TRASLADO_ALIMENTO'
                          ? 'Fórmula alimento'
                          : 'Asunto'
                    }
                    className="px-3 py-2 sm-input text-xs"
                  />
                </div>

                {activeActaId === 'ACTA_TRASLADO_ALIMENTO' && (
                  <input
                    value={netWeightKg}
                    onChange={(e) => setNetWeightKg(e.target.value)}
                    placeholder="Cantidad total (Kg de fórmula)"
                    className="w-full sm:w-64 px-3 py-2 sm-input text-xs"
                  />
                )}

                <div>
                  <div className="text-[11px] font-semibold text-[#374151] mb-1.5">
                    Detalle de tabla (hasta 4 filas rápidas)
                  </div>
                  <div className="space-y-2">
                    {tableRows.map((row, idx) => (
                      <div
                        key={idx}
                        className={`grid gap-2 ${
                          activeActaId === 'ACTA_TRASLADO_ALIMENTO'
                            ? 'grid-cols-2 sm:grid-cols-6'
                            : 'grid-cols-4'
                        }`}
                      >
                        <input
                          value={row.col1}
                          onChange={(e) => {
                            const next = [...tableRows];
                            next[idx] = { ...next[idx], col1: e.target.value };
                            setTableRows(next);
                          }}
                          placeholder={
                            activeActaId === 'ACTA_VET_GANADO_ENFERMO'
                              ? 'Conductor'
                              : activeActaId === 'ACTA_TRASLADO_GANADO'
                                ? 'N°'
                                : activeActaId === 'ACTA_TRASLADO_ALIMENTO'
                                  ? 'Peso carga'
                                  : 'Corral'
                          }
                          className="px-2.5 py-2 sm-input text-xs"
                        />
                        <input
                          value={row.col2}
                          onChange={(e) => {
                            const next = [...tableRows];
                            next[idx] = { ...next[idx], col2: e.target.value };
                            setTableRows(next);
                          }}
                          placeholder={
                            activeActaId === 'ACTA_VET_GANADO_ENFERMO'
                              ? 'Placa unidad'
                              : activeActaId === 'ACTA_TRASLADO_GANADO'
                                ? 'ID Arete IPSA'
                                : activeActaId === 'ACTA_TRASLADO_ALIMENTO'
                                  ? 'Peso tara'
                                  : 'Cant. Cabezas'
                          }
                          className="px-2.5 py-2 sm-input text-xs"
                        />
                        <input
                          value={row.col3}
                          onChange={(e) => {
                            const next = [...tableRows];
                            next[idx] = { ...next[idx], col3: e.target.value };
                            setTableRows(next);
                          }}
                          placeholder={
                            activeActaId === 'ACTA_VET_GANADO_ENFERMO'
                              ? 'Placa entrega'
                              : activeActaId === 'ACTA_TRASLADO_GANADO'
                                ? '# Corral'
                                : activeActaId === 'ACTA_TRASLADO_ALIMENTO'
                                  ? 'Peso neto'
                                  : 'Kilos Totales'
                          }
                          className="px-2.5 py-2 sm-input text-xs"
                        />
                        {activeActaId !== 'ACTA_VET_GANADO_ENFERMO' && (
                          <input
                            value={row.col4}
                            onChange={(e) => {
                              const next = [...tableRows];
                              next[idx] = { ...next[idx], col4: e.target.value };
                              setTableRows(next);
                            }}
                            placeholder={
                              activeActaId === 'ACTA_TRASLADO_GANADO'
                                ? '# Guía'
                                : activeActaId === 'ACTA_TRASLADO_ALIMENTO'
                                  ? 'Conductor'
                                  : 'Promedio'
                            }
                            className="px-2.5 py-2 sm-input text-xs"
                          />
                        )}
                        {activeActaId === 'ACTA_TRASLADO_ALIMENTO' && (
                          <>
                            <input
                              value={row.col5}
                              onChange={(e) => {
                                const next = [...tableRows];
                                next[idx] = { ...next[idx], col5: e.target.value };
                                setTableRows(next);
                              }}
                              placeholder="Placa unidad"
                              className="px-2.5 py-2 sm-input text-xs"
                            />
                            <input
                              value={row.col6}
                              onChange={(e) => {
                                const next = [...tableRows];
                                next[idx] = { ...next[idx], col6: e.target.value };
                                setTableRows(next);
                              }}
                              placeholder="Ticket Báscula"
                              className="px-2.5 py-2 sm-input text-xs"
                            />
                          </>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'historial' && (
        <div className="space-y-4">
          <div className="sm-card !rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end">
            <div className="lg:col-span-3">
              <label
                htmlFor="hist-format"
                className="block text-[11px] font-semibold text-[#374151] mb-1.5"
              >
                Tipo de acta
              </label>
              <select
                id="hist-format"
                value={histFormatId}
                onChange={(e) => setHistFormatId(e.target.value)}
                className="w-full px-3 py-2 sm-input text-xs font-medium"
              >
                <option value="ALL">Todos los formatos</option>
                {OPERATIONAL_ACTA_FORMATS.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.title}
                  </option>
                ))}
              </select>
            </div>
            <div className="lg:col-span-2">
              <label
                htmlFor="hist-from"
                className="block text-[11px] font-semibold text-[#374151] mb-1.5"
              >
                Desde
              </label>
              <input
                id="hist-from"
                type="date"
                value={histFrom}
                onChange={(e) => setHistFrom(e.target.value)}
                className="w-full px-3 py-2 sm-input text-xs"
              />
            </div>
            <div className="lg:col-span-2">
              <label
                htmlFor="hist-to"
                className="block text-[11px] font-semibold text-[#374151] mb-1.5"
              >
                Hasta
              </label>
              <input
                id="hist-to"
                type="date"
                value={histTo}
                onChange={(e) => setHistTo(e.target.value)}
                className="w-full px-3 py-2 sm-input text-xs"
              />
            </div>
            <div className="lg:col-span-5 flex items-end gap-2">
              <div className="flex-1 min-w-0">
                <label
                  htmlFor="hist-search"
                  className="block text-[11px] font-semibold text-[#374151] mb-1.5"
                >
                  Buscar por consecutivo, comprador o detalle
                </label>
                <div className="relative">
                  <Search
                    className="w-3.5 h-3.5 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    id="hist-search"
                    value={histSearch}
                    onChange={(e) => setHistSearch(e.target.value)}
                    placeholder="Ej. SG-2026-0001, comprador, corral..."
                    className="w-full pl-8 pr-8 py-2 sm-input text-xs"
                  />
                  {histSearch && (
                    <button
                      type="button"
                      onClick={() => setHistSearch('')}
                      aria-label="Limpiar búsqueda"
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-[#6B7280] hover:text-[#111827] cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>
              {hasHistFilters && (
                <button
                  type="button"
                  onClick={() => {
                    setHistFormatId('ALL');
                    setHistFrom('');
                    setHistTo('');
                    setHistSearch('');
                  }}
                  className="px-3 py-2 rounded-lg text-xs font-medium text-[#DC141A] hover:bg-[#FEF2F2] transition-colors cursor-pointer whitespace-nowrap"
                >
                  Limpiar
                </button>
              )}
            </div>
          </div>

          <div className="sm-card !rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#F9FAFB] text-[#6B7280] border-b border-[#E5E7EB] text-[11px] font-semibold uppercase tracking-[0.04em]">
                    <th className="px-4 py-3">Consecutivo</th>
                    <th className="px-4 py-3">Fecha</th>
                    <th className="px-4 py-3">Formato</th>
                    <th className="px-4 py-3">Detalle / Resumen</th>
                    <th className="px-4 py-3">Registrado por</th>
                    <th className="px-4 py-3 text-right">PDF</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFECE5] text-xs">
                  {actasHistoryQ.isLoading ? (
                    Array.from({ length: 5 }).map((_, idx) => (
                      <tr key={idx}>
                        {Array.from({ length: 6 }).map((__, c) => (
                          <td key={c} className="px-4 py-3.5">
                            <div className="h-4 w-24 rounded bg-[#EAE6DD] animate-pulse" />
                          </td>
                        ))}
                      </tr>
                    ))
                  ) : (actasHistoryQ.data?.items ?? []).length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-12 text-center text-sm text-[#6B7280]">
                        No hay actas guardadas con los filtros seleccionados.
                      </td>
                    </tr>
                  ) : (
                    (actasHistoryQ.data?.items ?? []).map((item) => (
                      <tr key={item.id} className="hover:bg-[#F9FAFB] transition-colors">
                        <td className="px-4 py-3.5 text-[13px] font-semibold text-[#111827] whitespace-nowrap tabular-nums">
                          {item.folio}
                        </td>
                        <td className="px-4 py-3.5 text-[#4B5563] whitespace-nowrap tabular-nums">
                          {item.actaDate}
                        </td>
                        <td className="px-4 py-3.5 font-semibold text-[#111827]">
                          {formatTitleById.get(item.formatId as OperationalActaFormatDef['id']) ??
                            item.formatId}
                        </td>
                        <td className="px-4 py-3.5 text-[#4B5563]">
                          {item.summary || item.location}
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <div className="inline-flex items-center gap-2 text-[#4B5563]">
                            <span
                              aria-hidden="true"
                              className="w-6 h-6 rounded-full bg-[#F3F4F6] border border-[#E5E7EB] text-[10px] font-semibold text-[#374151] inline-flex items-center justify-center shrink-0"
                            >
                              {obtenerIniciales(item.createdByName)}
                            </span>
                            <span>{item.createdByName}</span>
                          </div>
                        </td>
                        <td className="px-4 py-3.5 text-right whitespace-nowrap">
                          <a
                            href={api.remissions.operationalActaPdfUrl(item.id)}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-[#111827] text-white text-xs font-semibold hover:bg-[#1F2937] transition-colors"
                          >
                            <Printer className="w-3.5 h-3.5" aria-hidden="true" /> Imprimir
                          </a>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
