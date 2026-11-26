/**
 * Carga el inventario real de apertura (archivo SQL de migración de DBSICEV2)
 * en la base local de la bodega: productos, un lote de apertura y su entrada en el historial.
 *
 * Uso (desde apps/api, con la API detenida):
 *   npx tsx src/db/import-inventario-inicial.ts --file="ruta\archivo.sql" [--usuario=kevin.mejia] [--simular]
 *
 * Es seguro repetirlo: los productos que ya existen se omiten.
 */
import { readFileSync } from 'node:fs';
import { eq } from 'drizzle-orm';
import { PRODUCT_UNITS, type ProductCategory, type ProductUnit } from '@sanmartin/shared';
import { closeDatabase, getDb, initDatabase } from './cliente.js';
import {
  inventoryLedger,
  productBatches,
  products,
  users,
  warehouseLocations,
  warehouseZones,
} from './esquema.js';
import { recordAudit } from '../servicios/auditoria.js';

interface FilaInventario {
  codigo: string;
  nombre: string;
  categoriaOrigen: string;
  unidadBase: string;
  unidadPresentacion: string;
  factor: number;
  minimo: number;
  saldo: number;
  observacion: string;
}

const CATEGORIAS: Record<string, ProductCategory> = {
  MEDICAMENTOS: 'FARMACIA_VETERINARIA',
  BIOLOGICOS: 'FARMACIA_VETERINARIA',
  TOPICOS: 'FARMACIA_VETERINARIA',
  IMPLANTES: 'FARMACIA_VETERINARIA',
  QUIMICOS: 'AGROQUIMICOS',
  DESCARTABLES: 'INSUMOS_GENERALES_EPP',
  ARETES: 'INSUMOS_GENERALES_EPP',
  INSUMOS: 'INSUMOS_GENERALES_EPP',
  EQUIPOS: 'FERRETERIA_Y_CERCAS',
  HERRERIA: 'FERRETERIA_Y_CERCAS',
};

/** Categorías de origen cuyos productos sí llevan fecha de vencimiento. */
const CON_VENCIMIENTO = new Set(['MEDICAMENTOS', 'BIOLOGICOS', 'TOPICOS', 'IMPLANTES', 'QUIMICOS']);

const UNIDADES: Record<string, ProductUnit> = {
  FCO: 'FRASCO',
  DS: 'DOSIS',
  GAL: 'GALON',
  GALO: 'GALON',
  LTS: 'LITRO',
};

function unidad(valor: string): ProductUnit {
  const v = valor.trim().toUpperCase();
  return (UNIDADES[v] ?? v) as ProductUnit;
}

function getArg(flag: string): string | undefined {
  const match = process.argv.find((a) => a.startsWith(`${flag}=`));
  return match ? match.slice(flag.length + 1) : undefined;
}

function leerFilas(ruta: string): FilaInventario[] {
  const texto = readFileSync(ruta, 'utf8').replace(/^\uFEFF/, '');
  const txt = String.raw`N'((?:[^']|'')*)'`;
  const num = String.raw`([\d.]+)`;
  const fila = new RegExp(
    String.raw`^\s*\(${txt},\s*${txt},\s*${txt},\s*${txt},\s*${txt},\s*${num},\s*${num},\s*${num},\s*${txt}\)\s*[,;]`
  );
  const filas: FilaInventario[] = [];
  for (const linea of texto.split(/\r?\n/)) {
    const m = fila.exec(linea);
    if (!m) continue;
    const limpio = (s: string) => s.replace(/''/g, "'").trim();
    filas.push({
      codigo: limpio(m[1]).toUpperCase(),
      nombre: limpio(m[2]),
      categoriaOrigen: limpio(m[3]).toUpperCase(),
      unidadBase: limpio(m[4]),
      unidadPresentacion: limpio(m[5]),
      factor: Number(m[6]),
      minimo: Number(m[7]),
      saldo: Number(m[8]),
      observacion: limpio(m[9]),
    });
  }
  return filas;
}

