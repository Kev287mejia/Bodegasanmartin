import { sql } from 'drizzle-orm';
import type { Database } from '../base-datos/cliente.js';

const MS_PER_DAY = 86_400_000;

export function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

export function isExpiredDate(expiryDate: string | null | undefined): boolean {
  if (!expiryDate) return false;
  return expiryDate < todayIsoDate();
}

export function daysUntilExpiry(expiryDate: string | null | undefined): number | null {
  if (!expiryDate) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const target = new Date(`${expiryDate}T00:00:00`);
  return Math.ceil((target.getTime() - today.getTime()) / MS_PER_DAY);
}

export function daysBetweenDates(from: Date | string, to: Date): number {
  const start = typeof from === 'string' ? new Date(`${from}T00:00:00`) : from;
  return Math.floor((to.getTime() - start.getTime()) / MS_PER_DAY);
}

export function compareFefo<T extends { expiryDate: string | null; lotNumber: string }>(
  a: T,
  b: T
): number {
  if (a.expiryDate && b.expiryDate) {
    const byDate = a.expiryDate.localeCompare(b.expiryDate);
    if (byDate !== 0) return byDate;
  } else if (a.expiryDate) {
    return -1;
  } else if (b.expiryDate) {
    return 1;
  }
  return a.lotNumber.localeCompare(b.lotNumber);
}

export function normalizeFactor(rawFactor: string | number | null | undefined): number {
  const parsed = Number(rawFactor ?? 1);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
}

export function roundQty(value: number): number {
  return Number(value.toFixed(3));
}

export function roundMoney(value: number): number {
  return Number(value.toFixed(2));
}

export function resolvePresentationPrice(
  batchUnitCost: string | number | null | undefined,
  productUnitPrice: string | number | null | undefined
): number {
  const batchCost = batchUnitCost !== null && batchUnitCost !== undefined ? Number(batchUnitCost) : 0;
  if (batchCost > 0) return batchCost;
  return Number(productUnitPrice ?? 0);
}

/**
 * Calcula el valor financiero en USD respetando la relación entre unidad base (ej. ML)
 * y la presentación comercial cotizada (ej. FRASCO de 500 ML).
 */
export function computeBatchUsdValue(params: {
  qtyBase: string | number;
  presentationFactor: string | number | null | undefined;
  batchUnitCost: string | number | null | undefined;
  productUnitPrice: string | number | null | undefined;
}): number {
  const qty = Number(params.qtyBase);
  if (qty <= 0) return 0;
  const factor = normalizeFactor(params.presentationFactor);
  const pricePerPresentation = resolvePresentationPrice(
    params.batchUnitCost,
    params.productUnitPrice
  );
  return (qty / factor) * pricePerPresentation;
}

/**
 * Adquiere bloqueo exclusivo a nivel de fila (FOR UPDATE) sobre los lotes de un producto
 * dentro de una transacción activa para impedir condiciones de carrera en despachos simultáneos.
 */
export async function lockProductStockRows(
  tx: Pick<Database, 'execute'>,
  productId: string
): Promise<void> {
  await tx.execute(
    sql`SELECT id FROM product_batches WHERE product_id = ${productId} FOR UPDATE`
  );
}
