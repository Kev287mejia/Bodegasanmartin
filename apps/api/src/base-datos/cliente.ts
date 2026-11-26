import fs from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { sql } from 'drizzle-orm';
import { drizzle as drizzlePglite } from 'drizzle-orm/pglite';
import { drizzle as drizzlePg, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { env } from '../configuracion/entorno.js';
import * as schema from './esquema.js';
import { INIT_SCHEMA_SQL } from './esquema-inicial.js';
import { INIT_MYSQL_STATEMENTS, INIT_MYSQL_TRIGGERS } from './esquema-inicial-mysql.js';
import {
  crearConexionMySql,
  siguienteSecuenciaMySql,
  type MySqlPoolLike,
} from './adaptador-mysql.js';

export type Database = NodePgDatabase<typeof schema>;
export type DbDriver = 'postgres' | 'pglite' | 'mysql';

let dbInstance: Database | null = null;
let pgPool: pg.Pool | null = null;
let mysqlPool: MySqlPoolLike | null = null;
let pgliteClient: PGlite | null = null;
let activeDriver: DbDriver = env.DB_DRIVER;

export function getActiveDriver(): DbDriver {
  return activeDriver;
}

export async function initDatabase(): Promise<Database> {
  if (dbInstance) return dbInstance;

  if (env.DB_DRIVER === 'mysql') {
    const { pool, db } = await crearConexionMySql(env.MYSQL_URL);
    mysqlPool = pool;
    for (const stmt of INIT_MYSQL_STATEMENTS) {
      await pool.query(stmt);
    }
    for (const trg of INIT_MYSQL_TRIGGERS) {
      await pool.query(trg);
    }
    dbInstance = db;
    activeDriver = 'mysql';
  } else if (env.DB_DRIVER === 'postgres') {
    pgPool = new pg.Pool({
      connectionString: env.DATABASE_URL,
      max: 20,
      idleTimeoutMillis: 30_000,
    });
    await pgPool.query(INIT_SCHEMA_SQL);
    dbInstance = drizzlePg(pgPool, { schema });
    activeDriver = 'postgres';
  } else {
    if (env.PGLITE_DATA_DIR === 'memory://') {
      pgliteClient = new PGlite();
    } else {
      fs.mkdirSync(env.PGLITE_DATA_DIR, { recursive: true });
      pgliteClient = new PGlite(env.PGLITE_DATA_DIR);
    }
    await pgliteClient.waitReady;
    await pgliteClient.exec(INIT_SCHEMA_SQL);
    // PgliteDatabase implementa la misma API PG de Drizzle que NodePgDatabase
    dbInstance = drizzlePglite(pgliteClient, { schema }) as unknown as Database;
    activeDriver = 'pglite';
  }

  return dbInstance;
}

export function getDb(): Database {
  if (!dbInstance) {
    throw new Error('Base de datos no inicializada. Llame a initDatabase() primero.');
  }
  return dbInstance;
}

export async function nextRemissionFolio(
  tx?: Pick<Database, 'execute'>
): Promise<string> {
  const year = new Date().getFullYear();
  const executor = tx ?? getDb();
  const seqNum =
    activeDriver === 'mysql'
      ? await siguienteSecuenciaMySql(executor, 'remission_folio_seq')
      : Number(
          (
            (await executor.execute(
              sql`SELECT nextval('remission_folio_seq') AS val`
            )) as unknown as { rows?: Array<{ val: string | number }> }
          ).rows?.[0]?.val ?? 1
        );

  return `REM-FP-${year}-${String(seqNum).padStart(5, '0')}`;
}

export async function nextToolLoanCode(
  tx?: Pick<Database, 'execute'>
): Promise<string> {
  const year = new Date().getFullYear();
  const executor = tx ?? getDb();
  const seqNum =
    activeDriver === 'mysql'
      ? await siguienteSecuenciaMySql(executor, 'tool_loan_seq')
      : Number(
          (
            (await executor.execute(
              sql`SELECT nextval('tool_loan_seq') AS val`
            )) as unknown as { rows?: Array<{ val: string | number }> }
          ).rows?.[0]?.val ?? 1
        );

  return `PREST-FP-${year}-${String(seqNum).padStart(4, '0')}`;
}

export async function nextSiceRequisitionFolio(
  tx?: Pick<Database, 'execute'>
): Promise<{ seqNum: number; folio: string }> {
  const executor = tx ?? getDb();
  const seqNum =
    activeDriver === 'mysql'
      ? await siguienteSecuenciaMySql(executor, 'sice_requisition_seq')
      : Number(
          (
            (await executor.execute(
              sql`SELECT nextval('sice_requisition_seq') AS val`
            )) as unknown as { rows?: Array<{ val: string | number }> }
          ).rows?.[0]?.val ?? 1001
        );

  return {
    seqNum,
    folio: `REQ-SICE-${String(seqNum).padStart(6, '0')}`,
  };
}

export async function closeDatabase(): Promise<void> {
  if (mysqlPool) {
    await mysqlPool.end();
    mysqlPool = null;
  }
  if (pgPool) {
    await pgPool.end();
    pgPool = null;
  }
  if (pgliteClient) {
    await pgliteClient.close();
    pgliteClient = null;
  }
  dbInstance = null;
}
