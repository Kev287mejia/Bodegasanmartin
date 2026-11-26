import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sql } from 'drizzle-orm';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const testDataDir = path.resolve(__dirname, '../../data/pgdata-e2e-test');

function getSessionCookie(res: { headers: Record<string, unknown> }): string {
  const sc = res.headers['set-cookie'];
  const first = Array.isArray(sc) ? String(sc[0]) : String(sc ?? '');
  return first.split(';')[0];
}

async function run() {
  process.env.DB_DRIVER = 'pglite';
process.env.SEED_DEMO = 'true';
  process.env.PGLITE_DATA_DIR = 'memory://';

  console.log('[E2E] Inicializando servidor Fastify + PostgreSQL (PGlite)...');
  // Carga dinámica posterior a las variables de entorno de prueba
  const { buildServer } = await import('../server.js');
  const { closeDatabase, getDb } = await import('../base-datos/cliente.js');

  const { app } = await buildServer();
  console.log('[E2E] Servidor y seed cargados. Ejecutando 10 pruebas críticas...');

  try {
    // 1. Verificar trigger de inmutabilidad en audit_logs
    const db = getDb();
    let triggerBlocked = false;
    try {
      await db.execute(sql`DELETE FROM audit_logs`);
    } catch (err) {
      triggerBlocked = String(err).includes('inmutable');
    }
    assert.equal(triggerBlocked, true, 'El trigger PostgreSQL debe bloquear DELETE en audit_logs');

    // 2. Login de los 3 roles
    const loginSuper = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { username: 'superadmin', password: 'SanMartin2026!' },
    });
    assert.equal(loginSuper.statusCode, 200, 'Login Super Admin falló');
    const superCookie = getSessionCookie(loginSuper);

    const loginAdmin = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { username: 'admin.bodega', password: 'Bodega2026!' },
    });
    assert.equal(loginAdmin.statusCode, 200, 'Login Admin falló');
    const adminCookie = getSessionCookie(loginAdmin);

    const loginDesp = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { username: 'despacho.paraiso', password: 'Despacho2026!' },
    });
    assert.equal(loginDesp.statusCode, 200, 'Login Despachador falló');
    const despCookie = getSessionCookie(loginDesp);

    // 3. Validar restricciones RBAC
    const despUsersAttempt = await app.inject({
      method: 'GET',
      url: '/api/users',
      headers: { cookie: despCookie },
    });
    assert.equal(despUsersAttempt.statusCode, 403, 'Despachador no debe acceder a /api/users');

    const adminUsersAttempt = await app.inject({
      method: 'GET',
      url: '/api/users',
      headers: { cookie: adminCookie },
    });
    assert.equal(adminUsersAttempt.statusCode, 403, 'Admin no debe acceder a /api/users');

    const adminAuditAttempt = await app.inject({
      method: 'GET',
      url: '/api/audit',
      headers: { cookie: adminCookie },
    });
    assert.equal(
      adminAuditAttempt.statusCode,
      403,
      'Admin NO debe acceder a /api/audit (exclusivo de Super Admin)'
    );

    const despAuditAttempt = await app.inject({
      method: 'GET',
      url: '/api/audit',
      headers: { cookie: despCookie },
    });
    assert.equal(despAuditAttempt.statusCode, 403, 'Despachador no debe acceder a /api/audit');

    // 4. Obtener inventario y destinos para probar salida FEFO
    const invRes = await app.inject({
      method: 'GET',
      url: '/api/inventory/products',
      headers: { cookie: despCookie },
    });
    assert.equal(invRes.statusCode, 200);
    const invJson = invRes.json() as {
      items: Array<{
        id: string;
        sku: string;
        usableStock: number;
        totalStock: number;
      }>;
    };
    const adeler = invJson.items.find((p) => p.sku === 'F-0-3245') as {
      id: string;
      sku: string;
      usableStock: number;
      totalStock: number;
      presentationFactor?: number;
    } | undefined;
    assert.ok(adeler, 'Debe existir F-0-3245 (ADELER FRASCO 500 ML) en el seed');
    assert.equal(invJson.items.length, 80, 'El catálogo inicial debe contener los 80 productos reales');
    const ascrub = invJson.items.find((p) => p.sku === 'F-0-0129') as {
      totalStock: number;
      presentationFactor?: number;
    } | undefined;
    assert.ok(ascrub && Math.abs(ascrub.totalStock - 30.28) < 0.001, 'ASCRUB debe conservar decimales 30.28 LTS');
    assert.ok(Math.abs((ascrub.presentationFactor ?? 0) - 3.785) < 0.001, 'ASCRUB debe conservar factor 3.785');
    const soda = invJson.items.find((p) => p.sku === 'F-0-2009');
    assert.ok(soda && Math.abs(soda.totalStock - 86.56) < 0.001, 'SODA CAUSTICA debe conservar decimales 86.56 KG');

    const initialStock = adeler.totalStock;
    const adelerFactor = adeler.presentationFactor ?? 500;

    const whRes = await app.inject({
      method: 'GET',
      url: '/api/warehouse/overview',
      headers: { cookie: despCookie },
    });
    const whJson = whRes.json() as { destinations: Array<{ id: string }> };
    const destId = whJson.destinations[0].id;

    // 5. Despachador emite una remisión de salida (FEFO automático + observación por producto)
    const createRem = await app.inject({
      method: 'POST',
      url: '/api/remissions',
      headers: { cookie: despCookie },
      payload: {
        destinationId: destId,
        recipientName: 'Carlos Alberto Ríos',
        recipientIdDoc: '281-110288-0005T',
        notes: 'Prueba E2E despacho FEFO',
        items: [{ productId: adeler.id, quantity: 1500, itemNote: 'Lote manga norte' }],
      },
    });
    assert.equal(createRem.statusCode, 201, `Creación de remisión falló: ${createRem.body}`);
    const rem = createRem.json() as {
      id: string;
      folio: string;
      issuedByName: string;
      items: Array<{ id: string; lotNumberSnapshot: string }>;
    };
    assert.equal(rem.issuedByName, 'José Antonio Rivas');
    assert.equal(
      rem.items[0].lotNumberSnapshot,
      'LOTE-APERTURA-20261124',
      'FEFO debe escoger primero el lote más próximo a vencer'
    );

    // 5b. Devolución parcial de 500 ML antes de eliminar la remisión (prueba contabilidad neta!)
    const partialRet = await app.inject({
      method: 'POST',
      url: `/api/remissions/${rem.id}/returns`,
      headers: { cookie: despCookie },
      payload: {
        returnedByName: 'Carlos Alberto Ríos',
        reason: 'Sobrante de jornada sin abrir',
        items: [{ remissionItemId: rem.items[0].id, quantity: 500 }],
      },
    });
    assert.equal(partialRet.statusCode, 201, `Devolución parcial falló: ${partialRet.body}`);

    // 6. Probar generación de PDF Carta y Ticket 80mm
    const pdfCarta = await app.inject({
      method: 'GET',
      url: `/api/remissions/${rem.id}/pdf?format=carta`,
      headers: { cookie: despCookie },
    });
    assert.equal(pdfCarta.statusCode, 200);
    assert.equal(pdfCarta.headers['content-type'], 'application/pdf');
    assert.equal(pdfCarta.rawPayload.subarray(0, 5).toString(), '%PDF-');
    assert.ok(pdfCarta.rawPayload.length > 5000, 'PDF Carta debe incluir logo y QR');

    const pdfTicket = await app.inject({
      method: 'GET',
      url: `/api/remissions/${rem.id}/pdf?format=ticket80`,
      headers: { cookie: despCookie },
    });
    assert.equal(pdfTicket.statusCode, 200);
    assert.equal(pdfTicket.headers['content-type'], 'application/pdf');
    assert.equal(pdfTicket.rawPayload.subarray(0, 5).toString(), '%PDF-');
    assert.ok(pdfTicket.rawPayload.length > 5000, 'PDF Ticket 80mm debe incluir logo y QR');

    // 7. Admin NO puede eliminar remisiones (403)
    const adminDeleteAttempt = await app.inject({
      method: 'DELETE',
      url: `/api/remissions/${rem.id}`,
      headers: { cookie: adminCookie },
      payload: { category: 'ERROR_CAPTURA', reason: 'Intento no autorizado desde Admin' },
    });
    assert.equal(adminDeleteAttempt.statusCode, 403, 'Admin NO debe poder eliminar remisiones');

    // 8. SUPER ADMIN elimina remisión y el stock se revierte exactamente al valor inicial
    const superDelete = await app.inject({
      method: 'DELETE',
      url: `/api/remissions/${rem.id}`,
      headers: { cookie: superCookie },
      payload: {
        category: 'DEVOLUCION_TOTAL',
        reason: 'Prueba E2E: devolución íntegra a bodega con reversión de Kardex',
      },
    });
    assert.equal(superDelete.statusCode, 200, `Eliminación Super Admin falló: ${superDelete.body}`);

    const invAfter = await app.inject({
      method: 'GET',
      url: '/api/inventory/products',
      headers: { cookie: superCookie },
    });
    const adelerAfter = (invAfter.json() as typeof invJson).items.find(
      (p) => p.sku === 'F-0-3245'
    )!;
    assert.equal(
      adelerAfter.totalStock,
      initialStock,
      'El stock debe volver exactamente a su saldo anterior tras eliminar la remisión'
    );

    // 9. Verificar que el PDF de remisión eliminada también se genera con marca de anulación
    const pdfAnnulled = await app.inject({
      method: 'GET',
      url: `/api/remissions/${rem.id}/pdf?format=carta`,
      headers: { cookie: superCookie },
    });
    assert.equal(pdfAnnulled.statusCode, 200);
    assert.equal(pdfAnnulled.rawPayload.subarray(0, 5).toString(), '%PDF-');

    // 10. Verificar auditoría forense contiene tanto REMISSION_ISSUED como REMISSION_DELETED
    const auditRes = await app.inject({
      method: 'GET',
      url: '/api/audit',
      headers: { cookie: superCookie },
    });
    assert.equal(auditRes.statusCode, 200);
    const auditJson = auditRes.json() as {
      items: Array<{ action: string; entityLabel: string }>;
    };
    assert.ok(
      auditJson.items.some((a) => a.action === 'REMISSION_ISSUED' && a.entityLabel === rem.folio),
      'Auditoría debe registrar la salida emitida'
    );
    assert.ok(
      auditJson.items.some((a) => a.action === 'REMISSION_DELETED' && a.entityLabel === rem.folio),
      'Auditoría debe registrar la eliminación por Super Admin'
    );

    // 11. Baja formal de lote vencido (ingresar un lote vencido de prueba y darle baja)
    const expEntryRes = await app.inject({
      method: 'POST',
      url: '/api/inventory/entries',
      headers: { cookie: adminCookie },
      payload: {
        productId: adeler.id,
        lotNumber: 'LOTE-VENC-E2E',
        expiryDate: '2025-01-15',
        entryMode: 'BASE',
        quantity: 250,
        supplier: 'Proveedor E2E',
        documentRef: 'FAC-E2E-VENC',
      },
    });
    assert.equal(expEntryRes.statusCode, 201, `Ingreso lote vencido E2E falló: ${expEntryRes.body}`);
    const invFull = await app.inject({
      method: 'GET',
      url: '/api/inventory/products',
      headers: { cookie: adminCookie },
    });
    const adelerFull = (invFull.json() as { items: Array<{ sku: string; batches: Array<{ id: string; lotNumber: string; currentQty: number }> }> }).items.find(
      (p) => p.sku === 'F-0-3245'
    );
    const expiredBatch = adelerFull?.batches.find((b) => b.lotNumber === 'LOTE-VENC-E2E');
    assert.ok(expiredBatch, 'Debe existir lote vencido LOTE-VENC-E2E');
    const woRes = await app.inject({
      method: 'POST',
      url: '/api/inventory/write-offs',
      headers: { cookie: adminCookie },
      payload: {
        batchId: expiredBatch.id,
        quantity: expiredBatch.currentQty,
        category: 'VENCIMIENTO',
        reason: 'Prueba E2E: descarte controlado de lote vencido',
      },
    });
    assert.equal(woRes.statusCode, 200, `Baja por vencimiento falló: ${woRes.body}`);

    // 12. Préstamo y devolución de herramienta
    const loanRes = await app.inject({
      method: 'POST',
      url: '/api/tools/loans',
      headers: { cookie: despCookie },
      payload: {
        toolName: 'Motosierra Stihl MS-382',
        serialOrTag: 'HER-MOT-01',
        quantity: 1,
        borrowerName: 'Manuel Urbina',
        destinationId: destId,
        expectedReturnDate: '2026-12-01',
      },
    });
    assert.equal(loanRes.statusCode, 201, `Préstamo herramienta falló: ${loanRes.body}`);
    const loan = loanRes.json() as { id: string };
    const loanRet = await app.inject({
      method: 'POST',
      url: `/api/tools/loans/${loan.id}/return`,
      headers: { cookie: despCookie },
      payload: { conditionIn: 'Devuelta limpia y completa' },
    });
    assert.equal(loanRet.statusCode, 200);

    // 13. Importación masiva CSV/Excel
    const importRes = await app.inject({
      method: 'POST',
      url: '/api/inventory/import',
      headers: { cookie: adminCookie },
      payload: {
        rows: [
          {
            sku: 'IMP-TEST-01',
            name: 'Producto Importado E2E',
            category: 'FERRETERIA_Y_CERCAS',
            unit: 'UND',
            minStock: 2,
            maxStock: 20,
            locationCode: 'Z-FER-P05-E02-N2',
            requiresLotExpiry: false,
            initialStock: 10,
            lotNumber: 'IMP-L1',
          },
        ],
      },
    });
    assert.equal(importRes.statusCode, 201, `Importación masiva falló: ${importRes.body}`);

    // 14. Reportes, Hoja de Conteo Físico PDF y Respaldo JSON (exclusivo Super Admin)
    const repRes = await app.inject({
      method: 'GET',
      url: '/api/reports/overview',
      headers: { cookie: adminCookie },
    });
    assert.equal(repRes.statusCode, 200);

    const countPdf = await app.inject({
      method: 'GET',
      url: '/api/reports/count-sheet.pdf',
      headers: { cookie: adminCookie },
    });
    assert.equal(countPdf.statusCode, 200);
    assert.equal(countPdf.rawPayload.subarray(0, 5).toString(), '%PDF-');

    const adminBackupDenied = await app.inject({
      method: 'GET',
      url: '/api/reports/backup.json',
      headers: { cookie: adminCookie },
    });
    assert.equal(adminBackupDenied.statusCode, 403, 'Solo Super Admin puede descargar respaldo');

    const superBackup = await app.inject({
      method: 'GET',
      url: '/api/reports/backup.json',
      headers: { cookie: superCookie },
    });
    assert.equal(superBackup.statusCode, 200);

    // 15. Precios por unidad y consolidado financiero en US$ (oculto a Despachador)
    const despWhRes = await app.inject({
      method: 'GET',
      url: '/api/warehouse/overview',
      headers: { cookie: despCookie },
    });
    assert.equal(despWhRes.statusCode, 200);
    const despWhJson = despWhRes.json() as {
      valuation: unknown;
      zones: Array<{ totalValue: unknown; products: Array<{ unitPrice: unknown }> }>;
    };
    assert.equal(despWhJson.valuation, null, 'Despachador NO debe ver valorización financiera');
    assert.equal(
      despWhJson.zones[0].totalValue,
      null,
      'Despachador NO debe ver monto en dinero por zona'
    );

    const despPriceDenied = await app.inject({
      method: 'PATCH',
      url: `/api/inventory/products/${adeler.id}/price`,
      headers: { cookie: despCookie },
      payload: { unitPrice: 30 },
    });
    assert.equal(despPriceDenied.statusCode, 403, 'Despachador NO debe editar precios');

    const adminWhBefore = await app.inject({
      method: 'GET',
      url: '/api/warehouse/overview',
      headers: { cookie: adminCookie },
    });
    assert.equal(adminWhBefore.statusCode, 200);
    const whValBefore = (
      adminWhBefore.json() as { valuation: { totalWarehouseValue: number } | null }
    ).valuation;
    assert.ok(
      whValBefore && whValBefore.totalWarehouseValue > 0,
      'Admin debe ver consolidado financiero en dólares > 0'
    );

    const priceUpdate = await app.inject({
      method: 'PATCH',
      url: `/api/inventory/products/${adeler.id}/price`,
      headers: { cookie: adminCookie },
      payload: { unitPrice: 30.5, syncActiveBatches: true },
    });
    assert.equal(priceUpdate.statusCode, 200, `Actualización de precio falló: ${priceUpdate.body}`);
    const priceUpdatedJson = priceUpdate.json() as {
      unitPrice: number;
      totalStock: number;
      totalValue: number;
    };
    assert.equal(priceUpdatedJson.unitPrice, 30.5);
    assert.equal(
      priceUpdatedJson.totalValue,
      Number(((priceUpdatedJson.totalStock / adelerFactor) * 30.5).toFixed(2))
    );

    const auditAfterPrice = await app.inject({
      method: 'GET',
      url: '/api/audit?action=PRODUCT_PRICE_UPDATED',
      headers: { cookie: superCookie },
    });
    assert.equal(auditAfterPrice.statusCode, 200);
    assert.ok(
      (auditAfterPrice.json() as { total: number }).total >= 1,
      'Auditoría debe registrar PRODUCT_PRICE_UPDATED'
    );

    // 16. FLUJO COMPLETO SICE DESKTOP <-> BODEGA VIRTUAL (Conversión 4 frascos x 500 ML = +2000 ML, Requisa 1000 ML Manejo, Despacho FEFO, Parcial 600 ML y Reversión DEVOLUCION_REQUISA)
    const entryPresRes = await app.inject({
      method: 'POST',
      url: '/api/inventory/entries',
      headers: { cookie: adminCookie },
      payload: {
        productId: adeler.id,
        lotNumber: 'ADE-COMPRA-4X500',
        expiryDate: '2026-12-20',
        entryMode: 'PRESENTATION',
        quantity: 4, // 4 frascos x 500 ML = +2,000 ML
        supplier: 'VetAgro Centroamérica',
        documentRef: 'FAC-SICE-001',
      },
    });
    assert.equal(entryPresRes.statusCode, 201, `Entrada por presentación falló: ${entryPresRes.body}`);
    const entryPresJson = entryPresRes.json() as {
      effectiveQtyBase: number;
      balanceBefore: number;
      balanceAfter: number;
    };
    assert.equal(entryPresJson.effectiveQtyBase, 2000, '4 frascos x 500 ML deben sumar +2,000 ML');
    const stockAfterPurchase = entryPresJson.balanceAfter;

    // 16b. Jefe de Área de Manejo solicita 1,000 ML desde SICE Desktop -> PENDIENTE (sin descontar aún stock físico)
    const reqCreateRes = await app.inject({
      method: 'POST',
      url: '/api/sice/requisitions',
      headers: { cookie: adminCookie },
      payload: {
        requesterCode: 'jefe.manejo',
        requesterName: 'Jefe de Área de Manejo',
        areaCode: 'MANEJO',
        areaName: 'Área de Manejo Ganadero',
        corralCode: 'COR-12',
        sourceSystem: 'SICE_DESKTOP',
        notes: 'Solicitud E2E 1,000 ML para Manejo',
        items: [{ productSku: 'F-0-3245', requestedQtyBase: 1000 }],
      },
    });
    assert.equal(reqCreateRes.statusCode, 201, `Creación requisa SICE falló: ${reqCreateRes.body}`);
    const createdReq = reqCreateRes.json() as {
      id: number;
      folio: string;
      status: string;
      items: Array<{ id: number; requestedQtyBase: number }>;
    };
    assert.equal(createdReq.status, 'PENDIENTE');

    // Verificar que en estado PENDIENTE el stock físico NO se descontó, pero el Stock Comprometido sí aumentó
    const availPendingRes = await app.inject({
      method: 'GET',
      url: '/api/sice/availability?q=F-0-3245',
      headers: { cookie: despCookie },
    });
    const availItem = (
      availPendingRes.json() as {
        items: Array<{ totalStockBase: number; committedStockBase: number }>;
      }
    ).items[0];
    assert.equal(
      availItem.totalStockBase,
      stockAfterPurchase,
      'En estado PENDIENTE no debe descontarse aún del stock físico'
    );
    assert.ok(
      availItem.committedStockBase >= 1000,
      'El stock comprometido debe incluir los 1,000 ML pendientes'
    );

    // 16c. Responsable de Almacén consulta lotes FEFO y despacha primero entrega parcial de 600 ML (de 1,000 ML pedidos)
    const fefoRes = await app.inject({
      method: 'GET',
      url: '/api/sice/products/F-0-3245/lots-fefo',
      headers: { cookie: despCookie },
    });
    const fefoLots = (fefoRes.json() as { lots: Array<{ batchId: string; lotNumber: string }> })
      .lots;
    assert.equal(
      fefoLots[0].lotNumber,
      'ADE-COMPRA-4X500',
      'Orden FEFO debe sugerir primero el lote más próximo a vencer'
    );

    const dispatchPartialRes = await app.inject({
      method: 'POST',
      url: `/api/sice/requisitions/${createdReq.id}/dispatch`,
      headers: { cookie: despCookie },
      payload: {
        dispatchNotes: 'Entrega parcial inicial de 600 ML',
        allocations: [
          {
            detailId: createdReq.items[0].id,
            batchId: fefoLots[0].batchId,
            dispatchedQtyBase: 600,
          },
        ],
      },
    });
    assert.equal(
      dispatchPartialRes.statusCode,
      200,
      `Despacho parcial falló: ${dispatchPartialRes.body}`
    );
    assert.equal((dispatchPartialRes.json() as { status: string }).status, 'PARCIAL');

    // Completar los 400 ML restantes para llegar a los 1,000 ML -> estado pasa a DESPACHADA y descuenta -1,000 ML exactos
    const dispatchRemRes = await app.inject({
      method: 'POST',
      url: `/api/sice/requisitions/${createdReq.id}/dispatch`,
      headers: { cookie: despCookie },
      payload: {
        dispatchNotes: 'Completando 400 ML restantes a Manejo',
        allocations: [
          {
            detailId: createdReq.items[0].id,
            batchId: fefoLots[0].batchId,
            dispatchedQtyBase: 400,
          },
        ],
      },
    });
    assert.equal(dispatchRemRes.statusCode, 200);
    assert.equal((dispatchRemRes.json() as { status: string }).status, 'DESPACHADA');

    const availAfterDispatch = (
      (
        await app.inject({
          method: 'GET',
          url: '/api/sice/availability?q=F-0-3245',
          headers: { cookie: despCookie },
        })
      ).json() as { items: Array<{ totalStockBase: number }> }
    ).items[0];
    assert.equal(
      availAfterDispatch.totalStockBase,
      stockAfterPurchase - 1000,
      'El stock físico debe descontar exactamente 1,000 ML tras despachar a Manejo'
    );

    // 16d. Anulación controlada -> genera movimiento inverso DEVOLUCION_REQUISA reintegrando +1,000 ML al mismo lote sin borrar Kardex
    const cancelReqRes = await app.inject({
      method: 'POST',
      url: `/api/sice/requisitions/${createdReq.id}/cancel`,
      headers: { cookie: adminCookie },
      payload: {
        reason: 'Prueba E2E: reversión autorizada con reintegro DEVOLUCION_REQUISA al lote original',
      },
    });
    assert.equal(cancelReqRes.statusCode, 200, `Anulación requisa falló: ${cancelReqRes.body}`);

    const kardexRes = await app.inject({
      method: 'GET',
      url: `/api/inventory/products/${adeler.id}/kardex`,
      headers: { cookie: adminCookie },
    });
    const kardexLedger = (
      kardexRes.json() as {
        ledger: Array<{ movementType: string; referenceFolio: string; quantityDelta: number }>;
      }
    ).ledger;
    assert.ok(
      kardexLedger.some(
        (m) => m.movementType === 'SALIDA_REQUISA' && m.referenceFolio === createdReq.folio
      ),
      'El Kardex debe conservar inmutable el registro SALIDA_REQUISA'
    );
    assert.ok(
      kardexLedger.some(
        (m) => m.movementType === 'DEVOLUCION_REQUISA' && m.referenceFolio === createdReq.folio
      ),
      'El Kardex debe registrar el movimiento inverso DEVOLUCION_REQUISA'
    );

    const availAfterCancel = (
      (
        await app.inject({
          method: 'GET',
          url: '/api/sice/availability?q=F-0-3245',
          headers: { cookie: despCookie },
        })
      ).json() as { items: Array<{ totalStockBase: number }> }
    ).items[0];
    assert.equal(
      availAfterCancel.totalStockBase,
      stockAfterPurchase,
      'La anulación controlada debe reintegrar exactamente los 1,000 ML al inventario'
    );

    // 17. Verificar traductor SQL PostgreSQL -> MySQL para DB_DRIVER=mysql
    const { convertirPlaceholdersPgAMySql } = await import('../base-datos/adaptador-mysql.js');
    const sampleDate = new Date('2026-11-25T16:30:00.000Z');
    const converted = convertirPlaceholdersPgAMySql(
      'SELECT * FROM "users" WHERE "username" = $1 AND "created_at" <= $2 AND "notes" = \'$1\'',
      ['administrador', sampleDate]
    );
    assert.equal(
      converted.sql,
      'SELECT * FROM "users" WHERE "username" = ? AND "created_at" <= ? AND "notes" = \'$1\''
    );
    assert.deepEqual(converted.values, ['administrador', '2026-11-25 16:30:00.000']);

    console.log('===================================================================');
    console.log('  VERIFICACIÓN E2E EXITOSA (17/17 PRUEBAS CRÍTICAS APROBADAS)');
    console.log('  - Trigger inmutabilidad SQL audit_logs : OK');
    console.log('  - RBAC 3 roles + Auditoría y Precios protegidos: OK');
    console.log(`  - Salida FEFO + Devolución parcial + Reversión neta (${rem.folio}): OK`);
    console.log(`  - Sincronización SICE <-> Almacén (4x500ML=+2000ML, Requisa ${createdReq.folio} 1000ML Manejo, Parcial/Total FEFO y DEVOLUCION_REQUISA): OK`);
    console.log(`  - PDF Carta (${pdfCarta.rawPayload.length}b), 80mm (${pdfTicket.rawPayload.length}b) y Conteo Físico (${countPdf.rawPayload.length}b): OK`);
    console.log(`  - Valorización US$ por zona + actualización precio (${priceUpdatedJson.totalValue.toFixed(2)}): OK`);
    console.log('  - Traductor de consultas MySQL 8.4/9.x: OK');
    console.log('===================================================================');
  } finally {
    await app.close();
    await closeDatabase();
    fs.rmSync(testDataDir, { recursive: true, force: true });
  }
}

run().catch((err) => {
  console.error('[E2E FAILED]', err);
  process.exit(1);
});
