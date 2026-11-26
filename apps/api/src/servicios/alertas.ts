import net from 'node:net';
import tls from 'node:tls';
import { and, eq, inArray } from 'drizzle-orm';
import { getDb } from '../base-datos/cliente.js';
import { productBatches, products, users } from '../base-datos/esquema.js';
import { env } from '../configuracion/entorno.js';

interface LowStockItem {
  id: string;
  sku: string;
  name: string;
  unit: string;
  currentStock: number;
  minStock: number;
  deficit: number;
}

interface ExpiringBatchItem {
  sku: string;
  name: string;
  lotNumber: string;
  expiryDate: string;
  currentQty: number;
  unit: string;
  daysLeft: number;
}

// Registro en memoria para evitar enviar correos repetidos del mismo SKU en ráfagas de despachos
const lastAlertSentAt = new Map<string, number>();
let lastDigestDateSent: string | null = null;

export function isSmtpConfigured(): boolean {
  return Boolean(env.SMTP_ENABLED && env.SMTP_USER && env.SMTP_PASS);
}

/**
 * Cliente SMTP ligero sobre node:net / node:tls compatible con Outlook/Hotmail
 * (STARTTLS en puerto 587 o TLS implícito en puerto 465, AUTH LOGIN).
 */
async function sendSmtpMail(params: {
  fromAddress: string;
  fromHeader: string;
  to: string[];
  subject: string;
  html: string;
}): Promise<void> {
  const host = env.SMTP_HOST;
  const port = env.SMTP_PORT;
  const useImplicitTls = env.SMTP_SECURE || port === 465;

  const socket: net.Socket | tls.TLSSocket = await new Promise((resolve, reject) => {
    const onErr = (err: Error) => reject(err);
    if (useImplicitTls) {
      const s = tls.connect({ host, port, servername: host }, () => {
        s.off('error', onErr);
        resolve(s);
      });
      s.once('error', onErr);
    } else {
      const s = net.connect({ host, port }, () => {
        s.off('error', onErr);
        resolve(s);
      });
      s.once('error', onErr);
    }
  });

  let currentSocket: net.Socket | tls.TLSSocket = socket;
  currentSocket.setTimeout(15_000);

  const readResponse = (): Promise<{ code: number; lines: string[] }> =>
    new Promise((resolve, reject) => {
      let buffer = '';
      const lines: string[] = [];

      const cleanup = () => {
        currentSocket.off('data', onData);
        currentSocket.off('error', onError);
        currentSocket.off('timeout', onTimeout);
      };

      const onError = (err: Error) => {
        cleanup();
        reject(err);
      };

      const onTimeout = () => {
        cleanup();
        reject(new Error('Tiempo de espera agotado al conectar con el servidor SMTP'));
      };

      const onData = (chunk: Buffer) => {
        buffer += chunk.toString('utf8');
        let idx: number;
        while ((idx = buffer.indexOf('\r\n')) !== -1) {
          const line = buffer.slice(0, idx);
          buffer = buffer.slice(idx + 2);
          lines.push(line);
          // Respuesta SMTP final cuando el 4to carácter es espacio (ej. "250 OK")
          if (/^\d{3} /.test(line)) {
            const code = Number(line.slice(0, 3));
            cleanup();
            resolve({ code, lines });
            return;
          }
        }
      };

      currentSocket.on('data', onData);
      currentSocket.once('error', onError);
      currentSocket.once('timeout', onTimeout);
    });

  const sendCmd = async (cmd: string, expectedCodes: number[]): Promise<void> => {
    currentSocket.write(`${cmd}\r\n`);
    const res = await readResponse();
    if (!expectedCodes.includes(res.code)) {
      throw new Error(`SMTP error (${res.code}): ${res.lines.join(' | ')}`);
    }
  };

  try {
    const greeting = await readResponse();
    if (greeting.code !== 220) {
      throw new Error(`SMTP greeting inesperado (${greeting.code}): ${greeting.lines.join(' | ')}`);
    }

    await sendCmd(`EHLO bodega.fincaelparaiso.local`, [250]);

    if (!useImplicitTls) {
      await sendCmd('STARTTLS', [220]);
      currentSocket = await new Promise<tls.TLSSocket>((resolve, reject) => {
        const upgraded = tls.connect(
          { socket: currentSocket, servername: host },
          () => resolve(upgraded)
        );
        upgraded.once('error', reject);
      });
      currentSocket.setTimeout(15_000);
      await sendCmd(`EHLO bodega.fincaelparaiso.local`, [250]);
    }

    // AUTH LOGIN (estándar soportado por Outlook / Hotmail / Microsoft 365)
    await sendCmd('AUTH LOGIN', [334]);
    await sendCmd(Buffer.from(env.SMTP_USER, 'utf8').toString('base64'), [334]);
    await sendCmd(Buffer.from(env.SMTP_PASS, 'utf8').toString('base64'), [235]);

    await sendCmd(`MAIL FROM:<${params.fromAddress}>`, [250]);
    for (const rcpt of params.to) {
      await sendCmd(`RCPT TO:<${rcpt}>`, [250, 251]);
    }
    await sendCmd('DATA', [354]);

    const encodedSubject = `=?UTF-8?B?${Buffer.from(params.subject, 'utf8').toString('base64')}?=`;
    const bodyBase64 = Buffer.from(params.html, 'utf8').toString('base64');
    const wrappedBody = bodyBase64.match(/.{1,76}/g)?.join('\r\n') ?? '';

    const message = [
      `From: ${params.fromHeader}`,
      `To: ${params.to.join(', ')}`,
      `Subject: ${encodedSubject}`,
      `Date: ${new Date().toUTCString()}`,
      'MIME-Version: 1.0',
      'Content-Type: text/html; charset=UTF-8',
      'Content-Transfer-Encoding: base64',
      '',
      wrappedBody,
      '.',
    ].join('\r\n');

    await sendCmd(message, [250]);
    await sendCmd('QUIT', [221, 250]).catch(() => undefined);
  } finally {
    currentSocket.destroy();
  }
}

