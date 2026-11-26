import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootEnvPath = path.resolve(__dirname, '../../../../.env');
dotenv.config({ path: rootEnvPath });
dotenv.config();

export const env = {
  NODE_ENV: process.env.NODE_ENV ?? 'development',
  PORT: Number(process.env.PORT ?? 4000),
  HOST: process.env.HOST ?? '0.0.0.0',
  DB_DRIVER: (process.env.DB_DRIVER ?? 'pglite') as 'pglite' | 'postgres' | 'mysql',
  PGLITE_DATA_DIR:
    process.env.PGLITE_DATA_DIR === 'memory://'
      ? 'memory://'
      : path.resolve(__dirname, '../../', process.env.PGLITE_DATA_DIR ?? './data/pgdata'),
  DATABASE_URL:
    process.env.DATABASE_URL ??
    'postgresql://sanmartin_wms:SanMartin2026!@localhost:5432/bodega_finca_paraiso',
  MYSQL_URL:
    process.env.MYSQL_URL ??
    'mysql://sanmartin_wms:SanMartin2026!@localhost:3306/bodega_finca_paraiso',
  APP_SECRET:
    process.env.APP_SECRET ??
    'csm-finca-el-paraiso-bodega-2026-dev-secret-change-in-prod',
  CORS_ORIGINS: (
    process.env.CORS_ORIGINS ??
    'http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173,http://localhost:8080'
  )
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  SESSION_COOKIE_NAME: 'sm_finca_session',
  SESSION_TTL_HOURS: Number(process.env.SESSION_TTL_HOURS ?? 12),
  BRAND_ASSETS_DIR: path.resolve(__dirname, '../../assets/brand'),
  SICE_SYNC_MODE: (process.env.SICE_SYNC_MODE ?? 'auto') as 'auto' | 'mssql' | 'local',
  SICE_SQLSERVER_HOST: (process.env.SICE_SQLSERVER_HOST ?? '').trim(),
  SICE_SQLSERVER_PORT: Number(process.env.SICE_SQLSERVER_PORT ?? 1433),
  SICE_SQLSERVER_DB: (process.env.SICE_SQLSERVER_DB ?? 'DBSICEV2').trim(),
  SICE_SQLSERVER_USER: (process.env.SICE_SQLSERVER_USER ?? '').trim(),
  SICE_SQLSERVER_PASSWORD: process.env.SICE_SQLSERVER_PASSWORD ?? '',
  SICE_SQLSERVER_INTEGRATED_AUTH:
    (process.env.SICE_SQLSERVER_INTEGRATED_AUTH ?? '').toLowerCase() === 'true',
  SICE_SQLSERVER_CONNECTION_STRING: (process.env.SICE_SQLSERVER_CONNECTION_STRING ?? '').trim(),

  // Alertas de stock mínimo por correo (Outlook / Hotmail SMTP)
  SMTP_ENABLED: (process.env.SMTP_ENABLED ?? '').toLowerCase() !== 'false',
  SMTP_HOST: (process.env.SMTP_HOST ?? 'smtp.office365.com').trim(),
  SMTP_PORT: Number(process.env.SMTP_PORT ?? 587),
  SMTP_SECURE: (process.env.SMTP_SECURE ?? 'false').toLowerCase() === 'true',
  SMTP_USER: (process.env.SMTP_USER ?? '').trim(),
  SMTP_PASS: process.env.SMTP_PASS ?? '',
  SMTP_FROM: (process.env.SMTP_FROM ?? '').trim(),
  ALERT_RECIPIENTS: (process.env.ALERT_RECIPIENTS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  ALERT_DAILY_HOUR: Number(process.env.ALERT_DAILY_HOUR ?? 7),
  ALERT_COOLDOWN_MINUTES: Number(process.env.ALERT_COOLDOWN_MINUTES ?? 240),
};
