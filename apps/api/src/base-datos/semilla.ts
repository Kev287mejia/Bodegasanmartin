import { count, eq } from 'drizzle-orm';
import { getDb, nextRemissionFolio, nextSiceRequisitionFolio } from './cliente.js';
import {
  farmDestinations,
  inventoryLedger,
  productBatches,
  products,
  remissionItems,
  remissions,
  siceRequisitionItems,
  siceRequisitions,
  users,
  warehouseLocations,
  warehouseZones,
} from './esquema.js';
import {
  INITIAL_DESTINATIONS,
  INITIAL_LOCATIONS,
  INITIAL_PRODUCTS,
  INITIAL_REQUESTING_AREAS,
  INITIAL_SICE_DEMO_REQUISITION,
  INITIAL_SUPPLIERS,
  INITIAL_ZONES,
} from './datos-semilla.js';
import { computeRemissionHash, hashPassword } from '../servicios/autenticacion.js';
import { recordAudit } from '../servicios/auditoria.js';

/**
 * Datos de ejemplo usando los 80 productos reales al corte 24/11/2026.
 * Solo se usa en pruebas automáticas o si se activa SEED_DEMO=true.
 */
async function seedDemoData(): Promise<boolean> {
  const db = getDb();
  const [{ total }] = await db.select({ total: count() }).from(users);
  if (Number(total) > 0) return false;

  const [superAdmin, admin, despachador] = await db
    .insert(users)
    .values([
      {
        username: 'superadmin',
        fullName: 'Ing. Roberto Mendoza',
        email: 'superadmin@carnessanmartin.com',
        passwordHash: hashPassword('SanMartin2026!'),
        role: 'SUPER_ADMIN',
        isActive: true,
      },
      {
        username: 'admin.bodega',
        fullName: 'Lic. Carla Morales',
        email: 'bodega.paraiso@carnessanmartin.com',
        passwordHash: hashPassword('Bodega2026!'),
        role: 'ADMIN',
        isActive: true,
      },
      {
        username: 'despacho.paraiso',
        fullName: 'José Antonio Rivas',
        email: 'despacho.paraiso@carnessanmartin.com',
        passwordHash: hashPassword('Despacho2026!'),
        role: 'DESPACHADOR',
        isActive: true,
      },
    ])
    .returning();

  const zones = await db
    .insert(warehouseZones)
    .values([...INITIAL_ZONES])
    .returning();
  const zoneByCode = new Map(zones.map((z) => [z.code, z]));

  const locations = await db
    .insert(warehouseLocations)
    .values(
      INITIAL_LOCATIONS.map((loc) => ({
        zoneId: zoneByCode.get(loc.zone)!.id,
        code: `${loc.zone}-${loc.aisle}-${loc.rack}-${loc.level}`,
        aisle: loc.aisle,
        rack: loc.rack,
        level: loc.level,
        bin: loc.bin,
        capacityNote: loc.note,
      }))
    )
    .returning();
  const locationByCode = new Map(locations.map((l) => [l.code, l]));
  const locationById = new Map(locations.map((l) => [l.id, l]));

  const destinations = await db
    .insert(farmDestinations)
    .values(
      INITIAL_REQUESTING_AREAS.map((area) => {
        const destMeta = INITIAL_DESTINATIONS.find((d) => d.code === area.code);
        return {
          code: area.code,
          name: area.name,
          supervisor: destMeta?.supervisor ?? '',
        };
      })
    )
    .returning();
  const destByCode = new Map(destinations.map((d) => [d.code, d]));
  const defaultSupplier = INITIAL_SUPPLIERS[INITIAL_SUPPLIERS.length - 1].name;

  const seededCatalog = new Map<
    string,
    {
      product: typeof products.$inferSelect;
      batches: Array<typeof productBatches.$inferSelect>;
    }
  >();

  for (const blueprint of INITIAL_PRODUCTS) {
    const location = locationByCode.get(blueprint.locCode)!;
    const referencePrice =
      blueprint.batches.length > 0
        ? blueprint.batches[blueprint.batches.length - 1].unitCost
        : 0;

    const [product] = await db
      .insert(products)
      .values({
        sku: blueprint.sku,
        barcode: blueprint.barcode,
        name: blueprint.name,
        description: blueprint.description,
        category: blueprint.category,
        unit: blueprint.unit,
        presentationUnit: blueprint.presentationUnit ?? blueprint.unit,
        presentationFactor: String(blueprint.presentationFactor ?? 1),
        unitPrice: String(referencePrice),
        minStock: String(blueprint.minStock),
        maxStock: String(blueprint.maxStock),
        defaultLocationId: location.id,
        requiresLotExpiry: blueprint.requiresLotExpiry,
        createdBy: admin.id,
      })
      .returning();

    let runningBalance = 0;
    const createdBatches: Array<typeof productBatches.$inferSelect> = [];

    for (const batchSpec of blueprint.batches) {
      const [batch] = await db
        .insert(productBatches)
        .values({
          productId: product.id,
          locationId: location.id,
          lotNumber: batchSpec.lot,
          expiryDate: batchSpec.expiryDate,
          initialQty: String(batchSpec.qty),
          currentQty: String(batchSpec.qty),
          unitCost: String(batchSpec.unitCost),
          supplier: batchSpec.supplier || defaultSupplier,
          documentRef: batchSpec.docRef,
          receivedBy: admin.id,
        })
        .returning();

      const balanceBefore = runningBalance;
      runningBalance += batchSpec.qty;

      await db.insert(inventoryLedger).values({
        productId: product.id,
        batchId: batch.id,
        movementType: 'ENTRADA',
        quantityDelta: String(batchSpec.qty),
        balanceBefore: String(balanceBefore),
        balanceAfter: String(runningBalance),
        referenceType: 'ENTRADA',
        referenceId: batch.id,
        referenceFolio: batchSpec.docRef,
        reason: `Inventario inicial — Proveedor: ${batchSpec.supplier}`,
        performedBy: admin.id,
        performedByName: admin.fullName,
      });

      createdBatches.push(batch);
    }

    seededCatalog.set(blueprint.sku, { product, batches: createdBatches });
  }

  const initialRemissions = [
    {
      dest: destByCode.get('SANIDAD')!,
      recipientName: 'Dr. Luis Fernando Castro',
      recipientIdDoc: '001-140585-0021K',
      notes: 'Jornada de desparasitación lote de novillos potrero #4.',
      issuer: despachador,
      lines: [
        { sku: 'F-0-3245', qty: 1500 },
        { sku: 'F-0-0318', qty: 400 },
      ],
      annulBySuperAdmin: false,
    },
    {
      dest: destByCode.get('POTREROS_NORTE')!,
      recipientName: 'Manuel Urbina',
      recipientIdDoc: '281-090878-0004M',
      notes: 'Entrega de aretes para identificación en potreros sector norte.',
      issuer: despachador,
      lines: [
        { sku: 'F-0-0042', qty: 100 },
        { sku: 'F-0-3121', qty: 100 },
      ],
      annulBySuperAdmin: false,
    },
    {
      dest: destByCode.get('CORRALES')!,
      recipientName: 'Francisco Zeledón',
      recipientIdDoc: '281-220190-0011P',
      notes: 'Reposición de marcadores — remisión duplicada por error de captura.',
      issuer: admin,
      lines: [{ sku: 'F-0-0084', qty: 4 }],
      annulBySuperAdmin: true,
    },
  ];

  for (const sample of initialRemissions) {
    const folio = await nextRemissionFolio();
    const issuedAt = new Date();
    const verificationHash = computeRemissionHash({
      folio,
      issuedAt: issuedAt.toISOString(),
      issuedBy: sample.issuer.username,
      recipientName: sample.recipientName,
      itemCount: sample.lines.length,
    });

    const [remission] = await db
      .insert(remissions)
      .values({
        folio,
        status: 'ACTIVA',
        destinationId: sample.dest.id,
        destinationLabel: `${sample.dest.code} · ${sample.dest.name}`,
        recipientName: sample.recipientName,
        recipientIdDoc: sample.recipientIdDoc,
        notes: sample.notes,
        issuedBy: sample.issuer.id,
        issuedByName: sample.issuer.fullName,
        issuedByRole: sample.issuer.role,
        issuedAt,
        verificationHash,
      })
      .returning();

    const insertedItems: Array<typeof remissionItems.$inferSelect> = [];

    for (const line of sample.lines) {
      const entry = seededCatalog.get(line.sku)!;
      const batch = entry.batches[0];
      const loc = locationById.get(batch.locationId)!;
      const before = Number(batch.currentQty);
      const after = before - line.qty;
      batch.currentQty = String(after);

      await db
        .update(productBatches)
        .set({ currentQty: String(after) })
        .where(eq(productBatches.id, batch.id));

      const [rItem] = await db
        .insert(remissionItems)
        .values({
          remissionId: remission.id,
          productId: entry.product.id,
          batchId: batch.id,
          productSkuSnapshot: entry.product.sku,
          productNameSnapshot: entry.product.name,
          unitSnapshot: entry.product.unit,
          lotNumberSnapshot: batch.lotNumber,
          expiryDateSnapshot: batch.expiryDate,
          locationCodeSnapshot: loc.code,
          quantity: String(line.qty),
          stockBefore: String(before),
          stockAfter: String(after),
        })
        .returning();

      insertedItems.push(rItem);

      await db.insert(inventoryLedger).values({
        productId: entry.product.id,
        batchId: batch.id,
        movementType: 'SALIDA',
        quantityDelta: String(-line.qty),
        balanceBefore: String(before),
        balanceAfter: String(after),
        referenceType: 'REMISION',
        referenceId: remission.id,
        referenceFolio: folio,
        reason: `Salida hacia ${sample.dest.name} — Retira: ${sample.recipientName}`,
        performedBy: sample.issuer.id,
        performedByName: sample.issuer.fullName,
      });
    }

    await recordAudit({
      action: 'REMISSION_ISSUED',
      entityType: 'REMISION',
      entityId: remission.id,
      entityLabel: folio,
      actor: {
        userId: sample.issuer.id,
        username: sample.issuer.username,
        fullName: sample.issuer.fullName,
        role: sample.issuer.role,
      },
      ipAddress: '192.168.10.24',
      userAgent: 'Terminal Bodega Finca El Paraíso',
      afterData: {
        folio,
        destination: remission.destinationLabel,
        recipientName: remission.recipientName,
        items: insertedItems.map((i) => ({
          sku: i.productSkuSnapshot,
          lot: i.lotNumberSnapshot,
          qty: Number(i.quantity),
        })),
      },
    });

    if (sample.annulBySuperAdmin) {
      const reason = 'Se emitió por duplicado; material reintegrado físicamente a Zona Z-FER.';
      for (const item of insertedItems) {
        const entry = seededCatalog.get(item.productSkuSnapshot)!;
        const batch = entry.batches.find((b) => b.id === item.batchId)!;
        const before = Number(batch.currentQty);
        const after = before + Number(item.quantity);
        batch.currentQty = String(after);

        await db
          .update(productBatches)
          .set({ currentQty: String(after) })
          .where(eq(productBatches.id, batch.id));

        await db.insert(inventoryLedger).values({
          productId: item.productId,
          batchId: item.batchId,
          movementType: 'REVERSION_ELIMINACION',
          quantityDelta: String(item.quantity),
          balanceBefore: String(before),
          balanceAfter: String(after),
          referenceType: 'REMISION',
          referenceId: remission.id,
          referenceFolio: folio,
          reason: `Reversión por eliminación de remisión (${folio}): ${reason}`,
          performedBy: superAdmin.id,
          performedByName: superAdmin.fullName,
        });
      }

      await db
        .update(remissions)
        .set({
          status: 'ELIMINADA',
          deletedBy: superAdmin.id,
          deletedByName: superAdmin.fullName,
          deletedAt: new Date(),
          deletionCategory: 'DUPLICIDAD_DOCUMENTO',
          deletionReason: reason,
          deletedSnapshot: { remission, items: insertedItems },
        })
        .where(eq(remissions.id, remission.id));

      await recordAudit({
        action: 'REMISSION_DELETED',
        entityType: 'REMISION',
        entityId: remission.id,
        entityLabel: folio,
        actor: {
          userId: superAdmin.id,
          username: superAdmin.username,
          fullName: superAdmin.fullName,
          role: superAdmin.role,
        },
        ipAddress: '192.168.10.5',
        userAgent: 'Consola Super Admin — Carnes San Martín',
        beforeData: { status: 'ACTIVA', folio },
        afterData: {
          status: 'ELIMINADA',
          folio,
          deletionCategory: 'DUPLICIDAD_DOCUMENTO',
          deletionReason: reason,
          revertedItems: insertedItems.length,
        },
      });
    }
  }

  const reqSeq = await nextSiceRequisitionFolio();
  const [seedReq] = await db
    .insert(siceRequisitions)
    .values({
      folio: reqSeq.folio,
      requesterCode: INITIAL_SICE_DEMO_REQUISITION.requesterCode,
      requesterName: INITIAL_SICE_DEMO_REQUISITION.requesterName,
      areaCode: INITIAL_SICE_DEMO_REQUISITION.areaCode,
      areaName: INITIAL_SICE_DEMO_REQUISITION.areaName,
      corralCode: INITIAL_SICE_DEMO_REQUISITION.corralCode,
      sourceSystem: 'SICE_DESKTOP',
      status: 'PENDIENTE',
      notes: INITIAL_SICE_DEMO_REQUISITION.notes,
    })
    .returning();

  await db.insert(siceRequisitionItems).values(
    INITIAL_SICE_DEMO_REQUISITION.items.map((item) => {
      const prod = seededCatalog.get(item.sku)!.product;
      return {
        requisitionId: seedReq.id,
        productId: prod.id,
        productSku: prod.sku,
        productNameSnapshot: prod.name,
        baseUnitSnapshot: prod.unit,
        presentationUnitSnapshot: prod.presentationUnit,
        presentationFactorSnapshot: prod.presentationFactor,
        requestedQtyBase: String(item.requestedQtyBase),
        dispatchedQtyBase: '0',
        lineNote: item.lineNote,
      };
    })
  );

  await recordAudit({
    action: 'REQUISITION_CREATED',
    entityType: 'SICE_REQUISITION',
    entityId: String(seedReq.id),
    entityLabel: `${seedReq.folio} · ${INITIAL_SICE_DEMO_REQUISITION.areaName}`,
    actor: {
      userId: admin.id,
      username: INITIAL_SICE_DEMO_REQUISITION.requesterCode,
      fullName: INITIAL_SICE_DEMO_REQUISITION.requesterName,
      role: 'ADMIN',
    },
    ipAddress: '192.168.10.42',
    userAgent: 'SICE Desktop · Módulo Bodega Veterinaria - Sanidad',
    afterData: {
      folio: seedReq.folio,
      status: 'PENDIENTE',
      areaCode: INITIAL_SICE_DEMO_REQUISITION.areaCode,
      corralCode: INITIAL_SICE_DEMO_REQUISITION.corralCode,
      items: INITIAL_SICE_DEMO_REQUISITION.items.map((item) => ({
        sku: item.sku,
        requestedQtyBase: item.requestedQtyBase,
        unit: seededCatalog.get(item.sku)!.product.unit,
      })),
    },
  });

  return true;
}

