import React, { Suspense, lazy } from 'react';
import {
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
} from '@tanstack/react-router';
import { PERMISSIONS } from '@sanmartin/shared';
import { AppShell } from './componentes/estructura/MarcoAplicacion';
import { useAuth } from './contextos/SesionContexto';
import { DashboardPage } from './modulos/panel/PaginaInicio';
import { DispatchPage } from './modulos/salidas/PaginaDarSalida';
import { InventoryPage } from './modulos/inventario/PaginaInventario';
import { LoginPage } from './modulos/acceso/PaginaAcceso';
import { SiceRequisitionsPage } from './modulos/requisas-sice/PaginaRequisasSice';

const RemissionsPage = lazy(() =>
  import('./modulos/remisiones/PaginaRemisiones').then((m) => ({ default: m.RemissionsPage }))
);
const WarehouseMapPage = lazy(() =>
  import('./modulos/bodega/PaginaAreasEstantes').then((m) => ({ default: m.WarehouseMapPage }))
);
const ToolsPage = lazy(() =>
  import('./modulos/herramientas/PaginaHerramientas').then((m) => ({ default: m.ToolsPage }))
);
const ReportsPage = lazy(() =>
  import('./modulos/reportes/PaginaReportes').then((m) => ({ default: m.ReportsPage }))
);
const AuditPage = lazy(() =>
  import('./modulos/auditoria/PaginaAuditoria').then((m) => ({ default: m.AuditPage }))
);
const UsersPage = lazy(() =>
  import('./modulos/usuarios/PaginaUsuarios').then((m) => ({ default: m.UsersPage }))
);
const OperationalFormsPage = lazy(() =>
  import('./modulos/formatos/PaginaFormatosActas').then((m) => ({ default: m.OperationalFormsPage }))
);

function RouteFallback() {
  return (
    <div className="p-10 text-center text-xs font-mono text-[#69645C]">
      Cargando vista...
    </div>
  );
}

function RootLayout() {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen bg-[#0C0C0E] text-white flex flex-col items-center justify-center gap-4">
        <div className="bg-white p-4 sm-chamfer border-t-4 border-[#E60000]">
          <img
            src="/brand/logo-san-martin.jpg"
            alt="Carnes San Martín"
            className="w-16 h-16 object-contain"
          />
        </div>
        <div className="font-mono text-xs uppercase tracking-[0.2em] text-zinc-400">
          Conectando con Bodega Finca El Paraíso...
        </div>
      </div>
    );
  }

  if (!user) {
    return <LoginPage />;
  }

  return (
    <AppShell>
      <Suspense fallback={<RouteFallback />}>
        <Outlet />
      </Suspense>
    </AppShell>
  );
}

function ForbiddenView({ title }: { title: string }) {
  return (
    <div className="sm-card p-8 max-w-xl mx-auto mt-10">
      <div className="text-xs font-semibold text-[#DC141A]">Acceso restringido</div>
      <h2 className="font-display text-2xl font-bold text-[#171614] tracking-tight mt-1">
        {title}
      </h2>
      <p className="text-sm text-[#69645C] mt-2">
        Tu cuenta actual no tiene permisos para acceder a esta sección. Si necesitas acceso,
        solicítalo al Super Administrador.
      </p>
    </div>
  );
}

function ReportsRouteWrapper() {
  const { can } = useAuth();
  return can(PERMISSIONS.REPORTS_VIEW) ? (
    <ReportsPage />
  ) : (
    <ForbiddenView title="Reportes no disponibles" />
  );
}

function AuditRouteWrapper() {
  const { can } = useAuth();
  return can(PERMISSIONS.AUDIT_VIEW_FULL) ? (
    <AuditPage />
  ) : (
    <ForbiddenView title="Auditoría exclusiva del Super Administrador" />
  );
}

function UsersRouteWrapper() {
  const { can } = useAuth();
  return can(PERMISSIONS.USERS_MANAGE) ? (
    <UsersPage />
  ) : (
    <ForbiddenView title="Control Exclusivo del Super Administrador" />
  );
}

const rootRoute = createRootRoute({
  component: RootLayout,
});

const dashboardRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  component: DashboardPage,
});

const siceRequisitionsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/requisas-sice',
  component: SiceRequisitionsPage,
});

const dispatchRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/salidas',
  component: DispatchPage,
});

const inventoryRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/inventario',
  component: InventoryPage,
});

const remissionsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/remisiones',
  component: () => <RemissionsPage />,
});

const operationalFormsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/formatos',
  component: () => <OperationalFormsPage />,
});

const warehouseMapRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/mapa-bodega',
  component: () => <WarehouseMapPage />,
});

const toolsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/herramientas',
  component: () => <ToolsPage />,
});

const reportsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/reportes',
  component: ReportsRouteWrapper,
});

const auditRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/auditoria',
  component: AuditRouteWrapper,
});

const usersRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/usuarios',
  component: UsersRouteWrapper,
});

const routeTree = rootRoute.addChildren([
  dashboardRoute,
  siceRequisitionsRoute,
  dispatchRoute,
  inventoryRoute,
  remissionsRoute,
  operationalFormsRoute,
  toolsRoute,
  warehouseMapRoute,
  reportsRoute,
  auditRoute,
  usersRoute,
]);

export const router = createRouter({
  routeTree,
  defaultNotFoundComponent: DashboardPage,
});

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}
