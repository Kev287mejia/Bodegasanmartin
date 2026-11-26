import fs from 'node:fs';
import path from 'node:path';
import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';
import {
  DELETION_CATEGORY_LABELS,
  REMISSION_AREA_FORMATS,
  type DeletionCategory,
  type RemissionAreaFormatDef,
} from '@sanmartin/shared';
import { env } from '../configuracion/entorno.js';

export interface RemissionPdfData {
  id: string;
  folio: string;
  status: 'ACTIVA' | 'ELIMINADA';
  destinationLabel: string;
  recipientName: string;
  recipientIdDoc: string;
  recipientSignature?: string | null;
  notes: string;
  issuedByName: string;
  issuedByRole: string;
  issuedAt: Date | string;
  verificationHash: string;
  deletedByName?: string | null;
  deletedAt?: Date | string | null;
  deletionCategory?: string | null;
  deletionReason?: string | null;
  items: Array<{
    productSkuSnapshot: string;
    productNameSnapshot: string;
    unitSnapshot: string;
    lotNumberSnapshot: string;
    expiryDateSnapshot: string | null;
    locationCodeSnapshot: string;
    itemNote?: string | null;
    quantity: string | number;
  }>;
}

const COLORS = {
  red: '#E60000',
  black: '#0C0C0E',
  slate: '#475569',
  muted: '#64748B',
  border: '#D4D4D8',
  panel: '#F6F5F2',
  dangerBg: '#FEF2F2',
  dangerBorder: '#DC2626',
};

