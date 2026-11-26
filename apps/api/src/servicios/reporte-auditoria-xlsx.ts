import zlib from 'node:zlib';
import type { CorporateAuditReportModel } from './reporte-auditoria-datos.js';

// ============================================================================
// Generador OpenXML (.xlsx) Corporativo SGC — Industrial Comercial San Martín
// Fondo negro carbón (#0B0B0C) · Isotipo octogonal sobre negro · Sin colores IA
// ============================================================================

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

/**
 * Genera un PNG limpio de alta resolución (160x160) del isotipo octogonal oficial
 * de Carnes San Martín (#E60000) directamente sobre el fondo del cajetín (#121214),
 * evitando parches blancos cuadrados sobre el encabezado oscuro de Excel.
 */
function renderCorporateDarkMarkPng(): Buffer {
  const w = 160;
  const h = 160;
  const bg = [0x12, 0x12, 0x14];
  const red = [0xe6, 0x00, 0x00];

  const cx = (w - 1) / 2;
  const cy = (h - 1) / 2;
  const half = 66; // radio octágono
  const diagLimit = half * 1.41421356 * 0.715; // chaflán exacto 0.285 del isotipo San Martín
  const innerR = 66 * 0.57;

  // Cada fila PNG lleva 1 byte de filtro (0 = None) + w * 3 bytes RGB
  const raw = Buffer.alloc(h * (1 + w * 3));
  let ptr = 0;

  for (let y = 0; y < h; y++) {
    raw[ptr++] = 0; // filter: None
    const dy = Math.abs(y - cy);
    for (let x = 0; x < w; x++) {
      const dx = Math.abs(x - cx);
      const distCircle = Math.sqrt(dx * dx + dy * dy);
      const inOctagon = dx <= half && dy <= half && dx + dy <= diagLimit * 1.41421356;
      const inHole = distCircle <= innerR;

      if (inOctagon && !inHole) {
        raw[ptr++] = red[0]!;
        raw[ptr++] = red[1]!;
        raw[ptr++] = red[2]!;
      } else {
        raw[ptr++] = bg[0]!;
        raw[ptr++] = bg[1]!;
        raw[ptr++] = bg[2]!;
      }
    }
  }

  function pngChunk(type: string, data: Buffer): Buffer {
    const typeBuf = Buffer.from(type, 'ascii');
    const lenBuf = Buffer.alloc(4);
    lenBuf.writeUInt32BE(data.length, 0);
    const crcInput = Buffer.concat([typeBuf, data]);
    const crcBuf = Buffer.alloc(4);
    crcBuf.writeUInt32BE(crc32(crcInput), 0);
    return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
  }

  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // color type: Truecolor RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const idat = zlib.deflateSync(raw, { level: 6 });
  return Buffer.concat([
    sig,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

interface ZipEntry {
  name: string;
  data: Buffer;
}

function createZipArchive(entries: ZipEntry[]): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, 'utf8');
    const uncompressed = entry.data;
    const compressed = zlib.deflateRawSync(uncompressed, { level: 6 });
    const checksum = crc32(uncompressed);

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0x0800, 6);
    localHeader.writeUInt16LE(8, 8);
    localHeader.writeUInt16LE(0, 10);
    localHeader.writeUInt16LE(0x597a, 12);
    localHeader.writeUInt32LE(checksum, 14);
    localHeader.writeUInt32LE(compressed.length, 18);
    localHeader.writeUInt32LE(uncompressed.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    localParts.push(localHeader, nameBuf, compressed);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0x0800, 8);
    centralHeader.writeUInt16LE(8, 10);
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0x597a, 14);
    centralHeader.writeUInt32LE(checksum, 16);
    centralHeader.writeUInt32LE(compressed.length, 20);
    centralHeader.writeUInt32LE(uncompressed.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + compressed.length;
  }

  const centralDir = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralDir, eocd]);
}

function escXml(val: unknown): string {
  const s = String(val ?? '').replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '');
  return s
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

interface CellSpec {
  col: number;
  style: number;
  value?: string | number;
  isNumber?: boolean;
}

