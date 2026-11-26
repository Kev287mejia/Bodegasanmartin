import type { FastifyInstance } from 'fastify';
import { asc, desc, eq, inArray, sql } from 'drizzle-orm';
import {
  cancelSiceRequisitionSchema,
  createSiceRequisitionSchema,
  dispatchSiceRequisitionSchema,
  PERMISSIONS,
  SICE_AREAS,
} from '@sanmartin/shared';
import { DomainError } from '../nucleo/errores.js';
import { parsePayload } from '../nucleo/http.js';
import { getDb, nextRemissionFolio, nextSiceRequisitionFolio } from '../base-datos/cliente.js';
import {
  farmDestinations,
  inventoryLedger,
  productBatches,
  products,
  remissionItems,
  remissions,
  siceRequisitionItems,
  siceRequisitions,
  warehouseLocations,
} from '../base-datos/esquema.js';
import {
  compareFefo,
  daysUntilExpiry,
  isExpiredDate,
  lockProductStockRows,
  normalizeFactor,
  roundQty,
} from '../dominio/reglas-inventario.js';
import { getCommittedStockByProduct } from '../dominio/stock-sice.js';
import { computeRemissionHash } from '../servicios/autenticacion.js';
import { extractRequestMeta, recordAudit } from '../servicios/auditoria.js';
import { checkAndSendLowStockAlerts } from '../servicios/alertas.js';
import {
  checkSiceSqlServerHealth,
  executeSiceSql,
  isSiceSqlServerConfigured,
} from '../servicios/cliente-sice-sqlserver.js';
import { env } from '../configuracion/entorno.js';
import { requireAuth, requirePermission } from '../intermediarios/autenticacion.js';

interface BatchAllocationSnapshot {
  batchId: string;
  lotNumber: string;
  expiryDate: string | null;
  locationCode: string;
  dispatchedQtyBase: number;
}

function resolveAreaName(areaCode: string, explicitName?: string): string {
  if (explicitName && explicitName.trim().length > 0) return explicitName.trim();
  const match = SICE_AREAS.find((a) => a.code === areaCode.toUpperCase());
  return match ? match.name : areaCode;
}

function parseRequisitionId(rawId: string): number {
  const parsed = Number(rawId);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw DomainError.badRequest('INVALID_ID', 'Identificador de requisa inválido.');
  }
  return parsed;
}