function fmtDateTime(value: Date | string | null | undefined): string {
  if (!value) return '—';
  const d = typeof value === 'string' ? new Date(value) : value;
  return new Intl.DateTimeFormat('es-NI', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(d);
}

function fmtQty(value: string | number): string {
  const n = Number(value);
  return Number.isInteger(n) ? String(n) : n.toFixed(2);
}

function getLogoPath(): string | null {
  for (const fileName of ['logo-san-martin.png', 'logo-san-martin.jpg']) {
    const candidate = path.join(env.BRAND_ASSETS_DIR, fileName);
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

function decodeDataUrlPng(dataUrl: string | null | undefined): Buffer | null {
  if (!dataUrl || !dataUrl.startsWith('data:image/png;base64,')) return null;
  try {
    return Buffer.from(dataUrl.slice('data:image/png;base64,'.length), 'base64');
  } catch {
    return null;
  }
}

export async function generateRemissionPdf(
  data: RemissionPdfData,
  format: string,
  checkedBoxes?: string[]
): Promise<Buffer> {
  const qrPayload = JSON.stringify({
    empresa: 'CARNES SAN MARTIN',
    bodega: 'FINCA EL PARAISO',
    folio: data.folio,
    estado: data.status,
    despachador: data.issuedByName,
    hash: data.verificationHash,
  });
  const qrBuffer = await QRCode.toBuffer(qrPayload, {
    width: format === 'carta' ? 110 : 88,
    margin: 1,
    color: { dark: '#0C0C0E', light: '#FFFFFF' },
  });

  if (format === 'ticket80') {
    return buildTicket80Pdf(data, qrBuffer);
  }
  const areaFormat = REMISSION_AREA_FORMATS.find((f) => f.id === format);
  if (areaFormat) {
    return buildAreaTalonarioPdf(data, areaFormat, qrBuffer, checkedBoxes);
  }
  return buildCartaPdf(data, qrBuffer);
}

function buildCartaPdf(data: RemissionPdfData, qrBuffer: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'LETTER',
      margins: { top: 30, bottom: 30, left: 36, right: 36 },
      info: {
        Title: `Remisión ${data.folio} — Industrial Comercial San Martín, S.A.`,
        Author: 'Industrial Comercial San Martín, S.A. — Finca El Paraíso',
      },
    });

    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const pageWidth = doc.page.width;
    const contentWidth = pageWidth - 72;
    const ink = '#1E40AF';
    const textDark = '#0F172A';
    const redFolio = '#DC2626';

    // Encabezado oficial estilo talonario San Martín (vertical Carta)
    const logoPath = getLogoPath();
    if (logoPath) {
      doc.image(logoPath, 38, 22, { width: 42 });
    } else {
      drawSanMartinLogoLockup(doc, 36, 28, '#E60000', ink, true);
    }

    doc
      .fillColor(ink)
      .font('Helvetica-Bold')
      .fontSize(13)
      .text('INDUSTRIAL COMERCIAL SAN MARTIN, S.A.', 140, 26, { width: 320, align: 'center' });
    doc
      .font('Helvetica-Bold')
      .fontSize(9)
      .text('FINCA EL PARAÍSO', 140, 42, { width: 320, align: 'center' });
    doc
      .font('Helvetica')
      .fontSize(7.5)
      .text('Managua: (505) 2254-5011 * Fax: (505) 2268-8441', 140, 54, {
        width: 320,
        align: 'center',
      });
    doc
      .font('Helvetica-Bold')
      .fontSize(10.5)
      .text('COMPROBANTE DE SALIDA DE BODEGA', 140, 68, { width: 320, align: 'center' });

    // Folio rojo + Fecha DÍA | MES | AÑO a la derecha
    doc
      .fillColor(redFolio)
      .font('Helvetica-Bold')
      .fontSize(11)
      .text(`N° ${data.folio}`, pageWidth - 196, 26, { width: 160, align: 'right' });

    const issued = typeof data.issuedAt === 'string' ? new Date(data.issuedAt) : data.issuedAt;
    const dd = String(issued.getDate()).padStart(2, '0');
    const mm = String(issued.getMonth() + 1).padStart(2, '0');
    const yyyy = String(issued.getFullYear());
    const dateX = pageWidth - 138;
    const dateY = 48;
    doc.rect(dateX, dateY, 102, 28).lineWidth(0.9).strokeColor(ink).stroke();
    doc.moveTo(dateX, dateY + 11).lineTo(dateX + 102, dateY + 11).stroke();
    doc.moveTo(dateX + 34, dateY).lineTo(dateX + 34, dateY + 28).stroke();
    doc.moveTo(dateX + 68, dateY).lineTo(dateX + 68, dateY + 28).stroke();
    doc.fillColor(ink).font('Helvetica-Bold').fontSize(6.5);
    doc.text('DÍA', dateX, dateY + 3, { width: 34, align: 'center' });
    doc.text('MES', dateX + 34, dateY + 3, { width: 34, align: 'center' });
    doc.text('AÑO', dateX + 68, dateY + 3, { width: 34, align: 'center' });
    doc.fillColor(textDark).font('Helvetica-Bold').fontSize(8.5);
    doc.text(dd, dateX, dateY + 15, { width: 34, align: 'center' });
    doc.text(mm, dateX + 34, dateY + 15, { width: 34, align: 'center' });
    doc.text(yyyy, dateX + 68, dateY + 15, { width: 34, align: 'center' });

    let y = 92;

    if (data.status === 'ELIMINADA') {
      doc.save();
      doc.rotate(-32, { origin: [pageWidth / 2, 410] });
      doc
        .fillColor(redFolio)
        .fillOpacity(0.11)
        .font('Helvetica-Bold')
        .fontSize(54)
        .text('ANULADA / ELIMINADA', 60, 380, { align: 'center', width: 500 });
      doc.restore();
      doc.fillOpacity(1);

      const catLabel =
        data.deletionCategory &&
        data.deletionCategory in DELETION_CATEGORY_LABELS
          ? DELETION_CATEGORY_LABELS[data.deletionCategory as DeletionCategory]
          : data.deletionCategory ?? 'Anulación auditada';

      doc.rect(36, y, contentWidth, 46).lineWidth(1).fillAndStroke('#FEF2F2', redFolio);
      doc
        .fillColor(redFolio)
        .font('Helvetica-Bold')
        .fontSize(8.5)
        .text('DOCUMENTO ANULADO (EXISTENCIA REVERTIDA AL INVENTARIO)', 44, y + 7);
      doc
        .fillColor(textDark)
        .font('Helvetica')
        .fontSize(8)
        .text(
          `Anuló: ${data.deletedByName ?? '—'}  ·  Fecha: ${fmtDateTime(data.deletedAt)}  ·  Causal: ${catLabel}`,
          44,
          y + 19,
          { width: contentWidth - 16 }
        )
        .text(`Motivo: ${data.deletionReason ?? '—'}`, 44, y + 31, {
          width: contentWidth - 16,
        });
      y += 56;
    }

    // Ficha de datos limpia con bordes azules finos
    doc.rect(36, y, contentWidth, 56).lineWidth(0.9).strokeColor(ink).stroke();
    doc.moveTo(36, y + 28).lineTo(36 + contentWidth, y + 28).lineWidth(0.5).strokeColor(ink).stroke();
    doc.moveTo(310, y).lineTo(310, y + 56).stroke();

    doc.fillColor(ink).font('Helvetica-Bold').fontSize(7.5);
    doc.text('Destino / Área:', 44, y + 5);
    doc.text('Fecha y Hora:', 318, y + 5);
    doc.text('Retirado por:', 44, y + 33);
    doc.text('Entregado por:', 318, y + 33);

    doc.fillColor(textDark).font('Helvetica').fontSize(8.5);
    doc.text(data.destinationLabel, 112, y + 5, { width: 192, lineBreak: false, ellipsis: true });
    doc.text(fmtDateTime(data.issuedAt), 382, y + 5, { width: 185 });
    doc.text(
      data.recipientIdDoc ? `${data.recipientName} (Doc: ${data.recipientIdDoc})` : data.recipientName,
      112,
      y + 33,
      { width: 192, lineBreak: false, ellipsis: true }
    );
    doc.text(data.issuedByName, 382, y + 33, { width: 185, lineBreak: false, ellipsis: true });

    y += 64;

    if (data.notes) {
      doc
        .fillColor(ink)
        .font('Helvetica-Bold')
        .fontSize(8)
        .text('Observaciones: ', 36, y, { continued: true })
        .fillColor(textDark)
        .font('Helvetica')
        .text(data.notes, { width: contentWidth });
      y = doc.y + 8;
    }

    // Tabla estilo formato impreso (cuadrícula azul fina)
    const c1 = 72; // Código
    const c2 = 200; // Descripción
    const c3 = 128; // Lote / Ubicación
    const c4 = 58; // Unidad
    const c5 = contentWidth - (c1 + c2 + c3 + c4); // Cantidad
    const headerH = 22;
    const minRows = Math.max(12, data.items.length);
    const rowH = 22;
    const tableY = y;
    const tableH = headerH + minRows * rowH;

    doc.rect(36, tableY, contentWidth, tableH).lineWidth(0.9).strokeColor(ink).stroke();
    doc.moveTo(36, tableY + headerH).lineTo(36 + contentWidth, tableY + headerH).stroke();

    const colXs = [36 + c1, 36 + c1 + c2, 36 + c1 + c2 + c3, 36 + c1 + c2 + c3 + c4];
    for (const cx of colXs) {
      doc.moveTo(cx, tableY).lineTo(cx, tableY + tableH).lineWidth(0.6).strokeColor(ink).stroke();
    }

    doc.fillColor(ink).font('Helvetica-Bold').fontSize(8);
    doc.text('Código', 38, tableY + 7, { width: c1 - 4, align: 'center' });
    doc.text('Descripción de Productos', 36 + c1 + 4, tableY + 7, { width: c2 - 8, align: 'center' });
    doc.text('Lote / Ubicación', 36 + c1 + c2 + 4, tableY + 7, { width: c3 - 8, align: 'center' });
    doc.text('Unidad', 36 + c1 + c2 + c3 + 2, tableY + 7, { width: c4 - 4, align: 'center' });
    doc.text('Cantidad', 36 + c1 + c2 + c3 + c4 + 2, tableY + 7, { width: c5 - 6, align: 'center' });

    for (let i = 0; i < minRows; i++) {
      const ry = tableY + headerH + i * rowH;
      if (i > 0) {
        doc.moveTo(36, ry).lineTo(36 + contentWidth, ry).lineWidth(0.45).strokeColor(ink).stroke();
      }
      const item = data.items[i];
      if (!item) continue;

      doc.fillColor(textDark).font('Helvetica-Bold').fontSize(8);
      doc.text(item.productSkuSnapshot, 40, ry + 7, {
        width: c1 - 8,
        lineBreak: false,
        ellipsis: true,
      });

      doc.font('Helvetica').fontSize(8);
      doc.text(item.productNameSnapshot, 36 + c1 + 4, ry + 6, {
        width: c2 - 8,
        lineBreak: false,
        ellipsis: true,
      });

      doc.fontSize(7.2);
      const lotInfo = `${item.lotNumberSnapshot} · ${item.locationCodeSnapshot}`;
      doc.text(lotInfo, 36 + c1 + c2 + 4, ry + 7, {
        width: c3 - 8,
        lineBreak: false,
        ellipsis: true,
      });

      doc.font('Helvetica-Bold').fontSize(7.8);
      doc.text(item.unitSnapshot, 36 + c1 + c2 + c3 + 2, ry + 7, {
        width: c4 - 4,
        align: 'center',
        lineBreak: false,
      });

      doc.font('Helvetica-Bold').fontSize(8.5);
      doc.text(fmtQty(item.quantity), 36 + c1 + c2 + c3 + c4 + 2, ry + 6.5, {
        width: c5 - 8,
        align: 'right',
        lineBreak: false,
      });
    }

    y = tableY + tableH + 8;
    doc
      .fillColor(ink)
      .font('Helvetica-Bold')
      .fontSize(8)
      .text(`Total de líneas despachadas: ${data.items.length}`, 36, y);

    // Firmas al pie + QR
    const footerY = Math.max(y + 24, 650);
    const sigY = footerY + 46;
    const sigPng = decodeDataUrlPng(data.recipientSignature);
    if (sigPng) {
      try {
        doc.image(sigPng, 52, footerY + 10, { fit: [110, 34], align: 'center' });
      } catch {
        // Ignorar firma corrupta
      }
    }

    doc.moveTo(40, sigY).lineTo(186, sigY).lineWidth(0.8).strokeColor(ink).stroke();
    doc.fillColor(ink).font('Helvetica').fontSize(7.5);
    doc.text(`Recibido por (${data.recipientName})`, 36, sigY + 4, {
      width: 154,
      align: 'center',
      lineBreak: false,
      ellipsis: true,
    });

    doc.moveTo(214, sigY).lineTo(354, sigY).stroke();
    doc.text('Autorizado por', 214, sigY + 4, { width: 140, align: 'center' });

    doc.moveTo(380, sigY).lineTo(516, sigY).stroke();
    doc.text(`Entregado por (${data.issuedByName})`, 374, sigY + 4, {
      width: 148,
      align: 'center',
      lineBreak: false,
      ellipsis: true,
    });

    doc.image(qrBuffer, pageWidth - 92, footerY + 8, { width: 54 });
    doc
      .fillColor('#64748B')
      .font('Helvetica')
      .fontSize(6.5)
      .text(`Ref: ${data.verificationHash.slice(0, 12)}`, pageWidth - 102, footerY + 64, {
        width: 66,
        align: 'center',
      });

    doc.end();
  });
}