function renderRowXml(rowNum: number, height: number, cells: CellSpec[], defaultRowStyle = 1): string {
  const sorted = [...cells].sort((a, b) => a.col - b.col);
  const cellXml = sorted
    .map((c) => {
      const ref = `${colLetter(c.col)}${rowNum}`;
      if (c.value === undefined || c.value === '') {
        return `<c r="${ref}" s="${c.style}"/>`;
      }
      if (c.isNumber && typeof c.value === 'number' && Number.isFinite(c.value)) {
        return `<c r="${ref}" s="${c.style}"><v>${c.value}</v></c>`;
      }
      return `<c r="${ref}" s="${c.style}" t="inlineStr"><is><t xml:space="preserve">${escXml(c.value)}</t></is></c>`;
    })
    .join('');

  return `<row r="${rowNum}" ht="${height}" customHeight="1" s="${defaultRowStyle}" customFormat="1">${cellXml}</row>`;
}

// Estilos sobrios de documento corporativo SGC (Arial / Consolas, monocromático + rojo institucional):
// 0  : Base
// 1  : Lienzo negro carbón (#0B0B0C)
// 2  : Cajetín SGC marca texto blanco bold 8.5pt centrado (#121214 + borde #45454E)
// 3  : Cajetín SGC razón social 12pt bold centrado + línea roja sup (#121214)
// 4  : Cajetín SGC gerencia/unidad 8.5pt gris centrado (#121214)
// 5  : Cajetín SGC título formato 10pt bold plata centrado (#121214)
// 6  : Cajetín SGC etiqueta derecha (#121214 + borde #2E2E34, gris 8pt bold)
// 7  : Cajetín SGC valor derecha (#121214 + borde #2E2E34, blanco 8.5pt mono bold)
// 8  : Cajetín SGC línea roja sup etiqueta (#121214 + top #E60000)
// 9  : Cajetín SGC línea roja sup valor (#121214 + top #E60000)
// 10 : Ficha técnica etiqueta (#121214 + borde #2E2E34, gris #8E8E96 8.5pt bold der)
// 11 : Ficha técnica valor (#121214 + borde #2E2E34, blanco 9pt izq)
// 12 : Encabezado tabla centrado (#1B1B1F + borde #45454E, blanco 8.5pt bold)
// 13 : Encabezado tabla izquierda (#1B1B1F + borde #45454E, blanco 8.5pt bold)
// 14 : Fila par texto izq (#121214 + borde #2A2A30, plata #E4E4E7 9pt)
// 15 : Fila impar texto izq (#161619 + borde #2A2A30, plata #E4E4E7 9pt)
// 16 : Fila par mono centro (#121214 + borde #2A2A30, gris #D4D4D8 8.5pt mono)
// 17 : Fila impar mono centro (#161619 + borde #2A2A30, gris #D4D4D8 8.5pt mono)
// 18 : Fila par descripción wrap (#121214 + borde #2A2A30, plata #D4D4D8 9pt wrap)
// 19 : Fila impar descripción wrap (#161619 + borde #2A2A30, plata #D4D4D8 9pt wrap)
// 20 : Estado REGULAR (#121214 / #161619 + borde #2A2A30, gris #8E8E96 8pt centro)
// 21 : Estado INCIDENCIA (#1A1113 + borde #5C1D24, rojo sobrio #F87171 8pt bold centro)
// 22 : Línea de firma nombre (#0B0B0C + borde superior #52525B, blanco 9pt bold centro)
// 23 : Línea de firma cargo (#0B0B0C, gris #A1A1AA 8.5pt centro)
// 24 : Pie legal inferior (#0B0B0C + borde sup #27272A, gris #71717A 8pt izq)

