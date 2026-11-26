import type { FastifyInstance } from 'fastify';
import { asc, desc, eq, gt, inArray } from 'drizzle-orm';
import { PERMISSIONS } from '@sanmartin/shared';
import { sendCsvDownload } from '../nucleo/http.js';
import { getDb } from '../base-datos/cliente.js';
import {
  auditLogs,
  farmDestinations,
  inventoryLedger,
  productBatches,
  products,
  remissionItems,
  remissionReturns,
  remissions,
  siceRequisitionItems,
  siceRequisitions,
  toolLoans,
  users,
  warehouseLocations,
  warehouseZones,
} from '../base-datos/esquema.js';
import {
  computeBatchUsdValue,
  normalizeFactor,
  resolvePresentationPrice,
  roundMoney,
  roundQty,
  todayIsoDate,
} from '../dominio/reglas-inventario.js';
import { extractRequestMeta, recordAudit } from '../servicios/auditoria.js';
import {
  isSmtpConfigured,
  resolveAlertRecipients,
  sendDailyLowStockDigest,
  sendTestAlertEmail,
} from '../servicios/alertas.js';
import { generateCountSheetPdf } from '../servicios/documentos-pdf.js';
import { requirePermission } from '../intermediarios/autenticacion.js';

export async function reportRoutes(app: FastifyInstance): Promise<void> {
  app.get(
    '/api/reports/overview',
    { preHandler: [requirePermission(PERMISSIONS.REPORTS_VIEW)] },
    async (req) => {
      const query = req.query as { from?: string; to?: string };
      const fromDate = query.from ? new Date(`${query.from}T00:00:00`) : null;
      const toDate = query.to ? new Date(`${query.to}T23:59:59.999`) : null;

      const db = getDb();
      const [
        allRemissions,
        writeoffLedger,
        allProducts,
        allBatches,
        allLocations,
        allZones,
      ] = await Promise.all([
        db.select().from(remissions).orderBy(desc(remissions.issuedAt)),
        db
          .select()
          .from(inventoryLedger)
          .where(eq(inventoryLedger.movementType, 'BAJA_MERMA'))
          .orderBy(desc(inventoryLedger.performedAt)),
        db.select().from(products),
        db.select().from(productBatches),
        db.select().from(warehouseLocations),
        db.select().from(warehouseZones).orderBy(asc(warehouseZones.code)),
      ]);

      const activeRemissions = allRemissions.filter((r) => {
        if (r.status !== 'ACTIVA') return false;
        const issuedAt = new Date(r.issuedAt);
        if (fromDate && issuedAt < fromDate) return false;
        if (toDate && issuedAt > toDate) return false;
        return true;
      });

      const activeIds = activeRemissions.map((r) => r.id);
      const scopedItems =
        activeIds.length > 0
          ? await db
              .select()
              .from(remissionItems)
              .where(inArray(remissionItems.remissionId, activeIds))
          : [];

      const productById = new Map(allProducts.map((p) => [p.id, p]));
      const batchById = new Map(allBatches.map((b) => [b.id, b]));
      const locationById = new Map(allLocations.map((l) => [l.id, l]));

      const unitPricePerBaseUnit = (batchId: string | null, productId: string): number => {
        const product = productById.get(productId);
        const batch = batchId ? batchById.get(batchId) : undefined;
        const factor = normalizeFactor(product?.presentationFactor);
        const presPrice = resolvePresentationPrice(batch?.unitCost, product?.unitPrice);
        return presPrice / factor;
      };

      const zoneValMap = new Map(
        allZones.map((z) => [
          z.id,
          {
            zoneId: z.id,
            zoneCode: z.code,
            zoneName: z.name,
            skuSet: new Set<string>(),
            totalUnits: 0,
            totalValue: 0,
          },
        ])
      );

      const currentStockByProduct = new Map<string, number>();
      let totalWarehouseValue = 0;
      for (const batch of allBatches) {
        const qty = Number(batch.currentQty);
        if (qty <= 0) continue;
        const product = productById.get(batch.productId);
        if (!product || !product.isActive) continue;

        currentStockByProduct.set(
          product.id,
          roundQty((currentStockByProduct.get(product.id) ?? 0) + qty)
        );

        const val = computeBatchUsdValue({
          qtyBase: qty,
          presentationFactor: product.presentationFactor,
          batchUnitCost: batch.unitCost,
          productUnitPrice: product.unitPrice,
        });
        totalWarehouseValue += val;

        const loc = locationById.get(batch.locationId);
        if (loc && zoneValMap.has(loc.zoneId)) {
          const z = zoneValMap.get(loc.zoneId)!;
          z.skuSet.add(product.id);
          z.totalUnits += qty;
          z.totalValue += val;
        }
      }

      const itemsByRemission = new Map<string, typeof scopedItems>();
      for (const it of scopedItems) {
        const list = itemsByRemission.get(it.remissionId);
        if (list) list.push(it);
        else itemsByRemission.set(it.remissionId, [it]);
      }

      const byDest = new Map<
        string,
        {
          destinationLabel: string;
          remissionsCount: number;
          netUnits: number;
          netValue: number;
          returnedUnits: number;
          products: Map<string, { sku: string; name: string; unit: string; qty: number }>;
        }
      >();

      const byRecipient = new Map<
        string,
        {
          recipientName: string;
          remissionsCount: number;
          netUnits: number;
          lastIssuedAt: Date;
          destinations: Set<string>;
        }
      >();

      const byIssuer = new Map<
        string,
        {
          issuedByName: string;
          issuedByRole: string;
          remissionsCount: number;
          totalLines: number;
          netUnits: number;
        }
      >();

      const byProductMap = new Map<
        string,
        {
          productId: string;
          sku: string;
          name: string;
          category: string;
          unit: string;
          dispatchedQty: number;
          returnedQty: number;
          writeoffQty: number;
          consumedValue: number;
          remissionIds: Set<string>;
        }
      >();

      const ensureProductAcc = (productId: string, fallback?: { sku: string; name: string; unit: string }) => {
        let acc = byProductMap.get(productId);
        if (!acc) {
          const p = productById.get(productId);
          acc = {
            productId,
            sku: p?.sku ?? fallback?.sku ?? '—',
            name: p?.name ?? fallback?.name ?? '—',
            category: p?.category ?? 'INSUMOS_GENERALES_EPP',
            unit: p?.unit ?? fallback?.unit ?? 'UND',
            dispatchedQty: 0,
            returnedQty: 0,
            writeoffQty: 0,
            consumedValue: 0,
            remissionIds: new Set<string>(),
          };
          byProductMap.set(productId, acc);
        }
        return acc;
      };

      for (const r of activeRemissions) {
        const rItems = itemsByRemission.get(r.id) ?? [];
        let remNet = 0;
        let remRet = 0;
        let remVal = 0;

        if (!byDest.has(r.destinationLabel)) {
          byDest.set(r.destinationLabel, {
            destinationLabel: r.destinationLabel,
            remissionsCount: 0,
            netUnits: 0,
            netValue: 0,
            returnedUnits: 0,
            products: new Map(),
          });
        }
        const destAcc = byDest.get(r.destinationLabel)!;
        destAcc.remissionsCount++;

        for (const it of rItems) {
          const qty = Number(it.quantity);
          const ret = Number(it.returnedQty);
          const net = Math.max(0, qty - ret);
          const itemPrice = unitPricePerBaseUnit(it.batchId, it.productId);
          remNet += net;
          remRet += ret;
          remVal += net * itemPrice;

          const prodAcc = ensureProductAcc(it.productId, {
            sku: it.productSkuSnapshot,
            name: it.productNameSnapshot,
            unit: it.unitSnapshot,
          });
          prodAcc.dispatchedQty = roundQty(prodAcc.dispatchedQty + qty);
          prodAcc.returnedQty = roundQty(prodAcc.returnedQty + ret);
          prodAcc.consumedValue = roundMoney(prodAcc.consumedValue + net * itemPrice);
          prodAcc.remissionIds.add(r.id);

          const prevP = destAcc.products.get(it.productSkuSnapshot);
          if (prevP) {
            prevP.qty = roundQty(prevP.qty + net);
          } else {
            destAcc.products.set(it.productSkuSnapshot, {
              sku: it.productSkuSnapshot,
              name: it.productNameSnapshot,
              unit: it.unitSnapshot,
              qty: net,
            });
          }
        }
        destAcc.netUnits = roundQty(destAcc.netUnits + remNet);
        destAcc.netValue = roundMoney(destAcc.netValue + remVal);
        destAcc.returnedUnits = roundQty(destAcc.returnedUnits + remRet);

        const recKey = r.recipientName.trim();
        const prevRec = byRecipient.get(recKey);
        if (prevRec) {
          prevRec.remissionsCount++;
          prevRec.netUnits = roundQty(prevRec.netUnits + remNet);
          if (new Date(r.issuedAt) > prevRec.lastIssuedAt) {
            prevRec.lastIssuedAt = new Date(r.issuedAt);
          }
          prevRec.destinations.add(r.destinationLabel);
        } else {
          byRecipient.set(recKey, {
            recipientName: recKey,
            remissionsCount: 1,
            netUnits: remNet,
            lastIssuedAt: new Date(r.issuedAt),
            destinations: new Set([r.destinationLabel]),
          });
        }

        const prevIss = byIssuer.get(r.issuedByName);
        if (prevIss) {
          prevIss.remissionsCount++;
          prevIss.totalLines += rItems.length;
          prevIss.netUnits = roundQty(prevIss.netUnits + remNet);
        } else {
          byIssuer.set(r.issuedByName, {
            issuedByName: r.issuedByName,
            issuedByRole: r.issuedByRole,
            remissionsCount: 1,
            totalLines: rItems.length,
            netUnits: remNet,
          });
        }
      }

      const writeoffs = writeoffLedger
        .filter((l) => {
          const t = new Date(l.performedAt);
          if (fromDate && t < fromDate) return false;
          if (toDate && t > toDate) return false;
          return true;
        })
        .map((l) => {
          const qty = Math.abs(Number(l.quantityDelta));
          const uPrice = unitPricePerBaseUnit(l.batchId, l.productId);
          const val = roundMoney(qty * uPrice);
          const prodAcc = ensureProductAcc(l.productId);
          prodAcc.writeoffQty = roundQty(prodAcc.writeoffQty + qty);
          prodAcc.consumedValue = roundMoney(prodAcc.consumedValue + val);
          return {
            id: l.id,
            productSku: productById.get(l.productId)?.sku ?? '—',
            productName: productById.get(l.productId)?.name ?? '—',
            unit: productById.get(l.productId)?.unit ?? 'UND',
            quantity: qty,
            estimatedValue: val,
            referenceFolio: l.referenceFolio,
            reason: l.reason,
            performedByName: l.performedByName,
            performedAt: l.performedAt,
          };
        });

      const productConsumption = Array.from(byProductMap.values())
        .map((p) => {
          const netConsumedQty = roundQty(Math.max(0, p.dispatchedQty - p.returnedQty + p.writeoffQty));
          const currentStock = currentStockByProduct.get(p.productId) ?? 0;
          const baseTotal = currentStock + netConsumedQty;
          const dropPct = baseTotal > 0 ? Number(((netConsumedQty / baseTotal) * 100).toFixed(1)) : 0;
          return {
            productId: p.productId,
            sku: p.sku,
            name: p.name,
            category: p.category,
            unit: p.unit,
            dispatchedQty: p.dispatchedQty,
            returnedQty: p.returnedQty,
            writeoffQty: p.writeoffQty,
            netConsumedQty,
            currentStock,
            dropPct,
            consumedValue: p.consumedValue,
            remissionsCount: p.remissionIds.size,
          };
        })
        .sort((a, b) => b.netConsumedQty - a.netConsumedQty);

      const roundedWarehouseVal = roundMoney(totalWarehouseValue);

      return {
        totals: {
          activeRemissions: activeRemissions.length,
          netUnitsDelivered: roundMoney(
            Array.from(byDest.values()).reduce((s, d) => s + d.netUnits, 0)
          ),
          netValueDelivered: roundMoney(
            Array.from(byDest.values()).reduce((s, d) => s + d.netValue, 0)
          ),
          returnedUnits: roundMoney(
            Array.from(byDest.values()).reduce((s, d) => s + d.returnedUnits, 0)
          ),
          writeoffsCount: writeoffs.length,
          totalWarehouseValue: roundedWarehouseVal,
        },
        valuationByZone: Array.from(zoneValMap.values())
          .map((z) => ({
            zoneId: z.zoneId,
            zoneCode: z.zoneCode,
            zoneName: z.zoneName,
            productsCount: z.skuSet.size,
            totalUnits: roundMoney(z.totalUnits),
            totalValue: roundMoney(z.totalValue),
            sharePct:
              roundedWarehouseVal > 0
                ? Number(((z.totalValue / roundedWarehouseVal) * 100).toFixed(1))
                : 0,
          }))
          .sort((a, b) => b.totalValue - a.totalValue),
        byDestination: Array.from(byDest.values())
          .map((d) => ({
            destinationLabel: d.destinationLabel,
            remissionsCount: d.remissionsCount,
            netUnits: d.netUnits,
            netValue: d.netValue,
            returnedUnits: d.returnedUnits,
            topProducts: Array.from(d.products.values())
              .sort((a, b) => b.qty - a.qty)
              .slice(0, 5),
          }))
          .sort((a, b) => b.netValue - a.netValue || b.netUnits - a.netUnits),
        byRecipient: Array.from(byRecipient.values())
          .map((r) => ({
            recipientName: r.recipientName,
            remissionsCount: r.remissionsCount,
            netUnits: r.netUnits,
            lastIssuedAt: r.lastIssuedAt,
            destinations: Array.from(r.destinations),
          }))
          .sort((a, b) => b.remissionsCount - a.remissionsCount),
        byIssuer: Array.from(byIssuer.values()).sort(
          (a, b) => b.remissionsCount - a.remissionsCount
        ),
        productConsumption,
        writeoffs,
      };
    }
  );

  app.get(
    '/api/reports/export.csv',
    { preHandler: [requirePermission(PERMISSIONS.REPORTS_VIEW)] },
    async (req, reply) => {
      const query = req.query as { type?: string; from?: string; to?: string };
      const type = query.type ?? 'consumption';
      const fromDate = query.from ? new Date(`${query.from}T00:00:00`) : null;
      const toDate = query.to ? new Date(`${query.to}T23:59:59.999`) : null;
      const db = getDb();
      const stamp = todayIsoDate();

      if (type === 'inventory') {
        const [activeProducts, activeBatches, locations, zones] = await Promise.all([
          db.select().from(products).where(eq(products.isActive, true)).orderBy(asc(products.sku)),
          db.select().from(productBatches).where(gt(productBatches.currentQty, '0')),
          db.select().from(warehouseLocations),
          db.select().from(warehouseZones),
        ]);
        const locationById = new Map(locations.map((l) => [l.id, l]));
        const zoneById = new Map(zones.map((z) => [z.id, z]));
        const productById = new Map(activeProducts.map((p) => [p.id, p]));

        return sendCsvDownload(
          reply,
          `inventario-finca-el-paraiso-${stamp}.csv`,
          [
            'Zona',
            'Ubicacion',
            'SKU',
            'Producto',
            'Categoria',
            'Lote',
            'Vencimiento',
            'Existencia',
            'Unidad',
            'Precio_Presentacion_USD',
            'Valor_Total_USD',
            'Proveedor',
          ],
          activeBatches
            .filter((b) => productById.has(b.productId))
            .map((b) => {
              const p = productById.get(b.productId)!;
              const loc = locationById.get(b.locationId);
              const zone = loc ? zoneById.get(loc.zoneId) : undefined;
              const presPrice = resolvePresentationPrice(b.unitCost, p.unitPrice);
              const totalVal = computeBatchUsdValue({
                qtyBase: b.currentQty,
                presentationFactor: p.presentationFactor,
                batchUnitCost: b.unitCost,
                productUnitPrice: p.unitPrice,
              });
              return [
                zone?.name ?? '',
                loc?.code ?? '',
                p.sku,
                p.name,
                p.category,
                b.lotNumber,
                b.expiryDate ?? 'Sin vencimiento',
                b.currentQty,
                p.unit,
                presPrice.toFixed(2),
                totalVal.toFixed(2),
                b.supplier,
              ];
            })
        );
      }

      const allRemissions = await db
        .select()
        .from(remissions)
        .orderBy(desc(remissions.issuedAt));
      const filteredRems = allRemissions.filter((r) => {
        if (r.status !== 'ACTIVA') return false;
        const t = new Date(r.issuedAt);
        if (fromDate && t < fromDate) return false;
        if (toDate && t > toDate) return false;
        return true;
      });
      const remById = new Map(filteredRems.map((r) => [r.id, r]));
      const remIds = filteredRems.map((r) => r.id);
      const scopedItems =
        remIds.length > 0
          ? await db
              .select()
              .from(remissionItems)
              .where(inArray(remissionItems.remissionId, remIds))
          : [];

      return sendCsvDownload(
        reply,
        `consumo-finca-el-paraiso-${stamp}.csv`,
        [
          'Folio',
          'Fecha',
          'Area_Destino',
          'Retiro',
          'Entrego',
          'SKU',
          'Producto',
          'Lote',
          'Despachado',
          'Devuelto',
          'Neto',
          'Unidad',
          'Observacion_Producto',
        ],
        scopedItems.map((it) => {
          const r = remById.get(it.remissionId)!;
          const net = Math.max(0, Number(it.quantity) - Number(it.returnedQty));
          return [
            r.folio,
            new Date(r.issuedAt).toISOString(),
            r.destinationLabel,
            r.recipientName,
            r.issuedByName,
            it.productSkuSnapshot,
            it.productNameSnapshot,
            it.lotNumberSnapshot,
            it.quantity,
            it.returnedQty,
            net,
            it.unitSnapshot,
            it.itemNote,
          ];
        })
      );
    }
  );

  app.get(
    '/api/reports/count-sheet.pdf',
    { preHandler: [requirePermission(PERMISSIONS.REPORTS_VIEW)] },
    async (req, reply) => {
      const { zoneId } = req.query as { zoneId?: string };
      const user = req.authUser!;
      const db = getDb();

      const [activeProducts, activeBatches, locations, zones] = await Promise.all([
        db.select().from(products).where(eq(products.isActive, true)),
        db.select().from(productBatches).where(gt(productBatches.currentQty, '0')),
        db.select().from(warehouseLocations),
        db.select().from(warehouseZones),
      ]);

      const productById = new Map(activeProducts.map((p) => [p.id, p]));
      const locationById = new Map(locations.map((l) => [l.id, l]));
      const zoneById = new Map(zones.map((z) => [z.id, z]));

      const rows = activeBatches
        .filter((b) => productById.has(b.productId))
        .map((b) => {
          const p = productById.get(b.productId)!;
          const loc = locationById.get(b.locationId);
          const zone = loc ? zoneById.get(loc.zoneId) : undefined;
          return {
            zoneId: zone?.id ?? '',
            zoneCode: zone?.code ?? '—',
            zoneName: zone?.name ?? '—',
            locationCode: loc?.code ?? '—',
            sku: p.sku,
            productName: p.name,
            unit: p.unit,
            lotNumber: b.lotNumber,
            expiryDate: b.expiryDate,
            systemQty: Number(b.currentQty),
          };
        })
        .filter((r) => !zoneId || zoneId === 'ALL' || r.zoneId === zoneId)
        .sort((a, b) => a.locationCode.localeCompare(b.locationCode) || a.sku.localeCompare(b.sku));

      const selectedZone = zoneId && zoneId !== 'ALL' ? zoneById.get(zoneId) : null;
      const pdfBuffer = await generateCountSheetPdf({
        generatedBy: user.fullName,
        zoneFilterLabel: selectedZone
          ? `${selectedZone.code} · ${selectedZone.name}`
          : 'Toda la bodega',
        rows,
      });

      reply.header('Content-Type', 'application/pdf');
      reply.header(
        'Content-Disposition',
        `inline; filename="conteo-fisico-finca-el-paraiso-${todayIsoDate()}.pdf"`
      );
      return reply.send(pdfBuffer);
    }
  );

  app.get(
    '/api/reports/backup.json',
    { preHandler: [requirePermission(PERMISSIONS.BACKUP_EXPORT)] },
    async (req, reply) => {
      const user = req.authUser!;
      const meta = extractRequestMeta(req);
      const db = getDb();

      const [
        allUsers,
        allZones,
        allLocs,
        allDests,
        allProducts,
        allBatches,
        allRemissions,
        allRemItems,
        allReturns,
        allReqs,
        allReqItems,
        allTools,
        allLedger,
        allAudits,
      ] = await Promise.all([
        db
          .select({
            id: users.id,
            username: users.username,
            fullName: users.fullName,
            email: users.email,
            role: users.role,
            isActive: users.isActive,
            createdAt: users.createdAt,
          })
          .from(users),
        db.select().from(warehouseZones),
        db.select().from(warehouseLocations),
        db.select().from(farmDestinations),
        db.select().from(products),
        db.select().from(productBatches),
        db.select().from(remissions),
        db.select().from(remissionItems),
        db.select().from(remissionReturns),
        db.select().from(siceRequisitions),
        db.select().from(siceRequisitionItems),
        db.select().from(toolLoans),
        db.select().from(inventoryLedger),
        db.select().from(auditLogs),
      ]);

      await recordAudit({
        action: 'BACKUP_EXPORTED',
        entityType: 'SYSTEM',
        entityId: 'backup-json',
        entityLabel: `Respaldo completo (${allProducts.length} productos, ${allRemissions.length} remisiones, ${allReqs.length} requisas SICE)`,
        actor: {
          userId: user.id,
          username: user.username,
          fullName: user.fullName,
          role: user.role,
        },
        ...meta,
      });

      const payload = {
        exportedAt: new Date().toISOString(),
        exportedBy: user.fullName,
        owner: 'Carnes San Martín — Bodega Finca El Paraíso',
        counts: {
          users: allUsers.length,
          zones: allZones.length,
          locations: allLocs.length,
          destinations: allDests.length,
          products: allProducts.length,
          batches: allBatches.length,
          remissions: allRemissions.length,
          returns: allReturns.length,
          siceRequisitions: allReqs.length,
          toolLoans: allTools.length,
          ledgerEntries: allLedger.length,
          auditLogs: allAudits.length,
        },
        data: {
          users: allUsers,
          warehouseZones: allZones,
          warehouseLocations: allLocs,
          farmDestinations: allDests,
          products: allProducts,
          productBatches: allBatches,
          remissions: allRemissions,
          remissionItems: allRemItems,
          remissionReturns: allReturns,
          siceRequisitions: allReqs,
          siceRequisitionItems: allReqItems,
          toolLoans: allTools,
          inventoryLedger: allLedger,
          auditLogs: allAudits,
        },
      };

      const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      reply.header('Content-Type', 'application/json; charset=utf-8');
      reply.header(
        'Content-Disposition',
        `attachment; filename="respaldo-bodega-finca-el-paraiso-${stamp}.json"`
      );
      return reply.send(JSON.stringify(payload, null, 2));
    }
  );

  app.get(
    '/api/reports/alerts/status',
    { preHandler: [requirePermission(PERMISSIONS.REPORTS_VIEW)] },
    async () => {
      const recipients = await resolveAlertRecipients();
      return {
        smtpConfigured: isSmtpConfigured(),
        recipients,
      };
    }
  );

  app.post(
    '/api/reports/alerts/test',
    { preHandler: [requirePermission(PERMISSIONS.BACKUP_EXPORT)] },
    async (req) => {
      const body = (req.body as { recipient?: string } | undefined) ?? {};
      return sendTestAlertEmail(body.recipient);
    }
  );

  app.post(
    '/api/reports/alerts/daily-digest',
    { preHandler: [requirePermission(PERMISSIONS.BACKUP_EXPORT)] },
    async () => sendDailyLowStockDigest(true)
  );
}
