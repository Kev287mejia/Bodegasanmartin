import { closeDatabase, initDatabase } from './cliente.js';
import { seedIfEmpty } from './semilla.js';

async function main() {
  await initDatabase();
  const seeded = await seedIfEmpty();
  console.log(
    seeded
      ? '[SEED] Base de datos Bodega Finca El Paraíso inicializada correctamente.'
      : '[SEED] La base de datos ya contiene datos; no se realizaron cambios.'
  );
  await closeDatabase();
}

main().catch((err) => {
  console.error('[SEED ERROR]', err);
  process.exit(1);
});