function buildStylesXml(): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="13">
    <font><sz val="9"/><color rgb="FFE4E4E7"/><name val="Arial"/></font>
    <font><b/><sz val="8"/><color rgb="FFFFFFFF"/><name val="Arial"/></font>
    <font><b/><sz val="12"/><color rgb="FFFFFFFF"/><name val="Arial"/></font>
    <font><sz val="8.5"/><color rgb="FF9CA3AF"/><name val="Arial"/></font>
    <font><b/><sz val="10"/><color rgb="FFD4D4D8"/><name val="Arial"/></font>
    <font><b/><sz val="8"/><color rgb="FF8E8E96"/><name val="Arial"/></font>
    <font><b/><sz val="8.5"/><color rgb="FFFFFFFF"/><name val="Consolas"/></font>
    <font><sz val="9"/><color rgb="FFFFFFFF"/><name val="Arial"/></font>
    <font><b/><sz val="8.5"/><color rgb="FFFFFFFF"/><name val="Arial"/></font>
    <font><sz val="8.5"/><color rgb="FFD4D4D8"/><name val="Consolas"/></font>
    <font><sz val="8"/><color rgb="FF8E8E96"/><name val="Arial"/></font>
    <font><b/><sz val="8"/><color rgb="FFF87171"/><name val="Arial"/></font>
    <font><sz val="8"/><color rgb="FF71717A"/><name val="Arial"/></font>
  </fonts>
  <fills count="7">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF0B0B0C"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF121214"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF161619"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF1B1B1F"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF1A1113"/><bgColor indexed="64"/></patternFill></fill>
  </fills>
  <borders count="8">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border>
      <left style="thin"><color rgb="FF45454E"/></left>
      <right style="thin"><color rgb="FF45454E"/></right>
      <top style="thin"><color rgb="FF45454E"/></top>
      <bottom style="thin"><color rgb="FF45454E"/></bottom>
      <diagonal/>
    </border>
    <border>
      <left style="thin"><color rgb="FF45454E"/></left>
      <right style="thin"><color rgb="FF45454E"/></right>
      <top style="medium"><color rgb="FFE60000"/></top>
      <bottom style="thin"><color rgb="FF2E2E34"/></bottom>
      <diagonal/>
    </border>
    <border>
      <left style="thin"><color rgb="FF2E2E34"/></left>
      <right style="thin"><color rgb="FF2E2E34"/></right>
      <top style="thin"><color rgb="FF2E2E34"/></top>
      <bottom style="thin"><color rgb="FF2E2E34"/></bottom>
      <diagonal/>
    </border>
    <border>
      <left style="thin"><color rgb="FF2A2A30"/></left>
      <right style="thin"><color rgb="FF2A2A30"/></right>
      <top style="thin"><color rgb="FF2A2A30"/></top>
      <bottom style="thin"><color rgb="FF2A2A30"/></bottom>
      <diagonal/>
    </border>
    <border>
      <left style="thin"><color rgb="FF5C1D24"/></left>
      <right style="thin"><color rgb="FF5C1D24"/></right>
      <top style="thin"><color rgb="FF5C1D24"/></top>
      <bottom style="thin"><color rgb="FF5C1D24"/></bottom>
      <diagonal/>
    </border>
    <border>
      <left/><right/><top style="thin"><color rgb="FF52525B"/></top><bottom/><diagonal/>
    </border>
    <border>
      <left/><right/><top style="thin"><color rgb="FF27272A"/></top><bottom/><diagonal/>
    </border>
  </borders>
  <cellStyleXfs count="1">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>
  </cellStyleXfs>
  <cellXfs count="25">
    <xf numFmtId="0" fontId="0" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>
    <xf numFmtId="0" fontId="0" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>
    <xf numFmtId="0" fontId="1" fillId="3" borderId="2" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="bottom"/></xf>
    <xf numFmtId="0" fontId="2" fillId="3" borderId="2" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="3" fillId="3" borderId="3" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="4" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="5" fillId="3" borderId="3" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>
    <xf numFmtId="0" fontId="6" fillId="3" borderId="3" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>
    <xf numFmtId="0" fontId="5" fillId="3" borderId="2" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>
    <xf numFmtId="0" fontId="6" fillId="3" borderId="2" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>
    <xf numFmtId="0" fontId="5" fillId="3" borderId="3" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="0" fontId="7" fillId="3" borderId="3" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>
    <xf numFmtId="0" fontId="8" fillId="5" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="8" fillId="5" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>
    <xf numFmtId="0" fontId="0" fillId="3" borderId="4" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>
    <xf numFmtId="0" fontId="0" fillId="4" borderId="4" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>
    <xf numFmtId="0" fontId="9" fillId="3" borderId="4" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="9" fillId="4" borderId="4" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="0" fillId="3" borderId="4" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="0" fillId="4" borderId="4" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="10" fillId="3" borderId="4" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="11" fillId="6" borderId="5" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="8" fillId="2" borderId="6" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="3" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="12" fillId="2" borderId="7" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>
  </cellXfs>
  <cellStyles count="1">
    <cellStyle name="Normal" xfId="0" builtinId="0"/>
  </cellStyles>