function buildTicket80Pdf(data: RemissionPdfData, qrBuffer: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    // 80mm = 226.77 pt; ticket térmico monocromático limpio
    const notesExtra = data.items.filter((i) => i.itemNote && i.itemNote.trim()).length * 12;
    const baseHeight =
      360 + data.items.length * 34 + notesExtra + (data.status === 'ELIMINADA' ? 58 : 0);
    const width = 226.77;

    const doc = new PDFDocument({
      size: [width, Math.max(430, baseHeight)],
      margins: { top: 12, bottom: 12, left: 12, right: 12 },
      info: {
        Title: `Ticket ${data.folio} — Industrial Comercial San Martín, S.A.`,
      },
    });

    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const w = width - 24;
    const ink = '#0F172A';
    let y = 12;

    // Logo oficial centrado (sin texto duplicado)
    const logoPath = getLogoPath();
    if (logoPath) {
      doc.image(logoPath, (width - 34) / 2, y, { width: 34 });
      y += 46;
    } else {
      drawSanMartinMark(doc, (width - 26) / 2, y, 26, '#0F172A');
      y += 32;
    }

    doc
      .fillColor(ink)
      .font('Helvetica-Bold')
      .fontSize(8.5)
      .text('INDUSTRIAL COMERCIAL SAN MARTIN, S.A.', 12, y, { width: w, align: 'center' });
    y += 11;
    doc
      .font('Helvetica-Bold')
      .fontSize(7.5)
      .text('FINCA EL PARAÍSO · BODEGA', 12, y, { width: w, align: 'center' });
    y += 10;
    doc
      .font('Helvetica')
      .fontSize(6.8)
      .text('Tel: (505) 2254-5011', 12, y, { width: w, align: 'center' });
    y += 11;
    doc
      .font('Helvetica-Bold')
      .fontSize(8.5)
      .text(`REMISIÓN N° ${data.folio}`, 12, y, { width: w, align: 'center' });
    y += 13;

    if (data.status === 'ELIMINADA') {
      doc.rect(12, y, w, 40).lineWidth(0.8).strokeColor(ink).stroke();
      doc
        .font('Helvetica-Bold')
        .fontSize(7.5)
        .text('DOCUMENTO ANULADO', 14, y + 5, { width: w - 4, align: 'center' });
      doc
        .font('Helvetica')
        .fontSize(6.5)
        .text(`Anuló: ${data.deletedByName ?? '—'}`, 16, y + 16, { width: w - 8 })
        .text(`Motivo: ${data.deletionReason ?? '—'}`, 16, y + 26, { width: w - 8 });
      y += 46;
    }

    const drawLine = () => {
      doc
        .moveTo(12, y)
        .lineTo(width - 12, y)
        .lineWidth(0.6)
        .strokeColor(ink)
        .stroke();
      y += 6;
    };

    drawLine();

    doc.fillColor(ink).font('Helvetica').fontSize(7.2);
    doc.text(`Fecha: ${fmtDateTime(data.issuedAt)}`, 12, y, { width: w });
    y = doc.y + 2;
    doc.text(`Área/Destino: ${data.destinationLabel}`, 12, y, { width: w });
    y = doc.y + 2;
    doc.text(`Retiró: ${data.recipientName}`, 12, y, { width: w });
    y = doc.y + 2;
    doc.text(`Entregó: ${data.issuedByName}`, 12, y, { width: w });
    y = doc.y + 6;

    drawLine();

    doc.font('Helvetica-Bold').fontSize(7.2);
    doc.text('PRODUCTO', 12, y, { width: w * 0.65 });
    doc.text('CANT.', 12, y, { width: w, align: 'right' });
    y += 11;

    for (const item of data.items) {
      doc
        .font('Helvetica-Bold')
        .fontSize(7.3)
        .text(item.productNameSnapshot, 12, y, { width: w * 0.68 });
      const nextY = doc.y;
      doc
        .font('Helvetica-Bold')
        .fontSize(7.5)
        .text(`${fmtQty(item.quantity)} ${item.unitSnapshot}`, 12, y, {
          width: w,
          align: 'right',
        });
      y = Math.max(nextY, doc.y) + 1;

      doc
        .font('Helvetica')
        .fontSize(6.5)
        .text(
          `Cod: ${item.productSkuSnapshot} · Lote: ${item.lotNumberSnapshot}`,
          12,
          y,
          { width: w }
        );
      y = doc.y + 2;

      if (item.itemNote && item.itemNote.trim()) {
        doc
          .font('Helvetica')
          .fontSize(6.5)
          .text(`Obs: ${item.itemNote.trim()}`, 12, y, { width: w });
        y = doc.y + 3;
      } else {
        y += 2;
      }
    }

    drawLine();

    doc
      .font('Helvetica-Bold')
      .fontSize(7.2)
      .text(`Total líneas: ${data.items.length}`, 12, y, { width: w, align: 'center' });
    y += 12;

    const sigPng = decodeDataUrlPng(data.recipientSignature);
    if (sigPng) {
      try {
        doc.image(sigPng, (width - 100) / 2, y, { fit: [100, 28], align: 'center' });
        y += 30;
      } catch {
        y += 16;
      }
    } else {
      y += 20;
    }

    doc
      .moveTo(32, y)
      .lineTo(width - 32, y)
      .lineWidth(0.7)
      .strokeColor(ink)
      .stroke();
    doc
      .font('Helvetica')
      .fontSize(6.8)
      .text(`Recibió: ${data.recipientName}`, 12, y + 4, { width: w, align: 'center' });
    y += 18;

    doc.image(qrBuffer, (width - 64) / 2, y, { width: 64 });

    doc.end();
  });
}

export interface CountSheetRow {
  zoneCode: string;
  zoneName: string;
  locationCode: string;
  sku: string;
  productName: string;
  unit: string;
  lotNumber: string;
  expiryDate: string | null;
  systemQty: number;
}