/**
 * Obtiene los correos de destinatarios combinando:
 * 1) Usuarios activos en DB con rol SUPER_ADMIN o ADMIN que tengan email registrado.
 * 2) Correos configurados en ALERT_RECIPIENTS.
 */
export async function resolveAlertRecipients(): Promise<string[]> {
  const db = getDb();
  const adminUsers = await db
    .select({ email: users.email })
    .from(users)
    .where(and(eq(users.isActive, true), inArray(users.role, ['SUPER_ADMIN', 'ADMIN'])));

  const set = new Set<string>();
  for (const u of adminUsers) {
    const email = u.email?.trim().toLowerCase();
    if (email && email.includes('@')) set.add(email);
  }
  for (const extra of env.ALERT_RECIPIENTS) {
    const email = extra.trim().toLowerCase();
    if (email && email.includes('@')) set.add(email);
  }
  return Array.from(set);
}

function formatQty(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(2);
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildLowStockTableHtml(items: LowStockItem[]): string {
  const rows = items
    .map((item) => {
      const isOut = item.currentStock <= 0;
      const badgeBg = isOut ? '#FEE2E2' : '#FEF3C7';
      const badgeColor = isOut ? '#991B1B' : '#92400E';
      const badgeLabel = isOut ? 'AGOTADO' : 'STOCK BAJO';
      return `
        <tr>
          <td style="padding:8px 10px;border-bottom:1px solid #E5E7EB;font-family:monospace;font-size:12px;">${escapeHtml(item.sku)}</td>
          <td style="padding:8px 10px;border-bottom:1px solid #E5E7EB;font-size:13px;font-weight:600;">${escapeHtml(item.name)}</td>
          <td style="padding:8px 10px;border-bottom:1px solid #E5E7EB;text-align:right;font-family:monospace;font-weight:700;color:${isOut ? '#DC2626' : '#B45309'};">
            ${formatQty(item.currentStock)} ${escapeHtml(item.unit)}
          </td>
          <td style="padding:8px 10px;border-bottom:1px solid #E5E7EB;text-align:right;font-family:monospace;color:#4B5563;">
            ${formatQty(item.minStock)} ${escapeHtml(item.unit)}
          </td>
          <td style="padding:8px 10px;border-bottom:1px solid #E5E7EB;text-align:center;">
            <span style="display:inline-block;padding:2px 8px;border-radius:999px;font-size:11px;font-weight:700;background:${badgeBg};color:${badgeColor};">${badgeLabel}</span>
          </td>
        </tr>`;
    })
    .join('');

  return `
    <table style="width:100%;border-collapse:collapse;margin-top:12px;border:1px solid #E5E7EB;">
      <thead>
        <tr style="background:#171614;color:#FFFFFF;text-align:left;font-size:11px;text-transform:uppercase;">
          <th style="padding:8px 10px;">SKU</th>
          <th style="padding:8px 10px;">Producto</th>
          <th style="padding:8px 10px;text-align:right;">Actual</th>
          <th style="padding:8px 10px;text-align:right;">Mínimo</th>
          <th style="padding:8px 10px;text-align:center;">Estado</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>`;
}

function wrapEmailLayout(title: string, subtitle: string, bodyHtml: string): string {
  return `
    <div style="font-family:Arial,Helvetica,sans-serif;background:#F6F5F2;padding:24px;color:#171614;">
      <div style="max-width:680px;margin:0 auto;background:#FFFFFF;border:1px solid #E6E2D9;border-radius:10px;overflow:hidden;">
        <div style="height:6px;background:#DC141A;"></div>
        <div style="padding:20px 24px;border-bottom:1px solid #EFECE5;">
          <div style="font-size:11px;font-weight:700;letter-spacing:0.06em;color:#DC141A;text-transform:uppercase;">
            Carnes San Martín · Finca El Paraíso
          </div>
          <h2 style="margin:6px 0 4px;font-size:18px;color:#171614;">${escapeHtml(title)}</h2>
          <div style="font-size:13px;color:#69645C;">${escapeHtml(subtitle)}</div>
        </div>
        <div style="padding:20px 24px;">
          ${bodyHtml}
        </div>
        <div style="padding:14px 24px;background:#FAF9F6;border-top:1px solid #EFECE5;font-size:11px;color:#69645C;">
          Mensaje automático del Sistema WMS Bodega Finca El Paraíso · ${new Date().toLocaleString('es-NI')}
        </div>
      </div>
    </div>`;
}

async function queryLowStockProducts(productIds?: string[]): Promise<LowStockItem[]> {
  const db = getDb();
  const productRows = productIds?.length
    ? await db
        .select()
        .from(products)
        .where(and(eq(products.isActive, true), inArray(products.id, productIds)))
    : await db.select().from(products).where(eq(products.isActive, true));

  if (productRows.length === 0) return [];

  const targetIds = productRows.map((p) => p.id);
  const batches = await db
    .select({
      productId: productBatches.productId,
      currentQty: productBatches.currentQty,
    })
    .from(productBatches)
    .where(inArray(productBatches.productId, targetIds));

  const stockByProduct = new Map<string, number>();
  for (const b of batches) {
    stockByProduct.set(
      b.productId,
      (stockByProduct.get(b.productId) ?? 0) + Number(b.currentQty)
    );
  }

  const lowStock: LowStockItem[] = [];
  for (const p of productRows) {
    const currentStock = Number((stockByProduct.get(p.id) ?? 0).toFixed(3));
    const minStock = Number(p.minStock);
    if (currentStock <= 0 || (minStock > 0 && currentStock <= minStock)) {
      lowStock.push({
        id: p.id,
        sku: p.sku,
        name: p.name,
        unit: p.unit,
        currentStock,
        minStock,
        deficit: Math.max(0, Number((minStock - currentStock).toFixed(3))),
      });
    }
  }

  return lowStock.sort((a, b) => a.currentStock - b.currentStock);
}

async function queryExpiringBatches(daysThreshold = 15): Promise<ExpiringBatchItem[]> {
  const db = getDb();
  const activeProducts = await db
    .select({ id: products.id, sku: products.sku, name: products.name, unit: products.unit })
    .from(products)
    .where(eq(products.isActive, true));

  const productMap = new Map(activeProducts.map((p) => [p.id, p]));
  const batches = await db.select().from(productBatches);

  const todayMs = new Date().setHours(0, 0, 0, 0);
  const items: ExpiringBatchItem[] = [];

  for (const b of batches) {
    const qty = Number(b.currentQty);
    if (qty <= 0 || !b.expiryDate) continue;
    const prod = productMap.get(b.productId);
    if (!prod) continue;

    const expMs = new Date(`${b.expiryDate}T00:00:00`).getTime();
    const daysLeft = Math.ceil((expMs - todayMs) / (1000 * 60 * 60 * 24));
    if (daysLeft <= daysThreshold) {
      items.push({
        sku: prod.sku,
        name: prod.name,
        lotNumber: b.lotNumber,
        expiryDate: b.expiryDate,
        currentQty: qty,
        unit: prod.unit,
        daysLeft,
      });
    }
  }

  return items.sort((a, b) => a.daysLeft - b.daysLeft);
}

async function sendMail(params: {
  to: string[];
  subject: string;
  html: string;
}): Promise<{ sent: boolean; reason?: string }> {
  if (!isSmtpConfigured()) {
    return { sent: false, reason: 'SMTP_NOT_CONFIGURED' };
  }
  if (params.to.length === 0) {
    return { sent: false, reason: 'NO_RECIPIENTS' };
  }

  const fromHeader = env.SMTP_FROM || `Bodega Finca El Paraíso <${env.SMTP_USER}>`;
  await sendSmtpMail({
    fromAddress: env.SMTP_USER,
    fromHeader,
    to: params.to,
    subject: params.subject,
    html: params.html,
  });

  return { sent: true };
}

/**
 * Evalúa los productos modificados y envía alerta inmediata si alguno quedó en stock mínimo o agotado.
 * Aplica cooldown para evitar correos duplicados en despachos consecutivos.
 * Diseñada para ejecutarse en segundo plano sin interrumpir la respuesta HTTP.
 */
export async function checkAndSendLowStockAlerts(
  productIds: string[],
  triggerContext: string
): Promise<void> {
  if (!isSmtpConfigured() || productIds.length === 0) return;

  try {
    const uniqueIds = Array.from(new Set(productIds));
    const lowItems = await queryLowStockProducts(uniqueIds);
    if (lowItems.length === 0) return;

    const now = Date.now();
    const cooldownMs = Math.max(1, env.ALERT_COOLDOWN_MINUTES) * 60 * 1000;

    const itemsToNotify = lowItems.filter((item) => {
      const prev = lastAlertSentAt.get(item.id);
      return !prev || now - prev >= cooldownMs;
    });

    if (itemsToNotify.length === 0) return;

    const recipients = await resolveAlertRecipients();
    if (recipients.length === 0) return;

    const outCount = itemsToNotify.filter((i) => i.currentStock <= 0).length;
    const subjectPrefix = outCount > 0 ? '[URGENTE · AGOTADO]' : '[Alerta Stock Mínimo]';
    const subject = `${subjectPrefix} ${itemsToNotify.length} producto(s) requieren reposición — Bodega Finca El Paraíso`;

    const bodyHtml = `
      <p style="margin:0 0 12px;font-size:13px;line-height:1.5;">
        Tras el movimiento <strong>${escapeHtml(triggerContext)}</strong>, los siguientes productos quedaron en nivel crítico o por debajo de su stock mínimo:
      </p>
      ${buildLowStockTableHtml(itemsToNotify)}
    `;

    const html = wrapEmailLayout(
      'Alerta Inmediata de Stock Mínimo',
      `Movimiento registrado: ${triggerContext}`,
      bodyHtml
    );

    const res = await sendMail({ to: recipients, subject, html });
    if (res.sent) {
      for (const item of itemsToNotify) {
        lastAlertSentAt.set(item.id, now);
      }
      console.log(
        `[ALERTS] Alerta inmediata enviada a ${recipients.join(', ')} (${itemsToNotify.length} SKU).`
      );
    }
  } catch (err) {
    console.error('[ALERTS] Error enviando alerta inmediata de stock:', err);
  }
}

/**
 * Envía el resumen diario matutino con todos los productos en stock bajo/agotado
 * y lotes próximos a vencer (<= 15 días).
 */
export async function sendDailyLowStockDigest(forceEvenIfEmpty = false): Promise<{
  sent: boolean;
  lowStockCount: number;
  expiringCount: number;
  recipients: string[];
  reason?: string;
}> {
  const recipients = await resolveAlertRecipients();
  const [lowItems, expiringItems] = await Promise.all([
    queryLowStockProducts(),
    queryExpiringBatches(15),
  ]);

  if (!isSmtpConfigured()) {
    return {
      sent: false,
      lowStockCount: lowItems.length,
      expiringCount: expiringItems.length,
      recipients,
      reason: 'SMTP_NOT_CONFIGURED',
    };
  }

  if (recipients.length === 0) {
    return {
      sent: false,
      lowStockCount: lowItems.length,
      expiringCount: expiringItems.length,
      recipients,
      reason: 'NO_RECIPIENTS',
    };
  }

  if (!forceEvenIfEmpty && lowItems.length === 0 && expiringItems.length === 0) {
    return {
      sent: false,
      lowStockCount: 0,
      expiringCount: 0,
      recipients,
      reason: 'NO_ALERTS_TODAY',
    };
  }

  const outCount = lowItems.filter((i) => i.currentStock <= 0).length;
  const lowOnlyCount = lowItems.length - outCount;

  let bodyHtml = `
    <div style="display:flex;gap:12px;margin-bottom:16px;">
      <div style="flex:1;padding:12px;border-radius:8px;background:#FEF2F2;border:1px solid #FECACA;">
        <div style="font-size:11px;color:#991B1B;font-weight:700;">AGOTADOS</div>
        <div style="font-size:22px;font-weight:700;color:#DC2626;">${outCount}</div>
      </div>
      <div style="flex:1;padding:12px;border-radius:8px;background:#FFFBEB;border:1px solid #FDE68A;">
        <div style="font-size:11px;color:#92400E;font-weight:700;">STOCK BAJO</div>
        <div style="font-size:22px;font-weight:700;color:#D97706;">${lowOnlyCount}</div>
      </div>
      <div style="flex:1;padding:12px;border-radius:8px;background:#FAF9F6;border:1px solid #E6E2D9;">
        <div style="font-size:11px;color:#4C4842;font-weight:700;">POR VENCER (15D)</div>
        <div style="font-size:22px;font-weight:700;color:#171614;">${expiringItems.length}</div>
      </div>
    </div>
  `;

  if (lowItems.length > 0) {
    bodyHtml += `<h3 style="margin:16px 0 4px;font-size:14px;">Productos para reabastecer (${lowItems.length})</h3>`;
    bodyHtml += buildLowStockTableHtml(lowItems);
  } else {
    bodyHtml += `<p style="font-size:13px;color:#047857;">✅ Todos los productos están por encima de su stock mínimo.</p>`;
  }

  if (expiringItems.length > 0) {
    const expRows = expiringItems
      .slice(0, 25)
      .map(
        (b) => `
      <tr>
        <td style="padding:7px 10px;border-bottom:1px solid #E5E7EB;font-family:monospace;font-size:12px;">${escapeHtml(b.sku)}</td>
        <td style="padding:7px 10px;border-bottom:1px solid #E5E7EB;font-size:12px;">${escapeHtml(b.name)}</td>
        <td style="padding:7px 10px;border-bottom:1px solid #E5E7EB;font-family:monospace;font-size:12px;">${escapeHtml(b.lotNumber)}</td>
        <td style="padding:7px 10px;border-bottom:1px solid #E5E7EB;text-align:right;font-family:monospace;font-size:12px;">${formatQty(b.currentQty)} ${escapeHtml(b.unit)}</td>
        <td style="padding:7px 10px;border-bottom:1px solid #E5E7EB;text-align:right;font-size:12px;color:${b.daysLeft <= 0 ? '#DC2626' : '#B45309'};font-weight:700;">
          ${b.daysLeft <= 0 ? 'VENCIDO' : `${b.daysLeft}d (${b.expiryDate})`}
        </td>
      </tr>`
      )
      .join('');

    bodyHtml += `
      <h3 style="margin:20px 0 4px;font-size:14px;">Lotes vencidos o próximos a vencer (15 días)</h3>
      <table style="width:100%;border-collapse:collapse;margin-top:8px;border:1px solid #E5E7EB;">
        <thead>
          <tr style="background:#171614;color:#FFFFFF;text-align:left;font-size:11px;text-transform:uppercase;">
            <th style="padding:7px 10px;">SKU</th>
            <th style="padding:7px 10px;">Producto</th>
            <th style="padding:7px 10px;">Lote</th>
            <th style="padding:7px 10px;text-align:right;">Existencia</th>
            <th style="padding:7px 10px;text-align:right;">Vencimiento</th>
          </tr>
        </thead>
        <tbody>${expRows}</tbody>
      </table>
    `;
  }

  const todayLabel = new Date().toLocaleDateString('es-NI', { dateStyle: 'long' });
  const html = wrapEmailLayout(
    'Resumen Diario de Inventario Crítico',
    `Reporte matutino · ${todayLabel}`,
    bodyHtml
  );

  const res = await sendMail({
    to: recipients,
    subject: `[Resumen Diario Bodega] ${lowItems.length} en stock mínimo · ${expiringItems.length} por vencer`,
    html,
  });

  return {
    sent: res.sent,
    lowStockCount: lowItems.length,
    expiringCount: expiringItems.length,
    recipients,
    reason: res.reason,
  };
}

/**
 * Envía un correo de prueba para verificar credenciales SMTP de Outlook/Hotmail.
 */
export async function sendTestAlertEmail(overrideRecipient?: string): Promise<{
  sent: boolean;
  recipients: string[];
  reason?: string;
}> {
  const recipients = overrideRecipient?.trim()
    ? [overrideRecipient.trim().toLowerCase()]
    : await resolveAlertRecipients();

  if (!isSmtpConfigured()) {
    return { sent: false, recipients, reason: 'SMTP_NOT_CONFIGURED' };
  }
  if (recipients.length === 0) {
    return { sent: false, recipients, reason: 'NO_RECIPIENTS' };
  }

  const html = wrapEmailLayout(
    'Prueba de Alertas por Correo',
    'Verificación de conexión SMTP Outlook / Hotmail',
    `<p style="margin:0;font-size:13px;line-height:1.6;">
       ✅ La configuración de correo electrónico de <strong>Bodega Finca El Paraíso</strong> funciona correctamente.<br/>
       A partir de ahora recibirás alertas inmediatas cuando un producto baje de su stock mínimo y el resumen diario a las <strong>${String(env.ALERT_DAILY_HOUR).padStart(2, '0')}:00</strong>.
     </p>`
  );

  const res = await sendMail({
    to: recipients,
    subject: '[Prueba] Alertas de Stock Mínimo — Bodega Finca El Paraíso',
    html,
  });

  return { sent: res.sent, recipients, reason: res.reason };
}

/**
 * Inicia el programador diario en memoria (verifica cada minuto si llegó la hora ALERT_DAILY_HOUR).
 */
export function startDailyAlertScheduler(): () => void {
  const tick = async () => {
    if (!isSmtpConfigured()) return;
    const now = new Date();
    const hour = now.getHours();
    const todayKey = now.toISOString().slice(0, 10);

    if (hour === env.ALERT_DAILY_HOUR && lastDigestDateSent !== todayKey) {
      lastDigestDateSent = todayKey;
      try {
        const result = await sendDailyLowStockDigest(false);
        if (result.sent) {
          console.log(
            `[ALERTS] Resumen diario enviado a ${result.recipients.join(', ')} (${result.lowStockCount} stock bajo, ${result.expiringCount} por vencer).`
          );
        }
      } catch (err) {
        console.error('[ALERTS] Error en resumen diario:', err);
      }
    }
  };

  const timer = setInterval(() => {
    void tick();
  }, 60_000);

  return () => clearInterval(timer);
}