</styleSheet>`;
}

function buildSheet1Xml(model: CorporateAuditReportModel): string {
  const rowsXml: string[] = [];
  const merges: string[] = [];

  // Fila 1: Margen superior negro
  rowsXml.push(renderRowXml(1, 12, [{ col: 1, style: 1 }]));

  // Filas 2-4: Cajetín Corporativo SGC (Col B:C = Logo San Martín | Col D:I = Razón Social | Col J:K = Control SGC)
  rowsXml.push(
    renderRowXml(2, 22, [
      { col: 2, style: 2, value: 'CARNES SAN MARTÍN' },
      { col: 3, style: 2 },
      { col: 4, style: 3, value: 'INDUSTRIAL COMERCIAL SAN MARTÍN, S.A.' },
      { col: 5, style: 3 },
      { col: 6, style: 3 },
      { col: 7, style: 3 },
      { col: 8, style: 3 },
      { col: 9, style: 3 },
      { col: 10, style: 8, value: '  CÓDIGO:' },
      { col: 11, style: 9, value: `  ${model.docCode}` },
    ])
  );
  merges.push('D2:I2');

  rowsXml.push(
    renderRowXml(3, 19, [
      { col: 2, style: 2 },
      { col: 3, style: 2 },
      { col: 4, style: 4, value: 'FINCA EL PARAÍSO · GERENCIA DE TECNOLOGÍA Y SISTEMAS' },
      { col: 5, style: 4 },
      { col: 6, style: 4 },
      { col: 7, style: 4 },
      { col: 8, style: 4 },
      { col: 9, style: 4 },
      { col: 10, style: 6, value: '  VERSIÓN:' },
      { col: 11, style: 7, value: `  ${model.docVersion}` },
    ])
  );
  merges.push('D3:I3');

  rowsXml.push(
    renderRowXml(4, 21, [
      { col: 2, style: 2 },
      { col: 3, style: 2 },
      { col: 4, style: 5, value: 'BITÁCORA OFICIAL DE AUDITORÍA Y CONTROL DE SISTEMA' },
      { col: 5, style: 5 },
      { col: 6, style: 5 },
      { col: 7, style: 5 },
      { col: 8, style: 5 },
      { col: 9, style: 5 },
      { col: 10, style: 6, value: '  EMISIÓN:' },
      { col: 11, style: 7, value: `  ${model.emissionDateShort}` },
    ])
  );
  merges.push('B2:C4', 'D4:I4');

  // Fila 5: Separador sobrio
  rowsXml.push(renderRowXml(5, 8, [{ col: 1, style: 1 }]));

  // Filas 6-7: Ficha Técnica de Control del Reporte (rectangular formal)
  rowsXml.push(
    renderRowXml(6, 20, [
      { col: 2, style: 10, value: 'UNIDAD OPERATIVA:  ' },
      { col: 3, style: 10 },
      { col: 4, style: 11, value: '  Bodega de Insumos — Finca El Paraíso' },
      { col: 5, style: 11 },
      { col: 6, style: 10, value: 'ALCANCE / FILTRO:  ' },
      { col: 7, style: 11, value: `  ${model.periodAndScope}` },
      { col: 8, style: 11 },
      { col: 9, style: 11 },
      { col: 10, style: 10, value: 'REGISTROS:  ' },
      { col: 11, style: 7, value: `  ${model.totalRecords}` },
    ])
  );
  merges.push('B6:C6', 'D6:E6', 'G6:I6');

  rowsXml.push(
    renderRowXml(7, 20, [
      { col: 2, style: 10, value: 'EMITIDO POR:  ' },
      { col: 3, style: 10 },
      { col: 4, style: 11, value: `  ${model.leaderFullName} (@${model.leaderUsername})` },
      { col: 5, style: 11 },
      { col: 6, style: 10, value: 'CARGO RESPONSABLE:  ' },
      { col: 7, style: 11, value: `  ${model.leaderTitle}` },
      { col: 8, style: 11 },
      { col: 9, style: 11 },
      { col: 10, style: 10, value: 'INCIDENCIAS:  ' },
      {
        col: 11,
        style: model.incidentCount > 0 ? 21 : 7,
        value: model.incidentCount,
        isNumber: true,
      },
    ])
  );
  merges.push('B7:C7', 'D7:E7', 'G7:I7');

  // Fila 8: Separador
  rowsXml.push(renderRowXml(8, 10, [{ col: 1, style: 1 }]));

  // Fila 9: Encabezados de Tabla Oficial
  rowsXml.push(
    renderRowXml(9, 24, [
      { col: 2, style: 12, value: 'ID' },
      { col: 3, style: 12, value: 'FECHA Y HORA' },
      { col: 4, style: 13, value: '  MÓDULO' },
      { col: 5, style: 13, value: '  OPERACIÓN' },
      { col: 6, style: 13, value: '  REFERENCIA' },
      { col: 7, style: 13, value: '  USUARIO / ACTOR' },
      { col: 8, style: 13, value: '  CARGO' },
      { col: 9, style: 13, value: '  DESCRIPCIÓN DEL REGISTRO' },
      { col: 10, style: 12, value: 'ORIGEN IP' },
      { col: 11, style: 12, value: 'ESTADO' },
    ])
  );

  let currentRow = 10;
  if (model.rows.length === 0) {
    const empty: CellSpec[] = [
      { col: 2, style: 14, value: '  Sin movimientos registrados para el criterio consultado.' },
    ];
    for (let c = 3; c <= 11; c++) empty.push({ col: c, style: 14 });
    rowsXml.push(renderRowXml(currentRow, 24, empty));
    merges.push(`B${currentRow}:K${currentRow}`);
    currentRow++;
  } else {
    model.rows.forEach((item, idx) => {
      const even = idx % 2 === 0;
      const txt = even ? 14 : 15;
      const mono = even ? 16 : 17;
      const wrap = even ? 18 : 19;
      const stStyle = item.status === 'INCIDENCIA' ? 21 : 20;
      const rh = item.description.length > 90 ? 32 : 22;

      rowsXml.push(
        renderRowXml(currentRow, rh, [
          { col: 2, style: mono, value: item.id, isNumber: true },
          { col: 3, style: mono, value: item.formattedDate },
          { col: 4, style: txt, value: `  ${item.moduleLabel}` },
          { col: 5, style: txt, value: `  ${item.actionLabel}` },
          { col: 6, style: txt, value: `  ${item.referenceLabel}` },
          { col: 7, style: txt, value: `  ${item.actorName}` },
          { col: 8, style: txt, value: `  ${item.actorRoleLabel}` },
          { col: 9, style: wrap, value: item.description },
          { col: 10, style: mono, value: item.originIp },
          { col: 11, style: stStyle, value: item.statusLabel },
        ])
      );
      currentRow++;
    });
  }

  const lastDataRow = Math.max(10, currentRow - 1);

  // Espacio para firmas formales
  rowsXml.push(renderRowXml(currentRow++, 16, [{ col: 1, style: 1 }]));
  rowsXml.push(renderRowXml(currentRow++, 18, [{ col: 1, style: 1 }]));

  // Línea de Firmas (3 bloques corporativos)
  const sigNameRow = currentRow++;
  rowsXml.push(
    renderRowXml(sigNameRow, 20, [
      { col: 2, style: 22, value: model.leaderFullName },
      { col: 3, style: 22 },
      { col: 4, style: 22 },
      { col: 5, style: 1 },
      { col: 6, style: 22, value: 'Administración de Bodega' },
      { col: 7, style: 22 },
      { col: 8, style: 22 },
      { col: 9, style: 1 },
      { col: 10, style: 22, value: 'Auditoría Interna' },
      { col: 11, style: 22 },
    ])
  );
  merges.push(`B${sigNameRow}:D${sigNameRow}`, `F${sigNameRow}:H${sigNameRow}`, `J${sigNameRow}:K${sigNameRow}`);

  const sigRoleRow = currentRow++;
  rowsXml.push(
    renderRowXml(sigRoleRow, 18, [
      { col: 2, style: 23, value: `${model.leaderTitle} — Tecnología y Sistemas` },
      { col: 3, style: 23 },
      { col: 4, style: 23 },
      { col: 5, style: 1 },
      { col: 6, style: 23, value: 'Finca El Paraíso — Revisión Operativa' },
      { col: 7, style: 23 },
      { col: 8, style: 23 },
      { col: 9, style: 1 },
      { col: 10, style: 23, value: 'Industrial Comercial San Martín, S.A.' },
      { col: 11, style: 23 },
    ])
  );
  merges.push(`B${sigRoleRow}:D${sigRoleRow}`, `F${sigRoleRow}:H${sigRoleRow}`, `J${sigRoleRow}:K${sigRoleRow}`);

  rowsXml.push(renderRowXml(currentRow++, 12, [{ col: 1, style: 1 }]));

  const legalRow = currentRow++;
  const legalCells: CellSpec[] = [
    {
      col: 2,
      style: 24,
      value: `Industrial Comercial San Martín, S.A. · Finca El Paraíso (Km 66.8 Carretera Nandaime - Rivas) · PBX: (505) 2254-5011 · Impreso: ${model.emissionDateTime}`,
    },
  ];
  for (let c = 3; c <= 11; c++) legalCells.push({ col: c, style: 24 });
  rowsXml.push(renderRowXml(legalRow, 20, legalCells));
  merges.push(`B${legalRow}:K${legalRow}`);

  for (let extra = 0; extra < 20; extra++) {
    rowsXml.push(renderRowXml(currentRow + extra, 20, [{ col: 1, style: 1 }]));
  }

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheetViews>
    <sheetView tabSelected="1" showGridLines="0" workbookViewId="0">
      <pane ySplit="9" topLeftCell="A10" activePane="bottomLeft" state="frozen"/>
      <selection pane="bottomLeft" activeCell="B10" sqref="B10"/>
    </sheetView>
  </sheetViews>
  <sheetFormatPr defaultRowHeight="20" customHeight="1"/>
  <cols>
    <col min="1" max="1" width="3" customWidth="1" style="1"/>
    <col min="2" max="2" width="9" customWidth="1" style="1"/>
    <col min="3" max="3" width="21" customWidth="1" style="1"/>
    <col min="4" max="4" width="21" customWidth="1" style="1"/>
    <col min="5" max="5" width="26" customWidth="1" style="1"/>
    <col min="6" max="6" width="22" customWidth="1" style="1"/>
    <col min="7" max="7" width="24" customWidth="1" style="1"/>
    <col min="8" max="8" width="23" customWidth="1" style="1"/>
    <col min="9" max="9" width="54" customWidth="1" style="1"/>
    <col min="10" max="10" width="17" customWidth="1" style="1"/>
    <col min="11" max="11" width="15" customWidth="1" style="1"/>
    <col min="12" max="40" width="12" customWidth="1" style="1"/>
  </cols>
  <sheetData>
    ${rowsXml.join('\n    ')}
  </sheetData>
  <autoFilter ref="B9:K${lastDataRow}"/>
  <mergeCells count="${merges.length}">${merges.map((m) => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>
  <pageMargins left="0.4" right="0.4" top="0.4" bottom="0.4" header="0.2" footer="0.2"/>
  <pageSetup paperSize="1" orientation="landscape"/>
  <drawing r:id="rId1"/>
</worksheet>`;
}

