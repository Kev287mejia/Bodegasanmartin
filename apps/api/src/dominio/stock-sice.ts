import { eq, sql } from 'drizzle-orm';
import type { Database } from '../base-datos/cliente.js';
import { siceRequisitionItems, siceRequisitions } from '../base-datos/esquema.js';
import { roundQty } from './reglas-inventario.js';

/**
 * Obtiene el stock comprometido en requisas SICE pendientes directamente agrupado en SQL,
 * evitando cargar el historial completo de líneas de requisición en memoria.
 */
export async function getCommittedStockByProduct(
  db: Pick<Database, 'select'>
): Promise<Map<string, number>> {
  const rows = await db
    .select({
      productId: siceRequisitionItems.productId,
      committedQty: sql<string>`COALESCE(SUM(${siceRequisitionItems.requestedQtyBase} - ${siceRequisitionItems.dispatchedQtyBase}), 0)`,
    })
    .from(siceRequisitionItems)
    .innerJoin(
      siceRequisitions,
      eq(siceRequisitions.id, siceRequisitionItems.requisitionId)
    )
    .where(eq(siceRequisitions.status, 'PENDIENTE'))
    .groupBy(siceRequisitionItems.productId);

  const map = new Map<string, number>();
  for (const row of rows) {
    const qty = roundQty(Math.max(0, Number(row.committedQty)));
    if (qty > 0) {
      map.set(row.productId, qty);
    }
  }
  return map;
}
