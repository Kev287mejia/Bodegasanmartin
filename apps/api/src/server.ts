import Fastify from 'fastify';
import cookie from '@fastify/cookie';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import { env } from './configuracion/entorno.js';
import { DomainError } from './nucleo/errores.js';
import { closeDatabase, getActiveDriver, initDatabase } from './base-datos/cliente.js';
import { seedIfEmpty } from './base-datos/semilla.js';
import { startDailyAlertScheduler } from './servicios/alertas.js';
import { authRoutes } from './rutas/autenticacion.js';
import { dashboardRoutes } from './rutas/panel.js';
import { warehouseRoutes } from './rutas/bodega.js';
import { inventoryRoutes } from './rutas/inventario.js';
import { remissionRoutes } from './rutas/remisiones.js';
import { auditRoutes } from './rutas/auditoria.js';
import { userRoutes } from './rutas/usuarios.js';
import { toolRoutes } from './rutas/herramientas.js';
import { reportRoutes } from './rutas/reportes.js';
import { requisitionRoutes } from './rutas/requisas.js';

export async function buildServer() {
  await initDatabase();
  const seeded = await seedIfEmpty();

  const app = Fastify({
    logger: {
      level: env.NODE_ENV === 'production' ? 'info' : 'warn',
    },
    trustProxy: true,
  });

  await app.register(helmet, {
    contentSecurityPolicy: false,
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  });

  await app.register(cors, {
    origin: (origin, cb) => {
      if (!origin) return cb(null, true);
      if (
        env.CORS_ORIGINS.includes(origin) ||
        /^http:\/\/(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+)(:\d+)?$/.test(
          origin
        )
      ) {
        return cb(null, true);
      }
      cb(null, false);
    },
    credentials: true,
  });

  await app.register(cookie, {
    secret: env.APP_SECRET,
  });

  app.get('/api/health', async () => ({
    status: 'ok',
    service: 'bodega-finca-el-paraiso-api',
    owner: 'Carnes San Martín',
    dbDriver: getActiveDriver(),
    timestamp: new Date().toISOString(),
  }));

  await app.register(authRoutes);
  await app.register(dashboardRoutes);
  await app.register(warehouseRoutes);
  await app.register(inventoryRoutes);
  await app.register(remissionRoutes);
  await app.register(requisitionRoutes);
  await app.register(toolRoutes);
  await app.register(reportRoutes);
  await app.register(auditRoutes);
  await app.register(userRoutes);

  app.setErrorHandler((err, _req, reply) => {
    if (err instanceof DomainError) {
      return reply.status(err.statusCode).send({
        error: err.code,
        message: err.message,
        ...(err.details !== undefined ? { issues: err.details } : {}),
      });
    }

    app.log.error(err);
    const fastifyErr = err as { statusCode?: number; message?: string };
    const status = fastifyErr.statusCode ?? 500;
    return reply.status(status).send({
      error: 'INTERNAL_ERROR',
      message:
        status < 500 && fastifyErr.message
          ? fastifyErr.message
          : 'Error interno en el servidor de Bodega Finca El Paraíso.',
    });
  });

  return { app, seeded };
}

async function start() {
  const { app, seeded } = await buildServer();
  const stopAlerts = startDailyAlertScheduler();

  const shutdown = async () => {
    stopAlerts();
    await app.close();
    await closeDatabase();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  await app.listen({ port: env.PORT, host: env.HOST });
  const driver = getActiveDriver();
  const driverLabel =
    driver === 'mysql'
      ? 'MYSQL (MySQL 8.4/9.x InnoDB + Triggers)'
      : `${driver.toUpperCase()} (PostgreSQL ACID + Triggers)`;
  console.log('');
  console.log('===================================================================');
  console.log('  CARNES SAN MARTÍN · BODEGA FINCA EL PARAÍSO (API WMS)');
  console.log(`  Servidor local : http://localhost:${env.PORT}`);
  console.log(`  Motor SQL      : ${driverLabel}`);
  console.log(`  Seed inicial   : ${seeded ? 'Base nueva (usuario administrador y áreas base)' : 'Base existente'}`);
  console.log('===================================================================');
  console.log('');
}

// Ejecutar solo cuando es el punto de entrada directo
const isMain = process.argv[1]?.endsWith('server.ts') || process.argv[1]?.endsWith('server.js');
if (isMain) {
  start().catch((err) => {
    console.error('[FATAL] No se pudo iniciar la API:', err);
    process.exit(1);
  });
}