async function main() {
  const archivo = getArg('--file');
  if (!archivo) {
    console.error('Falta --file="ruta del archivo .sql"');
    process.exit(1);
  }
  const simular = process.argv.includes('--simular');
  const filas = leerFilas(archivo);
  if (filas.length === 0) {
    console.error('No se encontraron artículos en el archivo.');
    process.exit(1);
  }

  const sinCategoria = filas.filter((f) => !CATEGORIAS[f.categoriaOrigen]);
  if (sinCategoria.length > 0) {
    console.error('Categorías sin equivalencia:', [...new Set(sinCategoria.map((f) => f.categoriaOrigen))]);
    process.exit(1);
  }

  const unidadesNoValidas = filas
    .flatMap((f) => [unidad(f.unidadBase), unidad(f.unidadPresentacion)])
    .filter((u) => !(PRODUCT_UNITS as readonly string[]).includes(u));
  if (unidadesNoValidas.length > 0) {
    console.error('Unidades sin equivalencia:', [...new Set(unidadesNoValidas)]);
    process.exit(1);
  }

  const totalSaldo = filas.reduce((acc, f) => acc + f.saldo, 0);
  console.log(`Artículos leídos: ${filas.length} (con existencia: ${filas.filter((f) => f.saldo > 0).length})`);
  if (simular) {
    console.log('Modo simulación: no se escribió nada.');
    return;
  }

  await initDatabase();
  const db = getDb();

  const nombreUsuario = (getArg('--usuario') ?? 'kevin.mejia').toLowerCase();
  const [usuario] = await db.select().from(users).where(eq(users.username, nombreUsuario));
  if (!usuario) throw new Error(`No existe el usuario ${nombreUsuario}.`);

  // Estante general: un solo lugar de apertura; luego se pueden crear áreas y estantes reales.
  let [zona] = await db.select().from(warehouseZones).where(eq(warehouseZones.code, 'Z-BODEGA'));
  if (!zona) {
    [zona] = await db
      .insert(warehouseZones)
      .values({
        code: 'Z-BODEGA',
        name: 'Bodega Veterinaria y Almacén',
        description: 'Área general de apertura del inventario.',
        temperatureControl: 'Ambiente',
      })
      .returning();
  }
  const codigoEstante = 'Z-BODEGA-P01-E01-N1';
  let [estante] = await db
    .select()
    .from(warehouseLocations)
    .where(eq(warehouseLocations.code, codigoEstante));
  if (!estante) {
    [estante] = await db
      .insert(warehouseLocations)
      .values({
        zoneId: zona.id,
        code: codigoEstante,
        aisle: 'P01',
        rack: 'E01',
        level: 'N1',
        bin: 'A',
        capacityNote: 'Estante general de apertura',
      })
      .returning();
  }

  const loteApertura = 'LOTE-APERTURA-20261124';
  const referencia = 'APERTURA-INV-20261124';
  const vencimiento = '2027-12-31';
  let creados = 0;
  let omitidos = 0;

  for (const f of filas) {
    const [existe] = await db.select({ id: products.id }).from(products).where(eq(products.sku, f.codigo));
    if (existe) {
      omitidos += 1;
      continue;
    }

    const llevaVencimiento = CON_VENCIMIENTO.has(f.categoriaOrigen);
    const [producto] = await db
      .insert(products)
      .values({
        sku: f.codigo,
        name: f.nombre,
        description: f.observacion,
        category: CATEGORIAS[f.categoriaOrigen],
        unit: unidad(f.unidadBase),
        presentationUnit: unidad(f.unidadPresentacion),
        presentationFactor: String(f.factor),
        unitPrice: '0',
        minStock: String(f.minimo),
        maxStock: '0',
        defaultLocationId: estante.id,
        requiresLotExpiry: llevaVencimiento,
        createdBy: usuario.id,
      })
      .returning();

    if (f.saldo > 0) {
      const [lote] = await db
        .insert(productBatches)
        .values({
          productId: producto.id,
          locationId: estante.id,
          lotNumber: loteApertura,
          expiryDate: llevaVencimiento ? vencimiento : null,
          initialQty: String(f.saldo),
          currentQty: String(f.saldo),
          unitCost: null,
          supplier: 'Inventario de apertura',
          documentRef: referencia,
          receivedBy: usuario.id,
        })
        .returning();

      await db.insert(inventoryLedger).values({
        productId: producto.id,
        batchId: lote.id,
        movementType: 'ENTRADA',
        quantityDelta: String(f.saldo),
        balanceBefore: '0',
        balanceAfter: String(f.saldo),
        referenceType: 'ENTRADA',
        referenceId: lote.id,
        referenceFolio: referencia,
        reason: 'Inventario de apertura al 24/11/2026',
        performedBy: usuario.id,
        performedByName: usuario.fullName,
      });
    }
    creados += 1;
  }

  await recordAudit({
    action: 'PRODUCT_IMPORTED',
    entityType: 'PRODUCT',
    entityId: referencia,
    entityLabel: `Inventario de apertura (${creados} productos)`,
    actor: {
      userId: usuario.id,
      username: usuario.username,
      fullName: usuario.fullName,
      role: usuario.role,
    },
    afterData: { creados, omitidos, referencia },
  });

  console.log(`Productos creados: ${creados} · ya existentes (omitidos): ${omitidos}`);
  console.log(`Existencia total cargada (suma de saldos en unidad base): ${totalSaldo}`);
  await closeDatabase();
}

main().catch((err) => {
  console.error('[ERROR]', err);
  process.exit(1);
});
