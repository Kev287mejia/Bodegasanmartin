import type { FastifyInstance } from 'fastify';
import { desc, eq, gt, inArray, sql } from 'drizzle-orm';
import { hasPermission, PERMISSIONS } from '@sanmartin/shared';
import { getActiveDriver, getDb } from '../base-datos/cliente.js';
import {
  auditLogs,
  productBatches,
  products,
  remissionItems,
  remissions,
  siceRequisitions,
  warehouseLocations,
  warehouseZones,
} from '../base-datos/esquema.js';
import {
  computeBatchUsdValue,
  daysUntilExpiry,
  roundMoney,
} from '../dominio/reglas-inventario.js';
import { requireAuth } from '../intermediarios/autenticacion.js';

export async function dashboardRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/dashboard/summary', { preHandler: [requireAuth] }, async (req) => {
    const db = getDb();
    const user = req.authUser!;
    const canSeeDeleted = hasPermission(user.role, PERMISSIONS.REMISSION_VIEW_DELETED);
    const canViewPricing = hasPermission(user.role, PERMISSIONS.PRICING_VIEW);

    const [
      activeProducts,
      activeBatches,
      activeZones,
      activeLocations,
      recentRemissions,
      recentAudits,
      pendingReqsRows,
    ] = await Promise.all([
      db.select().from(products).where(eq(products.isActive, true)),
      db.select().from(productBatches).where(gt(productBatches.currentQty, '0')),
      db.select().from(warehouseZones).where(eq(warehouseZones.isActive, true)),
      db.select().from(warehouseLocations).where(eq(warehouseLocations.isActive, true)),
      db.select().from(remissions).orderBy(desc(remissions.issuedAt)).limit(100),
      db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(10),
      db
        .select({ total: sql<number>`COUNT(*)` })
        .from(siceRequisitions)
        .where(inArray(siceRequisitions.status, ['PENDIENTE', 'PARCIAL'])),
    ]);

    const visibleRecent = (
      canSeeDeleted
        ? recentRemissions
        : recentRemissions.filter((r) => r.status === 'ACTIVA')
    ).slice(0, 8);

    const visibleIds = visibleRecent.map((r) => r.id);
    const itemCountRows =
      visibleIds.length > 0
        ? await db
            .select({
              remissionId: remissionItems.remissionId,
              count: sql<number>`COUNT(*)`,
            })
            .from(remissionItems)
            .where(inArray(remissionItems.remissionId, visibleIds))
            .groupBy(remissionItems.remissionId)
        : [];
    const itemCountByRemission = new Map(
      itemCountRows.map((row) => [row.remissionId, Number(row.count)])
    );

    const locationById = new Map(activeLocations.map((l) => [l.id, l]));
    const zoneById = new Map(activeZones.map((z) => [z.id, z]));
    const productById = new Map(activeProducts.map((p) => [p.id, p]));

    const stockByProduct = new Map<string, number>();
    const expiringBatches: Array<{
      batchId: string;
      productId: string;
      sku: string;
      productName: string;
      unit: string;
      lotNumber: string;
      expiryDate: string;
      daysRemaining: number;
      currentQty: number;
      locationCode: string;
      status: 'VENCIDO' | 'CRITICO_15D' | 'PROXIMO_30D';
    }> = [];

    const zoneMetrics = new Map(
      activeZones.map((zone) => [
        zone.id,
        {
          zoneId: zone.id,
          code: zone.code,
          name: zone.name,
          temperatureControl: zone.temperatureControl,
          skuSet: new Set<string>(),
          totalUnits: 0,
          totalValue: 0,
          locationCount: activeLocations.filter((l) => l.zoneId === zone.id).length,
        },
      ])
    );

    let totalUnits = 0;
    let totalWarehouseValue = 0;

    for (const batch of activeBatches) {
      const product = productById.get(batch.productId);
      if (!product) continue;

      const qty = Number(batch.currentQty);
      const batchVal = computeBatchUsdValue({
        qtyBase: qty,
        presentationFactor: product.presentationFactor,
        batchUnitCost: batch.unitCost,
        productUnitPrice: product.unitPrice,
      });

      totalUnits += qty;
      totalWarehouseValue += batchVal;
      stockByProduct.set(batch.productId, (stockByProduct.get(batch.productId) ?? 0) + qty);

      const loc = locationById.get(batch.locationId);
      if (loc && zoneMetrics.has(loc.zoneId)) {
        const metric = zoneMetrics.get(loc.zoneId)!;
        metric.skuSet.add(batch.productId);
        metric.totalUnits += qty;
        metric.totalValue += batchVal;
      }

      if (batch.expiryDate) {
        const days = daysUntilExpiry(batch.expiryDate);
        if (days !== null && days <= 30) {
          expiringBatches.push({
            batchId: batch.id,
            productId: product.id,
            sku: product.sku,
            productName: product.name,
            unit: product.unit,
            lotNumber: batch.lotNumber,
            expiryDate: batch.expiryDate,
            daysRemaining: days,
            currentQty: qty,
            locationCode: loc?.code ?? '—',
            status: days < 0 ? 'VENCIDO' : days <= 15 ? 'CRITICO_15D' : 'PROXIMO_30D',
          });
        }
      }
    }

    expiringBatches.sort((a, b) => a.daysRemaining - b.daysRemaining);

    const lowStockProducts = activeProducts
      .map((p) => {
        const current = stockByProduct.get(p.id) ?? 0;
        const min = Number(p.minStock);
        const loc = locationById.get(p.defaultLocationId);
        const zone = loc ? zoneById.get(loc.zoneId) : undefined;
        return {
          id: p.id,
          sku: p.sku,
          name: p.name,
          unit: p.unit,
          category: p.category,
          currentStock: current,
          minStock: min,
          locationCode: loc?.code ?? '—',
          zoneCode: zone?.code ?? '—',
        };
      })
      .filter((p) => p.currentStock <= p.minStock)
      .sort((a, b) => a.currentStock - a.minStock - (b.currentStock - b.minStock));

    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);

    const activeRemissions = recentRemissions.filter((r) => r.status === 'ACTIVA');
    const deletedRemissions = recentRemissions.filter((r) => r.status === 'ELIMINADA');
    const todayRemissions = activeRemissions.filter(
      (r) => new Date(r.issuedAt) >= startOfToday
    );

    return {
      system: {
        dbDriver: getActiveDriver(),
        serverTime: new Date().toISOString(),
        warehouseName: 'Bodega Finca El Paraíso',
        owner: 'Carnes San Martín',
      },
      kpis: {
        activeProducts: activeProducts.length,
        totalUnitsInStock: roundMoney(totalUnits),
        totalWarehouseValue: canViewPricing ? roundMoney(totalWarehouseValue) : null,
        lowStockCount: lowStockProducts.length,
        expiredBatchCount: expiringBatches.filter((b) => b.daysRemaining < 0).length,
        expiringSoonCount: expiringBatches.filter((b) => b.daysRemaining >= 0).length,
        todayRemissionsCount: todayRemissions.length,
        activeRemissionsCount: activeRemissions.length,
        pendingRequisitionsCount: Number(pendingReqsRows[0]?.total ?? 0),
        deletedRemissionsCount: canSeeDeleted ? deletedRemissions.length : null,
        totalZones: activeZones.length,
        totalLocations: activeLocations.length,
      },
      lowStockProducts: lowStockProducts.slice(0, 8),
      expiringBatches: expiringBatches.slice(0, 10),
      zones: Array.from(zoneMetrics.values()).map((z) => ({
        zoneId: z.zoneId,
        code: z.code,
        name: z.name,
        temperatureControl: z.temperatureControl,
        skuCount: z.skuSet.size,
        totalUnits: roundMoney(z.totalUnits),
        totalValue: canViewPricing ? roundMoney(z.totalValue) : null,
        locationCount: z.locationCount,
      })),
      recentOutputs: visibleRecent.map((r) => ({
        id: r.id,
        folio: r.folio,
        status: r.status,
        destinationLabel: r.destinationLabel,
        recipientName: r.recipientName,
        issuedByName: r.issuedByName,
        issuedByRole: r.issuedByRole,
        issuedAt: r.issuedAt,
        deletedByName: r.deletedByName,
        deletedAt: r.deletedAt,
        itemCount: itemCountByRemission.get(r.id) ?? 0,
      })),
      recentAuditEvents: hasPermission(user.role, PERMISSIONS.AUDIT_VIEW_FULL)
        ? recentAudits.slice(0, 6)
        : [],
    };
  });
}