export function generateCountSheetPdf(params: {
  generatedBy: string;
  zoneFilterLabel: string;
  rows: CountSheetRow[];
}): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'LETTER',
      margins: { top: 32, bottom: 32, left: 36, right: 36 },
      info: { Title: 'Hoja de Conteo Físico — Bodega Finca El Paraíso' },
    });

    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const pageWidth = doc.page.width;
    const contentWidth = pageWidth - 72;

    const drawHeader = () => {
      doc.rect(0, 0, pageWidth, 7).fill(COLORS.red);
      const logoPath = getLogoPath();
      if (logoPath) {
        doc.image(logoPath, 36, 20, { width: 44 });
      }
      doc
        .fillColor(COLORS.black)
        .font('Helvetica-Bold')
        .fontSize(13)
        .text('CARNES SAN MARTÍN · BODEGA FINCA EL PARAÍSO', 90, 22);
      doc
        .fillColor(COLORS.red)
        .font('Helvetica-Bold')
        .fontSize(9)
        .text('HOJA DE CONTEO FÍSICO DE INVENTARIO', 90, 39);
      doc
        .fillColor(COLORS.muted)
        .font('Helvetica')
        .fontSize(8)
        .text(
          `Área: ${params.zoneFilterLabel}  |  Emitido: ${fmtDateTime(new Date())}  |  Por: ${params.generatedBy}`,
          90,
          52
        );

      doc
        .moveTo(36, 72)
        .lineTo(pageWidth - 36, 72)
        .lineWidth(1.2)
        .strokeColor(COLORS.black)
        .stroke();

      const y = 80;
      doc.rect(36, y, contentWidth, 20).fill(COLORS.black);
      doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(7.2);
      doc.text('UBICACIÓN', 42, y + 6, { width: 78 });
      doc.text('PRODUCTO / SKU', 122, y + 6, { width: 170 });
      doc.text('LOTE / VENCE', 294, y + 6, { width: 88 });
      doc.text('SISTEMA', 384, y + 6, { width: 58, align: 'right' });
      doc.text('FÍSICO', 450, y + 6, { width: 60, align: 'center' });
      doc.text('DIF.', 516, y + 6, { width: 52, align: 'center' });
      return y + 20;
    };

    let y = drawHeader();

    params.rows.forEach((row, idx) => {
      const rh = 24;
      if (y + rh > 710) {
        doc.addPage();
        y = drawHeader();
      }
      if (idx % 2 === 1) {
        doc.rect(36, y, contentWidth, rh).fill('#FAF9F7');
      }
      doc
        .moveTo(36, y + rh)
        .lineTo(pageWidth - 36, y + rh)
        .lineWidth(0.5)
        .strokeColor(COLORS.border)
        .stroke();

      doc.fillColor(COLORS.black).font('Courier-Bold').fontSize(7.4);
      doc.text(row.locationCode, 42, y + 7, { width: 78 });

      doc.font('Helvetica-Bold').fontSize(7.8);
      doc.text(row.productName, 122, y + 4, { width: 168, ellipsis: true, lineBreak: false });
      doc.fillColor(COLORS.muted).font('Courier').fontSize(6.8);
      doc.text(row.sku, 122, y + 14, { width: 168 });

      doc.fillColor(COLORS.black).font('Courier').fontSize(7.2);
      doc.text(row.lotNumber, 294, y + 4, { width: 88 });
      doc.fillColor(COLORS.muted).fontSize(6.8);
      doc.text(row.expiryDate ?? 'Sin venc.', 294, y + 13, { width: 88 });

      doc.fillColor(COLORS.black).font('Courier-Bold').fontSize(8);
      doc.text(`${fmtQty(row.systemQty)} ${row.unit}`, 384, y + 7, {
        width: 58,
        align: 'right',
      });

      // Cajas en blanco para llenar con lápiz en bodega
      doc.rect(450, y + 4, 58, 16).lineWidth(0.6).strokeColor('#94A3B8').stroke();
      doc.rect(516, y + 4, 52, 16).lineWidth(0.6).strokeColor('#94A3B8').stroke();

      y += rh;
    });

    const sigY = Math.min(740, Math.max(y + 42, 680));
    doc.moveTo(60, sigY).lineTo(240, sigY).lineWidth(0.8).strokeColor(COLORS.black).stroke();
    doc
      .fillColor(COLORS.black)
      .font('Helvetica-Bold')
      .fontSize(7.8)
      .text('RESPONSABLE DE CONTEO', 60, sigY + 5, { width: 180, align: 'center' });

    doc.moveTo(335, sigY).lineTo(515, sigY).lineWidth(0.8).strokeColor(COLORS.black).stroke();
    doc
      .text('AUDITORÍA / SUPERVISION', 335, sigY + 5, { width: 180, align: 'center' });

    doc.end();
  });
}

/**
 * Dibuja el isotipo octogonal de Carnes San Martín en color rojo o azul exacto del talonario
 * sin duplicar el texto.
 */
function drawSanMartinMark(
  doc: PDFKit.PDFDocument,
  x: number,
  y: number,
  size: number,
  color: string
): void {
  const c = size * 0.28;
  doc
    .save()
    .moveTo(x + c, y)
    .lineTo(x + size - c, y)
    .lineTo(x + size, y + c)
    .lineTo(x + size, y + size - c)
    .lineTo(x + size - c, y + size)
    .lineTo(x + c, y + size)
    .lineTo(x, y + size - c)
    .lineTo(x, y + c)
    .closePath()
    .fill(color)
    .circle(x + size / 2, y + size / 2, size * 0.28)
    .fill('#FFFFFF')
    .restore();
}

/**
 * Dibuja el logo completo (octágono + "CARNES SAN MARTÍN" + subtítulo opcional).
 */
function drawSanMartinLogoLockup(
  doc: PDFKit.PDFDocument,
  x: number,
  y: number,
  markColor: string,
  textColor: string,
  showCorrales = true
): void {
  drawSanMartinMark(doc, x, y, 32, markColor);
  doc
    .fillColor(textColor)
    .font('Helvetica-Bold')
    .fontSize(7.4)
    .text('CARNES\nSAN\nMARTÍN', x + 36, y + 1, { lineGap: 0.5 });
  if (showCorrales) {
    doc.font('Helvetica').fontSize(4.8).text('CORRALES DE ENGORDE', x + 36, y + 28);
  }
}

/**
 * Genera el PDF estilo talonario oficial de Industrial Comercial San Martín, S.A.
 * (media carta horizontal 8.5" x 5.5" = 612 x 396 pt) para cualquiera de las 14 áreas.
 */
