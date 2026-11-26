import React, { useState } from 'react';
import { Download, Upload, CheckCircle2, AlertTriangle, FileSpreadsheet } from 'lucide-react';
import { api, ApiError } from '../../../servicios';
import { Modal, OctagonButton } from '../../../componentes/interfaz/Primitivos';

interface ParsedRow {
  sku: string;
  barcode: string;
  name: string;
  category: string;
  unit: string;
  unitPrice: number;
  minStock: number;
  maxStock: number;
  locationCode: string;
  requiresLotExpiry: boolean;
  initialStock: number;
  lotNumber: string;
  expiryDate: string;
  supplier: string;
  documentRef: string;
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('No se pudo leer el archivo desde el navegador.'));
    reader.readAsDataURL(file);
  });
}

export function BulkImportModal({
  open,
  onClose,
  onImported,
}: {
  open: boolean;
  onClose: () => void;
  onImported: () => void;
}) {
  const [rows, setRows] = useState<ParsedRow[]>([]);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [fileName, setFileName] = useState('');
  const [parsing, setParsing] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    createdProductsCount: number;
    createdBatchesCount: number;
    skippedCount?: number;
  } | null>(null);

  const processSelectedFile = async (file: File) => {
    setError(null);
    setResult(null);
    setWarnings([]);
    setFileName(file.name);
    setParsing(true);
    try {
      const base64 = await fileToBase64(file);
      const parsed = await api.inventory.parseFile({ fileName: file.name, base64 });
      const items = (parsed.rows ?? []) as ParsedRow[];
      if (items.length === 0) {
        setError(
          parsed.warnings?.[0] ??
            'El archivo no contiene filas válidas. Verifique que tenga productos debajo del encabezado.'
        );
        setRows([]);
        return;
      }
      setRows(items);
      setWarnings(parsed.warnings ?? []);
    } catch (err) {
      setRows([]);
      setError(
        err instanceof ApiError
          ? err.message
          : 'No se pudo procesar el archivo Excel. Verifique que sea .xlsx o .csv.'
      );
    } finally {
      setParsing(false);
    }
  };

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await processSelectedFile(file);
  };

  const handleDrop = async (e: React.DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    await processSelectedFile(file);
  };

  const handleImport = async () => {
    if (rows.length === 0) return;
    setError(null);
    setSubmitting(true);
    try {
      let totalCreatedProducts = 0;
      let totalCreatedBatches = 0;
      let totalSkipped = 0;

      // Procesar en bloques de hasta 400 filas por transacción para admitir inventarios grandes
      const chunkSize = 400;
      for (let i = 0; i < rows.length; i += chunkSize) {
        const chunk = rows.slice(i, i + chunkSize);
        const res = await api.inventory.bulkImport(chunk);
        totalCreatedProducts += res.createdProductsCount;
        totalCreatedBatches += res.createdBatchesCount;
        totalSkipped += res.skippedCount ?? 0;
      }

      setResult({
        createdProductsCount: totalCreatedProducts,
        createdBatchesCount: totalCreatedBatches,
        skippedCount: totalSkipped,
      });
      setRows([]);
      setWarnings([]);
      onImported();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Error durante la importación.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Cargar productos desde Excel"
      subtitle="Adjunta un libro de Excel (.xlsx) o archivo .csv con tu inventario inicial."
      maxWidth="max-w-3xl"
    >
      <div className="space-y-4">
        <div className="p-4 rounded-xl bg-[#FAF9F6] border border-[#E6E2D9] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs text-[#4C4842]">
            <div className="font-semibold text-[#171614]">Paso 1: Descarga la plantilla Excel (.xlsx)</div>
            <div>Ábrela en Excel, agrega tus productos, guarda los cambios y adjúntala abajo.</div>
          </div>
          <a
            href={api.inventory.importTemplateXlsxUrl()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#DCD7CC] bg-white text-xs font-semibold text-[#171614] hover:border-[#171614] shrink-0"
          >
            <Download className="w-3.5 h-3.5 text-[#DC141A]" /> Descargar plantilla (.xlsx)
          </a>
        </div>

        <label
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => void handleDrop(e)}
          className={`block p-6 rounded-xl border-2 border-dashed text-center cursor-pointer transition-colors ${
            dragging
              ? 'border-[#DC141A] bg-[#FEF2F2]/40'
              : 'border-[#D8D3C8] hover:border-[#171614] bg-white'
          }`}
        >
          {fileName ? (
            <FileSpreadsheet className="w-6 h-6 mx-auto text-[#15803D]" />
          ) : (
            <Upload className="w-6 h-6 mx-auto text-[#DC141A]" />
          )}
          <div className="mt-2 text-sm font-semibold text-[#171614]">
            {parsing
              ? `Leyendo ${fileName}...`
              : fileName || 'Paso 2: Haz clic o arrastra aquí tu archivo Excel (.xlsx o .csv)'}
          </div>
          <div className="text-xs text-[#69645C] mt-0.5">
            Compatible con libros de Excel (.xlsx) y archivos delimitados (.csv).
          </div>
          <input
            type="file"
            accept=".xlsx,.xls,.csv,.txt,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv"
            onChange={(e) => void handleFile(e)}
            className="hidden"
          />
        </label>

        {warnings.length > 0 && (
          <div className="p-3 rounded-xl bg-[#FFFBEB] border border-[#FDE68A] text-xs text-[#92400E] space-y-1">
            {warnings.map((w, idx) => (
              <div key={idx}>{w}</div>
            ))}
          </div>
        )}

        {rows.length > 0 && (
          <div className="rounded-xl border border-[#E6E2D9] overflow-hidden">
            <div className="px-4 py-2.5 bg-[#FAF9F6] border-b border-[#EFECE5] text-xs font-semibold text-[#171614]">
              Vista previa ({rows.length} productos detectados)
            </div>
            <div className="max-h-56 overflow-y-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-[#F8F6F2] text-[#69645C] border-b border-[#EFECE5]">
                    <th className="px-3 py-2">Código</th>
                    <th className="px-3 py-2">Producto</th>
                    <th className="px-3 py-2">Ubicación</th>
                    <th className="px-3 py-2 text-right">Precio (US$)</th>
                    <th className="px-3 py-2 text-right">Inicial</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFECE5]">
                  {rows.slice(0, 50).map((r, i) => (
                    <tr key={i}>
                      <td className="px-3 py-2 font-mono">{r.sku}</td>
                      <td className="px-3 py-2 font-medium">{r.name}</td>
                      <td className="px-3 py-2 font-mono text-[#69645C]">{r.locationCode}</td>
                      <td className="px-3 py-2 text-right font-mono">
                        ${r.unitPrice.toFixed(2)}
                      </td>
                      <td className="px-3 py-2 text-right font-mono">
                        {r.initialStock} {r.unit}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {result && (
          <div className="p-3.5 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] text-xs text-[#047857] flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>
              Importación completada: <strong>{result.createdProductsCount}</strong> productos y{' '}
              <strong>{result.createdBatchesCount}</strong> lotes iniciales cargados al inventario.
              {result.skippedCount != null && result.skippedCount > 0 && (
                <> · <strong>{result.skippedCount}</strong> SKUs ya existentes fueron omitidos.</>
              )}
            </span>
          </div>
        )}

        {error && (
          <div className="p-3.5 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#B91C1C] flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <div className="flex justify-end gap-2 pt-2 border-t border-[#EFECE5]">
          <OctagonButton type="button" variant="ghost" onClick={onClose}>
            Cerrar
          </OctagonButton>
          <OctagonButton
            type="button"
            disabled={rows.length === 0 || submitting || parsing}
            onClick={() => void handleImport()}
          >
            {submitting ? 'Importando...' : `Importar ${rows.length} productos`}
          </OctagonButton>
        </div>
      </div>
    </Modal>
  );
}
