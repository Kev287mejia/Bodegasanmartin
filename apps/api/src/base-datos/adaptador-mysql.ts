import crypto from 'node:crypto';
import { entityKind } from 'drizzle-orm/entity';
import { NoopLogger } from 'drizzle-orm/logger';
import { NodePgTransaction } from 'drizzle-orm/node-postgres';
import { PgDialect } from 'drizzle-orm/pg-core';
import { PgPreparedQuery, PgSession } from 'drizzle-orm/pg-core/session';
import { fillPlaceholders, sql } from 'drizzle-orm/sql/sql';
import * as drizzleUtils from 'drizzle-orm/utils';
import type { Database } from './cliente.js';
import * as schema from './esquema.js';

const mapResultRow = (
  drizzleUtils as unknown as {
    mapResultRow: (
      columns: unknown,
      row: unknown[],
      joinsNotNullableMap: unknown
    ) => Record<string, unknown>;
  }
).mapResultRow;

export interface MySqlQueryOptions {
  sql: string;
  rowsAsArray?: boolean;
  typeCast?: (
    field: { type: string; length: number; string: () => string | null; buffer: () => Buffer | null },
    next: () => unknown
  ) => unknown;
}

export interface MySqlConnectionLike {
  query(sqlOrOptions: string | MySqlQueryOptions, values?: unknown[]): Promise<[unknown, unknown]>;
  release?: () => void;
}

export interface MySqlPoolLike extends MySqlConnectionLike {
  getConnection(): Promise<MySqlConnectionLike>;
  end(): Promise<void>;
}

const UUID_PRIMARY_TABLES = new Set([
  'users',
  'sessions',
  'warehouse_zones',
  'warehouse_locations',
  'farm_destinations',
  'products',
  'product_batches',
  'remissions',
  'remission_items',
  'remission_returns',
  'tool_loans',
  'operational_actas',
]);

const SERIAL_PRIMARY_TABLES = new Set([
  'inventory_ledger',
  'audit_logs',
  'inv_requisitions',
  'inv_requisition_items',
]);

const ISO_UTC_TIMESTAMP_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;

/**
 * Normaliza parámetros JS para MySQL (especialmente fechas UTC y booleans).
 */
export function normalizarParametroMySql(val: unknown): unknown {
  if (val === undefined) return null;
  if (val instanceof Date) {
    return val.toISOString().slice(0, 23).replace('T', ' ');
  }
  if (typeof val === 'string' && ISO_UTC_TIMESTAMP_RE.test(val)) {
    const d = new Date(val);
    return Number.isNaN(d.getTime()) ? val : d.toISOString().slice(0, 23).replace('T', ' ');
  }
  return val;
}

/**
 * Convierte marcadores de posición PostgreSQL ($1, $2, ...) fuera de comillas simples
 * a marcadores MySQL (?) respetando el orden de aparición.
 */
export function convertirPlaceholdersPgAMySql(
  sqlText: string,
  params: unknown[]
): { sql: string; values: unknown[] } {
  const values: unknown[] = [];
  let out = '';
  let inSingleQuote = false;
  let inDoubleQuote = false;

  for (let i = 0; i < sqlText.length; i++) {
    const ch = sqlText[i];

    if (ch === "'" && !inDoubleQuote) {
      out += ch;
      if (inSingleQuote && sqlText[i + 1] === "'") {
        out += "'";
        i++;
      } else {
        inSingleQuote = !inSingleQuote;
      }
      continue;
    }

    if (ch === '"' && !inSingleQuote) {
      inDoubleQuote = !inDoubleQuote;
      out += ch;
      continue;
    }

    if (!inSingleQuote && !inDoubleQuote && ch === '$' && /\d/.test(sqlText[i + 1] ?? '')) {
      let j = i + 1;
      while (j < sqlText.length && /\d/.test(sqlText[j])) j++;
      const idx = Number(sqlText.slice(i + 1, j)) - 1;
      values.push(normalizarParametroMySql(params[idx]));
      out += '?';
      i = j - 1;
      continue;
    }

    out += ch;
  }

  return { sql: out, values };
}

