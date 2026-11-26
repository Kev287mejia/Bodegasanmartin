import PDFDocument from 'pdfkit';
import type { CorporateAuditReportModel } from './reporte-auditoria-datos.js';

// Paleta estrictamente institucional: Negro carbón, grafito, blanco y rojo San Martín
const C = {
  pageBg: '#0B0B0C',
  boxBg: '#121214',
  rowAlt: '#151518',
  thBg: '#1B1B1F',
  line: '#2E2E34',
  lineStrong: '#45454E',
  red: '#E60000',
  incidentText: '#F87171',
  white: '#FFFFFF',
  silver: '#D4D4D8',
  muted: '#8E8E96',
};

/**
 * Dibuja el isotipo octogonal oficial de Carnes San Martín sobre fondo oscuro
 * (sin recuadro blanco artificial) acompañado del logotipo tipográfico en blanco.
 */
function drawCorporateSanMartinDarkLockup(doc: PDFKit.PDFDocument, x: number, y: number): void {
  const size = 34;
  const cut = size * 0.285;
  doc
    .save()
    .moveTo(x + cut, y)
    .lineTo(x + size - cut, y)
    .lineTo(x + size, y + cut)
    .lineTo(x + size, y + size - cut)
    .lineTo(x + size - cut, y + size)
    .lineTo(x + cut, y + size)
    .lineTo(x, y + size - cut)
    .lineTo(x, y + cut)
    .closePath()
    .fill(C.red)
    .circle(x + size / 2, y + size / 2, size * 0.285)
    .fill(C.boxBg)
    .restore();

  doc
    .fillColor(C.white)
    .font('Helvetica-Bold')
    .fontSize(8.2)
    .text('CARNES\nSAN\nMARTÍN', x + 41, y + 3, { lineGap: 1 });
}

