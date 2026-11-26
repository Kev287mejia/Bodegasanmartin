import type { FastifyInstance } from 'fastify';
import { asc, desc, eq, inArray } from 'drizzle-orm';
import {
  createRemissionReturnSchema,
  createRemissionSchema,
  deleteRemissionSchema,
  hasPermission,
  OPERATIONAL_ACTA_FORMATS,
  PERMISSIONS,
  REMISSION_AREA_FORMATS,
} from '@sanmartin/shared';
import { DomainError } from '../nucleo/errores.js';
import { parsePayload } from '../nucleo/http.js';
import { getDb, nextRemissionFolio } from '../base-datos/cliente.js';
import {
  auditLogs,
  farmDestinations,
  inventoryLedger,
  operationalActas,
  productBatches,
  products,
  remissionItems,
  remissionReturns,
  remissions,
  warehouseLocations,
} from '../base-datos/esquema.js';
import {
  compareFefo,
  isExpiredDate,
  lockProductStockRows,
  roundQty,
} from '../dominio/reglas-inventario.js';
import { computeRemissionHash } from '../servicios/autenticacion.js';
import { extractRequestMeta, recordAudit } from '../servicios/auditoria.js';
import { checkAndSendLowStockAlerts } from '../servicios/alertas.js';
import {
  generateOperationalActaPdf,
  generateRemissionPdf,
  type OperationalActaPayload,
} from '../servicios/documentos-pdf.js';
import { requireAuth, requirePermission } from '../intermediarios/autenticacion.js';

interface BatchAllocationPlan {
  product: typeof products.$inferSelect;
  batch: typeof productBatches.$inferSelect;
  locationCode: string;
  itemNote: string;
  quantity: number;
  batchBefore: number;
  batchAfter: number;
  productBefore: number;
  productAfter: number;
}