function splitTopLevelCommas(segment: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let inSingle = false;
  let start = 0;

  for (let i = 0; i < segment.length; i++) {
    const ch = segment[i];
    if (ch === "'") {
      if (inSingle && segment[i + 1] === "'") {
        i++;
      } else {
        inSingle = !inSingle;
      }
      continue;
    }
    if (inSingle) continue;
    if (ch === '(') depth++;
    else if (ch === ')') depth--;
    else if (ch === ',' && depth === 0) {
      parts.push(segment.slice(start, i).trim());
      start = i + 1;
    }
  }
  const tail = segment.slice(start).trim();
  if (tail) parts.push(tail);
  return parts;
}

function parseInsertStatement(sqlText: string): {
  table: string;
  columns: string[];
  valuesSection: string;
  returningClause: string | null;
} | null {
  const returningMatch = sqlText.match(/\s+returning\s+([\s\S]+)$/i);
  const returningClause = returningMatch ? returningMatch[1].trim() : null;
  const body = returningMatch ? sqlText.slice(0, returningMatch.index).trim() : sqlText.trim();

  const m = body.match(
    /^insert\s+into\s+"([^"]+)"\s*\(([^)]+)\)\s+values\s+([\s\S]+)$/i
  );
  if (!m) return null;

  return {
    table: m[1],
    columns: m[2].split(',').map((c) => c.trim().replace(/^"|"$/g, '')),
    valuesSection: m[3].trim(),
    returningClause,
  };
}

function splitValueTuples(valuesSection: string): string[] {
  const tuples: string[] = [];
  let depth = 0;
  let inSingle = false;
  let start = -1;

  for (let i = 0; i < valuesSection.length; i++) {
    const ch = valuesSection[i];
    if (ch === "'") {
      if (inSingle && valuesSection[i + 1] === "'") {
        i++;
      } else {
        inSingle = !inSingle;
      }
      continue;
    }
    if (inSingle) continue;
    if (ch === '(') {
      if (depth === 0) start = i;
      depth++;
    } else if (ch === ')') {
      depth--;
      if (depth === 0 && start !== -1) {
        tuples.push(valuesSection.slice(start, i + 1));
        start = -1;
      }
    }
  }
  return tuples;
}

function parseUpdateReturning(sqlText: string): {
  table: string;
  whereClause: string | null;
  sqlWithoutReturning: string;
  returningClause: string;
} | null {
  const returningMatch = sqlText.match(/\s+returning\s+([\s\S]+)$/i);
  if (!returningMatch) return null;
  const body = sqlText.slice(0, returningMatch.index).trim();
  const m = body.match(/^update\s+"([^"]+)"\s+set\s+([\s\S]+)$/i);
  if (!m) return null;

  const table = m[1];
  const rest = m[2];
  // Localizar WHERE fuera de paréntesis y comillas
  let depth = 0;
  let inSingle = false;
  let whereIdx = -1;
  for (let i = 0; i < rest.length; i++) {
    const ch = rest[i];
    if (ch === "'") {
      if (inSingle && rest[i + 1] === "'") i++;
      else inSingle = !inSingle;
      continue;
    }
    if (inSingle) continue;
    if (ch === '(') depth++;
    else if (ch === ')') depth--;
    else if (depth === 0 && /^where\b/i.test(rest.slice(i))) {
      whereIdx = i;
      break;
    }
  }

  return {
    table,
    whereClause: whereIdx >= 0 ? rest.slice(whereIdx + 5).trim() : null,
    sqlWithoutReturning: body,
    returningClause: returningMatch[1].trim(),
  };
}

function mysqlTypeCast(
  field: { type: string; length: number; string: () => string | null; buffer: () => Buffer | null },
  next: () => unknown
): unknown {
  if (field.type === 'TINY' && field.length === 1) {
    const raw = field.string();
    return raw === null ? null : raw === '1';
  }
  if (field.type === 'DATETIME' || field.type === 'TIMESTAMP') {
    const raw = field.string();
    if (!raw) return null;
    // Convertir 'YYYY-MM-DD HH:MM:SS.sss' UTC a formato ISO legible por PgTimestamp
    return raw.includes('T') ? raw : `${raw.replace(' ', 'T')}Z`;
  }
  if (field.type === 'DATE') {
    return field.string();
  }
  return next();
}