function buildSheet2Xml(model: CorporateAuditReportModel): string {
  const rowsXml: string[] = [];
  const merges: string[] = [];

  rowsXml.push(renderRowXml(1, 12, [{ col: 1, style: 1 }]));
  rowsXml.push(
    renderRowXml(2, 24, [
      { col: 2, style: 3, value: 'INDUSTRIAL COMERCIAL SAN MARTÍN, S.A. — CONSOLIDADO DE AUDITORÍA' },
      { col: 3, style: 3 },
      { col: 4, style: 3 },
      { col: 5, style: 3 },
      { col: 6, style: 3 },
    ])
  );
  merges.push('B2:F2');

  rowsXml.push(
    renderRowXml(3, 19, [
      {
        col: 2,
        style: 4,
        value: `Código ${model.docCode} · Emitido por ${model.leaderFullName} (${model.leaderTitle}) · Fecha: ${model.emissionDateTime}`,
      },
      { col: 3, style: 4 },
      { col: 4, style: 4 },
      { col: 5, style: 4 },
      { col: 6, style: 4 },
    ])
  );
  merges.push('B3:F3');

  rowsXml.push(renderRowXml(4, 12, [{ col: 1, style: 1 }]));

  // Tabla por módulo
  rowsXml.push(
    renderRowXml(5, 22, [
      { col: 2, style: 13, value: '  MÓDULO DEL SISTEMA' },
      { col: 3, style: 12, value: 'OPERACIONES REGULARES' },
      { col: 4, style: 12, value: 'INCIDENCIAS' },
      { col: 5, style: 12, value: 'TOTAL REGISTROS' },
      { col: 6, style: 12, value: '% PARTICIPACIÓN' },
    ])
  );

  let r = 6;
  for (const m of model.summaryByModule) {
    const pct = model.totalRecords > 0 ? `${((m.total / model.totalRecords) * 100).toFixed(1)}%` : '0.0%';
    rowsXml.push(
      renderRowXml(r++, 21, [
        { col: 2, style: 14, value: `  ${m.module}` },
        { col: 3, style: 16, value: m.regular, isNumber: true },
        { col: 4, style: m.incidents > 0 ? 21 : 16, value: m.incidents, isNumber: true },
        { col: 5, style: 16, value: m.total, isNumber: true },
        { col: 6, style: 16, value: pct },
      ])
    );
  }

  rowsXml.push(renderRowXml(r++, 16, [{ col: 1, style: 1 }]));

  // Tabla por usuario
  rowsXml.push(
    renderRowXml(r++, 22, [
      { col: 2, style: 13, value: '  NOMBRE / ACTOR' },
      { col: 3, style: 13, value: '  CUENTA USUARIO' },
      { col: 4, style: 13, value: '  CARGO ASIGNADO' },
      { col: 5, style: 12, value: 'TOTAL REGISTROS' },
      { col: 6, style: 12, value: 'INCIDENCIAS' },
    ])
  );

  for (const u of model.summaryByUser) {
    rowsXml.push(
      renderRowXml(r++, 21, [
        { col: 2, style: 14, value: `  ${u.actor}` },
        { col: 3, style: 16, value: u.username },
        { col: 4, style: 14, value: `  ${u.role}` },
        { col: 5, style: 16, value: u.total, isNumber: true },
        { col: 6, style: u.incidents > 0 ? 21 : 16, value: u.incidents, isNumber: true },
      ])
    );
  }

  for (let extra = 0; extra < 22; extra++) {
    rowsXml.push(renderRowXml(r + extra, 20, [{ col: 1, style: 1 }]));
  }

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetViews>
    <sheetView showGridLines="0" workbookViewId="0"/>
  </sheetViews>
  <sheetFormatPr defaultRowHeight="20" customHeight="1"/>
  <cols>
    <col min="1" max="1" width="3" customWidth="1" style="1"/>
    <col min="2" max="2" width="32" customWidth="1" style="1"/>
    <col min="3" max="3" width="24" customWidth="1" style="1"/>
    <col min="4" max="4" width="26" customWidth="1" style="1"/>
    <col min="5" max="5" width="20" customWidth="1" style="1"/>
    <col min="6" max="6" width="20" customWidth="1" style="1"/>
    <col min="7" max="35" width="12" customWidth="1" style="1"/>
  </cols>
  <sheetData>
    ${rowsXml.join('\n    ')}
  </sheetData>
  <mergeCells count="${merges.length}">${merges.map((m) => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>
  <pageMargins left="0.4" right="0.4" top="0.4" bottom="0.4" header="0.2" footer="0.2"/>
  <pageSetup paperSize="1" orientation="landscape"/>
</worksheet>`;
}

function buildDrawingXml(): { drawingXml: string; drawingRelsXml: string } {
  // Posiciona el isotipo octogonal sobre fondo #121214 centrado en la celda fusionada B2:C4
  const drawingXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <xdr:oneCellAnchor>
    <xdr:from>
      <xdr:col>1</xdr:col>
      <xdr:colOff>640000</xdr:colOff>
      <xdr:row>1</xdr:row>
      <xdr:rowOff>48000</xdr:rowOff>
    </xdr:from>
    <xdr:ext cx="400000" cy="400000"/>
    <xdr:pic>
      <xdr:nvPicPr>
        <xdr:cNvPr id="2" name="IsotipoSanMartin" descr="Carnes San Martin"/>
        <xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr>
      </xdr:nvPicPr>
      <xdr:blipFill>
        <a:blip r:embed="rId1"/>
        <a:stretch><a:fillRect/></a:stretch>
      </xdr:blipFill>
      <xdr:spPr>
        <a:xfrm>
          <a:off x="0" y="0"/>
          <a:ext cx="400000" cy="400000"/>
        </a:xfrm>
        <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
      </xdr:spPr>
    </xdr:pic>
    <xdr:clientData/>
  </xdr:oneCellAnchor>
</xdr:wsDr>`;

  const drawingRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/logo-dark.png"/>
</Relationships>`;

  return { drawingXml, drawingRelsXml };
}

export function generateExecutiveAuditXlsx(model: CorporateAuditReportModel): Buffer {
  const darkMarkPng = renderCorporateDarkMarkPng();

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Default Extension="png" ContentType="image/png"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
  <Override PartName="/xl/drawings/drawing1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>
</Types>`;

  const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

  const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="Bitacora SGC" sheetId="1" r:id="rId1"/>
    <sheet name="Consolidado" sheetId="2" r:id="rId2"/>
  </sheets>
</workbook>`;

  const workbookRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

  const sheet1RelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing1.xml"/>
</Relationships>`;

  const { drawingXml, drawingRelsXml } = buildDrawingXml();

  const entries: ZipEntry[] = [
    { name: '[Content_Types].xml', data: Buffer.from(contentTypesXml, 'utf8') },
    { name: '_rels/.rels', data: Buffer.from(rootRelsXml, 'utf8') },
    { name: 'xl/workbook.xml', data: Buffer.from(workbookXml, 'utf8') },
    { name: 'xl/_rels/workbook.xml.rels', data: Buffer.from(workbookRelsXml, 'utf8') },
    { name: 'xl/styles.xml', data: Buffer.from(buildStylesXml(), 'utf8') },
    { name: 'xl/worksheets/sheet1.xml', data: Buffer.from(buildSheet1Xml(model), 'utf8') },
    { name: 'xl/worksheets/sheet2.xml', data: Buffer.from(buildSheet2Xml(model), 'utf8') },
    { name: 'xl/worksheets/_rels/sheet1.xml.rels', data: Buffer.from(sheet1RelsXml, 'utf8') },
    { name: 'xl/drawings/drawing1.xml', data: Buffer.from(drawingXml, 'utf8') },
    { name: 'xl/drawings/_rels/drawing1.xml.rels', data: Buffer.from(drawingRelsXml, 'utf8') },
    { name: 'xl/media/logo-dark.png', data: darkMarkPng },
  ];

  return createZipArchive(entries);
}