function buildAreaTalonarioPdf(
  data: RemissionPdfData,
  areaFormat: RemissionAreaFormatDef,
  qrBuffer: Buffer,
  checkedBoxes?: string[]
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: [612, 396],
      margins: { top: 18, bottom: 16, left: 26, right: 26 },
      info: {
        Title: `Requisa ${data.folio} — ${areaFormat.title}`,
        Author: 'Industrial Comercial San Martín, S.A. — Finca El Paraíso',
      },
    });

    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const w = doc.page.width;
    const h = doc.page.height;
    const ink = areaFormat.paperTone === 'cream' ? '#1E293B' : '#1E40AF';
    const markColor = areaFormat.accentColor === 'red' ? '#E60000' : '#1E40AF';
    const redFolio = '#DC2626';

    if (areaFormat.paperTone === 'cream') {
      doc.rect(0, 0, w, h).fill('#FAF5C4');
    }

    // Logo + marca a la izquierda fiel al talonario (sin texto duplicado)
    drawSanMartinLogoLockup(doc, 28, 16, markColor, ink, true);

    // Encabezado corporativo central
    doc
      .fillColor(ink)
      .font('Helvetica-Bold')
      .fontSize(11.5)
      .text('INDUSTRIAL COMERCIAL', 145, 14, { width: 300, align: 'center' })
      .text('SAN MARTIN, S.A.', 145, 27, { width: 300, align: 'center' });
    doc
      .font('Helvetica-Bold')
      .fontSize(7.5)
      .text('FINCA EL PARAÍSO', 145, 41, { width: 300, align: 'center' });
    doc
      .font('Helvetica')
      .fontSize(6.5)
      .text('Managua: (505) 2254-5011 * Fax: (505) 2268-8441', 145, 51, {
        width: 300,
        align: 'center',
      });
    doc
      .font('Helvetica-Bold')
      .fontSize(8.5)
      .text('REQUISA DE SALIDA DE BODEGA', 145, 62, { width: 300, align: 'center' })
      .fontSize(8.5)
      .text(areaFormat.subtitle, 145, 73, { width: 300, align: 'center' });

    // Casillas de check arriba a la izquierda (según área)
    if (areaFormat.checkboxes.length > 0) {
      const checkedSet = new Set((checkedBoxes ?? []).map((c) => c.toLowerCase()));
      const twoCols = areaFormat.checkboxes.length > 4;
      const startY = 58;
      areaFormat.checkboxes.forEach((label, idx) => {
        const col = twoCols ? Math.floor(idx / 3) : 0;
        const row = twoCols ? idx % 3 : idx;
        const cx = 28 + col * 86;
        const cy = startY + row * 8.5;
        doc.rect(cx, cy, 7, 6).lineWidth(0.7).strokeColor(ink).stroke();
        if (checkedSet.has(label.toLowerCase())) {
          doc.fillColor(ink).font('Helvetica-Bold').fontSize(6.5).text('X', cx + 1.4, cy - 0.3);
        }
        doc.fillColor(ink).font('Helvetica').fontSize(5.5).text(label, cx + 9, cy + 0.5, {
          width: 75,
          lineBreak: false,
        });
      });
    }

    // Folio rojo a la derecha
    doc
      .fillColor(redFolio)
      .font('Courier-Bold')
      .fontSize(11)
      .text(`N°  ${data.folio}`, w - 185, 22, { width: 158, align: 'right' });

    // Cuadro DÍA | MES | AÑO
    const issued = typeof data.issuedAt === 'string' ? new Date(data.issuedAt) : data.issuedAt;
    const dd = String(issued.getDate()).padStart(2, '0');
    const mm = String(issued.getMonth() + 1).padStart(2, '0');
    const yyyy = String(issued.getFullYear());
    const dateX = w - 122;
    const dateY = 56;
    doc.rect(dateX, dateY, 96, 26).lineWidth(0.8).strokeColor(ink).stroke();
    doc.moveTo(dateX, dateY + 10).lineTo(dateX + 96, dateY + 10).stroke();
    doc.moveTo(dateX + 32, dateY).lineTo(dateX + 32, dateY + 26).stroke();
    doc.moveTo(dateX + 64, dateY).lineTo(dateX + 64, dateY + 26).stroke();
    doc.fillColor(ink).font('Helvetica-Bold').fontSize(6);
    doc.text('DÍA', dateX, dateY + 2.5, { width: 32, align: 'center' });
    doc.text('MES', dateX + 32, dateY + 2.5, { width: 32, align: 'center' });
    doc.text('AÑO', dateX + 64, dateY + 2.5, { width: 32, align: 'center' });
    doc.font('Courier-Bold').fontSize(8.5);
    doc.text(dd, dateX, dateY + 14, { width: 32, align: 'center' });
    doc.text(mm, dateX + 32, dateY + 14, { width: 32, align: 'center' });
    doc.text(yyyy, dateX + 64, dateY + 14, { width: 32, align: 'center' });

    // Tabla principal (Código | Descripción | Unidad de Medida | Cantidad | Observaciones)
    const tx = 26;
    const tw = w - 52;
    const ty = 90;
    const headerH = 20;
    const totalRows = 10;
    const rowH = 19;
    const tableH = headerH + totalRows * rowH;

    // Columnas
    const c1 = 72; // Código
    const c2 = 198; // Descripción
    const c3 = 48; // Unidad
    const c4 = 52; // Cantidad
    const c5 = tw - (c1 + c2 + c3 + c4); // Observaciones

    doc.rect(tx, ty, tw, tableH).lineWidth(0.9).strokeColor(ink).stroke();
    doc.moveTo(tx, ty + headerH).lineTo(tx + tw, ty + headerH).stroke();

    const colXs = [tx + c1, tx + c1 + c2, tx + c1 + c2 + c3, tx + c1 + c2 + c3 + c4];
    for (const cx of colXs) {
      doc.moveTo(cx, ty).lineTo(cx, ty + tableH).lineWidth(0.7).strokeColor(ink).stroke();
    }

    doc.fillColor(ink).font('Helvetica-Bold').fontSize(7.2);
    doc.text('Código', tx + 2, ty + 6, { width: c1 - 4, align: 'center' });
    doc.text('Descripción de Productos', tx + c1 + 4, ty + 6, { width: c2 - 8, align: 'center' });
    doc.fontSize(6.3).text('Unidad de\nMedida', tx + c1 + c2 + 2, ty + 2.5, {
      width: c3 - 4,
      align: 'center',
    });
    doc.fontSize(7.2).text('Cantidad', tx + c1 + c2 + c3 + 2, ty + 6, {
      width: c4 - 4,
      align: 'center',
    });
    doc.text('Observaciones', tx + c1 + c2 + c3 + c4 + 4, ty + 6, {
      width: c5 - 8,
      align: 'center',
    });

    for (let i = 0; i < totalRows; i++) {
      const ry = ty + headerH + i * rowH;
      if (i > 0) {
        doc.moveTo(tx, ry).lineTo(tx + tw, ry).lineWidth(0.5).strokeColor(ink).stroke();
      }
      const item = data.items[i];
      if (item) {
        doc.fillColor('#0F172A').font('Courier-Bold').fontSize(7);
        doc.text(item.productSkuSnapshot, tx + 4, ry + 6, {
          width: c1 - 8,
          ellipsis: true,
          lineBreak: false,
        });
        doc.font('Helvetica').fontSize(7.3);
        doc.text(item.productNameSnapshot, tx + c1 + 4, ry + 5.5, {
          width: c2 - 8,
          ellipsis: true,
          lineBreak: false,
        });
        doc.font('Helvetica-Bold').fontSize(6.8);
        doc.text(item.unitSnapshot, tx + c1 + c2 + 2, ry + 6, {
          width: c3 - 4,
          align: 'center',
          lineBreak: false,
        });
        doc.font('Courier-Bold').fontSize(7.8);
        doc.text(fmtQty(item.quantity), tx + c1 + c2 + c3 + 2, ry + 5.5, {
          width: c4 - 6,
          align: 'right',
          lineBreak: false,
        });
        const obs = [
          `Lote ${item.lotNumberSnapshot}`,
          item.itemNote || '',
          i === 0 ? `Destino: ${data.destinationLabel}` : '',
        ]
          .filter(Boolean)
          .join(' · ');
        doc.font('Helvetica').fontSize(6.3);
        doc.text(obs, tx + c1 + c2 + c3 + c4 + 4, ry + 6, {
          width: c5 - 8,
          ellipsis: true,
          lineBreak: false,
        });
      }
    }

    if (data.status === 'ELIMINADA') {
      doc
        .save()
        .fillColor('#DC2626')
        .opacity(0.18)
        .font('Helvetica-Bold')
        .fontSize(46)
        .text('ANULADA', 120, 175, { width: 370, align: 'center' })
        .restore();
    }

    // Firmas al pie + QR discreto
    const sigY = ty + tableH + 38;
    const sigBuf = decodeDataUrlPng(data.recipientSignature);
    if (sigBuf) {
      try {
        doc.image(sigBuf, 52, sigY - 28, { width: 85, height: 26, fit: [85, 26] });
      } catch {
        // Ignorar firma corrupta
      }
    }

    doc.moveTo(38, sigY).lineTo(170, sigY).lineWidth(0.8).strokeColor(ink).stroke();
    doc
      .fillColor(ink)
      .font('Helvetica')
      .fontSize(7)
      .text(`Recibido por (${data.recipientName})`, 30, sigY + 3, {
        width: 148,
        align: 'center',
        lineBreak: false,
        ellipsis: true,
      });

    doc.moveTo(222, sigY).lineTo(354, sigY).lineWidth(0.8).strokeColor(ink).stroke();
    doc.text('Autorizado por', 222, sigY + 3, { width: 132, align: 'center' });

    doc.moveTo(378, sigY).lineTo(506, sigY).lineWidth(0.8).strokeColor(ink).stroke();
    doc.text(`Entregado por (${data.issuedByName})`, 368, sigY + 3, {
      width: 148,
      align: 'center',
      lineBreak: false,
      ellipsis: true,
    });

    doc.image(qrBuffer, w - 56, sigY - 14, { width: 28 });

    doc.end();
  });
}