async function runMySqlQuery(
  conn: MySqlConnectionLike,
  sqlText: string,
  values: unknown[],
  rowsAsArray: boolean
): Promise<unknown[]> {
  const [rows] = await conn.query(
    {
      sql: sqlText,
      rowsAsArray,
      typeCast: mysqlTypeCast,
    },
    values
  );
  return Array.isArray(rows) ? rows : [];
}

class MySqlCompatPreparedQuery extends PgPreparedQuery<any> {
  static [entityKind] = 'MySqlCompatPreparedQuery';

  constructor(
    private readonly client: MySqlConnectionLike,
    private readonly queryString: string,
    private readonly params: unknown[],
    private readonly fields: any,
    private readonly _isResponseInArrayMode: boolean,
    private readonly customResultMapper: any,
    private readonly joinsNotNullableMap: any
  ) {
    super({ sql: queryString, params });
  }

  private async executeRaw(placeholderValues: Record<string, unknown>, asArray: boolean) {
    const boundParams = fillPlaceholders(this.params, placeholderValues);
    const trimmed = this.queryString.trim();

    // 1. Manejo de INSERT ... RETURNING
    if (/^insert\s+into\s+/i.test(trimmed)) {
      const parsed = parseInsertStatement(trimmed);
      if (parsed) {
        const hasIdCol = parsed.columns.includes('id');
        const isUuidPk = UUID_PRIMARY_TABLES.has(parsed.table);
        const isSerialPk = SERIAL_PRIMARY_TABLES.has(parsed.table);

        let finalSql = parsed.returningClause
          ? trimmed.replace(/\s+returning\s+[\s\S]+$/i, '')
          : trimmed;
        const generatedIds: string[] = [];

        if (isUuidPk && !hasIdCol) {
          const tuples = splitValueTuples(parsed.valuesSection);
          const rewrittenTuples: string[] = [];
          const expandedParams: unknown[] = [];

          // Extraer orden original de $N por tupla
          const origConverted = convertirPlaceholdersPgAMySql(
            `${parsed.valuesSection}`,
            boundParams
          );
          let paramCursor = 0;

          for (const tuple of tuples) {
            const inner = tuple.slice(1, -1);
            const items = splitTopLevelCommas(inner);
            const id = crypto.randomUUID();
            generatedIds.push(id);
            expandedParams.push(id);

            const rewrittenItems: string[] = ['?'];
            for (const item of items) {
              const convertedItem = convertirPlaceholdersPgAMySql(item, boundParams);
              rewrittenItems.push(convertedItem.sql);
              for (const v of convertedItem.values) {
                expandedParams.push(v);
                paramCursor++;
              }
            }
            rewrittenTuples.push(`(${rewrittenItems.join(', ')})`);
          }
          void origConverted;
          void paramCursor;

          finalSql = `INSERT INTO "${parsed.table}" ("id", ${parsed.columns
            .map((c) => `"${c}"`)
            .join(', ')}) VALUES ${rewrittenTuples.join(', ')}`;

          const [insertMeta] = (await this.client.query(finalSql, expandedParams)) as [
            { insertId?: number; affectedRows?: number },
            unknown,
          ];
          void insertMeta;

          if (!parsed.returningClause) {
            return { rows: [] };
          }
          const placeholders = generatedIds.map(() => '?').join(', ');
          const selectRows = await runMySqlQuery(
            this.client,
            `SELECT ${parsed.returningClause} FROM "${parsed.table}" WHERE "id" IN (${placeholders})`,
            generatedIds,
            asArray
          );
          return { rows: selectRows };
        }

        const { sql: mysqlSql, values } = convertirPlaceholdersPgAMySql(finalSql, boundParams);
        const [insertMeta] = (await this.client.query(mysqlSql, values)) as [
          { insertId?: number; affectedRows?: number },
          unknown,
        ];

        if (!parsed.returningClause) {
          return { rows: [] };
        }

        if (isSerialPk && insertMeta?.insertId) {
          const count = Math.max(1, Number(insertMeta.affectedRows ?? 1));
          const firstId = Number(insertMeta.insertId);
          const ids = Array.from({ length: count }, (_, idx) => firstId + idx);
          const placeholders = ids.map(() => '?').join(', ');
          const selectRows = await runMySqlQuery(
            this.client,
            `SELECT ${parsed.returningClause} FROM "${parsed.table}" WHERE "id" IN (${placeholders}) ORDER BY "id" ASC`,
            ids,
            asArray
          );
          return { rows: selectRows };
        }

        // Fallback cuando el id UUID fue suministrado explícitamente
        const tuples = splitValueTuples(parsed.valuesSection);
        const idColIdx = parsed.columns.indexOf('id');
        if (idColIdx >= 0 && tuples.length > 0) {
          const explicitIds: unknown[] = [];
          for (const tuple of tuples) {
            const items = splitTopLevelCommas(tuple.slice(1, -1));
            const expr = items[idColIdx];
            const conv = convertirPlaceholdersPgAMySql(expr, boundParams);
            if (conv.values.length === 1) explicitIds.push(conv.values[0]);
          }
          if (explicitIds.length > 0) {
            const placeholders = explicitIds.map(() => '?').join(', ');
            const selectRows = await runMySqlQuery(
              this.client,
              `SELECT ${parsed.returningClause} FROM "${parsed.table}" WHERE "id" IN (${placeholders})`,
              explicitIds,
              asArray
            );
            return { rows: selectRows };
          }
        }

        return { rows: [] };
      }
    }

    // 2. Manejo de UPDATE ... RETURNING
    if (/^update\s+/i.test(trimmed)) {
      const upd = parseUpdateReturning(trimmed);
      if (upd) {
        let targetIds: unknown[] = [];
        if (upd.whereClause) {
          const { sql: whereSql, values: whereVals } = convertirPlaceholdersPgAMySql(
            upd.whereClause,
            boundParams
          );
          const idRows = (await runMySqlQuery(
            this.client,
            `SELECT "id" FROM "${upd.table}" WHERE ${whereSql}`,
            whereVals,
            true
          )) as unknown[][];
          targetIds = idRows.map((r) => r[0]);
        }

        const { sql: updateSql, values: updateVals } = convertirPlaceholdersPgAMySql(
          upd.sqlWithoutReturning,
          boundParams
        );
        await this.client.query(updateSql, updateVals);

        if (targetIds.length === 0) return { rows: [] };
        const placeholders = targetIds.map(() => '?').join(', ');
        const selectRows = await runMySqlQuery(
          this.client,
          `SELECT ${upd.returningClause} FROM "${upd.table}" WHERE "id" IN (${placeholders})`,
          targetIds,
          asArray
        );
        return { rows: selectRows };
      }
    }

    // 3. Consulta estándar (SELECT / UPDATE / DELETE / SQL directo)
    const { sql: mysqlSql, values } = convertirPlaceholdersPgAMySql(trimmed, boundParams);
    const rows = await runMySqlQuery(this.client, mysqlSql, values, asArray);
    return { rows };
  }

