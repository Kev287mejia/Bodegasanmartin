import zlib from 'node:zlib';
import {
  CATEGORY_LABELS,
  PRODUCT_CATEGORIES,
  PRODUCT_UNITS,
  type ProductCategory,
  type ProductUnit,
} from '@sanmartin/shared';

// ============================================================================
// Lector y Generador Nativo OpenXML (.xlsx) + CSV para Inventario
// Soporta libros guardados desde Microsoft Excel, LibreOffice y Google Sheets
// ============================================================================

export interface ParsedInventoryImportRow {
  sku: string;
  barcode: string;
  name: string;
  category: ProductCategory;
  unit: ProductUnit;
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

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC_TABLE[(crc ^ buf[i]!) & 0xff]! ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

// -------------------- LECTOR ZIP / XLSX (Central Directory) --------------------

function extractZipEntries(zipBuf: Buffer): Map<string, Buffer> {
  const files = new Map<string, Buffer>();

  // Buscar End of Central Directory (0x06054b50) desde el final
  let eocdPos = -1;
  const minPos = Math.max(0, zipBuf.length - 65557);
  for (let i = zipBuf.length - 22; i >= minPos; i--) {
    if (zipBuf.readUInt32LE(i) === 0x06054b50) {
      eocdPos = i;
      break;
    }
  }
  if (eocdPos < 0) {
    throw new Error('El archivo .xlsx no tiene una estructura ZIP válida.');
  }

  const totalEntries = zipBuf.readUInt16LE(eocdPos + 10);
  const cdOffset = zipBuf.readUInt32LE(eocdPos + 16);

  let ptr = cdOffset;
  for (let idx = 0; idx < totalEntries && ptr + 46 <= zipBuf.length; idx++) {
    if (zipBuf.readUInt32LE(ptr) !== 0x02014b50) break;

    const method = zipBuf.readUInt16LE(ptr + 10);
    const compSize = zipBuf.readUInt32LE(ptr + 20);
    const nameLen = zipBuf.readUInt16LE(ptr + 28);
    const extraLen = zipBuf.readUInt16LE(ptr + 30);
    const commentLen = zipBuf.readUInt16LE(ptr + 32);
    const localHeaderOffset = zipBuf.readUInt32LE(ptr + 42);

    const entryName = zipBuf.subarray(ptr + 46, ptr + 46 + nameLen).toString('utf8');
    ptr += 46 + nameLen + extraLen + commentLen;

    if (entryName.endsWith('/')) continue;
    if (localHeaderOffset + 30 > zipBuf.length) continue;
    if (zipBuf.readUInt32LE(localHeaderOffset) !== 0x04034b50) continue;

    const localNameLen = zipBuf.readUInt16LE(localHeaderOffset + 26);
    const localExtraLen = zipBuf.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const compSlice = zipBuf.subarray(dataStart, dataStart + compSize);

    if (method === 0) {
      files.set(entryName, Buffer.from(compSlice));
    } else if (method === 8) {
      files.set(entryName, zlib.inflateRawSync(compSlice));
    }
  }

  return files;
}

function decodeXmlEntities(str: string): string {
  return str
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

function parseSharedStrings(xml: string): string[] {
  const out: string[] = [];
  const siRegex = /<si\b[^>]*>([\s\S]*?)<\/si>/g;
  let match: RegExpExecArray | null;
  while ((match = siRegex.exec(xml)) !== null) {
    const inner = match[1]!;
    const tRegex = /<t(?:\s+[^>]*)?>([\s\S]*?)<\/t>/g;
    let text = '';
    let tMatch: RegExpExecArray | null;
    while ((tMatch = tRegex.exec(inner)) !== null) {
      text += decodeXmlEntities(tMatch[1]!);
    }
    out.push(text);
  }
  return out;
}

function colRefToIndex0(cellRef: string): number {
  const letters = cellRef.replace(/[0-9$]/g, '').toUpperCase();
  let col = 0;
  for (let i = 0; i < letters.length; i++) {
    col = col * 26 + (letters.charCodeAt(i) - 64);
  }
  return Math.max(0, col - 1);
}

function parseSheetMatrix(sheetXml: string, sharedStrings: string[]): string[][] {
  const matrix: string[][] = [];
  const rowRegex = /<row\b[^>]*>([\s\S]*?)<\/row>/g;
  let rMatch: RegExpExecArray | null;

  while ((rMatch = rowRegex.exec(sheetXml)) !== null) {
    const rowContent = rMatch[1]!;
    const rowVals: string[] = [];
    // Capturar celdas con contenido o auto-cerradas
    const cellRegex = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
    let cMatch: RegExpExecArray | null;
    let fallbackCol = 0;

    while ((cMatch = cellRegex.exec(rowContent)) !== null) {
      const attrs = cMatch[1] ?? '';
      const inner = cMatch[2] ?? '';

      const refMatch = /\br="([A-Za-z]+\d+)"/.exec(attrs);
      const colIdx = refMatch ? colRefToIndex0(refMatch[1]!) : fallbackCol;
      fallbackCol = colIdx + 1;

      const typeMatch = /\bt="([^"]+)"/.exec(attrs);
      const cellType = typeMatch ? typeMatch[1] : 'n';

      let val = '';
      if (cellType === 'inlineStr') {
        const tRegex = /<t(?:\s+[^>]*)?>([\s\S]*?)<\/t>/g;
        let tm: RegExpExecArray | null;
        while ((tm = tRegex.exec(inner)) !== null) {
          val += decodeXmlEntities(tm[1]!);
        }
      } else {
        const vMatch = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(inner);
        const rawV = vMatch ? decodeXmlEntities(vMatch[1]!.trim()) : '';
        if (cellType === 's') {
          const sIdx = Number(rawV);
          val = Number.isFinite(sIdx) ? (sharedStrings[sIdx] ?? '') : '';
        } else if (cellType === 'b') {
          val = rawV === '1' ? 'SI' : 'NO';
        } else {
          val = rawV;
        }
      }

      while (rowVals.length <= colIdx) rowVals.push('');
      rowVals[colIdx] = val.trim();
    }

    if (rowVals.some((cell) => cell.trim() !== '')) {
      matrix.push(rowVals);
    }
  }