export interface OperationalActaPayload {
  formatId:
    | 'GANADO_SALIDAS'
    | 'ACTA_VET_GANADO_ENFERMO'
    | 'ACTA_TRASLADO_GANADO'
    | 'ACTA_HOTELERIA_MAQUILA'
    | 'ACTA_TRASLADO_ALIMENTO';
  folio?: string;
  date?: string;
  clause?: string;
  location?: string;
  subject?: string;
  headCount?: string;
  buyerName?: string;
  buyerIdDoc?: string;
  netWeightKg?: string;
  notes?: string;
  deathEartags?: string[];
  saleEartags?: Array<{ eartag: string; amount: string }>;
  rows?: Array<{
    col1: string;
    col2: string;
    col3: string;
    col4?: string;
    col5?: string;
    col6?: string;
  }>;
}

/**
 * Genera el PDF oficial de los 5 formatos de Ganado, Alimento y Actas de Entrega.
 */
export function generateOperationalActaPdf(payload: OperationalActaPayload): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: [612, 396],
      margins: { top: 18, bottom: 16, left: 26, right: 26 },
      info: {
        Title: `Formato Operativo — ${payload.formatId}`,
        Author: 'Industrial Comercial San Martín, S.A.',
      },
    });

    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const w = doc.page.width;
    const h = doc.page.height;
    const ink = '#1E40AF';
    const red = '#DC2626';

    if (payload.formatId === 'GANADO_SALIDAS') {
      doc.rect(0, 0, w, h).fill('#FAF5C4');
      doc.rect(20, 14, w - 40, h - 28).lineWidth(1).strokeColor(ink).stroke();

      // Silueta de ganado arriba a la izquierda como en el talonario físico
      doc
        .save()
        .strokeColor(ink)
        .lineWidth(1)
        .roundedRect(36, 22, 42, 20, 4)
        .stroke()
        .circle(80, 26, 5)
        .stroke()
        .moveTo(40, 42)
        .lineTo(40, 52)
        .moveTo(48, 42)
        .lineTo(48, 52)
        .moveTo(68, 42)
        .lineTo(68, 52)
        .moveTo(75, 42)
        .lineTo(75, 52)
        .stroke()
        .restore();

      doc.rect(190, 20, 232, 34).lineWidth(1).strokeColor(ink).stroke();
      doc.fillColor(ink).font('Helvetica-Bold').fontSize(11);
      doc.text('SALIDAS DE GANADO', 190, 24, { width: 232, align: 'center' });
      doc.text('FEEDLOT “EL PARAÍSO”', 190, 39, { width: 232, align: 'center' });
      doc.font('Helvetica').fontSize(7.5).text('Km 66,8c/ Nandaime - Rivas', 190, 58, {
        width: 232,
        align: 'center',
      });
      if (payload.folio) {
        doc.fillColor(red).font('Courier-Bold').fontSize(11).text(`N° ${payload.folio}`, w - 160, 32, {
          width: 120,
          align: 'right',
        });
      }

      doc.fillColor(ink).font('Helvetica-Bold').fontSize(8.5);
      doc.text(`Fecha: ${payload.date || '____ / ____ / ______'}`, 34, 68);
      doc.text('MUERTES', 34, 86);
      const deaths = payload.deathEartags ?? [];
      for (let i = 0; i < 4; i++) {
        const x = 34 + i * 136;
        doc.font('Helvetica').fontSize(8).text(`#Arete: ${deaths[i] || '_______________'}`, x, 102);
      }

      doc.font('Helvetica-Bold').fontSize(8.5).text('VENTAS - CAÍDOS', 34, 126);
      const sales = payload.saleEartags ?? [];
      for (let i = 0; i < 4; i++) {
        const row = Math.floor(i / 2);
        const col = i % 2;
        const x = 34 + col * 265;
        const y = 144 + row * 24;
        const s = sales[i];
        doc.font('Helvetica').fontSize(8).text(`#Arete: ${s?.eartag || '__________________'}`, x, y);
        doc.text(`C$`, x + 145, y);
        doc.rect(x + 162, y - 3, 85, 16).lineWidth(0.7).strokeColor(ink).stroke();
        if (s?.amount) {
          doc.font('Courier-Bold').text(s.amount, x + 166, y, { width: 78, align: 'right' });
        }
      }

      doc.font('Helvetica').fontSize(8.5);
      doc.text(`Peso neto a báscula camionera: ${payload.netWeightKg || '___________________'} kg`, 34, 200);
      doc.text(`Comprador: ${payload.buyerName || '____________________________________'}`, 34, 222);
      doc.text(`#Cédula: ${payload.buyerIdDoc || '______________________'}`, 340, 222);

      doc.moveTo(220, 272).lineTo(390, 272).lineWidth(0.7).strokeColor(ink).stroke();
      doc.fontSize(8).text('Firma Comprador', 220, 276, { width: 170, align: 'center' });

      doc.text(`Observaciones: ${payload.notes || '__________________________________________________________________'}`, 34, 300, {
        width: w - 68,
      });

      doc.moveTo(44, 348).lineTo(190, 348).stroke();
      doc.text('Elaborado por:', 44, 352, { width: 146, align: 'center' });
      doc.moveTo(410, 348).lineTo(560, 348).stroke();
      doc.text('Autorizado por:', 410, 352, { width: 150, align: 'center' });

      doc.end();
      return;
    }

    const useRedLogo =
      payload.formatId === 'ACTA_HOTELERIA_MAQUILA' ||
      payload.formatId === 'ACTA_TRASLADO_ALIMENTO';
    const markColor = useRedLogo ? '#E60000' : ink;

    // Logo principal a la izquierda (sin texto duplicado)
    drawSanMartinLogoLockup(doc, 28, 16, markColor, ink, false);

    doc.fillColor(ink).font('Helvetica-Bold').fontSize(11).text('INDUSTRIAL COMERCIAL SAN MARTIN, S.A.', 130, 16, {
      width: 340,
      align: 'center',
    });

    if (payload.folio) {
      doc.fillColor(red).font('Courier-Bold').fontSize(11).text(`N° ${payload.folio}`, w - 165, 28, {
        width: 90,
        align: 'right',
      });
    }

    if (
      payload.formatId === 'ACTA_VET_GANADO_ENFERMO' ||
      payload.formatId === 'ACTA_TRASLADO_GANADO' ||
      payload.formatId === 'ACTA_TRASLADO_ALIMENTO'
    ) {
      // Segundo logo pequeño a la derecha tal cual en las fotos físicas
      drawSanMartinMark(doc, w - 58, 14, 22, markColor);
      doc
        .fillColor(ink)
        .font('Helvetica-Bold')
        .fontSize(5)
        .text('CARNES\nSAN\nMARTÍN', w - 64, 38, { width: 34, align: 'center', lineGap: 0 });
    }

    if (
      payload.formatId === 'ACTA_VET_GANADO_ENFERMO' ||
      payload.formatId === 'ACTA_TRASLADO_GANADO'
    ) {
      const isVet = payload.formatId === 'ACTA_VET_GANADO_ENFERMO';
      doc.fillColor(ink).font('Helvetica-Bold').fontSize(8.5).text('CORRALES DE ENGORDE', 130, 30, {
        width: 340,
        align: 'center',
      });
      doc
        .font('Helvetica')
        .fontSize(7)
        .text(
          isVet
            ? 'DOCUMENTO OFICIAL DE ACTA DE ENTREGA PARA USO\nEXCLUSIVO DE PRODUCTOS VETERINARIOS'
            : 'DOCUMENTO OFICIAL DE ACTA DE ENTREGA PARA USO\nEXCLUSIVO DE TRASLADO DE GANADO',
          130,
          42,
          { width: 340, align: 'center' }
        );

      const dParts = (payload.date || '').split('-');
      const day = dParts[2] || '____';
      const month = dParts[1] || '________';
      const year = dParts[0] || '2026';

      doc.font('Helvetica').fontSize(8.5);
      const intro = isVet
        ? `De conformidad a cláusula ${payload.clause || '__________'} del contrato de ganado enfermo se procede a realizar entrega en ${payload.location || '__________________'} a los ${day} días del mes de ${month} del año ${year} la cantidad descrita en detalle adjunto para ciclo de engorde de ganado propiedad de Industrial Comercial San Martín.`
        : `De conformidad a cláusula ${payload.clause || '__________'} del contrato de servicio de engorde se procede a realizar entrega en ${payload.location || '__________________'} a los ${day} días del mes de ${month} del año ${year} la cantidad de: ${payload.headCount || '________'} CBZ de ganado para ciclo de engorde de ganado propiedad de Industrial Comercial San Martín.`;

      doc.text(intro, 30, 72, { width: w - 60, lineGap: 4 });

      if (isVet && payload.subject) {
        doc.font('Helvetica-Bold').text(`Asunto: ${payload.subject}`, 30, 128);
      } else {
        doc.font('Helvetica-Bold').text(isVet ? 'Asunto:' : 'Lotes:', 30, 130);
      }

      const ty = 146;
      const tw = w - 60;
      const headers = isVet
        ? ['CONDUCTOR DE LA UNIDAD', 'PLACA DE LA UNIDAD', 'PLACA DE ENTREGA']
        : ['N°', 'ID ARETE IPSA', '# CORRAL', '# GUÍA'];
      const widths = isVet ? [240, 156, 156] : [50, 260, 120, 122];

      const rowCount = 5;
      const rowH = 22;
      const th = 22 + rowCount * rowH;
      doc.rect(30, ty, tw, th).lineWidth(0.9).strokeColor(ink).stroke();
      doc.moveTo(30, ty + 22).lineTo(30 + tw, ty + 22).stroke();

      let accX = 30;
      headers.forEach((hText, idx) => {
        if (idx > 0) doc.moveTo(accX, ty).lineTo(accX, ty + th).stroke();
        doc.fillColor(ink).font('Helvetica-Bold').fontSize(8).text(hText, accX + 4, ty + 7, {
          width: widths[idx] - 8,
          align: 'center',
        });
        accX += widths[idx];
      });

      const rows = payload.rows ?? [];
      for (let r = 0; r < rowCount; r++) {
        const ry = ty + 22 + r * rowH;
        if (r > 0) doc.moveTo(30, ry).lineTo(30 + tw, ry).lineWidth(0.5).strokeColor(ink).stroke();
        const item = rows[r];
        if (item) {
          const vals = isVet
            ? [item.col1, item.col2, item.col3]
            : [item.col1 || String(r + 1), item.col2, item.col3, item.col4 || ''];
          let vx = 30;
          vals.forEach((val, idx) => {
            doc.fillColor('#0F172A').font('Helvetica').fontSize(8).text(val, vx + 4, ry + 7, {
              width: widths[idx] - 8,
              align: idx === 0 && !isVet ? 'center' : 'left',
              lineBreak: false,
              ellipsis: true,
            });
            vx += widths[idx];
          });
        }
      }

      const sigY = 340;
      doc.moveTo(32, sigY).lineTo(175, sigY).lineWidth(0.8).strokeColor(ink).stroke();
      doc.fillColor(ink).font('Helvetica').fontSize(7.5).text('Nombre y Cédula Conductor', 32, sigY + 4, {
        width: 143,
        align: 'center',
      });
      doc.moveTo(234, sigY).lineTo(377, sigY).stroke();
      doc.text('Entregado Feedlot SM\nNombre y Cédula', 234, sigY + 4, { width: 143, align: 'center' });
      doc.moveTo(436, sigY).lineTo(579, sigY).stroke();
      doc.text('Nombre y Cédula Recibido\nHotelería / Maquila', 436, sigY + 4, {
        width: 143,
        align: 'center',
      });
    } else if (payload.formatId === 'ACTA_TRASLADO_ALIMENTO') {
      doc.fillColor(ink).font('Helvetica-Bold').fontSize(8.5).text('CORRALES DE ENGORDE', 130, 30, {
        width: 340,
        align: 'center',
      });
      doc
        .font('Helvetica')
        .fontSize(7)
        .text(
          'DOCUMENTO OFICIAL DE ACTA DE ENTREGA PARA USO\nEXCLUSIVO DE TRASLADO DE ALIMENTO',
          130,
          42,
          { width: 340, align: 'center' }
        );

      const dParts = (payload.date || '').split('-');
      const day = dParts[2] || '____';
      const month = dParts[1] || '________';
      const year = dParts[0] || '2026';

      doc.font('Helvetica').fontSize(8.5);
      const intro = `De conformidad a cláusula del contrato ${payload.clause || '__________'} de alimento se procede a realizar entrega en ${payload.location || '__________________'} a los ${day} días del mes de ${month} del año ${year} la cantidad de: ${payload.netWeightKg || '________'} Kg. de fórmula ${payload.subject || '________________'} Para ciclo de engorde de ganado propiedad de Industrial Comercial San Martín.`;
      doc.text(intro, 30, 72, { width: w - 60, lineGap: 4 });
      doc.font('Helvetica-Bold').text('Lotes:', 30, 128);

      const ty = 144;
      const tw = w - 60;
      const headers = [
        'PESO CON CARGA',
        'PESO TARA',
        'PESO NETO',
        'CONDUCTOR DE LA UNIDAD',
        'PLACA DE LA UNIDAD',
        'N° TICKET BASCULA FP',
      ];
      const widths = [78, 70, 72, 134, 92, 106];
      const rowCount = 5;
      const rowH = 22;
      const th = 24 + rowCount * rowH;

      doc.rect(30, ty, tw, th).lineWidth(0.9).strokeColor(ink).stroke();
      doc.moveTo(30, ty + 24).lineTo(30 + tw, ty + 24).stroke();

      let accX = 30;
      headers.forEach((hText, idx) => {
        if (idx > 0) doc.moveTo(accX, ty).lineTo(accX, ty + th).stroke();
        doc.fillColor(ink).font('Helvetica-Bold').fontSize(6.5).text(hText, accX + 3, ty + 5, {
          width: widths[idx] - 6,
          align: 'center',
        });
        accX += widths[idx];
      });

      const rows = payload.rows ?? [];
      for (let r = 0; r < rowCount; r++) {
        const ry = ty + 24 + r * rowH;
        if (r > 0) doc.moveTo(30, ry).lineTo(30 + tw, ry).lineWidth(0.5).strokeColor(ink).stroke();
        const item = rows[r];
        if (item) {
          const vals = [
            item.col1,
            item.col2,
            item.col3,
            item.col4 || '',
            item.col5 || '',
            item.col6 || '',
          ];
          let vx = 30;
          vals.forEach((val, idx) => {
            doc.fillColor('#0F172A').font('Helvetica').fontSize(7.5).text(val, vx + 4, ry + 7, {
              width: widths[idx] - 8,
              align: idx < 3 ? 'right' : 'left',
              lineBreak: false,
              ellipsis: true,
            });
            vx += widths[idx];
          });
        }
      }

      const sigY = 340;
      doc.moveTo(32, sigY).lineTo(175, sigY).lineWidth(0.8).strokeColor(ink).stroke();
      doc.fillColor(ink).font('Helvetica').fontSize(7.5).text('Nombre y Cédula Conductor', 32, sigY + 4, {
        width: 143,
        align: 'center',
      });
      doc.moveTo(234, sigY).lineTo(377, sigY).stroke();
      doc.text('Responsable de Alimentación', 234, sigY + 4, { width: 143, align: 'center' });
      doc.moveTo(436, sigY).lineTo(579, sigY).stroke();
      doc.text('Nombre y Cédula Recibido Hotelería', 436, sigY + 4, {
        width: 143,
        align: 'center',
      });
    } else {
      // ACTA_HOTELERIA_MAQUILA
      doc.fillColor(ink).font('Helvetica-Bold').fontSize(8.5).text('HOTELERÍA Y MAQUILA', 130, 31, {
        width: 340,
        align: 'center',
      });
      doc.fontSize(9).text('ACTA DE ENTREGA Y RETIRO DE GANADO', 130, 44, {
        width: 340,
        align: 'center',
      });

      doc.font('Helvetica').fontSize(8.5);
      doc.text(
        `Del contrato de servicio de engorde de ganado se procede a realizar: ${payload.subject || '___________________________________'}`,
        30,
        74
      );
      doc.text(`En: ${payload.location || '_________________________'}`, 30, 94);
      doc.text(`Nombre: ${payload.buyerName || '____________________________________'}`, 270, 94);
      doc.text(`Fecha: ${payload.date || '__________________'}`, 30, 114);
      doc.text(`Cantidad de cabezas: ${payload.headCount || '__________________'}   Propiedad de I.C.S.M.`, 270, 114);

      const ty = 140;
      const tw = w - 60;
      const headers = ['CORRAL', 'CANT. CABEZAS', 'KILOS TOTALES', 'PROMEDIO'];
      const widths = [110, 130, 160, 152];
      const rowCount = 6;
      const rowH = 21;
      const th = 22 + rowCount * rowH;

      doc.rect(30, ty, tw, th).lineWidth(0.9).strokeColor(ink).stroke();
      doc.moveTo(30, ty + 22).lineTo(30 + tw, ty + 22).stroke();

      let accX = 30;
      headers.forEach((hText, idx) => {
        if (idx > 0) doc.moveTo(accX, ty).lineTo(accX, ty + th).stroke();
        doc.fillColor(ink).font('Helvetica-Bold').fontSize(8).text(hText, accX + 4, ty + 7, {
          width: widths[idx] - 8,
          align: 'center',
        });
        accX += widths[idx];
      });

      const rows = payload.rows ?? [];
      for (let r = 0; r < rowCount; r++) {
        const ry = ty + 22 + r * rowH;
        if (r > 0) doc.moveTo(30, ry).lineTo(30 + tw, ry).lineWidth(0.5).strokeColor(ink).stroke();
        const item = rows[r];
        if (item) {
          const vals = [item.col1, item.col2, item.col3, item.col4 || ''];
          let vx = 30;
          vals.forEach((val, idx) => {
            doc.fillColor('#0F172A').font('Helvetica').fontSize(8).text(val, vx + 4, ry + 7, {
              width: widths[idx] - 8,
              align: idx === 0 ? 'left' : 'right',
              lineBreak: false,
            });
            vx += widths[idx];
          });
        }
      }

      const sigY = 342;
      doc.moveTo(50, sigY).lineTo(230, sigY).lineWidth(0.8).strokeColor(ink).stroke();
      doc.fillColor(ink).font('Helvetica').fontSize(7.5).text('Nombre y Firma de quién recibe\nCédula:', 50, sigY + 4, {
        width: 180,
        align: 'center',
      });
      doc.moveTo(380, sigY).lineTo(560, sigY).stroke();
      doc.text('Nombre y Firma de quién entrega\nCédula:', 380, sigY + 4, {
        width: 180,
        align: 'center',
      });
    }

    doc.end();
  });
}