  async execute(placeholderValues: Record<string, unknown> = {}) {
    const hasFields = Boolean(this.fields || this.customResultMapper);
    const { rows } = await this.executeRaw(placeholderValues, Boolean(this.fields && !this.customResultMapper));
    if (!hasFields) {
      return { rows };
    }
    if (this.customResultMapper) {
      return this.customResultMapper(rows);
    }
    return (rows as unknown[][]).map((row) =>
      mapResultRow(this.fields, row, this.joinsNotNullableMap)
    );
  }

  async all(placeholderValues: Record<string, unknown> = {}) {
    const { rows } = await this.executeRaw(placeholderValues, false);
    return rows;
  }

  isResponseInArrayMode() {
    return this._isResponseInArrayMode;
  }
}

export class MySqlCompatSession extends PgSession<any, any, any> {
  static [entityKind] = 'MySqlCompatSession';

  constructor(
    private readonly client: MySqlConnectionLike,
    dialect: PgDialect,
    private readonly schemaRef: typeof schema
  ) {
    super(dialect);
    this.logger = new NoopLogger();
  }

  logger: NoopLogger;

  prepareQuery(
    query: { sql: string; params: unknown[] },
    fields: any,
    _name: string | undefined,
    isResponseInArrayMode: boolean,
    customResultMapper?: any
  ) {
    return new MySqlCompatPreparedQuery(
      this.client,
      query.sql,
      query.params,
      fields,
      isResponseInArrayMode,
      customResultMapper,
      (this as unknown as { joinsNotNullableMap?: unknown }).joinsNotNullableMap
    );
  }