export async function remissionRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/remissions', { preHandler: [requireAuth] }, async (req, reply) => {
    const query = req.query as {
      status?: 'ACTIVA' | 'ELIMINADA' | 'ALL';
      q?: string;
      issuedBy?: string;
    };
    const user = req.authUser!;
    const canViewDeleted = hasPermission(user.role, PERMISSIONS.REMISSION_VIEW_DELETED);

    if ((query.status === 'ELIMINADA' || query.status === 'ALL') && !canViewDeleted) {
      return reply.status(403).send({
        error: 'FORBIDDEN',
        message: 'Solo el Super Administrador puede consultar el archivo de remisiones eliminadas.',
      });
    }

    const db = getDb();
    const recentRemissions = await db
      .select()
      .from(remissions)
      .orderBy(desc(remissions.issuedAt))
      .limit(300);

    const remissionIds = recentRemissions.map((r) => r.id);
    const [scopedItems, scopedReturns] =
      remissionIds.length > 0
        ? await Promise.all([
            db
              .select()
              .from(remissionItems)
              .where(inArray(remissionItems.remissionId, remissionIds)),
            db
              .select()
              .from(remissionReturns)
              .where(inArray(remissionReturns.remissionId, remissionIds))
              .orderBy(desc(remissionReturns.returnedAt)),
          ])
        : [[], []];

    const itemsByRemission = new Map<string, typeof scopedItems>();
    for (const item of scopedItems) {
      const group = itemsByRemission.get(item.remissionId);
      if (group) group.push(item);
      else itemsByRemission.set(item.remissionId, [item]);
    }

    const returnsByRemission = new Map<string, typeof scopedReturns>();
    for (const ret of scopedReturns) {
      const group = returnsByRemission.get(ret.remissionId);
      if (group) group.push(ret);
      else returnsByRemission.set(ret.remissionId, [ret]);
    }

    const effectiveStatus = query.status ?? 'ACTIVA';
    const searchTerm = query.q?.trim().toLowerCase();

    const filtered = recentRemissions
      .filter((rem) => {
        if (!canViewDeleted && rem.status === 'ELIMINADA') return false;
        if (effectiveStatus !== 'ALL' && rem.status !== effectiveStatus) return false;
        if (query.issuedBy && rem.issuedBy !== query.issuedBy) return false;

        if (searchTerm) {
          const items = itemsByRemission.get(rem.id) ?? [];
          const searchable = [
            rem.folio,
            rem.destinationLabel,
            rem.recipientName,
            rem.issuedByName,
            rem.deletionReason ?? '',
            ...items.map(
              (i) => `${i.productSkuSnapshot} ${i.productNameSnapshot} ${i.lotNumberSnapshot}`
            ),
          ]
            .join(' ')
            .toLowerCase();
          if (!searchable.includes(searchTerm)) return false;
        }
        return true;
      })
      .map((rem) => {
        const items = itemsByRemission.get(rem.id) ?? [];
        const returns = returnsByRemission.get(rem.id) ?? [];
        return {
          ...rem,
          itemCount: items.length,
          totalQuantity: roundQty(items.reduce((sum, i) => sum + Number(i.quantity), 0)),
          totalReturned: roundQty(items.reduce((sum, i) => sum + Number(i.returnedQty), 0)),
          returns,
          items: items.map((i) => ({
            ...i,
            quantity: Number(i.quantity),
            returnedQty: Number(i.returnedQty),
            stockBefore: Number(i.stockBefore),
            stockAfter: Number(i.stockAfter),
          })),
        };
      });

    return { items: filtered, total: filtered.length };
  });

  app.get('/api/remissions/:id', { preHandler: [requireAuth] }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const user = req.authUser!;
    const db = getDb();

    const [rem] = await db.select().from(remissions).where(eq(remissions.id, id)).limit(1);
    if (!rem) {
      throw DomainError.notFound('NOT_FOUND', 'Remisión no encontrada.');
    }
    if (
      rem.status === 'ELIMINADA' &&
      !hasPermission(user.role, PERMISSIONS.REMISSION_VIEW_DELETED)
    ) {
      return reply.status(403).send({
        error: 'FORBIDDEN',
        message: 'Solo el Super Administrador puede inspeccionar remisiones eliminadas.',
      });
    }

    const [items, audits, returns] = await Promise.all([
      db.select().from(remissionItems).where(eq(remissionItems.remissionId, id)),
      db
        .select()
        .from(auditLogs)
        .where(eq(auditLogs.entityId, id))
        .orderBy(desc(auditLogs.createdAt)),
      db
        .select()
        .from(remissionReturns)
        .where(eq(remissionReturns.remissionId, id))
        .orderBy(desc(remissionReturns.returnedAt)),
    ]);

    return {
      ...rem,
      returns,
      items: items.map((i) => ({
        ...i,
        quantity: Number(i.quantity),
        returnedQty: Number(i.returnedQty),
        stockBefore: Number(i.stockBefore),
        stockAfter: Number(i.stockAfter),
      })),
      auditTrail: hasPermission(user.role, PERMISSIONS.AUDIT_VIEW_FULL) ? audits : [],
    };
  });

  app.post(
    '/api/remissions',
    { preHandler: [requirePermission(PERMISSIONS.REMISSION_ISSUE)] },
    async (req, reply) => {
      const data = parsePayload(createRemissionSchema, req.body);
      const user = req.authUser!;
      const meta = extractRequestMeta(req);
      const db = getDb();

      const [destination] = await db
        .select()
        .from(farmDestinations)
        .where(eq(farmDestinations.id, data.destinationId))
        .limit(1);

      if (!destination) {
        throw DomainError.notFound(
          'DESTINATION_NOT_FOUND',
          'El destino de Finca El Paraíso no existe.'
        );
      }

      const created = await db.transaction(async (tx) => {
        const locations = await tx.select().from(warehouseLocations);
        const locationCodeById = new Map(locations.map((l) => [l.id, l.code]));

        const allocations: BatchAllocationPlan[] = [];
        const liveBatchQty = new Map<string, number>();
        const liveProductTotal = new Map<string, number>();

        for (const line of data.items) {
          const [product] = await tx
            .select()
            .from(products)
            .where(eq(products.id, line.productId))
            .limit(1);

          if (!product || !product.isActive) {
            throw DomainError.conflict(
              'PRODUCT_ERROR',
              'El producto solicitado no existe o está inactivo.'
            );
          }

          await lockProductStockRows(tx, product.id);

          const batches = await tx
            .select()
            .from(productBatches)
            .where(eq(productBatches.productId, product.id))
            .orderBy(asc(productBatches.expiryDate), asc(productBatches.receivedAt));

          if (!liveProductTotal.has(product.id)) {
            let total = 0;
            for (const b of batches) {
              const qty = Number(b.currentQty);
              liveBatchQty.set(b.id, qty);
              total += qty;
            }
            liveProductTotal.set(product.id, total);
          }

          if (line.batchId) {
            const target = batches.find((b) => b.id === line.batchId);
            if (!target) {
              throw DomainError.conflict(
                'BATCH_ERROR',
                `Lote no encontrado para ${product.sku}.`
              );
            }
            if (!data.allowExpiredBatch && isExpiredDate(target.expiryDate)) {
              throw DomainError.conflict(
                'EXPIRED_BATCH',
                `El lote ${target.lotNumber} de ${product.sku} está vencido (${target.expiryDate}). Seleccione otro lote vigente.`
              );
            }
            const available = liveBatchQty.get(target.id) ?? 0;
            if (available < line.quantity) {
              throw DomainError.conflict(
                'INSUFFICIENT_STOCK',
                `Stock insuficiente en lote ${target.lotNumber} de ${product.sku} (disponible: ${available} ${product.unit}).`
              );
            }

            const prodBefore = liveProductTotal.get(product.id)!;
            const prodAfter = roundQty(prodBefore - line.quantity);
            const batchAfter = roundQty(available - line.quantity);

            liveBatchQty.set(target.id, batchAfter);
            liveProductTotal.set(product.id, prodAfter);

            allocations.push({
              product,
              batch: target,
              locationCode: locationCodeById.get(target.locationId) ?? '—',
              itemNote: line.itemNote ?? '',
              quantity: line.quantity,
              batchBefore: available,
              batchAfter,
              productBefore: prodBefore,
              productAfter: prodAfter,
            });
          } else {
            const candidateBatches = batches
              .filter((b) => (liveBatchQty.get(b.id) ?? 0) > 0)
              .filter((b) => data.allowExpiredBatch || !isExpiredDate(b.expiryDate))
              .sort(compareFefo);

            let remaining = line.quantity;
            const totalEligible = candidateBatches.reduce(
              (sum, b) => sum + (liveBatchQty.get(b.id) ?? 0),
              0
            );

            if (totalEligible < remaining) {
              throw DomainError.conflict(
                'INSUFFICIENT_STOCK',
                `Stock vigente insuficiente para ${product.sku} (${product.name}). Disponible vigente: ${totalEligible} ${product.unit}.`
              );
            }

            for (const batch of candidateBatches) {
              if (remaining <= 0) break;
              const available = liveBatchQty.get(batch.id) ?? 0;
              if (available <= 0) continue;

              const take = roundQty(Math.min(available, remaining));
              const prodBefore = liveProductTotal.get(product.id)!;
              const prodAfter = roundQty(prodBefore - take);
              const batchAfter = roundQty(available - take);

              liveBatchQty.set(batch.id, batchAfter);
              liveProductTotal.set(product.id, prodAfter);

              allocations.push({
                product,
                batch,
                locationCode: locationCodeById.get(batch.locationId) ?? '—',
                itemNote: line.itemNote ?? '',
                quantity: take,
                batchBefore: available,
                batchAfter,
                productBefore: prodBefore,
                productAfter: prodAfter,
              });

              remaining = roundQty(remaining - take);
            }
          }
        }

        const folio = await nextRemissionFolio(tx);
        const issuedAt = new Date();
        const verificationHash = computeRemissionHash({
          folio,
          issuedAt: issuedAt.toISOString(),
          issuedBy: user.username,
          recipientName: data.recipientName,
          itemCount: allocations.length,
        });

        const [remission] = await tx
          .insert(remissions)
          .values({
            folio,
            status: 'ACTIVA',
            destinationId: destination.id,
            destinationLabel: `${destination.code} · ${destination.name}`,
            recipientName: data.recipientName,
            recipientIdDoc: data.recipientIdDoc,
            recipientSignature: data.recipientSignature ? data.recipientSignature : null,
            notes: data.notes,
            issuedBy: user.id,
            issuedByName: user.fullName,
            issuedByRole: user.role,
            issuedAt,
            verificationHash,
          })
          .returning();

        const insertedItems = [];
        for (const alloc of allocations) {
          await tx
            .update(productBatches)
            .set({ currentQty: String(alloc.batchAfter) })
            .where(eq(productBatches.id, alloc.batch.id));

          const [itemRow] = await tx
            .insert(remissionItems)
            .values({
              remissionId: remission.id,
              productId: alloc.product.id,
              batchId: alloc.batch.id,
              productSkuSnapshot: alloc.product.sku,
              productNameSnapshot: alloc.product.name,
              unitSnapshot: alloc.product.unit,
              lotNumberSnapshot: alloc.batch.lotNumber,
              expiryDateSnapshot: alloc.batch.expiryDate,
              locationCodeSnapshot: alloc.locationCode,
              itemNote: alloc.itemNote,
              quantity: String(alloc.quantity),
              stockBefore: String(alloc.productBefore),
              stockAfter: String(alloc.productAfter),
            })
            .returning();

          insertedItems.push(itemRow);

          await tx.insert(inventoryLedger).values({
            productId: alloc.product.id,
            batchId: alloc.batch.id,
            movementType: 'SALIDA',
            quantityDelta: String(-alloc.quantity),
            balanceBefore: String(alloc.productBefore),
            balanceAfter: String(alloc.productAfter),
            referenceType: 'REMISION',
            referenceId: remission.id,
            referenceFolio: folio,
            reason: `Salida a ${destination.name} · Retira: ${data.recipientName}`,
            performedBy: user.id,
            performedByName: user.fullName,
          });
        }

        await recordAudit(
          {
            action: 'REMISSION_ISSUED',
            entityType: 'REMISION',
            entityId: remission.id,
            entityLabel: folio,
            actor: {
              userId: user.id,
              username: user.username,
              fullName: user.fullName,
              role: user.role,
            },
            ...meta,
            afterData: {
              folio,
              destination: remission.destinationLabel,
              recipientName: remission.recipientName,
              recipientIdDoc: remission.recipientIdDoc,
              items: insertedItems.map((i) => ({
                sku: i.productSkuSnapshot,
                name: i.productNameSnapshot,
                lot: i.lotNumberSnapshot,
                expiry: i.expiryDateSnapshot,
                itemNote: i.itemNote || undefined,
                quantity: Number(i.quantity),
                unit: i.unitSnapshot,
                stockBefore: Number(i.stockBefore),
                stockAfter: Number(i.stockAfter),
              })),
            },
          },
          tx
        );

        return {
          ...remission,
          items: insertedItems.map((i) => ({
            ...i,
            quantity: Number(i.quantity),
            stockBefore: Number(i.stockBefore),
            stockAfter: Number(i.stockAfter),
          })),
        };
      });

      // Evaluar alertas de stock mínimo en segundo plano sin bloquear la respuesta
      void checkAndSendLowStockAlerts(
        created.items.map((i) => i.productId),
        `Remisión ${created.folio} · ${created.destinationLabel}`
      );

      return reply.status(201).send(created);
    }
  );

  app.delete(
    '/api/remissions/:id',
    { preHandler: [requirePermission(PERMISSIONS.REMISSION_DELETE)] },
    async (req) => {
      const { id } = req.params as { id: string };
      const { category, reason } = parsePayload(deleteRemissionSchema, req.body);
      const user = req.authUser!;
      const meta = extractRequestMeta(req);
      const db = getDb();

      const [existing] = await db.select().from(remissions).where(eq(remissions.id, id)).limit(1);
      if (!existing) {
        throw DomainError.notFound('NOT_FOUND', 'Remisión no encontrada.');
      }
      if (existing.status === 'ELIMINADA') {
        throw DomainError.conflict(
          'ALREADY_DELETED',
          `La remisión ${existing.folio} ya fue eliminada anteriormente.`
        );
      }

      return db.transaction(async (tx) => {
        const items = await tx
          .select()
          .from(remissionItems)
          .where(eq(remissionItems.remissionId, id));

        const revertedDetails = [];

        for (const item of items) {
          const qtyToRestore = roundQty(
            Math.max(0, Number(item.quantity) - Number(item.returnedQty))
          );
          if (qtyToRestore <= 0) continue;

          await lockProductStockRows(tx, item.productId);

          const batches = await tx
            .select()
            .from(productBatches)
            .where(eq(productBatches.productId, item.productId));

          const targetBatch = batches.find((b) => b.id === item.batchId);
          if (!targetBatch) continue;

          const totalBefore = roundQty(
            batches.reduce((sum, b) => sum + Number(b.currentQty), 0)
          );
          const newBatchQty = roundQty(Number(targetBatch.currentQty) + qtyToRestore);
          const totalAfter = roundQty(totalBefore + qtyToRestore);

          await tx
            .update(productBatches)
            .set({ currentQty: String(newBatchQty) })
            .where(eq(productBatches.id, targetBatch.id));

          await tx.insert(inventoryLedger).values({
            productId: item.productId,
            batchId: targetBatch.id,
            movementType: 'REVERSION_ELIMINACION',
            quantityDelta: String(qtyToRestore),
            balanceBefore: String(totalBefore),
            balanceAfter: String(totalAfter),
            referenceType: 'REMISION',
            referenceId: existing.id,
            referenceFolio: existing.folio,
            reason: `Reversión por eliminación (${category}): ${reason}`,
            performedBy: user.id,
            performedByName: user.fullName,
          });

          revertedDetails.push({
            sku: item.productSkuSnapshot,
            lot: item.lotNumberSnapshot,
            restoredQty: qtyToRestore,
            totalBefore,
            totalAfter,
          });
        }

        const snapshot = {
          remission: existing,
          items,
          revertedDetails,
          capturedAt: new Date().toISOString(),
        };

        const [annulled] = await tx
          .update(remissions)
          .set({
            status: 'ELIMINADA',
            deletedBy: user.id,
            deletedByName: user.fullName,
            deletedAt: new Date(),
            deletionCategory: category,
            deletionReason: reason,
            deletedSnapshot: snapshot,
          })
          .where(eq(remissions.id, id))
          .returning();

        await recordAudit(
          {
            action: 'REMISSION_DELETED',
            entityType: 'REMISION',
            entityId: existing.id,
            entityLabel: existing.folio,
            actor: {
              userId: user.id,
              username: user.username,
              fullName: user.fullName,
              role: user.role,
            },
            ...meta,
            beforeData: {
              folio: existing.folio,
              status: existing.status,
              issuedByName: existing.issuedByName,
              issuedAt: existing.issuedAt,
              recipientName: existing.recipientName,
            },
            afterData: {
              folio: existing.folio,
              status: 'ELIMINADA',
              deletionCategory: category,
              deletionReason: reason,
              revertedStock: revertedDetails,
            },
          },
          tx
        );

        return annulled;
      });
    }
  );

  app.post(
    '/api/remissions/:id/returns',
    { preHandler: [requirePermission(PERMISSIONS.REMISSION_RETURN)] },
    async (req, reply) => {
      const { id } = req.params as { id: string };
      const data = parsePayload(createRemissionReturnSchema, req.body);
      const user = req.authUser!;
      const meta = extractRequestMeta(req);
      const db = getDb();

      const [rem] = await db.select().from(remissions).where(eq(remissions.id, id)).limit(1);
      if (!rem) {
        throw DomainError.notFound('NOT_FOUND', 'Remisión no encontrada.');
      }
      if (rem.status !== 'ACTIVA') {
        throw DomainError.conflict(
          'REMISSION_NOT_ACTIVE',
          'No se pueden registrar devoluciones sobre una remisión eliminada.'
        );
      }

      const result = await db.transaction(async (tx) => {
        const items = await tx
          .select()
          .from(remissionItems)
          .where(eq(remissionItems.remissionId, id));
        const itemById = new Map(items.map((i) => [i.id, i]));

        const returnedLines: Array<{
          remissionItemId: string;
          sku: string;
          productName: string;
          unit: string;
          lotNumber: string;
          quantityReturned: number;
        }> = [];

        for (const line of data.items) {
          const targetItem = itemById.get(line.remissionItemId);
          if (!targetItem) {
            throw DomainError.conflict(
              'RETURN_ERROR',
              'Una de las líneas seleccionadas no pertenece a esta remisión.'
            );
          }

          const remainingReturnable = roundQty(
            Number(targetItem.quantity) - Number(targetItem.returnedQty)
          );
          if (line.quantity > remainingReturnable) {
            throw DomainError.conflict(
              'RETURN_ERROR',
              `Para ${targetItem.productNameSnapshot} solo quedan ${remainingReturnable} ${targetItem.unitSnapshot} pendientes por devolver.`
            );
          }

          const newReturnedQty = roundQty(Number(targetItem.returnedQty) + line.quantity);
          await tx
            .update(remissionItems)
            .set({ returnedQty: String(newReturnedQty) })
            .where(eq(remissionItems.id, targetItem.id));

          await lockProductStockRows(tx, targetItem.productId);

          const batches = await tx
            .select()
            .from(productBatches)
            .where(eq(productBatches.productId, targetItem.productId));
          const targetBatch = batches.find((b) => b.id === targetItem.batchId);

          if (targetBatch) {
            const totalBefore = roundQty(
              batches.reduce((sum, b) => sum + Number(b.currentQty), 0)
            );
            const newBatchQty = roundQty(Number(targetBatch.currentQty) + line.quantity);
            const totalAfter = roundQty(totalBefore + line.quantity);

            await tx
              .update(productBatches)
              .set({ currentQty: String(newBatchQty) })
              .where(eq(productBatches.id, targetBatch.id));

            await tx.insert(inventoryLedger).values({
              productId: targetItem.productId,
              batchId: targetBatch.id,
              movementType: 'DEVOLUCION_PARCIAL',
              quantityDelta: String(line.quantity),
              balanceBefore: String(totalBefore),
              balanceAfter: String(totalAfter),
              referenceType: 'REMISION',
              referenceId: rem.id,
              referenceFolio: rem.folio,
              reason: `Devolución parcial por ${data.returnedByName}: ${data.reason}`,
              performedBy: user.id,
              performedByName: user.fullName,
            });
          }

          returnedLines.push({
            remissionItemId: targetItem.id,
            sku: targetItem.productSkuSnapshot,
            productName: targetItem.productNameSnapshot,
            unit: targetItem.unitSnapshot,
            lotNumber: targetItem.lotNumberSnapshot,
            quantityReturned: line.quantity,
          });
        }

        const [createdReturn] = await tx
          .insert(remissionReturns)
          .values({
            remissionId: rem.id,
            remissionFolio: rem.folio,
            returnedByName: data.returnedByName,
            reason: data.reason,
            receivedBy: user.id,
            receivedByName: user.fullName,
            itemsSnapshot: returnedLines,
          })
          .returning();

        await recordAudit(
          {
            action: 'REMISSION_RETURNED',
            entityType: 'REMISION',
            entityId: rem.id,
            entityLabel: rem.folio,
            actor: {
              userId: user.id,
              username: user.username,
              fullName: user.fullName,
              role: user.role,
            },
            ...meta,
            afterData: {
              folio: rem.folio,
              returnedByName: data.returnedByName,
              reason: data.reason,
              items: returnedLines,
            },
          },
          tx
        );

        return createdReturn;
      });

      return reply.status(201).send(result);
    }
  );

  app.get('/api/remissions/:id/pdf', { preHandler: [requireAuth] }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const { format, checks } = req.query as { format?: string; checks?: string };
    const validAreaIds = new Set<string>(REMISSION_AREA_FORMATS.map((f) => f.id));
    const pdfFormat =
      format === 'ticket80'
        ? 'ticket80'
        : format && validAreaIds.has(format)
          ? format
          : 'carta';
    const checkedBoxes = checks
      ? checks
          .split(',')
          .map((c) => c.trim())
          .filter(Boolean)
      : undefined;

    const db = getDb();
    const user = req.authUser!;

    const [rem] = await db.select().from(remissions).where(eq(remissions.id, id)).limit(1);
    if (!rem) {
      throw DomainError.notFound('NOT_FOUND', 'Remisión no encontrada.');
    }
    if (
      rem.status === 'ELIMINADA' &&
      !hasPermission(user.role, PERMISSIONS.REMISSION_VIEW_DELETED)
    ) {
      return reply.status(403).send({
        error: 'FORBIDDEN',
        message: 'Solo el Super Administrador puede descargar comprobantes de remisiones eliminadas.',
      });
    }

    const items = await db
      .select()
      .from(remissionItems)
      .where(eq(remissionItems.remissionId, id));

    const pdfBuffer = await generateRemissionPdf(
      {
        ...rem,
        items,
      },
      pdfFormat,
      checkedBoxes
    );

    reply.header('Content-Type', 'application/pdf');
    reply.header(
      'Content-Disposition',
      `inline; filename="${rem.folio}-${pdfFormat}.pdf"`
    );
    return reply.send(pdfBuffer);
  });

  app.get(
    '/api/remissions/operational-forms',
    { preHandler: [requireAuth] },
    async (req) => {
      const q = req.query as {
        formatId?: string;
        from?: string;
        to?: string;
        search?: string;
      };
      const db = getDb();
      const rows = await db
        .select()
        .from(operationalActas)
        .orderBy(desc(operationalActas.actaDate), desc(operationalActas.createdAt));

      const searchLower = q.search?.trim().toLowerCase() ?? '';
      const filtered = rows.filter((row) => {
        if (q.formatId && q.formatId !== 'ALL' && row.formatId !== q.formatId) return false;
        if (q.from && row.actaDate < q.from) return false;
        if (q.to && row.actaDate > q.to) return false;
        if (searchLower) {
          const hay = `${row.folio} ${row.location} ${row.summary} ${row.createdByName}`.toLowerCase();
          if (!hay.includes(searchLower)) return false;
        }
        return true;
      });

      return { items: filtered.slice(0, 100), total: filtered.length };
    }
  );

  app.post(
    '/api/remissions/operational-forms',
    { preHandler: [requireAuth] },
    async (req, reply) => {
      const payload = (req.body ?? {}) as OperationalActaPayload;
      const validIds = new Set<string>(OPERATIONAL_ACTA_FORMATS.map((f) => f.id));
      if (!payload.formatId || !validIds.has(payload.formatId)) {
        throw DomainError.badRequest('INVALID_FORMAT', 'Formato de acta operativa no válido.');
      }

      const db = getDb();
      const user = req.authUser!;
      const actaDate = payload.date?.trim() || new Date().toISOString().slice(0, 10);
      const year = actaDate.slice(0, 4);

      const PREFIX_MAP: Record<OperationalActaPayload['formatId'], string> = {
        GANADO_SALIDAS: 'SG',
        ACTA_VET_GANADO_ENFERMO: 'AV',
        ACTA_TRASLADO_GANADO: 'TG',
        ACTA_HOTELERIA_MAQUILA: 'HM',
        ACTA_TRASLADO_ALIMENTO: 'TA',
      };

      let folio = payload.folio?.trim() ?? '';
      if (!folio) {
        const prefix = `${PREFIX_MAP[payload.formatId]}-${year}-`;
        const existing = await db
          .select({ folio: operationalActas.folio })
          .from(operationalActas)
          .where(eq(operationalActas.formatId, payload.formatId));
        let maxSeq = 0;
        for (const r of existing) {
          if (r.folio.startsWith(prefix)) {
            const n = Number(r.folio.slice(prefix.length));
            if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
          }
        }
        folio = `${prefix}${String(maxSeq + 1).padStart(4, '0')}`;
      }

      const summaryParts = [
        payload.buyerName,
        payload.subject,
        payload.headCount ? `${payload.headCount} CBZ` : '',
        payload.netWeightKg ? `${payload.netWeightKg} kg` : '',
      ]
        .map((s) => s?.trim())
        .filter(Boolean);

      const finalPayload: OperationalActaPayload = { ...payload, folio, date: actaDate };

      const [created] = await db
        .insert(operationalActas)
        .values({
          folio,
          formatId: payload.formatId,
          actaDate,
          location: payload.location?.trim() || 'Finca El Paraíso',
          summary: summaryParts.join(' · '),
          payload: finalPayload,
          createdBy: user.id,
          createdByName: user.fullName,
        })
        .returning();

      return reply.status(201).send(created);
    }
  );

  app.get(
    '/api/remissions/operational-forms/:id/pdf',
    { preHandler: [requireAuth] },
    async (req, reply) => {
      const { id } = req.params as { id: string };
      const db = getDb();
      const [row] = await db
        .select()
        .from(operationalActas)
        .where(eq(operationalActas.id, id))
        .limit(1);
      if (!row) {
        throw DomainError.notFound('NOT_FOUND', 'Acta operativa no encontrada.');
      }

      const pdfBuffer = await generateOperationalActaPdf(row.payload as OperationalActaPayload);
      reply.header('Content-Type', 'application/pdf');
      reply.header('Content-Disposition', `inline; filename="${row.folio}.pdf"`);
      return reply.send(pdfBuffer);
    }
  );

  app.post(
    '/api/remissions/operational-forms/pdf',
    { preHandler: [requireAuth] },
    async (req, reply) => {
      const payload = (req.body ?? {}) as OperationalActaPayload;
      const validIds = new Set<string>(OPERATIONAL_ACTA_FORMATS.map((f) => f.id));
      if (!payload.formatId || !validIds.has(payload.formatId)) {
        throw DomainError.badRequest('INVALID_FORMAT', 'Formato de acta operativa no válido.');
      }

      const pdfBuffer = await generateOperationalActaPdf(payload);
      reply.header('Content-Type', 'application/pdf');
      reply.header(
        'Content-Disposition',
        `inline; filename="${payload.formatId}${payload.folio ? `-${payload.folio}` : ''}.pdf"`
      );
      return reply.send(pdfBuffer);
    }
  );
}
