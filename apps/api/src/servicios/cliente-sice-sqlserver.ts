import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { env } from '../configuracion/entorno.js';

const execFileAsync = promisify(execFile);

export interface SqlParam {
  name: string;
  value: string | number | boolean | null;
}

export function isSiceSqlServerConfigured(): boolean {
  if (env.SICE_SYNC_MODE === 'local') return false;
  return Boolean(env.SICE_SQLSERVER_CONNECTION_STRING || env.SICE_SQLSERVER_HOST);
}

export function buildSqlServerConnectionString(): string {
  if (env.SICE_SQLSERVER_CONNECTION_STRING) {
    return env.SICE_SQLSERVER_CONNECTION_STRING;
  }
  const serverPart =
    env.SICE_SQLSERVER_PORT && env.SICE_SQLSERVER_PORT !== 1433
      ? `${env.SICE_SQLSERVER_HOST},${env.SICE_SQLSERVER_PORT}`
      : env.SICE_SQLSERVER_HOST;

  const authPart = env.SICE_SQLSERVER_INTEGRATED_AUTH
    ? 'Integrated Security=True;'
    : `User Id=${env.SICE_SQLSERVER_USER};Password=${env.SICE_SQLSERVER_PASSWORD};`;

  return `Server=${serverPart};Database=${env.SICE_SQLSERVER_DB};${authPart}TrustServerCertificate=True;Connect Timeout=8;`;
}

// Intentar usar pool nativo de 'mssql' si está instalado; de lo contrario usar puente ADO.NET SqlClient nativo de Windows
let mssqlModuleCache: unknown | null | undefined = undefined;
let mssqlPoolCache: unknown | null = null;

async function tryGetMssqlPool(): Promise<any | null> {
  if (mssqlModuleCache === undefined) {
    try {
      const modName = 'mssql';
      mssqlModuleCache = await import(modName);
    } catch {
      mssqlModuleCache = null;
    }
  }
  if (!mssqlModuleCache) return null;
  if (mssqlPoolCache) return mssqlPoolCache;

  const sqlMod = (mssqlModuleCache as { default?: any }).default ?? mssqlModuleCache;
  const connStr = buildSqlServerConnectionString();
  const pool = await sqlMod.connect(connStr);
  mssqlPoolCache = pool;
  return pool;
}

/**
 * Ejecuta un Procedimiento Almacenado o consulta parametrizada contra SQL Server (DBSICEV2).
 * Soporta tanto driver Node `mssql` como `System.Data.SqlClient` nativo de Windows (.NET) sin dependencias externas.
 */
export async function executeSiceSql<T = Record<string, unknown>>(options: {
  commandText: string;
  isStoredProcedure?: boolean;
  params?: SqlParam[];
}): Promise<T[]> {
  if (!isSiceSqlServerConfigured()) {
    throw new Error('SQL Server DBSICEV2 no está configurado en variables de entorno.');
  }

  const params = options.params ?? [];
  const pool = await tryGetMssqlPool();

  if (pool) {
    const req = pool.request();
    for (const p of params) {
      req.input(p.name.replace(/^@/, ''), p.value);
    }
    const result = options.isStoredProcedure
      ? await req.execute(options.commandText)
      : await req.query(options.commandText);
    return (result.recordset ?? []) as T[];
  }

  // Fallback cero-dependencias en Windows Server / Windows 10/11 usando System.Data.SqlClient parametrizado
  const payloadJson = JSON.stringify({
    connectionString: buildSqlServerConnectionString(),
    commandText: options.commandText,
    isStoredProcedure: Boolean(options.isStoredProcedure),
    params,
  });

  const psScript = `
$ErrorActionPreference = 'Stop'
$inputPayload = $env:SICE_SQL_PAYLOAD | ConvertFrom-Json
$conn = New-Object System.Data.SqlClient.SqlConnection($inputPayload.connectionString)
try {
  $conn.Open()
  $cmd = $conn.CreateCommand()
  $cmd.CommandText = $inputPayload.commandText
  $cmd.CommandTimeout = 30
  if ($inputPayload.isStoredProcedure) {
    $cmd.CommandType = [System.Data.CommandType]::StoredProcedure
  }
  foreach ($p in $inputPayload.params) {
    $pName = if ($p.name.StartsWith('@')) { $p.name } else { '@' + $p.name }
    $val = if ($null -eq $p.value) { [DBNull]::Value } else { $p.value }
    [void]$cmd.Parameters.AddWithValue($pName, $val)
  }
  $adapter = New-Object System.Data.SqlClient.SqlDataAdapter($cmd)
  $dt = New-Object System.Data.DataTable
  [void]$adapter.Fill($dt)
  $rows = New-Object System.Collections.Generic.List[object]
  foreach ($r in $dt.Rows) {
    $obj = [ordered]@{}
    foreach ($col in $dt.Columns) {
      $v = $r[$col.ColumnName]
      $obj[$col.ColumnName] = if ($v -is [DBNull]) { $null } elseif ($v -is [DateTime]) { $v.ToString('o') } else { $v }
    }
    $rows.Add($obj)
  }
  ConvertTo-Json -InputObject @($rows) -Depth 6 -Compress
} finally {
  if ($conn.State -eq 'Open') { $conn.Close() }
  $conn.Dispose()
}
`;

  const { stdout } = await execFileAsync(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-Command', psScript],
    {
      env: { ...process.env, SICE_SQL_PAYLOAD: payloadJson },
      maxBuffer: 10 * 1024 * 1024,
    }
  );

  const trimmed = stdout.trim();
  if (!trimmed) return [];
  const parsed = JSON.parse(trimmed);
  return (Array.isArray(parsed) ? parsed : [parsed]) as T[];
}

export async function checkSiceSqlServerHealth(): Promise<{
  configured: boolean;
  connected: boolean;
  mode: 'DBSICEV2_SQLSERVER' | 'LOCAL_SYNC';
  database: string;
  serverHost: string;
  error?: string;
}> {
  if (!isSiceSqlServerConfigured()) {
    return {
      configured: false,
      connected: false,
      mode: 'LOCAL_SYNC',
      database: env.SICE_SQLSERVER_DB,
      serverHost: 'Modo Local Sincronizado (PostgreSQL/PGlite)',
    };
  }

  try {
    const rows = await executeSiceSql<{ db_name: string; server_name: string }>({
      commandText: 'SELECT DB_NAME() AS db_name, @@SERVERNAME AS server_name',
    });
    return {
      configured: true,
      connected: true,
      mode: 'DBSICEV2_SQLSERVER',
      database: rows[0]?.db_name ?? env.SICE_SQLSERVER_DB,
      serverHost: rows[0]?.server_name ?? (env.SICE_SQLSERVER_HOST || 'SQL Server'),
    };
  } catch (err) {
    return {
      configured: true,
      connected: false,
      mode: env.SICE_SYNC_MODE === 'mssql' ? 'DBSICEV2_SQLSERVER' : 'LOCAL_SYNC',
      database: env.SICE_SQLSERVER_DB,
      serverHost: env.SICE_SQLSERVER_HOST || 'SQL Server',
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