  async transaction<T>(
    transaction: (tx: NodePgTransaction<any, any>) => Promise<T>,
    _config?: unknown
  ): Promise<T> {
    const pool = this.client as MySqlPoolLike;
    const conn = typeof pool.getConnection === 'function' ? await pool.getConnection() : this.client;
    await conn.query("SET SESSION sql_mode = CONCAT(@@sql_mode, ',ANSI_QUOTES')");
    await conn.query("SET SESSION time_zone = '+00:00'");
    const txSession = new MySqlCompatSession(conn, this.dialect, this.schemaRef);
    const tx = new NodePgTransaction(this.dialect, txSession, this.schemaRef as any);
    await conn.query('START TRANSACTION');
    try {
      const result = await transaction(tx);
      await conn.query('COMMIT');
      return result;
    } catch (err) {
      await conn.query('ROLLBACK');
      throw err;
    } finally {
      if (typeof pool.getConnection === 'function' && conn.release) {
        conn.release();
      }
    }
  }
}

export async function crearConexionMySql(mysqlUrl: string): Promise<{
  pool: MySqlPoolLike;
  db: Database;
}> {
  let mysqlMod: { createPool: (opts: Record<string, unknown>) => MySqlPoolLike };
  try {
    const pkg = 'mysql2/promise';
    mysqlMod = (await import(pkg)) as typeof mysqlMod;
  } catch {
    throw new Error(
      'Falta el paquete "mysql2" para conectar con MySQL. Instálalo con: npm install mysql2 -w @sanmartin/api'
    );
  }

  const parsed = new URL(mysqlUrl);
  const pool = mysqlMod.createPool({
    host: parsed.hostname || 'localhost',
    port: parsed.port ? Number(parsed.port) : 3306,
    user: decodeURIComponent(parsed.username || 'root'),
    password: decodeURIComponent(parsed.password || ''),
    database: parsed.pathname.replace(/^\//, '') || 'bodega_finca_paraiso',
    waitForConnections: true,
    connectionLimit: 20,
    timezone: '+00:00',
    charset: 'utf8mb4',
    supportBigNumbers: true,
    bigNumberStrings: false,
  });

  // Inicializar modo ANSI_QUOTES y zona horaria en la sesión inicial de verificación
  const initConn = await pool.getConnection();
  try {
    await initConn.query("SET SESSION sql_mode = CONCAT(@@sql_mode, ',ANSI_QUOTES')");
    await initConn.query("SET SESSION time_zone = '+00:00'");
  } finally {
    initConn.release?.();
  }

  // Aplicar ANSI_QUOTES y UTC automáticamente a cada conexión nueva del pool
  const rawPool = pool as unknown as {
    pool?: { on: (ev: string, cb: (conn: { query: (sql: string) => void }) => void) => void };
  };
  rawPool.pool?.on('connection', (conn) => {
    conn.query("SET SESSION sql_mode = CONCAT(@@sql_mode, ',ANSI_QUOTES')");
    conn.query("SET SESSION time_zone = '+00:00'");
  });

  const dialect = new PgDialect();
  const session = new MySqlCompatSession(pool, dialect, schema);
  const { PgDatabase } = await import('drizzle-orm/pg-core');
  const db = new (PgDatabase as any)(dialect, session, schema) as Database;

  return { pool, db };
}

export async function siguienteSecuenciaMySql(
  executor: Pick<Database, 'execute'>,
  seqName: string
): Promise<number> {
  await executor.execute(sql`
    INSERT INTO folio_sequences (seq_name, current_val)
    VALUES (${seqName}, 1)
    ON DUPLICATE KEY UPDATE current_val = LAST_INSERT_ID(current_val + 1)
  `);
  const res = (await executor.execute(
    sql`SELECT COALESCE(NULLIF(LAST_INSERT_ID(), 0), 1) AS val`
  )) as unknown as { rows?: Array<{ val: string | number }> };
  return Number(res.rows?.[0]?.val ?? 1);
}
