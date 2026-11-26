import type { FastifyInstance } from 'fastify';
import { and, asc, desc, eq, gt, inArray, sql } from 'drizzle-orm';
import {
  batchWriteoffSchema,
  bulkImportSchema,
  createProductSchema,
  hasPermission,
  PERMISSIONS,
  stockAdjustmentSchema,
  stockEntrySchema,
  updateProductPriceSchema,
  updateProductSchema,
  WRITEOFF_REASON_LABELS,
} from '@sanmartin/shared';
import { DomainError } from '../nucleo/errores.js';
import { parsePayload, sendCsvDownload } from '../nucleo/http.js';
import { getActiveDriver, getDb } from '../base-datos/cliente.js';
import {
  inventoryLedger,
  productBatches,
  products,
  remissionItems,
  remissionReturns,
  remissions,
  siceRequisitionItems,
  siceRequisitions,
  warehouseLocations,
  warehouseZones,
} from '../base-datos/esquema.js';
import {
  compareFefo,
  computeBatchUsdValue,
  daysUntilExpiry,
  lockProductStockRows,
  normalizeFactor,
  resolvePresentationPrice,
  roundMoney,
  roundQty,
  todayIsoDate,
} from '../dominio/reglas-inventario.js';
import { getCommittedStockByProduct } from '../dominio/stock-sice.js';
import { extractRequestMeta, recordAudit } from '../servicios/auditoria.js';
import { checkAndSendLowStockAlerts } from '../servicios/alertas.js';
import { executeSiceSql, isSiceSqlServerConfigured } from '../servicios/cliente-sice-sqlserver.js';
import {
  generateInventoryTemplateXlsx,
  parseInventoryFileBuffer,
} from '../servicios/excel-inventario.js';
import { requireAuth, requirePermission } from '../intermediarios/autenticacion.js';

type StockHealth = 'AGOTADO' | 'CRITICO' | 'OPTIMO' | 'EXCEDENTE';
type ExpiryHealth = 'VENCIDO' | 'POR_VENCER' | 'VIGENTE' | 'SIN_VENCIMIENTO';

function classifyStockStatus(totalStock: number, minStock: number, maxStock: number): StockHealth {
  if (totalStock <= 0) return 'AGOTADO';
  if (totalStock <= minStock) return 'CRITICO';
  if (maxStock > 0 && totalStock > maxStock) return 'EXCEDENTE';
  return 'OPTIMO';
}