export async function generateExecutiveAuditPdf(
  model: CorporateAuditReportModel
): Promise<Buffer> {
  return new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'LETTER',
      layout: 'landscape',
      margin: 0,
      bufferPages: true,
      info: {
        Title: `${model.docCode} — Bitácora de Auditoría de Sistema`,
        Author: `${model.leaderFullName} — ${model.leaderTitle}`,
        Subject: 'Industrial Comercial San Martín, S.A. · Finca El Paraíso',
      },
    });

    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const pageW = 792;
    const pageH = 612;
    const mx = 30;
    const cw = pageW - mx * 2; // 732

    const cols = [
      { label: 'ID', w: 36, align: 'center' as const },
      { label: 'FECHA Y HORA', w: 96, align: 'center' as const },
      { label: 'MÓDULO', w: 86, align: 'left' as const },
      { label: 'OPERACIÓN', w: 108, align: 'left' as const },
      { label: 'USUARIO / RESPONSABLE', w: 106, align: 'left' as const },
      { label: 'DESCRIPCIÓN DEL REGISTRO', w: 174, align: 'left' as const },
      { label: 'ORIGEN IP', w: 72, align: 'center' as const },
      { label: 'ESTADO', w: 54, align: 'center' as const },
    ]; // suma exacta: 732

    // Dibuja el encabezado matricial ISO / SGC de 3 columnas en todas las páginas
    const drawSgcHeader = (topY: number): number => {
      const h = 54;
      const leftW = 132;
      const rightW = 162;
      const centerW = cw - leftW - rightW; // 438

      doc.save();
      // Fondo negro del cajetín y borde exterior recto
      doc.rect(mx, topY, cw, h).lineWidth(0.8).fillAndStroke(C.boxBg, C.lineStrong);

      // Línea superior institucional roja San Martín
      doc.rect(mx, topY, cw, 2.2).fill(C.red);

      // Divisiones verticales de la matriz SGC
      doc
        .moveTo(mx + leftW, topY)
        .lineTo(mx + leftW, topY + h)
        .lineWidth(0.7)
        .strokeColor(C.lineStrong)
        .stroke();
      doc
        .moveTo(mx + leftW + centerW, topY)
        .lineTo(mx + leftW + centerW, topY + h)
        .lineWidth(0.7)
        .strokeColor(C.lineStrong)
        .stroke();

      // Bloque izquierdo: Logo corporativo
      drawCorporateSanMartinDarkLockup(doc, mx + 14, topY + 11);

      // Bloque central: Razón Social Oficial y Título del Formato
      doc
        .fillColor(C.white)
        .font('Helvetica-Bold')
        .fontSize(10.5)
        .text('INDUSTRIAL COMERCIAL SAN MARTÍN, S.A.', mx + leftW, topY + 9, {
          width: centerW,
          align: 'center',
          lineBreak: false,
        });
      doc
        .fillColor(C.muted)
        .font('Helvetica')
        .fontSize(7.4)
        .text(
          'FINCA EL PARAÍSO · GERENCIA DE TECNOLOGÍA Y SISTEMAS',
          mx + leftW,
          topY + 23,
          { width: centerW, align: 'center', lineBreak: false }
        );
      doc
        .fillColor(C.silver)
        .font('Helvetica-Bold')
        .fontSize(9)
        .text(
          'BITÁCORA OFICIAL DE AUDITORÍA Y CONTROL DE SISTEMA',
          mx + leftW,
          topY + 36,
          { width: centerW, align: 'center', lineBreak: false }
        );

      // Bloque derecho: Tabla de control documental ISO (4 filas internas; PÁGINA se rellena al final)
      const rx = mx + leftW + centerW;
      const rowH = h / 4; // 13.5
      const lblW = 58;

      doc
        .moveTo(rx + lblW, topY + 2)
        .lineTo(rx + lblW, topY + h)
        .lineWidth(0.5)
        .strokeColor(C.line)
        .stroke();

      const ctrlRows = [
        ['CÓDIGO:', model.docCode],
        ['VERSIÓN:', model.docVersion],
        ['EMISIÓN:', model.emissionDateShort],
        ['PÁGINA:', ''], // se completa en el barrido final de páginas
      ];

      ctrlRows.forEach(([k, v], i) => {
        const ry = topY + i * rowH;
        if (i > 0) {
          doc
            .moveTo(rx, ry)
            .lineTo(rx + rightW, ry)
            .lineWidth(0.5)
            .strokeColor(C.line)
            .stroke();
        }
        doc
          .fillColor(C.muted)
          .font('Helvetica-Bold')
          .fontSize(6.6)
          .text(k!, rx + 5, ry + 4, { width: lblW - 8, lineBreak: false });
        if (v) {
          doc
            .fillColor(C.white)
            .font('Courier-Bold')
            .fontSize(7.2)
            .text(v, rx + lblW + 5, ry + 3.8, { width: rightW - lblW - 8, lineBreak: false });
        }
      });

      doc.restore();
      return topY + h;
    };

    // Ficha técnica rectangular sobria (solo en página 1)
    const drawControlSheet = (topY: number): number => {
      const h = 38;
      const rH = h / 2;
      const c1 = 260;
      const c2 = 302;
      // c3 = 170

      doc.save();
      doc.rect(mx, topY, cw, h).lineWidth(0.7).fillAndStroke(C.boxBg, C.line);
      doc.moveTo(mx, topY + rH).lineTo(mx + cw, topY + rH).lineWidth(0.5).strokeColor(C.line).stroke();
      doc.moveTo(mx + c1, topY).lineTo(mx + c1, topY + h).stroke();
      doc.moveTo(mx + c1 + c2, topY).lineTo(mx + c1 + c2, topY + h).stroke();

      const writeField = (x: number, y: number, w: number, label: string, val: string, highlight = false) => {
        doc
          .fillColor(C.muted)
          .font('Helvetica-Bold')
          .fontSize(6.8)
          .text(`${label} `, x + 6, y + 5.5, { continued: true })
          .fillColor(highlight ? C.incidentText : C.white)
          .font('Helvetica')
          .fontSize(7.3)
          .text(val, { width: w - 12, lineBreak: false, ellipsis: true });
      };

      // Fila 1
      writeField(mx, topY, c1, 'UNIDAD OPERATIVA:', 'Bodega de Insumos — Finca El Paraíso');
      writeField(mx + c1, topY, c2, 'ALCANCE / FILTRO:', model.periodAndScope);
      writeField(mx + c1 + c2, topY, cw - c1 - c2, 'TOTAL REGISTROS:', `${model.totalRecords} eventos`);

      // Fila 2
      writeField(mx, topY + rH, c1, 'EMITIDO POR:', `${model.leaderFullName} (@${model.leaderUsername})`);
      writeField(mx + c1, topY + rH, c2, 'CARGO RESPONSABLE:', model.leaderTitle);
      writeField(
        mx + c1 + c2,
        topY + rH,
        cw - c1 - c2,
        'INCIDENCIAS:',
        `${model.incidentCount} detectada(s)`,
        model.incidentCount > 0
      );

      doc.restore();
      return topY + h;
    };

    const drawTableHeader = (topY: number): number => {
      const th = 20;
      doc.save();
      doc.rect(mx, topY, cw, th).lineWidth(0.7).fillAndStroke(C.thBg, C.lineStrong);

      let x = mx;
      cols.forEach((col, i) => {
        if (i > 0) {
          doc
            .moveTo(x, topY)
            .lineTo(x, topY + th)
            .lineWidth(0.5)
            .strokeColor(C.line)
            .stroke();
        }
        doc
          .fillColor(C.white)
          .font('Helvetica-Bold')
          .fontSize(6.8)
          .text(col.label, x + 4, topY + 6.5, {
            width: col.w - 8,
            align: col.align,
            lineBreak: false,
          });
        x += col.w;
      });

      doc.restore();
      return topY + th;
    };

    const paintDarkPage = () => {
      doc.save();
      doc.rect(0, 0, pageW, pageH).fill(C.pageBg);
      doc.restore();
    };

    // ==================== PÁGINA 1 ====================
    paintDarkPage();
    let y = drawSgcHeader(24);
    y = drawControlSheet(y + 8);
    y = drawTableHeader(y + 10);

    const bottomLimit = pageH - 42;

    if (model.rows.length === 0) {
      doc.save();
      doc.rect(mx, y, cw, 24).lineWidth(0.6).fillAndStroke(C.boxBg, C.line);
      doc
        .fillColor(C.muted)
        .font('Helvetica')
        .fontSize(7.8)
        .text('Sin movimientos registrados para el criterio consultado.', mx, y + 8, {
          width: cw,
          align: 'center',
          lineBreak: false,
        });
      doc.restore();
      y += 24;
    } else {
      model.rows.forEach((row, idx) => {
        const descW = cols[5]!.w - 8;
        doc.font('Helvetica').fontSize(7);
        const descH = doc.heightOfString(row.description, { width: descW });
        const rh = Math.max(21, Math.ceil(descH) + 8);

        if (y + rh > bottomLimit) {
          doc.addPage({ size: 'LETTER', layout: 'landscape', margin: 0 });
          paintDarkPage();
          y = drawSgcHeader(24);
          y = drawTableHeader(y + 10);
        }

        const fill = idx % 2 === 0 ? C.boxBg : C.rowAlt;
        doc.save();
        doc.rect(mx, y, cw, rh).lineWidth(0.5).fillAndStroke(fill, C.line);

        // Divisiones verticales de cuadrícula formal
        let gx = mx;
        for (let c = 0; c < cols.length - 1; c++) {
          gx += cols[c]!.w;
          doc.moveTo(gx, y).lineTo(gx, y + rh).lineWidth(0.4).strokeColor(C.line).stroke();
        }

        let cx = mx;
        // 0: ID
        doc
          .fillColor(C.silver)
          .font('Courier')
          .fontSize(7)
          .text(String(row.id), cx + 3, y + 6.5, {
            width: cols[0]!.w - 6,
            align: 'center',
            lineBreak: false,
          });
        cx += cols[0]!.w;

        // 1: Fecha y Hora
        doc
          .fillColor(C.silver)
          .font('Courier')
          .fontSize(6.9)
          .text(row.formattedDate, cx + 3, y + 6.5, {
            width: cols[1]!.w - 6,
            align: 'center',
            lineBreak: false,
          });
        cx += cols[1]!.w;

        // 2: Módulo
        doc
          .fillColor(C.silver)
          .font('Helvetica')
          .fontSize(7)
          .text(row.moduleLabel, cx + 4, y + 6.5, {
            width: cols[2]!.w - 8,
            lineBreak: false,
            ellipsis: true,
          });
        cx += cols[2]!.w;

        // 3: Operación
        doc
          .fillColor(C.white)
          .font('Helvetica-Bold')
          .fontSize(7)
          .text(row.actionLabel, cx + 4, y + 6.5, {
            width: cols[3]!.w - 8,
            lineBreak: false,
            ellipsis: true,
          });
        cx += cols[3]!.w;

        // 4: Usuario / Responsable
        doc
          .fillColor(C.white)
          .font('Helvetica')
          .fontSize(7)
          .text(row.actorName, cx + 4, y + 4, {
            width: cols[4]!.w - 8,
            lineBreak: false,
            ellipsis: true,
          });
        doc
          .fillColor(C.muted)
          .font('Helvetica')
          .fontSize(6.2)
          .text(row.actorRoleLabel, cx + 4, y + 12.5, {
            width: cols[4]!.w - 8,
            lineBreak: false,
            ellipsis: true,
          });
        cx += cols[4]!.w;

        // 5: Descripción
        doc
          .fillColor(C.silver)
          .font('Helvetica')
          .fontSize(7)
          .text(row.description, cx + 4, y + 5, { width: descW });
        cx += cols[5]!.w;

        // 6: Origen IP
        doc
          .fillColor(C.muted)
          .font('Courier')
          .fontSize(6.8)
          .text(row.originIp, cx + 3, y + 6.5, {
            width: cols[6]!.w - 6,
            align: 'center',
            lineBreak: false,
          });
        cx += cols[6]!.w;

        // 7: Estado sobrio
        const isInc = row.status === 'INCIDENCIA';
        doc
          .fillColor(isInc ? C.incidentText : C.muted)
          .font(isInc ? 'Helvetica-Bold' : 'Helvetica')
          .fontSize(6.6)
          .text(row.statusLabel, cx + 3, y + 6.5, {
            width: cols[7]!.w - 6,
            align: 'center',
            lineBreak: false,
          });

        doc.restore();
        y += rh;
      });
    }

    // ==================== BLOQUE DE FIRMAS CORPORATIVO ====================
    if (y + 82 > bottomLimit) {
      doc.addPage({ size: 'LETTER', layout: 'landscape', margin: 0 });
      paintDarkPage();
      y = drawSgcHeader(24) + 20;
    } else {
      y += 34;
    }

    const sigLineY = y + 24;
    const sigW = 190;
    const gap = (cw - sigW * 3) / 2; // 81

    const sigBlocks = [
      {
        x: mx,
        name: model.leaderFullName,
        role: model.leaderTitle,
        dept: 'Elaborado y Emitido — Tecnología y Sistemas',
      },
      {
        x: mx + sigW + gap,
        name: 'Administración de Bodega',
        role: 'Finca El Paraíso',
        dept: 'Revisión y Conformidad Operativa',
      },
      {
        x: mx + (sigW + gap) * 2,
        name: 'Auditoría Interna',
        role: 'Industrial Comercial San Martín, S.A.',
        dept: 'Visto Bueno Control Interno',
      },
    ];

    doc.save();
    for (const s of sigBlocks) {
      doc
        .moveTo(s.x + 10, sigLineY)
        .lineTo(s.x + sigW - 10, sigLineY)
        .lineWidth(0.7)
        .strokeColor(C.lineStrong)
        .stroke();
      doc
        .fillColor(C.white)
        .font('Helvetica-Bold')
        .fontSize(7.6)
        .text(s.name, s.x, sigLineY + 5, { width: sigW, align: 'center', lineBreak: false });
      doc
        .fillColor(C.silver)
        .font('Helvetica')
        .fontSize(7)
        .text(s.role, s.x, sigLineY + 15, { width: sigW, align: 'center', lineBreak: false });
      doc
        .fillColor(C.muted)
        .font('Helvetica')
        .fontSize(6.4)
        .text(s.dept, s.x, sigLineY + 24, { width: sigW, align: 'center', lineBreak: false });
    }
    doc.restore();

    // ==================== NUMERACIÓN SGC Y PIE INSTITUCIONAL ====================
    const range = doc.bufferedPageRange();
    const rxPageVal = mx + 132 + (cw - 132 - 162) + 58 + 5;
    for (let i = 0; i < range.count; i++) {
      doc.switchToPage(range.start + i);
      doc.save();
      // Rellenar celda PÁGINA en el cajetín SGC superior derecho
      doc
        .fillColor(C.white)
        .font('Courier-Bold')
        .fontSize(7.2)
        .text(`${i + 1} de ${range.count}`, rxPageVal, 24 + 3 * (54 / 4) + 3.8, {
          width: 96,
          lineBreak: false,
        });

      // Línea y pie institucional sobrio
      doc
        .moveTo(mx, pageH - 26)
        .lineTo(mx + cw, pageH - 26)
        .lineWidth(0.5)
        .strokeColor(C.line)
        .stroke();

      doc
        .fillColor(C.muted)
        .font('Helvetica')
        .fontSize(6.8)
        .text(
          'Industrial Comercial San Martín, S.A. · Finca El Paraíso (Km 66.8 Carretera Nandaime - Rivas) · PBX: (505) 2254-5011',
          mx,
          pageH - 18,
          { lineBreak: false }
        );

      doc
        .fillColor(C.muted)
        .font('Helvetica')
        .fontSize(6.8)
        .text(`Impreso: ${model.emissionDateTime}`, mx + cw - 160, pageH - 18, {
          width: 160,
          align: 'right',
          lineBreak: false,
        });
      doc.restore();
    }

    doc.end();
  });
}