/**
 * Arranque limpio para producción:
 * - Conserva catálogo de productos, lotes y remisiones en cero (0).
 * - Crea el usuario Super Administrador inicial si no existen usuarios.
 * - Crea las 6 zonas/estantes/destinos base de Finca El Paraíso si la estructura física está vacía.
 */
export async function seedIfEmpty(): Promise<boolean> {
  if (process.env.SEED_DEMO === 'true') return seedDemoData();

  const db = getDb();
  let createdSomething = false;

  const [{ total: usersTotal }] = await db.select({ total: count() }).from(users);
  if (Number(usersTotal) === 0) {
    await db.insert(users).values({
      username: (process.env.INITIAL_ADMIN_USER ?? 'administrador').trim().toLowerCase(),
      fullName: process.env.INITIAL_ADMIN_NAME ?? 'Administrador del Sistema',
      email: null,
      passwordHash: hashPassword(process.env.INITIAL_ADMIN_PASSWORD ?? 'Cambiar2026!'),
      role: 'SUPER_ADMIN',
      isActive: true,
    });
    createdSomething = true;
  }

  const [{ total: zonesTotal }] = await db.select({ total: count() }).from(warehouseZones);
  if (Number(zonesTotal) === 0) {
    const zones = await db
      .insert(warehouseZones)
      .values([...INITIAL_ZONES])
      .returning();
    const zoneByCode = new Map(zones.map((z) => [z.code, z]));

    await db.insert(warehouseLocations).values(
      INITIAL_LOCATIONS.map((loc) => ({
        zoneId: zoneByCode.get(loc.zone)!.id,
        code: `${loc.zone}-${loc.aisle}-${loc.rack}-${loc.level}`,
        aisle: loc.aisle,
        rack: loc.rack,
        level: loc.level,
        bin: loc.bin,
        capacityNote: loc.note,
      }))
    );
    createdSomething = true;
  }

  const [{ total: destTotal }] = await db.select({ total: count() }).from(farmDestinations);
  if (Number(destTotal) === 0) {
    await db.insert(farmDestinations).values(
      INITIAL_REQUESTING_AREAS.map((area) => {
        const destMeta = INITIAL_DESTINATIONS.find((d) => d.code === area.code);
        return {
          code: area.code,
          name: area.name,
          supervisor: destMeta?.supervisor ?? '',
        };
      })
    );
    createdSomething = true;
  }

  return createdSomething;
}