  return matrix;
}

// -------------------- NORMALIZADOR INTELIGENTE DE COLUMNAS --------------------

function stripAccents(str: string): string {
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function parseFlexibleNumber(raw: string): number {
  if (!raw) return 0;
  // Limpiar símbolos de moneda ($, C$, USD) y espacios
  let cleaned = raw.replace(/[cC]?\$|USD|usd|\s/g, '').trim();
  // Si tiene coma decimal estilo europeo/latino (ej. "1.250,50" o "18,50")
  if (cleaned.includes(',') && cleaned.includes('.')) {
    if (cleaned.lastIndexOf(',') > cleaned.lastIndexOf('.')) {
      cleaned = cleaned.replace(/\./g, '').replace(',', '.');
    } else {
      cleaned = cleaned.replace(/,/g, '');
    }
  } else if (cleaned.includes(',') && !cleaned.includes('.')) {
    cleaned = cleaned.replace(',', '.');
  }
  const n = Number(cleaned);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

function normalizeExcelDate(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';

  // Ya está en YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;

  // Formato DD/MM/YYYY o DD-MM-YYYY
  const dmy = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(trimmed);
  if (dmy) {
    const dd = dmy[1]!.padStart(2, '0');
    const mm = dmy[2]!.padStart(2, '0');
    const yyyy = dmy[3]!;
    return `${yyyy}-${mm}-${dd}`;
  }

  // Formato YYYY/MM/DD
  const ymd = /^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/.exec(trimmed);
  if (ymd) {
    return `${ymd[1]}-${ymd[2]!.padStart(2, '0')}-${ymd[3]!.padStart(2, '0')}`;
  }

  // Fecha serial numérica de Excel (ej. 46384 -> 2026-12-28)
  const serial = Number(trimmed);
  if (Number.isFinite(serial) && serial > 35000 && serial < 80000) {
    const utcDays = Math.floor(serial - 25569);
    const d = new Date(utcDays * 86400 * 1000);
    if (!Number.isNaN(d.getTime())) {
      return d.toISOString().slice(0, 10);
    }
  }

  return '';
}

function normalizeCategory(raw: string): ProductCategory {
  const up = stripAccents(raw).toUpperCase();
  if ((PRODUCT_CATEGORIES as readonly string[]).includes(up)) {
    return up as ProductCategory;
  }
  if (up.includes('VET') || up.includes('FARMAC') || up.includes('MEDIC') || up.includes('VACUN')) {
    return 'FARMACIA_VETERINARIA';
  }
  if (up.includes('AGRO') || up.includes('HERB') || up.includes('FERTIL') || up.includes('PAST')) {
    return 'AGROQUIMICOS';
  }
  if (up.includes('ALIMENT') || up.includes('SAL') || up.includes('NUTRI') || up.includes('MELAZ')) {
    return 'ALIMENTOS_Y_SALES';
  }
  if (up.includes('REPUEST') || up.includes('MAQUIN') || up.includes('TRACTOR') || up.includes('MOTOR')) {
    return 'REPUESTOS_MAQUINARIA';
  }
  if (up.includes('FERRET') || up.includes('CERCA') || up.includes('CLAV') || up.includes('ALAMBR') || up.includes('HERRAM')) {
    return 'FERRETERIA_Y_CERCAS';
  }
  if (up.includes('COMBUST') || up.includes('LUBRIC') || up.includes('ACEIT') || up.includes('DIESEL') || up.includes('GASOL')) {
    return 'COMBUSTIBLES_LUBRICANTES';
  }
  return 'INSUMOS_GENERALES_EPP';
}

function normalizeUnit(raw: string): ProductUnit {
  const up = stripAccents(raw).toUpperCase().replace(/_/g, '');
  if ((PRODUCT_UNITS as readonly string[]).includes(up)) {
    return up as ProductUnit;
  }
  const map: Record<string, ProductUnit> = {
    U: 'UND',
    UN: 'UND',
    UND: 'UND',
    UNID: 'UND',
    UNIDAD: 'UND',
    UNIDADES: 'UND',
    PZA: 'UND',
    PIEZA: 'UND',
    PIEZAS: 'UND',
    CJA: 'CAJA',
    CAJAS: 'CAJA',
    L: 'LITRO',
    LT: 'LITRO',
    LTS: 'LITRO',
    LITROS: 'LITRO',
    GAL: 'GALON',
    GALONES: 'GALON',
    GLN: 'GALON',
    KGS: 'KG',
    KILO: 'KG',
    KILOS: 'KG',
    KILOGRAMO: 'KG',
    KILOGRAMOS: 'KG',
    LBS: 'LB',
    LIBRA: 'LB',
    LIBRAS: 'LB',
    SACOS: 'SACO',
    QUINTAL: 'SACO',
    QQ: 'SACO',
    FRASCOS: 'FRASCO',
    FCO: 'FRASCO',
    BOTELLAS: 'BOTELLA',
    BOLSAS: 'BOLSA',
    ROLLOS: 'ROLLO',
    M: 'METRO',
    MT: 'METRO',
    MTS: 'METRO',
    METROS: 'METRO',
    PARES: 'PAR',
    JUEGOS: 'JUEGO',
    JGO: 'JUEGO',
    BARRILES: 'BARRIL',
  };
  return map[up] ?? 'UND';
}

function splitCsvLine(line: string, sep: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === sep && !inQuotes) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

function parseCsvToMatrix(rawText: string): string[][] {
  const clean = rawText.replace(/^\uFEFF/, '').trim();
  const lines = clean.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length === 0) return [];
  const first = lines[0]!;
  const sep = first.includes('\t')
    ? '\t'
    : first.split(';').length > first.split(',').length
      ? ';'
      : ',';
  return lines.map((line) => splitCsvLine(line, sep));
}

const HEADER_ALIASES: Record<string, string[]> = {
  sku: ['sku', 'codigo', 'cod', 'cod_producto', 'codigo_producto', 'item', 'clave', 'referencia_sku'],
  barcode: ['codigo_barras', 'cod_barras', 'barcode', 'ean', 'upc'],
  name: ['nombre', 'producto', 'descripcion', 'nombre_producto', 'insumo', 'articulo', 'material', 'detalle'],
  category: ['categoria', 'familia', 'grupo', 'rubro', 'tipo', 'linea'],
  unit: ['unidad', 'um', 'u_m', 'unidad_medida', 'medida', 'presentacion'],
  unitPrice: ['precio_unitario_usd', 'precio_unitario', 'precio', 'costo', 'costo_unitario', 'precio_usd', 'costo_usd', 'valor_unitario'],
  minStock: ['stock_minimo', 'minimo', 'min_stock', 'min', 'punto_reorden'],
  maxStock: ['stock_maximo', 'maximo', 'max_stock', 'max'],
  locationCode: ['ubicacion', 'estante', 'codigo_ubicacion', 'bodega', 'rack', 'pasillo'],
  requiresLotExpiry: ['tiene_vencimiento', 'requiere_vencimiento', 'perecedero', 'control_vencimiento'],
  initialStock: ['cantidad_inicial', 'existencia', 'existencias', 'cantidad', 'stock', 'stock_actual', 'saldo', 'saldo_inicial', 'inventario_inicial'],
  lotNumber: ['lote', 'numero_lote', 'nro_lote', 'cod_lote'],
  expiryDate: ['vencimiento', 'fecha_vencimiento', 'caducidad', 'expira', 'expiracion', 'vence'],
  supplier: ['proveedor', 'laboratorio', 'fabricante', 'casa_comercial'],
  documentRef: ['factura', 'documento', 'referencia', 'remision', 'orden_compra', 'nro_factura'],
};

export function parseInventoryFileBuffer(params: {
  buffer: Buffer;
  fileName: string;
  validLocationCodes: Set<string>;
  fallbackLocationCode: string;
}): { rows: ParsedInventoryImportRow[]; warnings: string[] } {
  const warnings: string[] = [];
  const isZipXlsx =
    params.buffer.length >= 4 &&
    params.buffer[0] === 0x50 &&
    params.buffer[1] === 0x4b &&
    params.buffer[2] === 0x03 &&
    params.buffer[3] === 0x04;

  let matrix: string[][] = [];
  if (isZipXlsx) {
    const entries = extractZipEntries(params.buffer);
    const sharedXml = entries.get('xl/sharedStrings.xml')?.toString('utf8') ?? '';
    const sharedStrings = sharedXml ? parseSharedStrings(sharedXml) : [];

    // Buscar la primera hoja de trabajo disponible
    let sheetXml = entries.get('xl/worksheets/sheet1.xml')?.toString('utf8');
    if (!sheetXml) {
      for (const [k, v] of entries.entries()) {
        if (k.startsWith('xl/worksheets/sheet') && k.endsWith('.xml')) {
          sheetXml = v.toString('utf8');
          break;
        }
      }
    }
    if (!sheetXml) {
      throw new Error('No se encontró ninguna hoja de datos dentro del archivo Excel (.xlsx).');
    }
    matrix = parseSheetMatrix(sheetXml, sharedStrings);
  } else {
    // Verificar si es un .xls antiguo binario OLE2 (D0 CF 11 E0)
    if (
      params.buffer.length >= 4 &&
      params.buffer[0] === 0xd0 &&
      params.buffer[1] === 0xcf &&
      params.buffer[2] === 0x11 &&
      params.buffer[3] === 0xe0
    ) {
      throw new Error(
        'El archivo está en formato antiguo Excel 97-2003 (.xls). En Excel elija "Guardar como -> Libro de Excel (*.xlsx)" y vuelva a subirlo.'
      );
    }
    matrix = parseCsvToMatrix(params.buffer.toString('utf8'));
  }

  if (matrix.length < 2) {
    return { rows: [], warnings: ['El archivo no contiene filas de productos debajo del encabezado.'] };
  }

  // Detectar en qué fila está el encabezado real (por si el Excel tiene un título en las filas 1-5)
  let headerRowIdx = 0;
  for (let r = 0; r < Math.min(matrix.length, 10); r++) {
    const normalizedCells = matrix[r]!.map(stripAccents);
    const matches = normalizedCells.filter(
      (c) =>
        HEADER_ALIASES.sku!.includes(c) ||
        HEADER_ALIASES.name!.includes(c) ||
        HEADER_ALIASES.initialStock!.includes(c)
    );
    if (matches.length >= 2) {
      headerRowIdx = r;
      break;
    }
  }

  const rawHeaders = matrix[headerRowIdx]!.map(stripAccents);
  const colIndexFor = (field: keyof typeof HEADER_ALIASES): number => {
    const aliases = HEADER_ALIASES[field]!;
    for (const alias of aliases) {
      const idx = rawHeaders.indexOf(alias);
      if (idx >= 0) return idx;
    }
    return -1;
  };

  const idxMap = {
    sku: colIndexFor('sku'),
    barcode: colIndexFor('barcode'),
    name: colIndexFor('name'),
    category: colIndexFor('category'),
    unit: colIndexFor('unit'),
    unitPrice: colIndexFor('unitPrice'),
    minStock: colIndexFor('minStock'),
    maxStock: colIndexFor('maxStock'),
    locationCode: colIndexFor('locationCode'),
    requiresLotExpiry: colIndexFor('requiresLotExpiry'),
    initialStock: colIndexFor('initialStock'),
    lotNumber: colIndexFor('lotNumber'),
    expiryDate: colIndexFor('expiryDate'),
    supplier: colIndexFor('supplier'),
    documentRef: colIndexFor('documentRef'),
  };

  if (idxMap.name < 0 && idxMap.sku < 0) {
    throw new Error(
      'No se reconocieron columnas de producto (ej. "sku" / "codigo" y "nombre" / "producto"). Descargue la plantilla Excel para ver el formato.'
    );
  }

  const parsedRows: ParsedInventoryImportRow[] = [];
  let autoLocationCount = 0;
  let autoSkuCounter = 1;

  const dataRows = matrix.slice(headerRowIdx + 1);
  for (const cols of dataRows) {
    const getVal = (idx: number) => (idx >= 0 ? (cols[idx] ?? '').trim() : '');

    const rawName = getVal(idxMap.name);
    let rawSku = getVal(idxMap.sku).toUpperCase().replace(/\s+/g, '-');

    // Saltar filas completamente vacías o de totales
    if (!rawName && !rawSku) continue;
    if (!rawName && rawSku.startsWith('TOTAL')) continue;
    if (rawName.toUpperCase() === 'TOTAL' || rawName.toUpperCase().startsWith('SUBTOTAL')) continue;

    if (!rawSku) {
      rawSku = `INS-${String(autoSkuCounter++).padStart(4, '0')}`;
    }
    const finalName = rawName || rawSku;

    const rawLoc = getVal(idxMap.locationCode).toUpperCase();
    let finalLoc = rawLoc;
    if (!rawLoc || !params.validLocationCodes.has(rawLoc)) {
      finalLoc = params.fallbackLocationCode;
      autoLocationCount++;
    }

    const expiryDate = normalizeExcelDate(getVal(idxMap.expiryDate));
    const reqExpRaw = stripAccents(getVal(idxMap.requiresLotExpiry)).toUpperCase();
    const requiresLotExpiry =
      reqExpRaw === 'SI' ||
      reqExpRaw === 'TRUE' ||
      reqExpRaw === '1' ||
      Boolean(expiryDate);

    parsedRows.push({
      sku: rawSku.slice(0, 40),
      barcode: getVal(idxMap.barcode).slice(0, 64),
      name: finalName.slice(0, 160),
      category: normalizeCategory(getVal(idxMap.category)),
      unit: normalizeUnit(getVal(idxMap.unit)),
      unitPrice: parseFlexibleNumber(getVal(idxMap.unitPrice)),
      minStock: parseFlexibleNumber(getVal(idxMap.minStock)),
      maxStock: parseFlexibleNumber(getVal(idxMap.maxStock)),
      locationCode: finalLoc,
      requiresLotExpiry,
      initialStock: parseFlexibleNumber(getVal(idxMap.initialStock)),
      lotNumber: getVal(idxMap.lotNumber).slice(0, 50),
      expiryDate,
      supplier: getVal(idxMap.supplier).slice(0, 120),
      documentRef: getVal(idxMap.documentRef).slice(0, 80),
    });
  }

  if (autoLocationCount > 0 && params.fallbackLocationCode) {
    warnings.push(
      `A ${autoLocationCount} producto(s) sin ubicación válida se les asignó automáticamente la ubicación base "${params.fallbackLocationCode}".`
    );
  }

  return { rows: parsedRows, warnings };
}

// -------------------- GENERADOR DE PLANTILLA .XLSX NATIVA --------------------

function escXml(val: unknown): string {
  return String(val ?? '')
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function colLetter(colIdx1Based: number): string {
  let n = colIdx1Based;
  let out = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

function createSimpleZip(entries: Array<{ name: string; data: Buffer }>): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, 'utf8');
    const uncompressed = entry.data;
    const compressed = zlib.deflateRawSync(uncompressed, { level: 6 });
    const checksum = crc32(uncompressed);

    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0);
    lh.writeUInt16LE(20, 4);
    lh.writeUInt16LE(0x0800, 6);
    lh.writeUInt16LE(8, 8);
    lh.writeUInt16LE(0, 10);
    lh.writeUInt16LE(0x597a, 12);
    lh.writeUInt32LE(checksum, 14);
    lh.writeUInt32LE(compressed.length, 18);
    lh.writeUInt32LE(uncompressed.length, 22);
    lh.writeUInt16LE(nameBuf.length, 26);
    lh.writeUInt16LE(0, 28);
    localParts.push(lh, nameBuf, compressed);

    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0);
    ch.writeUInt16LE(20, 4);
    ch.writeUInt16LE(20, 6);
    ch.writeUInt16LE(0x0800, 8);
    ch.writeUInt16LE(8, 10);
    ch.writeUInt16LE(0, 12);
    ch.writeUInt16LE(0x597a, 14);
    ch.writeUInt32LE(checksum, 16);
    ch.writeUInt32LE(compressed.length, 20);
    ch.writeUInt32LE(uncompressed.length, 24);
    ch.writeUInt16LE(nameBuf.length, 28);
    ch.writeUInt32LE(offset, 42);
    centralParts.push(ch, nameBuf);

    offset += lh.length + nameBuf.length + compressed.length;
  }

  const centralDir = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);

  return Buffer.concat([...localParts, centralDir, eocd]);
}