export async function inventoryRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/inventory/products', { preHandler: [requireAuth] }, async (req) => {
    const query = req.query as {
      q?: string;
      category?: string;
      zoneId?: string;
      stockStatus?: string;
      expiryStatus?: string;
      includeInactive?: string;
    };

    const canViewPricing = hasPermission(req.authUser!.role, PERMISSIONS.PRICING_VIEW);
    const db = getDb();

    const [catalog, batches, locations, zones, committedByProduct] = await Promise.all([
      db.select().from(products).orderBy(asc(products.sku)),
      db.select().from(productBatches).orderBy(asc(productBatches.expiryDate)),
      db.select().from(warehouseLocations),
      db.select().from(warehouseZones),
      getCommittedStockByProduct(db),
    ]);

    const locationById = new Map(locations.map((l) => [l.id, l]));
    const zoneById = new Map(zones.map((z) => [z.id, z]));

    const batchesByProduct = new Map<string, typeof batches>();
    for (const batch of batches) {
      const list = batchesByProduct.get(batch.productId);
      if (list) list.push(batch);
      else batchesByProduct.set(batch.productId, [batch]);
    }

    const mappedCatalog = catalog.map((product) => {
      const defaultLoc = locationById.get(product.defaultLocationId);
      const zone = defaultLoc ? zoneById.get(defaultLoc.zoneId) : undefined;
      const productPrice = Number(product.unitPrice);
      const factor = normalizeFactor(product.presentationFactor);
      const presentationUnit = product.presentationUnit || product.unit;

      const activeBatches = (batchesByProduct.get(product.id) ?? [])
        .filter((b) => Number(b.currentQty) > 0)
        .map((b) => {
          const batchLoc = locationById.get(b.locationId);
          const daysRemaining = daysUntilExpiry(b.expiryDate);
          const effectiveCost = resolvePresentationPrice(b.unitCost, productPrice);
          const currentQty = Number(b.currentQty);

          return {
            id: b.id,
            lotNumber: b.lotNumber,
            expiryDate: b.expiryDate,
            daysRemaining,
            isExpired: daysRemaining !== null && daysRemaining < 0,
            isExpiringSoon: daysRemaining !== null && daysRemaining >= 0 && daysRemaining <= 30,
            initialQty: Number(b.initialQty),
            currentQty,
            equivalentPresentations: roundMoney(currentQty / factor),
            unitCost: canViewPricing ? roundMoney(effectiveCost) : null,
            supplier: b.supplier,
            documentRef: b.documentRef,
            locationId: b.locationId,
            locationCode: batchLoc?.code ?? defaultLoc?.code ?? '—',
            receivedAt: b.receivedAt,
          };
        })
        .sort(compareFefo);

      const totalStock = activeBatches.reduce((sum, b) => sum + b.currentQty, 0);
      const totalValueRaw = (batchesByProduct.get(product.id) ?? []).reduce(
        (sum, b) =>
          sum +
          computeBatchUsdValue({
            qtyBase: b.currentQty,
            presentationFactor: factor,
            batchUnitCost: b.unitCost,
            productUnitPrice: productPrice,
          }),
        0
      );

      const usableStock = activeBatches
        .filter((b) => !b.isExpired)
        .reduce((sum, b) => sum + b.currentQty, 0);
      const committedStock = committedByProduct.get(product.id) ?? 0;
      const freeStock = Math.max(0, usableStock - committedStock);
      const minStock = Number(product.minStock);
      const maxStock = Number(product.maxStock);

      const nextExpiryBatch = activeBatches.find((b) => b.expiryDate !== null);
      const nextUsableExpiryBatch = activeBatches.find(
        (b) => b.expiryDate !== null && !b.isExpired
      );

      const expiryStatus: ExpiryHealth = activeBatches.some((b) => b.isExpired)
        ? 'VENCIDO'
        : activeBatches.some((b) => b.isExpiringSoon)
          ? 'POR_VENCER'
          : nextExpiryBatch
            ? 'VIGENTE'
            : 'SIN_VENCIMIENTO';

      return {
        id: product.id,
        sku: product.sku,
        barcode: product.barcode,
        name: product.name,
        description: product.description,
        category: product.category,
        unit: product.unit,
        presentationUnit,
        presentationFactor: factor,
        unitPrice: canViewPricing ? roundMoney(productPrice) : null,
        totalValue: canViewPricing ? roundMoney(totalValueRaw) : null,
        minStock,
        maxStock,
        requiresLotExpiry: product.requiresLotExpiry,
        isActive: product.isActive,
        defaultLocationId: product.defaultLocationId,
        locationCode: defaultLoc?.code ?? '—',
        zoneId: zone?.id ?? '',
        zoneCode: zone?.code ?? '—',
        zoneName: zone?.name ?? '—',
        totalStock: roundQty(totalStock),
        usableStock: roundQty(usableStock),
        committedStock: roundQty(committedStock),
        freeStock: roundQty(freeStock),
        equivalentPresentations: roundMoney(totalStock / factor),
        stockStatus: classifyStockStatus(totalStock, minStock, maxStock),
        expiryStatus,
        nextExpiryDate: nextExpiryBatch?.expiryDate ?? null,
        nextExpiryDays: nextExpiryBatch?.daysRemaining ?? null,
        nextUsableExpiryDate: nextUsableExpiryBatch?.expiryDate ?? null,
        nextUsableExpiryDays: nextUsableExpiryBatch?.daysRemaining ?? null,
        batchCount: activeBatches.length,
        batches: activeBatches,
      };
    });

    const searchTerm = query.q?.trim().toLowerCase();
    const showInactive = query.includeInactive === 'true';

    const items = mappedCatalog.filter((item) => {
      if (!showInactive && !item.isActive) return false;
      if (query.category && query.category !== 'ALL' && item.category !== query.category) {
        return false;
      }
      if (query.zoneId && query.zoneId !== 'ALL' && item.zoneId !== query.zoneId) {
        return false;
      }
      if (query.stockStatus && query.stockStatus !== 'ALL' && item.stockStatus !== query.stockStatus) {
        return false;
      }
      if (query.expiryStatus && query.expiryStatus !== 'ALL' && item.expiryStatus !== query.expiryStatus) {
        return false;
      }
      if (searchTerm) {
        const searchable = [
          item.sku,
          item.barcode ?? '',
          item.name,
          item.locationCode,
          item.zoneCode,
          ...item.batches.map((b) => b.lotNumber),
        ]
          .join(' ')
          .toLowerCase();
        if (!searchable.includes(searchTerm)) return false;
      }
      return true;
    });

    return { items, total: items.length };
  });

  app.get('/api/inventory/products/:id/kardex', { preHandler: [requireAuth] }, async (req) => {
    const { id } = req.params as { id: string };
    const db = getDb();

    const [product] = await db.select().from(products).where(eq(products.id, id)).limit(1);
    if (!product) {
      throw DomainError.notFound('NOT_FOUND', 'Producto no encontrado.');
    }

    const [batches, ledger, locations] = await Promise.all([
      db
        .select()
        .from(productBatches)
        .where(eq(productBatches.productId, id))
        .orderBy(asc(productBatches.expiryDate)),
      db
        .select()
        .from(inventoryLedger)
        .where(eq(inventoryLedger.productId, id))
        .orderBy(desc(inventoryLedger.performedAt))
        .limit(100),
      db.select().from(warehouseLocations),
    ]);

    const locationCodeById = new Map(locations.map((l) => [l.id, l.code]));
    const lotNumberByBatchId = new Map(batches.map((b) => [b.id, b.lotNumber]));
    const canViewPricing = hasPermission(req.authUser!.role, PERMISSIONS.PRICING_VIEW);
    const productPrice = Number(product.unitPrice);
    const factor = normalizeFactor(product.presentationFactor);

    const totalValue = batches.reduce(
      (sum, b) =>
        sum +
        computeBatchUsdValue({
          qtyBase: b.currentQty,
          presentationFactor: factor,
          batchUnitCost: b.unitCost,
          productUnitPrice: productPrice,
        }),
      0
    );

    return {
      product: {
        ...product,
        presentationUnit: product.presentationUnit || product.unit,
        presentationFactor: factor,
        unitPrice: canViewPricing ? roundMoney(productPrice) : null,
        totalValue: canViewPricing ? roundMoney(totalValue) : null,
        minStock: Number(product.minStock),
        maxStock: Number(product.maxStock),
        locationCode: locationCodeById.get(product.defaultLocationId) ?? '—',
      },
      batches: batches.map((b) => {
        const daysRemaining = daysUntilExpiry(b.expiryDate);
        const effCost = resolvePresentationPrice(b.unitCost, productPrice);
        return {
          ...b,
          initialQty: Number(b.initialQty),
          currentQty: Number(b.currentQty),
          unitCost: canViewPricing ? roundMoney(effCost) : null,
          locationCode: locationCodeById.get(b.locationId) ?? '—',
          daysRemaining,
          isExpired: daysRemaining !== null && daysRemaining < 0,
          isExpiringSoon: daysRemaining !== null && daysRemaining >= 0 && daysRemaining <= 30,
        };
      }),
      ledger: ledger.map((entry) => ({
        ...entry,
        quantityDelta: Number(entry.quantityDelta),
        balanceBefore: Number(entry.balanceBefore),
        balanceAfter: Number(entry.balanceAfter),
        lotNumber: entry.batchId ? (lotNumberByBatchId.get(entry.batchId) ?? '—') : '—',
      })),
    };
  });

  app.post(
    '/api/inventory/products',
    { preHandler: [requirePermission(PERMISSIONS.INVENTORY_MANAGE)] },
    async (req, reply) => {
      const data = parsePayload(createProductSchema, req.body);
      const user = req.authUser!;
      const meta = extractRequestMeta(req);
      const db = getDb();

      try {
        const created = await db.transaction(async (tx) => {
          const factor = normalizeFactor(data.presentationFactor);
          const presentationUnit = data.presentationUnit ?? data.unit;

          const [product] = await tx
            .insert(products)
            .values({
              sku: data.sku,
              barcode: data.barcode ? data.barcode : null,
              name: data.name,
              description: data.description,
              category: data.category,
              unit: data.unit,
              presentationUnit,
              presentationFactor: String(factor),
              unitPrice: String(data.unitPrice ?? 0),
              minStock: String(data.minStock),
              maxStock: String(data.maxStock),
              defaultLocationId: data.defaultLocationId,
              requiresLotExpiry: data.requiresLotExpiry,
              createdBy: user.id,
            })
            .returning();

          let initialBatch = null;
          if (data.initialStock && data.initialStock > 0) {
            const lotNumber =
              data.initialLotNumber?.trim() ||
              `ING-${todayIsoDate().replace(/-/g, '')}`;

            const [batch] = await tx
              .insert(productBatches)
              .values({
                productId: product.id,
                locationId: data.defaultLocationId,
                lotNumber,
                expiryDate: data.initialExpiryDate ? data.initialExpiryDate : null,
                initialQty: String(data.initialStock),
                currentQty: String(data.initialStock),
                unitCost: data.unitPrice && data.unitPrice > 0 ? String(data.unitPrice) : null,
                supplier: data.initialSupplier ?? '',
                documentRef: data.initialDocumentRef || 'INV-INICIAL',
                receivedBy: user.id,
              })
              .returning();

            initialBatch = batch;

            await tx.insert(inventoryLedger).values({
              productId: product.id,
              batchId: batch.id,
              movementType: 'ENTRADA',
              quantityDelta: String(data.initialStock),
              balanceBefore: '0',
              balanceAfter: String(data.initialStock),
              referenceType: 'ENTRADA',
              referenceId: batch.id,
              referenceFolio: data.initialDocumentRef || 'INV-INICIAL',
              reason: 'Alta de producto con existencia inicial',
              performedBy: user.id,
              performedByName: user.fullName,
            });
          }

          await recordAudit(
            {
              action: 'PRODUCT_CREATED',
              entityType: 'PRODUCT',
              entityId: product.id,
              entityLabel: `${product.sku} · ${product.name}`,
              actor: {
                userId: user.id,
                username: user.username,
                fullName: user.fullName,
                role: user.role,
              },
              ...meta,
              afterData: { product, initialBatch },
            },
            tx
          );

          return product;
        });

        return reply.status(201).send(created);
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        if (msg.includes('unique') || msg.includes('duplicate')) {
          throw DomainError.conflict(
            'DUPLICATE_SKU',
            'El SKU o código de barras ya existe en el catálogo.'
          );
        }
        throw err;
      }
    }
  );

  app.patch(
    '/api/inventory/products/:id',
    { preHandler: [requirePermission(PERMISSIONS.INVENTORY_MANAGE)] },
    async (req) => {
      const { id } = req.params as { id: string };
      const d = parsePayload(updateProductSchema, req.body);
      const db = getDb();
      const user = req.authUser!;
      const meta = extractRequestMeta(req);

      const [existing] = await db.select().from(products).where(eq(products.id, id)).limit(1);
      if (!existing) {
        throw DomainError.notFound('NOT_FOUND', 'Producto no encontrado.');
      }

      const [updated] = await db
        .update(products)
        .set({
          ...(d.sku !== undefined ? { sku: d.sku } : {}),
          ...(d.barcode !== undefined ? { barcode: d.barcode ? d.barcode : null } : {}),
          ...(d.name !== undefined ? { name: d.name } : {}),
          ...(d.description !== undefined ? { description: d.description } : {}),
          ...(d.category !== undefined ? { category: d.category } : {}),
          ...(d.unit !== undefined ? { unit: d.unit } : {}),
          ...(d.presentationUnit !== undefined ? { presentationUnit: d.presentationUnit } : {}),
          ...(d.presentationFactor !== undefined
            ? { presentationFactor: String(d.presentationFactor) }
            : {}),
          ...(d.unitPrice !== undefined ? { unitPrice: String(d.unitPrice) } : {}),
          ...(d.minStock !== undefined ? { minStock: String(d.minStock) } : {}),
          ...(d.maxStock !== undefined ? { maxStock: String(d.maxStock) } : {}),
          ...(d.defaultLocationId !== undefined
            ? { defaultLocationId: d.defaultLocationId }
            : {}),
          ...(d.requiresLotExpiry !== undefined
            ? { requiresLotExpiry: d.requiresLotExpiry }
            : {}),
          ...(d.isActive !== undefined ? { isActive: d.isActive } : {}),
          updatedAt: new Date(),
        })
        .where(eq(products.id, id))
        .returning();

      if (d.unitPrice !== undefined) {
        await db
          .update(productBatches)
          .set({ unitCost: String(d.unitPrice) })
          .where(and(eq(productBatches.productId, id), gt(productBatches.currentQty, '0')));
      }

      await recordAudit({
        action: 'PRODUCT_UPDATED',
        entityType: 'PRODUCT',
        entityId: updated.id,
        entityLabel: `${updated.sku} · ${updated.name}`,
        actor: {
          userId: user.id,
          username: user.username,
          fullName: user.fullName,
          role: user.role,
        },
        ...meta,
        beforeData: existing,
        afterData: updated,
      });

      return updated;
    }
  );

  app.patch(
    '/api/inventory/products/:id/price',
    { preHandler: [requirePermission(PERMISSIONS.PRICING_MANAGE)] },
    async (req) => {
      const { id } = req.params as { id: string };
      const { unitPrice, syncActiveBatches } = parsePayload(updateProductPriceSchema, req.body);
      const roundedPrice = roundMoney(unitPrice);
      const db = getDb();
      const user = req.authUser!;
      const meta = extractRequestMeta(req);

      const [existing] = await db.select().from(products).where(eq(products.id, id)).limit(1);
      if (!existing) {
        throw DomainError.notFound('NOT_FOUND', 'Producto no encontrado.');
      }

      const prevPrice = Number(existing.unitPrice);

      return db.transaction(async (tx) => {
        const [updated] = await tx
          .update(products)
          .set({
            unitPrice: String(roundedPrice),
            updatedAt: new Date(),
          })
          .where(eq(products.id, id))
          .returning();

        if (syncActiveBatches) {
          await tx
            .update(productBatches)
            .set({ unitCost: String(roundedPrice) })
            .where(and(eq(productBatches.productId, id), gt(productBatches.currentQty, '0')));
        }

        const activeBatches = await tx
          .select()
          .from(productBatches)
          .where(and(eq(productBatches.productId, id), gt(productBatches.currentQty, '0')));

        const factor = normalizeFactor(updated.presentationFactor);
        const totalStock = roundQty(
          activeBatches.reduce((sum, b) => sum + Number(b.currentQty), 0)
        );
        const totalValue = roundMoney(
          activeBatches.reduce(
            (sum, b) =>
              sum +
              computeBatchUsdValue({
                qtyBase: b.currentQty,
                presentationFactor: factor,
                batchUnitCost: b.unitCost,
                productUnitPrice: roundedPrice,
              }),
            0
          )
        );

        await recordAudit(
          {
            action: 'PRODUCT_PRICE_UPDATED',
            entityType: 'PRODUCT',
            entityId: updated.id,
            entityLabel: `${updated.sku} · ${updated.name}`,
            actor: {
              userId: user.id,
              username: user.username,
              fullName: user.fullName,
              role: user.role,
            },
            ...meta,
            beforeData: { unitPrice: prevPrice },
            afterData: {
              unitPrice: roundedPrice,
              totalStock,
              totalValue,
              productName: updated.name,
              sku: updated.sku,
              syncActiveBatches,
            },
          },
          tx
        );

        return {
          id: updated.id,
          sku: updated.sku,
          name: updated.name,
          unitPrice: roundedPrice,
          totalStock,
          totalValue,
        };
      });
    }
  );

  app.post(
    '/api/inventory/entries',
    { preHandler: [requirePermission(PERMISSIONS.INVENTORY_MANAGE)] },
    async (req, reply) => {
      const data = parsePayload(stockEntrySchema, req.body);
      const db = getDb();
      const user = req.authUser!;
      const meta = extractRequestMeta(req);

      const [product] = await db
        .select()
        .from(products)
        .where(eq(products.id, data.productId))
        .limit(1);

      if (!product) {
        throw DomainError.notFound('NOT_FOUND', 'Producto no encontrado.');
      }
      if (product.requiresLotExpiry && !data.expiryDate) {
        throw DomainError.badRequest(
          'EXPIRY_REQUIRED',
          'Este insumo exige fecha de vencimiento obligatoria para control FEFO.'
        );
      }

      const factor = normalizeFactor(product.presentationFactor);
      const presUnit = product.presentationUnit || product.unit;
      const effectiveQtyBase =
        data.entryMode === 'PRESENTATION' && factor > 1
          ? roundQty(data.quantity * factor)
          : roundQty(data.quantity);

      const docRefFinal = data.documentRef || `ENT-${Date.now().toString().slice(-6)}`;

      if (isSiceSqlServerConfigured()) {
        try {
          await executeSiceSql({
            commandText: 'dbo.usp_inv_RegistrarEntradaCompra',
            isStoredProcedure: true,
            params: [
              { name: 'cod_producto', value: product.sku },
              { name: 'numero_lote', value: data.lotNumber },
              { name: 'fecha_vencimiento', value: data.expiryDate || null },
              {
                name: 'cantidad_presentaciones',
                value: data.entryMode === 'PRESENTATION' ? data.quantity : null,
              },
              {
                name: 'cantidad_directa_ml',
                value: data.entryMode === 'PRESENTATION' ? null : effectiveQtyBase,
              },
              { name: 'id_referencia', value: docRefFinal },
              { name: 'proveedor', value: data.supplier },
              { name: 'costo_presentacion_usd', value: data.unitCost ?? null },
              { name: 'observaciones', value: data.notes || 'Ingreso compra almacén' },
              { name: 'cod_usuario', value: user.username },
            ],
          });
        } catch {
          // Modo híbrido: si el SKU no está en DBSICEV2 aún, continúa registrando en almacén local
        }
      }

      const result = await db.transaction(async (tx) => {
        await lockProductStockRows(tx, product.id);

        const existingBatches = await tx
          .select()
          .from(productBatches)
          .where(eq(productBatches.productId, product.id));

        const balanceBefore = roundQty(
          existingBatches.reduce((sum, b) => sum + Number(b.currentQty), 0)
        );
        const balanceAfter = roundQty(balanceBefore + effectiveQtyBase);

        const effectiveCost =
          data.unitCost !== undefined && data.unitCost > 0
            ? roundMoney(data.unitCost)
            : Number(product.unitPrice);

        const [batch] = await tx
          .insert(productBatches)
          .values({
            productId: product.id,
            locationId: data.locationId ?? product.defaultLocationId,
            lotNumber: data.lotNumber,
            expiryDate: data.expiryDate ? data.expiryDate : null,
            initialQty: String(effectiveQtyBase),
            currentQty: String(effectiveQtyBase),
            unitCost: effectiveCost > 0 ? String(effectiveCost) : null,
            supplier: data.supplier,
            documentRef: docRefFinal,
            receivedBy: user.id,
          })
          .returning();

        if (data.unitCost !== undefined && data.unitCost > 0) {
          await tx
            .update(products)
            .set({ unitPrice: String(roundMoney(data.unitCost)), updatedAt: new Date() })
            .where(eq(products.id, product.id));
        }

        const conversionNote =
          data.entryMode === 'PRESENTATION' && factor > 1
            ? ` (${data.quantity} ${presUnit} × ${factor} ${product.unit} = +${effectiveQtyBase} ${product.unit})`
            : '';

        await tx.insert(inventoryLedger).values({
          productId: product.id,
          batchId: batch.id,
          movementType: 'ENTRADA_COMPRA',
          quantityDelta: String(effectiveQtyBase),
          balanceBefore: String(balanceBefore),
          balanceAfter: String(balanceAfter),
          referenceType: 'ENTRADA',
          referenceId: batch.id,
          referenceFolio: batch.documentRef,
          reason:
            data.notes ||
            `Entrada compra lote ${batch.lotNumber}${conversionNote}${data.supplier ? ` · Prov: ${data.supplier}` : ''}`,
          performedBy: user.id,
          performedByName: user.fullName,
        });

        await recordAudit(
          {
            action: 'STOCK_ENTRY',
            entityType: 'PRODUCT_BATCH',
            entityId: batch.id,
            entityLabel: `${product.sku} · Lote ${batch.lotNumber}`,
            actor: {
              userId: user.id,
              username: user.username,
              fullName: user.fullName,
              role: user.role,
            },
            ...meta,
            beforeData: { totalStock: balanceBefore },
            afterData: {
              totalStock: balanceAfter,
              quantityAdded: effectiveQtyBase,
              entryMode: data.entryMode,
              inputQuantity: data.quantity,
              lotNumber: batch.lotNumber,
              expiryDate: batch.expiryDate,
              supplier: batch.supplier,
              documentRef: batch.documentRef,
            },
          },
          tx
        );

        return { batch, balanceBefore, balanceAfter, effectiveQtyBase };
      });

      return reply.status(201).send(result);
    }
  );

  app.post(
    '/api/inventory/adjustments',
    { preHandler: [requirePermission(PERMISSIONS.INVENTORY_MANAGE)] },
    async (req) => {
      const data = parsePayload(stockAdjustmentSchema, req.body);
      const db = getDb();
      const user = req.authUser!;
      const meta = extractRequestMeta(req);

      const [product] = await db
        .select()
        .from(products)
        .where(eq(products.id, data.productId))
        .limit(1);

      if (!product) {
        throw DomainError.notFound('NOT_FOUND', 'Producto no encontrado.');
      }

      const res = await db.transaction(async (tx) => {
        await lockProductStockRows(tx, product.id);

        const allProductBatches = await tx
          .select()
          .from(productBatches)
          .where(eq(productBatches.productId, product.id));

        const batch = allProductBatches.find((b) => b.id === data.batchId);
        if (!batch) {
          throw DomainError.notFound('NOT_FOUND', 'Lote no encontrado para este producto.');
        }

        const prevBatchQty = Number(batch.currentQty);
        const delta = roundQty(data.newQuantity - prevBatchQty);
        if (delta === 0) {
          throw DomainError.badRequest(
            'NO_CHANGE',
            'La nueva cantidad coincide con la existencia actual del lote.'
          );
        }

        const totalBefore = roundQty(
          allProductBatches.reduce((sum, b) => sum + Number(b.currentQty), 0)
        );
        const totalAfter = roundQty(totalBefore + delta);

        const [updatedBatch] = await tx
          .update(productBatches)
          .set({ currentQty: String(data.newQuantity) })
          .where(eq(productBatches.id, batch.id))
          .returning();

        await tx.insert(inventoryLedger).values({
          productId: product.id,
          batchId: batch.id,
          movementType: delta > 0 ? 'AJUSTE_POSITIVO' : 'AJUSTE_NEGATIVO',
          quantityDelta: String(delta),
          balanceBefore: String(totalBefore),
          balanceAfter: String(totalAfter),
          referenceType: 'AJUSTE',
          referenceId: batch.id,
          referenceFolio: `AJ-${batch.lotNumber}`,
          reason: data.reason,
          performedBy: user.id,
          performedByName: user.fullName,
        });

        await recordAudit(
          {
            action: 'STOCK_ADJUSTED',
            entityType: 'PRODUCT_BATCH',
            entityId: batch.id,
            entityLabel: `${product.sku} · Lote ${batch.lotNumber}`,
            actor: {
              userId: user.id,
              username: user.username,
              fullName: user.fullName,
              role: user.role,
            },
            ...meta,
            beforeData: { batchQty: prevBatchQty, productTotalStock: totalBefore },
            afterData: {
              batchQty: data.newQuantity,
              productTotalStock: totalAfter,
              delta,
              reason: data.reason,
            },
          },
          tx
        );

        return { updatedBatch, delta, totalBefore, totalAfter };
      });

      if (res.delta < 0) {
        void checkAndSendLowStockAlerts(
          [product.id],
          `Ajuste negativo ${product.sku} (${data.reason})`
        );
      }
      return res;
    }
  );

  app.post(
    '/api/inventory/write-offs',
    { preHandler: [requirePermission(PERMISSIONS.INVENTORY_MANAGE)] },
    async (req) => {
      const data = parsePayload(batchWriteoffSchema, req.body);
      const db = getDb();
      const user = req.authUser!;
      const meta = extractRequestMeta(req);

      const [initialBatch] = await db
        .select()
        .from(productBatches)
        .where(eq(productBatches.id, data.batchId))
        .limit(1);

      if (!initialBatch) {
        throw DomainError.notFound('NOT_FOUND', 'Lote no encontrado.');
      }

      const [product] = await db
        .select()
        .from(products)
        .where(eq(products.id, initialBatch.productId))
        .limit(1);

      if (!product) {
        throw DomainError.notFound('NOT_FOUND', 'Producto no encontrado.');
      }

      const res = await db.transaction(async (tx) => {
        await lockProductStockRows(tx, product.id);

        const allBatches = await tx
          .select()
          .from(productBatches)
          .where(eq(productBatches.productId, product.id));

        const batch = allBatches.find((b) => b.id === data.batchId)!;
        const currentBatchQty = Number(batch.currentQty);
        if (data.quantity > currentBatchQty) {
          throw DomainError.conflict(
            'EXCEEDS_BATCH_QTY',
            `La baja (${data.quantity}) supera la existencia actual del lote (${currentBatchQty}).`
          );
        }

        const totalBefore = roundQty(
          allBatches.reduce((sum, b) => sum + Number(b.currentQty), 0)
        );
        const newBatchQty = roundQty(currentBatchQty - data.quantity);
        const totalAfter = roundQty(totalBefore - data.quantity);

        const [updatedBatch] = await tx
          .update(productBatches)
          .set({ currentQty: String(newBatchQty) })
          .where(eq(productBatches.id, batch.id))
          .returning();

        const catLabel = WRITEOFF_REASON_LABELS[data.category] ?? data.category;

        await tx.insert(inventoryLedger).values({
          productId: product.id,
          batchId: batch.id,
          movementType: 'BAJA_MERMA',
          quantityDelta: String(-data.quantity),
          balanceBefore: String(totalBefore),
          balanceAfter: String(totalAfter),
          referenceType: 'BAJA',
          referenceId: batch.id,
          referenceFolio: `BAJA-${batch.lotNumber}`,
          reason: `${catLabel}: ${data.reason}`,
          performedBy: user.id,
          performedByName: user.fullName,
        });

        await recordAudit(
          {
            action: 'BATCH_WRITEOFF',
            entityType: 'PRODUCT_BATCH',
            entityId: batch.id,
            entityLabel: `${product.sku} · Lote ${batch.lotNumber}`,
            actor: {
              userId: user.id,
              username: user.username,
              fullName: user.fullName,
              role: user.role,
            },
            ...meta,
            beforeData: {
              batchQty: currentBatchQty,
              totalStock: totalBefore,
              expiryDate: batch.expiryDate,
            },
            afterData: {
              batchQty: newBatchQty,
              totalStock: totalAfter,
              writtenOffQty: data.quantity,
              category: data.category,
              reason: data.reason,
              productName: product.name,
              unit: product.unit,
            },
          },
          tx
        );

        return { updatedBatch, totalBefore, totalAfter };
      });

      void checkAndSendLowStockAlerts(
        [product.id],
        `Baja / Merma ${product.sku} · Lote ${initialBatch.lotNumber}`
      );
      return res;
    }
  );

  async function ensureDefaultWarehouseLocation() {
    const db = getDb();
    let locs = await db.select().from(warehouseLocations).orderBy(asc(warehouseLocations.code));
    if (locs.length > 0) return locs;

    let zones = await db.select().from(warehouseZones).orderBy(asc(warehouseZones.code));
    let zone = zones[0];
    if (!zone) {
      const [createdZone] = await db
        .insert(warehouseZones)
        .values({
          code: 'Z-GEN',
          name: 'Bodega General',
          description: 'Zona general predeterminada',
          temperatureControl: 'Ambiente',
        })
        .returning();
      zone = createdZone!;
    }
    const [createdLoc] = await db
      .insert(warehouseLocations)
      .values({
        zoneId: zone.id,
        code: `${zone.code}-P01-E01-N1`,
        aisle: 'P01',
        rack: 'E01',
        level: 'N1',
        bin: 'A',
        capacityNote: 'Ubicación predeterminada',
      })
      .returning();
    return [createdLoc!];
  }

  app.get(
    '/api/inventory/import-template.xlsx',
    { preHandler: [requirePermission(PERMISSIONS.INVENTORY_MANAGE)] },
    async (_req, reply) => {
      const locs = await ensureDefaultWarehouseLocation();
      const codes = locs.map((l) => l.code);
      const buf = generateInventoryTemplateXlsx(codes);

      reply.header(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      reply.header(
        'Content-Disposition',
        'attachment; filename="Plantilla-Inventario-Finca-El-Paraiso.xlsx"'
      );
      return reply.send(buf);
    }
  );

  app.post(
    '/api/inventory/parse-file',
    {
      bodyLimit: 15 * 1024 * 1024,
      preHandler: [requirePermission(PERMISSIONS.INVENTORY_MANAGE)],
    },
    async (req, reply) => {
      const body = (req.body ?? {}) as { fileName?: string; base64?: string };
      if (!body.base64) {
        throw DomainError.badRequest('EMPTY_FILE', 'Seleccione un archivo Excel (.xlsx) o CSV.');
      }

      const locs = await ensureDefaultWarehouseLocation();
      const validLocationCodes = new Set(locs.map((l) => l.code.toUpperCase()));
      const fallbackLocationCode = locs[0]!.code.toUpperCase();

      const rawBase64 = body.base64.includes(',') ? body.base64.split(',')[1]! : body.base64;
      const buffer = Buffer.from(rawBase64, 'base64');

      try {
        const result = parseInventoryFileBuffer({
          buffer,
          fileName: body.fileName ?? 'inventario.xlsx',
          validLocationCodes,
          fallbackLocationCode,
        });
        return reply.send(result);
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'No se pudo leer el archivo Excel seleccionado.';
        throw DomainError.badRequest('EXCEL_PARSE_ERROR', msg);
      }
    }
  );

  app.get(
    '/api/inventory/import-template.csv',
    { preHandler: [requirePermission(PERMISSIONS.INVENTORY_MANAGE)] },
    async (_req, reply) => {
      return sendCsvDownload(
        reply,
        'plantilla-inventario-finca-el-paraiso.csv',
        [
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
        ],
        [
          [
            'VET-PEN-100',
            '744100999001',
            'Penicilina Benzatinica 100 ml',
            'FARMACIA_VETERINARIA',
            'ML',
            '18.50',
            '1000',
            '4000',
            'Z-VET-P01-E02-N2',
            'SI',
            '1500',
            'PEN-2026-01',
            '2026-12-28',
            'Laboratorios Biovet',
            'FAC-1001',
          ],
          [
            'FER-CLV-4P',
            '',
            'Clavo de Acero 4 Pulgadas (Caja 25 kg)',
            'FERRETERIA_Y_CERCAS',
            'CAJA',
            '42.00',
            '5',
            '25',
            'Z-FER-P05-E02-N2',
            'NO',
            '12',
            'ING-2026-CLV',
            '',
            'Ferreteria Industrial',
            'FAC-1002',
          ],
        ]
      );
    }
  );

  app.post(
    '/api/inventory/import',
    { preHandler: [requirePermission(PERMISSIONS.INVENTORY_MANAGE)] },
    async (req, reply) => {
      const data = parsePayload(bulkImportSchema, req.body);
      const db = getDb();
      const user = req.authUser!;
      const meta = extractRequestMeta(req);

      const [existingProducts, locations] = await Promise.all([
        db.select({ sku: products.sku, barcode: products.barcode }).from(products),
        ensureDefaultWarehouseLocation(),
      ]);

      const existingSkus = new Set(existingProducts.map((p) => p.sku.toUpperCase()));
      const existingBarcodes = new Set(
        existingProducts.filter((p) => p.barcode).map((p) => p.barcode!)
      );
      const locationByCode = new Map(locations.map((l) => [l.code.toUpperCase(), l]));
      const defaultLoc = locations[0]!;

      // Separar filas: las que se pueden importar vs las que se saltan (SKU/barcode ya existe)
      const validationErrors: Array<{ row: number; sku: string; message: string }> = [];
      const seenSkus = new Set<string>();
      const skippedSkus: string[] = [];

      data.rows.forEach((row, index) => {
        const lineNum = index + 2;
        const skuUp = row.sku.toUpperCase();

        // SKU duplicado dentro del mismo archivo
        if (seenSkus.has(skuUp)) {
          validationErrors.push({ row: lineNum, sku: row.sku, message: 'SKU duplicado en el archivo' });
          return;
        }
        seenSkus.add(skuUp);

        // SKU ya existe en la DB → saltar silenciosamente (no es error)
        if (existingSkus.has(skuUp)) {
          skippedSkus.push(row.sku);
          return;
        }

        // Código de barras ya registrado en otro producto
        if (row.barcode && existingBarcodes.has(row.barcode)) {
          validationErrors.push({ row: lineNum, sku: row.sku, message: 'Código de barras ya existe en otro producto' });
          return;
        }
      });

      if (validationErrors.length > 0) {
        return reply.status(400).send({
          error: 'IMPORT_VALIDATION_FAILED',
          message: `Se encontraron ${validationErrors.length} error(es) en el archivo. Corríjalos antes de importar.`,
          errors: validationErrors.slice(0, 25),
        });
      }

      // Solo importar las filas que son SKUs nuevos y no tienen errores de barcode/ubicación
      const rowsToImport = data.rows.filter(
        (r) => !skippedSkus.includes(r.sku) && !existingSkus.has(r.sku.toUpperCase())
      );

      const summary = await db.transaction(async (tx) => {
        let createdProductsCount = 0;
        let createdBatchesCount = 0;

        for (const row of rowsToImport) {
          const loc = locationByCode.get(row.locationCode.toUpperCase()) ?? defaultLoc;
          const [prod] = await tx
            .insert(products)
            .values({
              sku: row.sku,
              barcode: row.barcode ? row.barcode : null,
              name: row.name,
              description: '',
              category: row.category,
              unit: row.unit,
              presentationUnit: row.unit,
              presentationFactor: '1',
              unitPrice: String(row.unitPrice ?? 0),
              minStock: String(row.minStock),
              maxStock: String(row.maxStock),
              defaultLocationId: loc.id,
              requiresLotExpiry: row.requiresLotExpiry,
              createdBy: user.id,
            })
            .returning();

          createdProductsCount++;

          if (row.initialStock > 0) {
            const lotNumber =
              row.lotNumber?.trim() || `IMP-${todayIsoDate().replace(/-/g, '')}`;

            const [batch] = await tx
              .insert(productBatches)
              .values({
                productId: prod.id,
                locationId: loc.id,
                lotNumber,
                expiryDate: row.expiryDate ? row.expiryDate : null,
                initialQty: String(row.initialStock),
                currentQty: String(row.initialStock),
                unitCost: row.unitPrice && row.unitPrice > 0 ? String(row.unitPrice) : null,
                supplier: row.supplier ?? '',
                documentRef: row.documentRef || 'IMPORT-CSV',
                receivedBy: user.id,
              })
              .returning();

            createdBatchesCount++;

            await tx.insert(inventoryLedger).values({
              productId: prod.id,
              batchId: batch.id,
              movementType: 'ENTRADA',
              quantityDelta: String(row.initialStock),
              balanceBefore: '0',
              balanceAfter: String(row.initialStock),
              referenceType: 'ENTRADA',
              referenceId: batch.id,
              referenceFolio: batch.documentRef,
              reason: `Carga masiva Excel/CSV${row.supplier ? ` · ${row.supplier}` : ''}`,
              performedBy: user.id,
              performedByName: user.fullName,
            });
          }
        }

        await recordAudit(
          {
            action: 'PRODUCT_IMPORTED',
            entityType: 'PRODUCT',
            entityId: `import-${Date.now()}`,
            entityLabel: `${createdProductsCount} productos importados`,
            actor: {
              userId: user.id,
              username: user.username,
              fullName: user.fullName,
              role: user.role,
            },
            ...meta,
            afterData: {
              createdProductsCount,
              createdBatchesCount,
              skippedCount: skippedSkus.length,
              skus: rowsToImport.slice(0, 20).map((r) => r.sku),
            },
          },
          tx
        );

        return { createdProductsCount, createdBatchesCount, skippedCount: skippedSkus.length };
      });

      return reply.status(201).send(summary);
    }
  );

  // Eliminación individual de un producto (Exclusivo SUPER_ADMIN)
  app.delete(
    '/api/inventory/products/:id',
    { preHandler: [requirePermission(PERMISSIONS.INVENTORY_MANAGE)] },
    async (req) => {
      const user = req.authUser!;
      if (user.role !== 'SUPER_ADMIN') {
        throw DomainError.forbidden(
          'FORBIDDEN',
          'Solo el Super Administrador puede eliminar productos de forma permanente.'
        );
      }

      const { id } = req.params as { id: string };
      const db = getDb();
      const meta = extractRequestMeta(req);

      const [prod] = await db.select().from(products).where(eq(products.id, id)).limit(1);
      if (!prod) {
        throw DomainError.notFound('NOT_FOUND', 'El producto ya no existe.');
      }

      const isPg = getActiveDriver() !== 'mysql';

      await db.transaction(async (tx) => {
        if (isPg) {
          await tx.execute(
            sql`DROP TRIGGER IF EXISTS trg_inventory_ledger_immutable ON inventory_ledger`
          );
        }

        const batches = await tx
          .select({ id: productBatches.id })
          .from(productBatches)
          .where(eq(productBatches.productId, id));

        // Limpiar renglones dependientes si los hubiera
        await tx.delete(siceRequisitionItems).where(eq(siceRequisitionItems.productId, id));
        const linkedRemItems = await tx
          .select({ remissionId: remissionItems.remissionId })
          .from(remissionItems)
          .where(eq(remissionItems.productId, id));
        await tx.delete(remissionItems).where(eq(remissionItems.productId, id));

        // Si alguna remisión quedó sin ítems, limpiar sus devoluciones y cabecera
        const affectedRemIds = Array.from(new Set(linkedRemItems.map((r) => r.remissionId)));
        for (const remId of affectedRemIds) {
          const remaining = await tx
            .select({ id: remissionItems.id })
            .from(remissionItems)
            .where(eq(remissionItems.remissionId, remId))
            .limit(1);
          if (remaining.length === 0) {
            await tx.delete(remissionReturns).where(eq(remissionReturns.remissionId, remId));
            await tx
              .update(siceRequisitions)
              .set({ remissionId: null, remissionFolio: null })
              .where(eq(siceRequisitions.remissionId, remId));
            await tx.delete(remissions).where(eq(remissions.id, remId));
          }
        }

        await tx.delete(inventoryLedger).where(eq(inventoryLedger.productId, id));
        await tx.delete(productBatches).where(eq(productBatches.productId, id));
        await tx.delete(products).where(eq(products.id, id));

        if (isPg) {
          await tx.execute(sql`
            CREATE TRIGGER trg_inventory_ledger_immutable
              BEFORE UPDATE OR DELETE ON inventory_ledger
              FOR EACH ROW EXECUTE FUNCTION sm_prevent_append_only_mutation()
          `);
        }

        await recordAudit(
          {
            action: 'PRODUCT_DELETED',
            entityType: 'PRODUCT',
            entityId: prod.id,
            entityLabel: `${prod.sku} · ${prod.name}`,
            actor: {
              userId: user.id,
              username: user.username,
              fullName: user.fullName,
              role: user.role,
            },
            ...meta,
            beforeData: {
              sku: prod.sku,
              name: prod.name,
              deletedBatchesCount: batches.length,
            },
          },
          tx
        );
      });

      return { ok: true, deletedSku: prod.sku };
    }
  );

  // Vaciado total de inventario (Exclusivo SUPER_ADMIN)
  app.delete(
    '/api/inventory/purge',
    { preHandler: [requirePermission(PERMISSIONS.INVENTORY_MANAGE)] },
    async (req) => {
      const user = req.authUser!;
      if (user.role !== 'SUPER_ADMIN') {
        throw DomainError.forbidden(
          'FORBIDDEN',
          'Solo el Super Administrador puede vaciar el inventario completo.'
        );
      }

      const db = getDb();
      const meta = extractRequestMeta(req);
      const isPg = getActiveDriver() !== 'mysql';

      const result = await db.transaction(async (tx) => {
        const [allProds, allBatches] = await Promise.all([
          tx.select({ id: products.id }).from(products),
          tx.select({ id: productBatches.id }).from(productBatches),
        ]);

        if (isPg) {
          await tx.execute(
            sql`DROP TRIGGER IF EXISTS trg_inventory_ledger_immutable ON inventory_ledger`
          );
        }

        await tx.delete(siceRequisitionItems);
        await tx.delete(siceRequisitions);
        await tx.delete(remissionReturns);
        await tx.delete(remissionItems);
        await tx.delete(remissions);
        await tx.delete(inventoryLedger);
        await tx.delete(productBatches);
        await tx.delete(products);

        if (isPg) {
          await tx.execute(sql`
            CREATE TRIGGER trg_inventory_ledger_immutable
              BEFORE UPDATE OR DELETE ON inventory_ledger
              FOR EACH ROW EXECUTE FUNCTION sm_prevent_append_only_mutation()
          `);
        }

        await recordAudit(
          {
            action: 'INVENTORY_PURGED',
            entityType: 'INVENTORY',
            entityId: `purge-${Date.now()}`,
            entityLabel: `Vaciado total (${allProds.length} productos)`,
            actor: {
              userId: user.id,
              username: user.username,
              fullName: user.fullName,
              role: user.role,
            },
            ...meta,
            beforeData: {
              deletedProductsCount: allProds.length,
              deletedBatchesCount: allBatches.length,
            },
          },
          tx
        );

        return {
          deletedProductsCount: allProds.length,
          deletedBatchesCount: allBatches.length,
        };
      });

      return result;
    }
  );
}