export async function requisitionRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/sice/status', { preHandler: [requireAuth] }, async () => {
    const db = getDb();
    const [health, statusCounts, committedMap] = await Promise.all([
      checkSiceSqlServerHealth(),
      db
        .select({
          status: siceRequisitions.status,
          total: sql<number>`COUNT(*)`,
        })
        .from(siceRequisitions)
        .groupBy(siceRequisitions.status),
      getCommittedStockByProduct(db),
    ]);

    const countByStatus = new Map(statusCounts.map((r) => [r.status, Number(r.total)]));
    let committedUnitsBase = 0;
    for (const qty of committedMap.values()) {
      committedUnitsBase += qty;
    }

    return {
      connection: health,
      areas: SICE_AREAS,
      summary: {
        pendingCount: countByStatus.get('PENDIENTE') ?? 0,
        partialCount: countByStatus.get('PARCIAL') ?? 0,
        dispatchedCount: countByStatus.get('DESPACHADA') ?? 0,
        cancelledCount: countByStatus.get('ANULADA') ?? 0,
        committedUnitsBase: roundQty(committedUnitsBase),
      },
    };
  });

  app.get('/api/sice/availability', { preHandler: [requireAuth] }, async (req) => {
    const query = req.query as { category?: string; q?: string };
    const db = getDb();

    const [activeProducts, batches, committedByProduct, locations] = await Promise.all([
      db.select().from(products).where(eq(products.isActive, true)).orderBy(asc(products.sku)),
      db.select().from(productBatches).orderBy(asc(productBatches.expiryDate)),
      getCommittedStockByProduct(db),
      db.select().from(warehouseLocations),
    ]);

    const locationCodeById = new Map(locations.map((l) => [l.id, l.code]));
    const batchesByProduct = new Map<string, typeof batches>();
    for (const batch of batches) {
      if (Number(batch.currentQty) <= 0) continue;
      const list = batchesByProduct.get(batch.productId);
      if (list) list.push(batch);
      else batchesByProduct.set(batch.productId, [batch]);
    }

    const searchTerm = query.q?.trim().toLowerCase();

    const items = activeProducts
      .filter((p) => {
        if (query.category && query.category !== 'ALL' && p.category !== query.category) {
          return false;
        }
        if (searchTerm) {
          const searchable = `${p.sku} ${p.name} ${p.barcode ?? ''}`.toLowerCase();
          if (!searchable.includes(searchTerm)) return false;
        }
        return true;
      })
      .map((p) => {
        const sortedBatches = (batchesByProduct.get(p.id) ?? []).sort(compareFefo);
        const totalStockBase = sortedBatches.reduce((sum, b) => sum + Number(b.currentQty), 0);
        const usableBatches = sortedBatches.filter((b) => !isExpiredDate(b.expiryDate));
        const usableStockBase = usableBatches.reduce((sum, b) => sum + Number(b.currentQty), 0);
        const committedStockBase = committedByProduct.get(p.id) ?? 0;
        const freeRequestableBase = Math.max(0, usableStockBase - committedStockBase);
        const factor = normalizeFactor(p.presentationFactor);

        return {
          productId: p.id,
          sku: p.sku,
          name: p.name,
          category: p.category,
          baseUnit: p.unit,
          presentationUnit: p.presentationUnit || p.unit,
          presentationFactor: factor,
          minStockBase: Number(p.minStock),
          locationCode: locationCodeById.get(p.defaultLocationId) ?? '—',
          totalStockBase: roundQty(totalStockBase),
          usableStockBase: roundQty(usableStockBase),
          committedStockBase: roundQty(committedStockBase),
          freeRequestableBase: roundQty(freeRequestableBase),
          equivalentPresentations: Number((usableStockBase / factor).toFixed(2)),
          nextFefoExpiry: usableBatches[0]?.expiryDate ?? null,
          nextFefoLot: usableBatches[0]?.lotNumber ?? null,
          activeBatchesCount: usableBatches.length,
        };
      });

    return { items, total: items.length };
  });

  app.get('/api/sice/products/:sku/lots-fefo', { preHandler: [requireAuth] }, async (req) => {
    const { sku } = req.params as { sku: string };
    const { allowExpired } = req.query as { allowExpired?: string };
    const includeExpired = allowExpired === 'true';
    const db = getDb();

    const [product] = await db
      .select()
      .from(products)
      .where(eq(products.sku, sku.trim().toUpperCase()))
      .limit(1);

    if (!product) {
      throw DomainError.notFound(
        'PRODUCT_NOT_FOUND',
        `El producto ${sku} no existe en el catálogo maestro.`
      );
    }

    const [batches, locations] = await Promise.all([
      db.select().from(productBatches).where(eq(productBatches.productId, product.id)),
      db.select().from(warehouseLocations),
    ]);
    const locationCodeById = new Map(locations.map((l) => [l.id, l.code]));
    const factor = normalizeFactor(product.presentationFactor);

    const fefoLots = batches
      .filter((b) => Number(b.currentQty) > 0)
      .filter((b) => includeExpired || !isExpiredDate(b.expiryDate))
      .sort(compareFefo)
      .map((b, index) => ({
        batchId: b.id,
        lotNumber: b.lotNumber,
        expiryDate: b.expiryDate,
        daysRemaining: daysUntilExpiry(b.expiryDate),
        isExpired: isExpiredDate(b.expiryDate),
        availableQtyBase: roundQty(Number(b.currentQty)),
        equivalentPresentations: Number((Number(b.currentQty) / factor).toFixed(2)),
        locationCode: locationCodeById.get(b.locationId) ?? '—',
        isSuggestedFefo: index === 0,
      }));

    return {
      product: {
        id: product.id,
        sku: product.sku,
        name: product.name,
        baseUnit: product.unit,
        presentationUnit: product.presentationUnit || product.unit,
        presentationFactor: factor,
      },
      lots: fefoLots,
    };
  });

  app.get('/api/sice/requisitions', { preHandler: [requireAuth] }, async (req) => {
    const query = req.query as {
      status?: 'PENDIENTE' | 'PARCIAL' | 'DESPACHADA' | 'ANULADA' | 'ALL';
      areaCode?: string;
      q?: string;
    };

    const db = getDb();
    const recentReqs = await db
      .select()
      .from(siceRequisitions)
      .orderBy(desc(siceRequisitions.requestedAt))
      .limit(300);

    const reqIds = recentReqs.map((r) => r.id);
    const [scopedItems, allProducts, allBatches, locations] = await Promise.all([
      reqIds.length > 0
        ? db
            .select()
            .from(siceRequisitionItems)
            .where(inArray(siceRequisitionItems.requisitionId, reqIds))
            .orderBy(asc(siceRequisitionItems.id))
        : Promise.resolve([] as Array<typeof siceRequisitionItems.$inferSelect>),
      db.select().from(products),
      db.select().from(productBatches),
      db.select().from(warehouseLocations),
    ]);

    const locationCodeById = new Map(locations.map((l) => [l.id, l.code]));
    const productById = new Map(allProducts.map((p) => [p.id, p]));

    const batchesByProduct = new Map<string, typeof allBatches>();
    for (const batch of allBatches) {
      if (Number(batch.currentQty) <= 0) continue;
      const list = batchesByProduct.get(batch.productId);
      if (list) list.push(batch);
      else batchesByProduct.set(batch.productId, [batch]);
    }

    const itemsByRequisition = new Map<number, typeof scopedItems>();
    for (const item of scopedItems) {
      const list = itemsByRequisition.get(item.requisitionId);
      if (list) list.push(item);
      else itemsByRequisition.set(item.requisitionId, [item]);
    }

    const statusFilter = query.status ?? 'ALL';
    const areaFilter = query.areaCode?.trim().toUpperCase();
    const searchTerm = query.q?.trim().toLowerCase();

    const filtered = recentReqs
      .filter((r) => {
        if (statusFilter !== 'ALL' && r.status !== statusFilter) return false;
        if (areaFilter && areaFilter !== 'ALL' && r.areaCode !== areaFilter) return false;
        if (searchTerm) {
          const rItems = itemsByRequisition.get(r.id) ?? [];
          const searchable = [
            r.folio,
            r.requesterName,
            r.requesterCode,
            r.areaCode,
            r.areaName,
            r.corralCode ?? '',
            r.remissionFolio ?? '',
            ...rItems.map(
              (i) => `${i.productSku} ${i.productNameSnapshot} ${i.lotNumberSnapshot ?? ''}`
            ),
          ]
            .join(' ')
            .toLowerCase();
          if (!searchable.includes(searchTerm)) return false;
        }
        return true;
      })
      .map((r) => {
        const rItems = itemsByRequisition.get(r.id) ?? [];
        const mappedItems = rItems.map((it) => {
          const requestedQtyBase = Number(it.requestedQtyBase);
          const dispatchedQtyBase = Number(it.dispatchedQtyBase);
          const pendingQtyBase = Math.max(0, roundQty(requestedQtyBase - dispatchedQtyBase));
          const factor = normalizeFactor(it.presentationFactorSnapshot);

          const candidateLots = (batchesByProduct.get(it.productId) ?? [])
            .filter((b) => !isExpiredDate(b.expiryDate))
            .sort(compareFefo)
            .map((b, idx) => ({
              batchId: b.id,
              lotNumber: b.lotNumber,
              expiryDate: b.expiryDate,
              daysRemaining: daysUntilExpiry(b.expiryDate),
              availableQtyBase: roundQty(Number(b.currentQty)),
              locationCode: locationCodeById.get(b.locationId) ?? '—',
              isSuggestedFefo: idx === 0,
            }));

          const totalAvailableBase = candidateLots.reduce((s, b) => s + b.availableQtyBase, 0);
          const prod = productById.get(it.productId);

          return {
            id: it.id,
            requisitionId: it.requisitionId,
            productId: it.productId,
            productSku: it.productSku,
            productName: it.productNameSnapshot,
            baseUnit: it.baseUnitSnapshot,
            presentationUnit: it.presentationUnitSnapshot,
            presentationFactor: factor,
            requestedQtyBase,
            dispatchedQtyBase,
            pendingQtyBase,
            requestedPresentations: Number((requestedQtyBase / factor).toFixed(2)),
            batchId: it.batchId,
            lotNumberSnapshot: it.lotNumberSnapshot,
            expiryDateSnapshot: it.expiryDateSnapshot,
            lineNote: it.lineNote,
            allocationsSnapshot: (it.allocationsSnapshot as BatchAllocationSnapshot[] | null) ?? [],
            totalAvailableBase: roundQty(totalAvailableBase),
            locationCode: prod ? (locationCodeById.get(prod.defaultLocationId) ?? '—') : '—',
            fefoLots: candidateLots,
          };
        });

        const totalRequestedBase = mappedItems.reduce((s, i) => s + i.requestedQtyBase, 0);
        const totalDispatchedBase = mappedItems.reduce((s, i) => s + i.dispatchedQtyBase, 0);

        return {
          ...r,
          itemCount: mappedItems.length,
          totalRequestedBase: roundQty(totalRequestedBase),
          totalDispatchedBase: roundQty(totalDispatchedBase),
          items: mappedItems,
        };
      });

    return { items: filtered, total: filtered.length };
  });

  app.post('/api/sice/requisitions', { preHandler: [requireAuth] }, async (req, reply) => {
    const data = parsePayload(createSiceRequisitionSchema, req.body);
    const user = req.authUser!;
    const meta = extractRequestMeta(req);
    const db = getDb();

    const skus = Array.from(new Set(data.items.map((i) => i.productSku.toUpperCase())));
    const foundProducts = await db
      .select()
      .from(products)
      .where(inArray(products.sku, skus));
    const productBySku = new Map(foundProducts.map((p) => [p.sku.toUpperCase(), p]));

    for (const line of data.items) {
      const product = productBySku.get(line.productSku.toUpperCase());
      if (!product || !product.isActive) {
        throw DomainError.notFound(
          'PRODUCT_NOT_FOUND',
          `El producto ${line.productSku} no existe o está inactivo en el catálogo.`
        );
      }
    }

    if (data.enforceAvailableStock) {
      const targetProductIds = foundProducts.map((p) => p.id);
      const [batches, committedByProduct] = await Promise.all([
        db
          .select()
          .from(productBatches)
          .where(inArray(productBatches.productId, targetProductIds)),
        getCommittedStockByProduct(db),
      ]);

      for (const line of data.items) {
        const product = productBySku.get(line.productSku.toUpperCase())!;
        const usable = batches
          .filter(
            (b) =>
              b.productId === product.id &&
              Number(b.currentQty) > 0 &&
              !isExpiredDate(b.expiryDate)
          )
          .reduce((sum, b) => sum + Number(b.currentQty), 0);
        const committed = committedByProduct.get(product.id) ?? 0;
        const free = Math.max(0, roundQty(usable - committed));

        if (line.requestedQtyBase > free) {
          throw DomainError.conflict(
            'EXCEEDS_FREE_STOCK',
            `Stock libre insuficiente para ${product.name}. Disponible libre (descontando requisas pendientes): ${free} ${product.unit}.`
          );
        }
      }
    }

    let externalSiceId: number | null = null;
    let externalFolio: string | null = null;

    if (isSiceSqlServerConfigured()) {
      try {
        const sqlRows = await executeSiceSql<{ id_requisa: number; folio_requisa: string }>({
          commandText: 'dbo.usp_inv_CrearRequisaSice',
          isStoredProcedure: true,
          params: [
            { name: 'cod_usuario_solicitante', value: data.requesterCode },
            { name: 'nombre_solicitante', value: data.requesterName },
            { name: 'cod_area_destino', value: data.areaCode },
            { name: 'nombre_area_destino', value: resolveAreaName(data.areaCode, data.areaName) },
            { name: 'cod_corral', value: data.corralCode || null },
            { name: 'observaciones', value: data.notes },
            { name: 'origen_sistema', value: data.sourceSystem },
            { name: 'validar_comprometido', value: data.enforceAvailableStock ? 1 : 0 },
            {
              name: 'items_json',
              value: JSON.stringify(
                data.items.map((i) => ({
                  cod_producto: i.productSku,
                  cantidad_solicitada_ml: i.requestedQtyBase,
                  observacion_linea: i.lineNote,
                }))
              ),
            },
          ],
        });
        if (sqlRows[0]) {
          externalSiceId = Number(sqlRows[0].id_requisa);
          externalFolio = String(sqlRows[0].folio_requisa);
        }
      } catch (err) {
        if (env.SICE_SYNC_MODE === 'mssql') {
          throw DomainError.badGateway(
            'DBSICEV2_ERROR',
            `Error en SQL Server DBSICEV2: ${err instanceof Error ? err.message : String(err)}`
          );
        }
      }
    }

    const created = await db.transaction(async (tx) => {
      const seqInfo = await nextSiceRequisitionFolio(tx);
      const folio = externalFolio ?? seqInfo.folio;
      const areaName = resolveAreaName(data.areaCode, data.areaName);

      const [reqHeader] = await tx
        .insert(siceRequisitions)
        .values({
          externalSiceId,
          folio,
          requesterCode: data.requesterCode,
          requesterName: data.requesterName,
          areaCode: data.areaCode,
          areaName,
          corralCode: data.corralCode ? data.corralCode : null,
          sourceSystem: data.sourceSystem,
          status: 'PENDIENTE',
          notes: data.notes,
        })
        .returning();

      const insertedLines = [];
      for (const line of data.items) {
        const product = productBySku.get(line.productSku.toUpperCase())!;
        const [det] = await tx
          .insert(siceRequisitionItems)
          .values({
            requisitionId: reqHeader.id,
            productId: product.id,
            productSku: product.sku,
            productNameSnapshot: product.name,
            baseUnitSnapshot: product.unit,
            presentationUnitSnapshot: product.presentationUnit || product.unit,
            presentationFactorSnapshot: String(product.presentationFactor || '1'),
            requestedQtyBase: String(line.requestedQtyBase),
            dispatchedQtyBase: '0',
            lineNote: line.lineNote ?? '',
          })
          .returning();
        insertedLines.push(det);
      }

      await recordAudit(
        {
          action: 'REQUISITION_CREATED',
          entityType: 'SICE_REQUISITION',
          entityId: String(reqHeader.id),
          entityLabel: `${folio} · ${areaName}`,
          actor: {
            userId: user.id,
            username: user.username,
            fullName: user.fullName,
            role: user.role,
          },
          ...meta,
          afterData: {
            folio,
            status: 'PENDIENTE',
            requesterName: data.requesterName,
            areaCode: data.areaCode,
            corralCode: data.corralCode || null,
            sourceSystem: data.sourceSystem,
            items: insertedLines.map((i) => ({
              sku: i.productSku,
              requestedQtyBase: Number(i.requestedQtyBase),
              unit: i.baseUnitSnapshot,
            })),
          },
        },
        tx
      );

      return {
        ...reqHeader,
        items: insertedLines.map((i) => ({
          ...i,
          requestedQtyBase: Number(i.requestedQtyBase),
          dispatchedQtyBase: Number(i.dispatchedQtyBase),
        })),
      };
    });

    return reply.status(201).send(created);
  });

  app.post(
    '/api/sice/requisitions/:id/dispatch',
    { preHandler: [requirePermission(PERMISSIONS.REQUISITION_DISPATCH)] },
    async (req) => {
      const reqId = parseRequisitionId((req.params as { id: string }).id);
      const data = parsePayload(dispatchSiceRequisitionSchema, req.body);

      const positiveAllocations = data.allocations.filter((a) => a.dispatchedQtyBase > 0);
      if (positiveAllocations.length === 0) {
        throw DomainError.badRequest(
          'EMPTY_DISPATCH',
          'Ingrese una cantidad mayor a 0 en al menos un lote para ejecutar el despacho.'
        );
      }

      const user = req.authUser!;
      const meta = extractRequestMeta(req);
      const db = getDb();

      const result = await db.transaction(async (tx) => {
        await tx.execute(
          sql`SELECT id FROM inv_requisitions WHERE id = ${reqId} FOR UPDATE`
        );

        const [header] = await tx
          .select()
          .from(siceRequisitions)
          .where(eq(siceRequisitions.id, reqId))
          .limit(1);

        if (!header) {
          throw DomainError.notFound('NOT_FOUND', 'La requisa indicada no existe.');
        }
        if (header.status !== 'PENDIENTE' && header.status !== 'PARCIAL') {
          throw DomainError.conflict(
            'INVALID_STATE',
            `La requisa ${header.folio} está en estado ${header.status} y no admite nuevos despachos.`
          );
        }

        const lines = await tx
          .select()
          .from(siceRequisitionItems)
          .where(eq(siceRequisitionItems.requisitionId, reqId));
        const lineById = new Map(lines.map((l) => [l.id, l]));

        const [locations, destinations] = await Promise.all([
          tx.select().from(warehouseLocations),
          tx.select().from(farmDestinations),
        ]);
        const locationCodeById = new Map(locations.map((l) => [l.id, l.code]));

        const sumByDetail = new Map<number, number>();
        for (const alloc of positiveAllocations) {
          const det = lineById.get(alloc.detailId);
          if (!det) {
            throw DomainError.conflict(
              'DETAIL_NOT_FOUND',
              'Una de las líneas seleccionadas no pertenece a esta requisa.'
            );
          }
          const nextSum = roundQty((sumByDetail.get(alloc.detailId) ?? 0) + alloc.dispatchedQtyBase);
          const pending = roundQty(Number(det.requestedQtyBase) - Number(det.dispatchedQtyBase));
          if (nextSum > pending) {
            throw DomainError.conflict(
              'EXCEEDS_REQUESTED',
              `La cantidad a despachar (${nextSum} ${det.baseUnitSnapshot}) supera lo pendiente solicitado (${pending} ${det.baseUnitSnapshot}) para ${det.productNameSnapshot}.`
            );
          }
          sumByDetail.set(alloc.detailId, nextSum);
        }

        const remissionFolio = await nextRemissionFolio(tx);

        if (isSiceSqlServerConfigured() && header.externalSiceId) {
          try {
            await executeSiceSql({
              commandText: 'dbo.usp_inv_DespacharRequisa',
              isStoredProcedure: true,
              params: [
                { name: 'id_requisa', value: header.externalSiceId },
                { name: 'cod_usuario_despacha', value: user.username },
                { name: 'nombre_usuario_despacha', value: user.fullName },
                { name: 'folio_remision_almacen', value: remissionFolio },
                { name: 'observaciones_despacho', value: data.dispatchNotes || null },
                { name: 'permitir_lote_vencido', value: data.allowExpiredBatch ? 1 : 0 },
                {
                  name: 'asignaciones_json',
                  value: JSON.stringify(
                    positiveAllocations.map((a) => ({
                      id_detalle: a.detailId,
                      id_lote_prod: Number(a.batchId) || 1,
                      cantidad_despachar_ml: a.dispatchedQtyBase,
                    }))
                  ),
                },
              ],
            });
          } catch (err) {
            if (env.SICE_SYNC_MODE === 'mssql') {
              throw DomainError.badGateway(
                'DBSICEV2_ERROR',
                err instanceof Error ? err.message : String(err)
              );
            }
          }
        }

        const areaUpper = header.areaCode.toUpperCase();
        let matchedDest =
          destinations.find(
            (d) =>
              d.code.includes(areaUpper.slice(0, 3)) ||
              d.name.toUpperCase().includes(areaUpper)
          ) ?? destinations[0];

        // Si farm_destinations está vacío en una base recién inicializada, crear el destino automáticamente
        if (!matchedDest) {
          const [insertedDest] = await tx
            .insert(farmDestinations)
            .values({
              code: areaUpper.slice(0, 20) || 'GENERAL',
              name: header.areaName || header.areaCode || 'Bodega / Finca General',
              supervisor: header.requesterName || '',
            })
            .returning();
          matchedDest = insertedDest;
        }

        const issuedAt = new Date();
        const verificationHash = computeRemissionHash({
          folio: remissionFolio,
          issuedAt: issuedAt.toISOString(),
          issuedBy: user.username,
          recipientName: header.requesterName || header.requesterCode,
          itemCount: positiveAllocations.length,
        });

        const [createdRemission] = await tx
          .insert(remissions)
          .values({
            folio: remissionFolio,
            status: 'ACTIVA',
            destinationId: matchedDest.id,
            destinationLabel: `${header.areaCode} · ${header.areaName || matchedDest.name}${header.corralCode ? ` (Corral ${header.corralCode})` : ''}`,
            recipientName: header.requesterName || header.requesterCode,
            recipientIdDoc: header.requesterCode,
            notes: `Despacho de Requisa SICE ${header.folio}${data.dispatchNotes ? ` · ${data.dispatchNotes}` : ''}`,
            issuedBy: user.id,
            issuedByName: user.fullName,
            issuedByRole: user.role,
            issuedAt,
            verificationHash,
          })
          .returning();

        for (const alloc of positiveAllocations) {
          const det = lineById.get(alloc.detailId)!;
          await lockProductStockRows(tx, det.productId);

          const batches = await tx
            .select()
            .from(productBatches)
            .where(eq(productBatches.productId, det.productId));

          const targetBatch = batches.find((b) => b.id === alloc.batchId);
          if (!targetBatch) {
            throw DomainError.conflict(
              'BATCH_NOT_FOUND',
              `El lote seleccionado no existe o no pertenece a ${det.productSku}.`
            );
          }

          if (!data.allowExpiredBatch && isExpiredDate(targetBatch.expiryDate)) {
            throw DomainError.conflict(
              'EXPIRED_BATCH',
              `El lote ${targetBatch.lotNumber} está vencido (${targetBatch.expiryDate}). Seleccione el lote vigente sugerido por FEFO.`
            );
          }

          const batchAvail = Number(targetBatch.currentQty);
          if (batchAvail < alloc.dispatchedQtyBase) {
            throw DomainError.conflict(
              'INSUFFICIENT_STOCK',
              `Existencia insuficiente en el lote ${targetBatch.lotNumber} de ${det.productNameSnapshot}. Disponible: ${batchAvail} ${det.baseUnitSnapshot}.`
            );
          }

          const productBefore = roundQty(
            batches.reduce((sum, b) => sum + Number(b.currentQty), 0)
          );
          const batchAfter = roundQty(batchAvail - alloc.dispatchedQtyBase);
          const productAfter = roundQty(productBefore - alloc.dispatchedQtyBase);
          const locCode = locationCodeById.get(targetBatch.locationId) ?? '—';

          await tx
            .update(productBatches)
            .set({ currentQty: String(batchAfter) })
            .where(eq(productBatches.id, targetBatch.id));

          await tx.insert(remissionItems).values({
            remissionId: createdRemission.id,
            productId: det.productId,
            batchId: targetBatch.id,
            productSkuSnapshot: det.productSku,
            productNameSnapshot: det.productNameSnapshot,
            unitSnapshot: det.baseUnitSnapshot,
            lotNumberSnapshot: targetBatch.lotNumber,
            expiryDateSnapshot: targetBatch.expiryDate,
            locationCodeSnapshot: locCode,
            itemNote: `Requisa ${header.folio} · Cargo a ${header.areaCode}${header.corralCode ? ` (${header.corralCode})` : ''}`,
            quantity: String(alloc.dispatchedQtyBase),
            stockBefore: String(productBefore),
            stockAfter: String(productAfter),
          });

          await tx.insert(inventoryLedger).values({
            productId: det.productId,
            batchId: targetBatch.id,
            movementType: 'SALIDA_REQUISA',
            quantityDelta: String(-alloc.dispatchedQtyBase),
            balanceBefore: String(productBefore),
            balanceAfter: String(productAfter),
            referenceType: 'REQUISA_SICE',
            referenceId: String(header.id),
            referenceFolio: header.folio,
            reason: `Cargo a ${header.areaName || header.areaCode}${header.corralCode ? ` [Corral ${header.corralCode}]` : ''} · Solicita: ${header.requesterName || header.requesterCode} · Remisión ${remissionFolio}`,
            performedBy: user.id,
            performedByName: user.fullName,
          });

          const [freshDet] = await tx
            .select()
            .from(siceRequisitionItems)
            .where(eq(siceRequisitionItems.id, det.id))
            .limit(1);

          const prevAllocs =
            (freshDet.allocationsSnapshot as BatchAllocationSnapshot[] | null) ?? [];
          const newDispatched = roundQty(
            Number(freshDet.dispatchedQtyBase) + alloc.dispatchedQtyBase
          );
          const updatedAllocs: BatchAllocationSnapshot[] = [
            ...prevAllocs,
            {
              batchId: targetBatch.id,
              lotNumber: targetBatch.lotNumber,
              expiryDate: targetBatch.expiryDate,
              locationCode: locCode,
              dispatchedQtyBase: alloc.dispatchedQtyBase,
            },
          ];

          await tx
            .update(siceRequisitionItems)
            .set({
              dispatchedQtyBase: String(newDispatched),
              batchId: targetBatch.id,
              lotNumberSnapshot: updatedAllocs.map((a) => a.lotNumber).join(', '),
              expiryDateSnapshot: targetBatch.expiryDate,
              allocationsSnapshot: updatedAllocs,
            })
            .where(eq(siceRequisitionItems.id, det.id));
        }

        const updatedLines = await tx
          .select()
          .from(siceRequisitionItems)
          .where(eq(siceRequisitionItems.requisitionId, reqId));

        const isComplete = updatedLines.every(
          (l) => Number(l.dispatchedQtyBase) >= Number(l.requestedQtyBase)
        );
        const nextStatus = isComplete ? 'DESPACHADA' : 'PARCIAL';
        const mergedNotes = data.dispatchNotes
          ? header.notes
            ? `${header.notes} | Despacho: ${data.dispatchNotes}`
            : `Despacho: ${data.dispatchNotes}`
          : header.notes;

        const [updatedHeader] = await tx
          .update(siceRequisitions)
          .set({
            status: nextStatus,
            dispatchedByCode: user.username,
            dispatchedByName: user.fullName,
            dispatchedAt: issuedAt,
            remissionId: createdRemission.id,
            remissionFolio: createdRemission.folio,
            notes: mergedNotes,
          })
          .where(eq(siceRequisitions.id, reqId))
          .returning();

        await recordAudit(
          {
            action: 'REQUISITION_DISPATCHED',
            entityType: 'SICE_REQUISITION',
            entityId: String(header.id),
            entityLabel: `${header.folio} → ${nextStatus}`,
            actor: {
              userId: user.id,
              username: user.username,
              fullName: user.fullName,
              role: user.role,
            },
            ...meta,
            beforeData: { status: header.status },
            afterData: {
              folio: header.folio,
              status: nextStatus,
              areaCode: header.areaCode,
              remissionFolio: createdRemission.folio,
              lines: updatedLines.map((l) => ({
                sku: l.productSku,
                requestedQtyBase: Number(l.requestedQtyBase),
                dispatchedQtyBase: Number(l.dispatchedQtyBase),
                unit: l.baseUnitSnapshot,
                lots: l.lotNumberSnapshot,
              })),
            },
          },
          tx
        );

        return {
          payload: {
            requisition: updatedHeader,
            remissionId: createdRemission.id,
            remissionFolio: createdRemission.folio,
            status: nextStatus,
          },
          dispatchedProductIds: updatedLines.map((l) => l.productId),
        };
      });

      void checkAndSendLowStockAlerts(
        result.dispatchedProductIds,
        `Despacho Requisa SICE ${result.payload.requisition.folio} · Remisión ${result.payload.remissionFolio}`
      );

      return result.payload;
    }
  );

  app.post(
    '/api/sice/requisitions/:id/cancel',
    { preHandler: [requirePermission(PERMISSIONS.REQUISITION_CANCEL)] },
    async (req) => {
      const reqId = parseRequisitionId((req.params as { id: string }).id);
      const { reason } = parsePayload(cancelSiceRequisitionSchema, req.body);
      const user = req.authUser!;
      const meta = extractRequestMeta(req);
      const db = getDb();

      return db.transaction(async (tx) => {
        await tx.execute(
          sql`SELECT id FROM inv_requisitions WHERE id = ${reqId} FOR UPDATE`
        );

        const [header] = await tx
          .select()
          .from(siceRequisitions)
          .where(eq(siceRequisitions.id, reqId))
          .limit(1);

        if (!header) {
          throw DomainError.notFound('NOT_FOUND', 'La requisa indicada no existe.');
        }
        if (header.status === 'ANULADA') {
          throw DomainError.conflict(
            'ALREADY_CANCELLED',
            `La requisa ${header.folio} ya se encuentra ANULADA.`
          );
        }

        if (isSiceSqlServerConfigured() && header.externalSiceId) {
          try {
            await executeSiceSql({
              commandText: 'dbo.usp_inv_AnularRequisa',
              isStoredProcedure: true,
              params: [
                { name: 'id_requisa', value: header.externalSiceId },
                { name: 'cod_usuario_anula', value: user.username },
                { name: 'motivo_anulacion', value: reason },
              ],
            });
          } catch (err) {
            if (env.SICE_SYNC_MODE === 'mssql') {
              throw DomainError.badGateway(
                'DBSICEV2_ERROR',
                err instanceof Error ? err.message : String(err)
              );
            }
          }
        }

        const lines = await tx
          .select()
          .from(siceRequisitionItems)
          .where(eq(siceRequisitionItems.requisitionId, reqId));

        const restoredMovements: Array<{
          sku: string;
          lotNumber: string;
          restoredQtyBase: number;
          unit: string;
        }> = [];

        if (header.status === 'DESPACHADA' || header.status === 'PARCIAL') {
          for (const line of lines) {
            const allocs =
              (line.allocationsSnapshot as BatchAllocationSnapshot[] | null) ??
              (line.batchId && Number(line.dispatchedQtyBase) > 0
                ? [
                    {
                      batchId: line.batchId,
                      lotNumber: line.lotNumberSnapshot ?? '—',
                      expiryDate: line.expiryDateSnapshot,
                      locationCode: '—',
                      dispatchedQtyBase: Number(line.dispatchedQtyBase),
                    },
                  ]
                : []);

            for (const alloc of allocs) {
              if (alloc.dispatchedQtyBase <= 0) continue;

              await lockProductStockRows(tx, line.productId);

              const batches = await tx
                .select()
                .from(productBatches)
                .where(eq(productBatches.productId, line.productId));

              const targetBatch = batches.find((b) => b.id === alloc.batchId);
              if (!targetBatch) continue;

              const productBefore = roundQty(
                batches.reduce((sum, b) => sum + Number(b.currentQty), 0)
              );
              const newBatchQty = roundQty(
                Number(targetBatch.currentQty) + alloc.dispatchedQtyBase
              );
              const productAfter = roundQty(productBefore + alloc.dispatchedQtyBase);

              await tx
                .update(productBatches)
                .set({ currentQty: String(newBatchQty) })
                .where(eq(productBatches.id, targetBatch.id));

              await tx.insert(inventoryLedger).values({
                productId: line.productId,
                batchId: targetBatch.id,
                movementType: 'DEVOLUCION_REQUISA',
                quantityDelta: String(alloc.dispatchedQtyBase),
                balanceBefore: String(productBefore),
                balanceAfter: String(productAfter),
                referenceType: 'REQUISA_SICE',
                referenceId: String(header.id),
                referenceFolio: header.folio,
                reason: `Reversión por anulación de requisa (${header.folio}) autorizada por ${user.fullName}: ${reason}`,
                performedBy: user.id,
                performedByName: user.fullName,
              });

              restoredMovements.push({
                sku: line.productSku,
                lotNumber: targetBatch.lotNumber,
                restoredQtyBase: alloc.dispatchedQtyBase,
                unit: line.baseUnitSnapshot,
              });
            }
          }

          if (header.remissionId) {
            await tx
              .update(remissions)
              .set({
                status: 'ELIMINADA',
                deletedBy: user.id,
                deletedByName: user.fullName,
                deletedAt: new Date(),
                deletionCategory: 'CANCELACION_OPERATIVA',
                deletionReason: `Anulación sincronizada de Requisa SICE ${header.folio}: ${reason}`,
              })
              .where(eq(remissions.id, header.remissionId));
          }
        }

        const [updated] = await tx
          .update(siceRequisitions)
          .set({
            status: 'ANULADA',
            cancelledByCode: user.username,
            cancelledByName: user.fullName,
            cancelReason: reason,
            cancelledAt: new Date(),
          })
          .where(eq(siceRequisitions.id, reqId))
          .returning();

        await recordAudit(
          {
            action: 'REQUISITION_CANCELLED',
            entityType: 'SICE_REQUISITION',
            entityId: String(header.id),
            entityLabel: `${header.folio} · ANULADA`,
            actor: {
              userId: user.id,
              username: user.username,
              fullName: user.fullName,
              role: user.role,
            },
            ...meta,
            beforeData: { status: header.status },
            afterData: {
              status: 'ANULADA',
              reason,
              restoredMovements,
            },
          },
          tx
        );

        return {
          requisition: updated,
          restoredMovements,
        };
      });
    }
  );
}