export function generateInventoryTemplateXlsx(availableLocations: string[]): Buffer {
  const loc1 = availableLocations[0] ?? 'Z-VET-P01-E01-N1';
  const loc2 = availableLocations[1] ?? loc1;

  const headers = [
    'sku',
    'codigo_barras',
    'nombre',
    'categoria',
    'unidad',
    'precio_unitario_usd',
    'stock_minimo',
    'stock_maximo',
    'ubicacion',
    'tiene_vencimiento',
    'cantidad_inicial',
    'lote',
    'vencimiento',
    'proveedor',
    'factura',
  ];

  const sampleRows: Array<Array<string | number>> = [
    [
      'VET-PEN-100',
      '744100999001',
      'Penicilina Benzatinica 100 ml',
      'FARMACIA_VETERINARIA',
      'ML',
      18.5,
      100,
      1000,
      loc1,
      'SI',
      500,
      'PEN-2026-01',
      '2027-06-30',
      'Laboratorios Biovet',
      'FAC-1001',
    ],
    [
      'FER-CLV-4P',
      '',
      'Clavo de Acero 4 Pulgadas (Caja 25 kg)',
      'FERRETERIA_Y_CERCAS',
      'CAJA',
      42.0,
      5,
      25,
      loc2,
      'NO',
      12,
      'ING-2026-CLV',
      '',
      'Ferreteria Industrial',
      'FAC-1002',
    ],
  ];

  const renderTableSheet = (
    colsWidths: number[],
    hdrs: string[],
    data: Array<Array<string | number>>
  ) => {
    const rowXmls: string[] = [];
    const hdrCells = hdrs
      .map(
        (h, i) =>
          `<c r="${colLetter(i + 1)}1" s="1" t="inlineStr"><is><t>${escXml(h)}</t></is></c>`
      )
      .join('');
    rowXmls.push(`<row r="1" ht="24" customHeight="1">${hdrCells}</row>`);

    data.forEach((row, rIdx) => {
      const rNum = rIdx + 2;
      const cells = row
        .map((v, cIdx) => {
          const ref = `${colLetter(cIdx + 1)}${rNum}`;
          if (typeof v === 'number') {
            return `<c r="${ref}" s="2"><v>${v}</v></c>`;
          }
          return `<c r="${ref}" s="2" t="inlineStr"><is><t xml:space="preserve">${escXml(v)}</t></is></c>`;
        })
        .join('');
      rowXmls.push(`<row r="${rNum}" ht="20" customHeight="1">${cells}</row>`);
    });

    const colsXml = colsWidths
      .map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`)
      .join('');

    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
  <cols>${colsXml}</cols>
  <sheetData>${rowXmls.join('')}</sheetData>
</worksheet>`;
  };

  const sheet1Xml = renderTableSheet(
    [16, 16, 36, 26, 12, 20, 14, 14, 22, 18, 16, 16, 15, 24, 15],
    headers,
    sampleRows
  );

  const maxCatLen = Math.max(
    PRODUCT_CATEGORIES.length,
    PRODUCT_UNITS.length,
    availableLocations.length
  );
  const catRows: Array<Array<string | number>> = [];
  for (let i = 0; i < maxCatLen; i++) {
    const cat = PRODUCT_CATEGORIES[i] ?? '';
    const catDesc = cat ? CATEGORY_LABELS[cat] : '';
    const unit = PRODUCT_UNITS[i] ?? '';
    const loc = availableLocations[i] ?? '';
    catRows.push([cat, catDesc, unit, loc]);
  }
  const sheet2Xml = renderTableSheet(
    [28, 30, 16, 24],
    ['CATEGORIA_VALIDA', 'DESCRIPCION', 'UNIDAD_VALIDA', 'UBICACION_BODEGA'],
    catRows
  );

  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="2">
    <font><sz val="10"/><color rgb="FF111827"/><name val="Arial"/></font>
    <font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Arial"/></font>
  </fonts>
  <fills count="3">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF121214"/><bgColor indexed="64"/></patternFill></fill>
  </fills>
  <borders count="2">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border>
      <left style="thin"><color rgb="FFD4D4D8"/></left>
      <right style="thin"><color rgb="FFD4D4D8"/></right>
      <top style="thin"><color rgb="FFD4D4D8"/></top>
      <bottom style="thin"><color rgb="FFD4D4D8"/></bottom>
      <diagonal/>
    </border>
  </borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="3">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>
  </cellXfs>
  <cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>`;

  const rootRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

  const workbook = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="Inventario" sheetId="1" r:id="rId1"/>
    <sheet name="Catalogos_Referencia" sheetId="2" r:id="rId2"/>
  </sheets>
</workbook>`;

  const workbookRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

  return createSimpleZip([
    { name: '[Content_Types].xml', data: Buffer.from(contentTypes, 'utf8') },
    { name: '_rels/.rels', data: Buffer.from(rootRels, 'utf8') },
    { name: 'xl/workbook.xml', data: Buffer.from(workbook, 'utf8') },
    { name: 'xl/_rels/workbook.xml.rels', data: Buffer.from(workbookRels, 'utf8') },
    { name: 'xl/styles.xml', data: Buffer.from(stylesXml, 'utf8') },
    { name: 'xl/worksheets/sheet1.xml', data: Buffer.from(sheet1Xml, 'utf8') },
    { name: 'xl/worksheets/sheet2.xml', data: Buffer.from(sheet2Xml, 'utf8') },
  ]);
}
