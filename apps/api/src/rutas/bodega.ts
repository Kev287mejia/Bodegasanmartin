import type { FastifyInstance } from 'fastify';
import { asc, eq, gt } from 'drizzle-orm';
import {
  createDestinationSchema,
  createLocationSchema,
  createZoneSchema,
  hasPermission,
  PERMISSIONS,
} from '@sanmartin/shared';
import { DomainError } from '../nucleo/errores.js';
import { parsePayload } from '../nucleo/http.js';
import { getDb } from '../base-datos/cliente.js';
import {
  farmDestinations,
  productBatches,
  products,
  warehouseLocations,
  warehouseZones,
} from '../base-datos/esquema.js';
import {
  computeBatchUsdValue,
  roundMoney,
  roundQty,
} from '../dominio/reglas-inventario.js';
import { extractRequestMeta, recordAudit } from '../servicios/auditoria.js';
import { requireAuth, requirePermission } from '../intermediarios/autenticacion.js';

export async function warehouseRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/warehouse/overview', { preHandler: [requireAuth] }, async (req) => {
    const db = getDb();
    const canViewPricing = hasPermission(req.authUser!.role, PERMISSIONS.PRICING_VIEW);

    const [zones, locations, destinations, activeProducts, activeBatches] = await Promise.all([
      db.select().from(warehouseZones).orderBy(asc(warehouseZones.code)),
      db.select().from(warehouseLocations).orderBy(asc(warehouseLocations.code)),
      db.select().from(farmDestinations).orderBy(asc(farmDestinations.code)),
      db.select().from(products).where(eq(products.isActive, true)).orderBy(asc(products.name)),
      db.select().from(productBatches).where(gt(productBatches.currentQty, '0')),
    ]);

    const zoneById = new Map(zones.map((z) => [z.id, z]));
    const locationById = new Map(locations.map((l) => [l.id, l]));
    const productById = new Map(activeProducts.map((p) => [p.id, p]));

    const unitsByLocation = new Map<string, number>();
    const batchesByLocation = new Map<string, number>();
    const valueByLocation = new Map<string, number>();

    const zoneProducts = new Map<
      string,
      Map<
        string,
        {
          id: string;
          sku: string;
          name: string;
          unit: string;
          locationCode: string;
          totalStock: number;
          unitPrice: number;
          totalValue: number;
        }
      >
    >(zones.map((z) => [z.id, new Map()]));

    for (const p of activeProducts) {
      const defLoc = locationById.get(p.defaultLocationId);
      if (!defLoc || !zoneProducts.has(defLoc.zoneId)) continue;
      zoneProducts.get(defLoc.zoneId)!.set(p.id, {
        id: p.id,
        sku: p.sku,
        name: p.name,
        unit: p.unit,
        locationCode: defLoc.code,
        totalStock: 0,
        unitPrice: Number(p.unitPrice),
        totalValue: 0,
      });
    }

    let totalWarehouseValue = 0;

    for (const batch of activeBatches) {
      const product = productById.get(batch.productId);
      if (!product) continue;

      const qty = Number(batch.currentQty);
      const batchValue = computeBatchUsdValue({
        qtyBase: qty,
        presentationFactor: product.presentationFactor,
        batchUnitCost: batch.unitCost,
        productUnitPrice: product.unitPrice,
      });
      totalWarehouseValue += batchValue;

      unitsByLocation.set(batch.locationId, (unitsByLocation.get(batch.locationId) ?? 0) + qty);
      batchesByLocation.set(
        batch.locationId,
        (batchesByLocation.get(batch.locationId) ?? 0) + 1
      );
      valueByLocation.set(
        batch.locationId,
        (valueByLocation.get(batch.locationId) ?? 0) + batchValue
      );

      const loc = locationById.get(batch.locationId);
      if (loc && zoneProducts.has(loc.zoneId)) {
        const byProd = zoneProducts.get(loc.zoneId)!;
        const existing = byProd.get(product.id);
        if (existing) {
          existing.totalStock = roundQty(existing.totalStock + qty);
          existing.totalValue = roundMoney(existing.totalValue + batchValue);
        } else {
          byProd.set(product.id, {
            id: product.id,
            sku: product.sku,
            name: product.name,
            unit: product.unit,
            locationCode: loc.code,
            totalStock: roundQty(qty),
            unitPrice: Number(product.unitPrice),
            totalValue: roundMoney(batchValue),
          });
        }
      }
    }

    const valuedProductsCount = activeProducts.filter((p) => Number(p.unitPrice) > 0).length;

    return {
      valuation: canViewPricing
        ? {
            currency: 'USD' as const,
            totalWarehouseValue: roundMoney(totalWarehouseValue),
            valuedProductsCount,
            unpricedProductsCount: activeProducts.length - valuedProductsCount,
          }
        : null,
      zones: zones.map((z) => {
        const zLocs = locations.filter((l) => l.zoneId === z.id);
        const totalUnits = zLocs.reduce((acc, l) => acc + (unitsByLocation.get(l.id) ?? 0), 0);
        const totalValue = zLocs.reduce((acc, l) => acc + (valueByLocation.get(l.id) ?? 0), 0);
        const zProds = Array.from(zoneProducts.get(z.id)?.values() ?? []).sort((a, b) =>
          canViewPricing
            ? b.totalValue - a.totalValue || a.name.localeCompare(b.name)
            : a.name.localeCompare(b.name)
        );
        return {
          ...z,
          locationCount: zLocs.length,
          productCount: zProds.length,
          totalUnits: roundMoney(totalUnits),
          totalValue: canViewPricing ? roundMoney(totalValue) : null,
          products: zProds.map((p) => ({
            id: p.id,
            sku: p.sku,
            name: p.name,
            unit: p.unit,
            locationCode: p.locationCode,
            totalStock: p.totalStock,
            unitPrice: canViewPricing ? roundMoney(p.unitPrice) : null,
            totalValue: canViewPricing ? roundMoney(p.totalValue) : null,
          })),
        };
      }),
      locations: locations.map((l) => ({
        ...l,
        zoneCode: zoneById.get(l.zoneId)?.code ?? '—',
        zoneName: zoneById.get(l.zoneId)?.name ?? '—',
        activeBatchesCount: batchesByLocation.get(l.id) ?? 0,
        totalUnits: roundMoney(unitsByLocation.get(l.id) ?? 0),
        totalValue: canViewPricing ? roundMoney(valueByLocation.get(l.id) ?? 0) : null,
      })),
      destinations,
    };
  });

  app.post(
    '/api/warehouse/zones',
    { preHandler: [requirePermission(PERMISSIONS.WAREHOUSE_MANAGE)] },
    async (req, reply) => {
      const data = parsePayload(createZoneSchema, req.body);
      const db = getDb();
      const user = req.authUser!;
      const meta = extractRequestMeta(req);

      try {
        const [created] = await db.insert(warehouseZones).values(data).returning();
        await recordAudit({
          action: 'ZONE_CREATED',
          entityType: 'WAREHOUSE_ZONE',
          entityId: created.id,
          entityLabel: `${created.code} · ${created.name}`,
          actor: {
            userId: user.id,
            username: user.username,
            fullName: user.fullName,
            role: user.role,
          },
          ...meta,
          afterData: created,
        });
        return reply.status(201).send(created);
      } catch {
        throw DomainError.conflict(
          'DUPLICATE_ZONE',
          `Ya existe una zona con el código ${data.code}.`
        );
      }
    }
  );

  app.post(
    '/api/warehouse/locations',
    { preHandler: [requirePermission(PERMISSIONS.WAREHOUSE_MANAGE)] },
    async (req, reply) => {
      const data = parsePayload(createLocationSchema, req.body);
      const db = getDb();
      const user = req.authUser!;
      const meta = extractRequestMeta(req);

      const [zone] = await db
        .select()
        .from(warehouseZones)
        .where(eq(warehouseZones.id, data.zoneId))
        .limit(1);

      if (!zone) {
        throw DomainError.notFound('ZONE_NOT_FOUND', 'La zona seleccionada no existe.');
      }

      const code = `${zone.code}-${data.aisle}-${data.rack}-${data.level}`;
      try {
        const [created] = await db
          .insert(warehouseLocations)
          .values({
            zoneId: zone.id,
            code,
            aisle: data.aisle,
            rack: data.rack,
            level: data.level,
            bin: data.bin,
            capacityNote: data.capacityNote,
          })
          .returning();

        await recordAudit({
          action: 'LOCATION_CREATED',
          entityType: 'WAREHOUSE_LOCATION',
          entityId: created.id,
          entityLabel: created.code,
          actor: {
            userId: user.id,
            username: user.username,
            fullName: user.fullName,
            role: user.role,
          },
          ...meta,
          afterData: created,
        });

        return reply.status(201).send(created);
      } catch {
        throw DomainError.conflict(
          'DUPLICATE_LOCATION',
          `La ubicación ${code} ya existe en la bodega.`
        );
      }
    }
  );

  app.post(
    '/api/warehouse/destinations',
    { preHandler: [requirePermission(PERMISSIONS.WAREHOUSE_MANAGE)] },
    async (req, reply) => {
      const data = parsePayload(createDestinationSchema, req.body);
      const db = getDb();
      const user = req.authUser!;
      const meta = extractRequestMeta(req);

      try {
        const [created] = await db.insert(farmDestinations).values(data).returning();
        await recordAudit({
          action: 'DESTINATION_CREATED',
          entityType: 'FARM_DESTINATION',
          entityId: created.id,
          entityLabel: `${created.code} · ${created.name}`,
          actor: {
            userId: user.id,
            username: user.username,
            fullName: user.fullName,
            role: user.role,
          },
          ...meta,
          afterData: created,
        });
        return reply.status(201).send(created);
      } catch {
        throw DomainError.conflict(
          'DUPLICATE_DESTINATION',
          `Ya existe un destino con el código ${data.code}.`
        );
      }
    }
  );

  app.patch(
    '/api/warehouse/zones/:id',
    { preHandler: [requirePermission(PERMISSIONS.WAREHOUSE_MANAGE)] },
    async (req) => {
      const { id } = req.params as { id: string };
      const body = req.body as {
        name?: string;
        description?: string;
        temperatureControl?: string;
        isActive?: boolean;
      };
      const db = getDb();
      const [existing] = await db
        .select()
        .from(warehouseZones)
        .where(eq(warehouseZones.id, id))
        .limit(1);
      if (!existing) {
        throw DomainError.notFound('NOT_FOUND', 'Zona no encontrada.');
      }
      const [updated] = await db
        .update(warehouseZones)
        .set({
          ...(body.name !== undefined ? { name: body.name.trim() } : {}),
          ...(body.description !== undefined ? { description: body.description.trim() } : {}),
          ...(body.temperatureControl !== undefined
            ? { temperatureControl: body.temperatureControl.trim() }
            : {}),
          ...(body.isActive !== undefined ? { isActive: body.isActive } : {}),
        })
        .where(eq(warehouseZones.id, id))
        .returning();
      return updated;
    }
  );

  app.patch(
    '/api/warehouse/locations/:id',
    { preHandler: [requirePermission(PERMISSIONS.WAREHOUSE_MANAGE)] },
    async (req) => {
      const { id } = req.params as { id: string };
      const body = req.body as {
        aisle?: string;
        rack?: string;
        level?: string;
        capacityNote?: string;
      };
      const db = getDb();
      const [existing] = await db
        .select()
        .from(warehouseLocations)
        .where(eq(warehouseLocations.id, id))
        .limit(1);
      if (!existing) {
        throw DomainError.notFound('NOT_FOUND', 'Ubicación no encontrada.');
      }
      const [zone] = await db
        .select()
        .from(warehouseZones)
        .where(eq(warehouseZones.id, existing.zoneId))
        .limit(1);

      const aisle = (body.aisle ?? existing.aisle).trim().toUpperCase();
      const rack = (body.rack ?? existing.rack).trim().toUpperCase();
      const level = (body.level ?? existing.level).trim().toUpperCase();
      const code = zone ? `${zone.code}-${aisle}-${rack}-${level}` : existing.code;

      try {
        const [updated] = await db
          .update(warehouseLocations)
          .set({
            code,
            aisle,
            rack,
            level,
            ...(body.capacityNote !== undefined
              ? { capacityNote: body.capacityNote.trim() }
              : {}),
          })
          .where(eq(warehouseLocations.id, id))
          .returning();
        return updated;
      } catch {
        throw DomainError.conflict(
          'DUPLICATE_LOCATION',
          `Ya existe una ubicación con el código ${code}.`
        );
      }
    }
  );

  app.patch(
    '/api/warehouse/destinations/:id',
    { preHandler: [requirePermission(PERMISSIONS.WAREHOUSE_MANAGE)] },
    async (req) => {
      const { id } = req.params as { id: string };
      const body = req.body as {
        name?: string;
        supervisor?: string;
        isActive?: boolean;
      };
      const db = getDb();
      const [existing] = await db
        .select()
        .from(farmDestinations)
        .where(eq(farmDestinations.id, id))
        .limit(1);
      if (!existing) {
        throw DomainError.notFound('NOT_FOUND', 'Destino no encontrado.');
      }
      const [updated] = await db
        .update(farmDestinations)
        .set({
          ...(body.name !== undefined ? { name: body.name.trim() } : {}),
          ...(body.supervisor !== undefined ? { supervisor: body.supervisor.trim() } : {}),
          ...(body.isActive !== undefined ? { isActive: body.isActive } : {}),
        })
        .where(eq(farmDestinations.id, id))
        .returning();
      return updated;
    }
  );
}
