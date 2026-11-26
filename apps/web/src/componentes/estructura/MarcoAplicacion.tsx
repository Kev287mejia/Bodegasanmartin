import React, { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useRouterState } from '@tanstack/react-router';
import {
  LayoutGrid,
  ArrowUpRightFromSquare,
  Boxes,
  ClipboardList,
  FileText,
  Map as MapIcon,
  Wrench,
  BarChart3,
  ShieldAlert,
  Users,
  Search,
  LogOut,
  Menu,
  X,
} from 'lucide-react';
import clsx from 'clsx';
import { PERMISSIONS, ROLE_META, type Permission } from '@sanmartin/shared';
import { api } from '../../servicios';
import { useAuth } from '../../contextos/SesionContexto';
import { useTheme } from '../../configuracion/tema';
import { obtenerIniciales } from '../../utilidades/formato';
import { CommandPalette } from './BuscadorRapido';

type AppRoutePath =
  | '/'
  | '/requisas-sice'
  | '/salidas'
  | '/inventario'
  | '/remisiones'
  | '/formatos'
  | '/herramientas'
  | '/mapa-bodega'
  | '/reportes'
  | '/auditoria'
  | '/usuarios';

interface NavItem {
  to: AppRoutePath;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  permission?: Permission;
  group: 'Operación' | 'Catálogo y Bodega' | 'Control y Sistema';
}

const NAV_ITEMS: NavItem[] = [
  { to: '/', label: 'Inicio', icon: LayoutGrid, permission: PERMISSIONS.DASHBOARD_VIEW, group: 'Operación' },
  {
    to: '/requisas-sice',
    label: 'Requisas SICE',
    icon: ClipboardList,
    permission: PERMISSIONS.REQUISITION_VIEW,
    group: 'Operación',
  },
  {
    to: '/salidas',
    label: 'Dar salida',
    icon: ArrowUpRightFromSquare,
    permission: PERMISSIONS.REMISSION_ISSUE,
    group: 'Operación',
  },
  {
    to: '/remisiones',
    label: 'Remisiones',
    icon: FileText,
    permission: PERMISSIONS.REMISSION_VIEW_ALL,
    group: 'Operación',
  },
  { to: '/inventario', label: 'Inventario', icon: Boxes, permission: PERMISSIONS.INVENTORY_VIEW, group: 'Catálogo y Bodega' },
  {
    to: '/mapa-bodega',
    label: 'Áreas y estantes',
    icon: MapIcon,
    permission: PERMISSIONS.INVENTORY_VIEW,
    group: 'Catálogo y Bodega',
  },
  {
    to: '/herramientas',
    label: 'Herramientas',
    icon: Wrench,
    permission: PERMISSIONS.TOOLS_MANAGE,
    group: 'Catálogo y Bodega',
  },
  {
    to: '/formatos',
    label: 'Formatos y actas',
    icon: FileText,
    permission: PERMISSIONS.REMISSION_VIEW_ALL,
    group: 'Catálogo y Bodega',
  },
  {
    to: '/reportes',
    label: 'Reportes',
    icon: BarChart3,
    permission: PERMISSIONS.REPORTS_VIEW,
    group: 'Control y Sistema',
  },
  {
    to: '/auditoria',
    label: 'Auditoría',
    icon: ShieldAlert,
    permission: PERMISSIONS.AUDIT_VIEW_FULL,
    group: 'Control y Sistema',
  },
  { to: '/usuarios', label: 'Usuarios', icon: Users, permission: PERMISSIONS.USERS_MANAGE, group: 'Control y Sistema' },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, can, logout } = useAuth();
  const { isDark, toggle: toggleTheme } = useTheme();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const [cmdOpen, setCmdOpen] = useState(false);
  const [mobileMenu, setMobileMenu] = useState(false);
  const [clock, setClock] = useState(() =>
    new Intl.DateTimeFormat('es-NI', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date())
  );

  useEffect(() => {
    const id = setInterval(() => {
      setClock(
        new Intl.DateTimeFormat('es-NI', {
          weekday: 'short',
          day: 'numeric',
          month: 'short',
          hour: '2-digit',
          minute: '2-digit',
        }).format(new Date())
      );
    }, 30_000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen((v) => !v);
      } else if (e.key === 'Escape') {
        setCmdOpen(false);
        setMobileMenu(false);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  const visibleNav = NAV_ITEMS.filter((item) => !item.permission || can(item.permission));

  const siceStatusQuery = useQuery({
    queryKey: ['sice-status'],
    queryFn: api.sice.status,
    enabled: Boolean(user),
    refetchInterval: 20_000,
  });
  const pendingSiceCount =
    (siceStatusQuery.data?.summary.pendingCount ?? 0) +
    (siceStatusQuery.data?.summary.partialCount ?? 0);

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[#141312] text-white">
      {/* Cabecera de Marca */}
      <div className="p-4">
        <div className="bg-white rounded-xl p-3 flex items-center gap-3 shadow-sm">
          <img
            src="/brand/logo-san-martin.jpg"
            alt="Carnes San Martín"
            className="w-10 h-10 object-contain shrink-0"
          />
          <div className="min-w-0">
            <div className="font-display font-bold text-[14px] leading-tight text-[#171614] tracking-tight truncate">
              Finca El Paraíso
            </div>
            <div className="text-[11px] font-medium text-[#DC141A] mt-0.5">
              Bodega · San Martín
            </div>
          </div>
        </div>
      </div>

      {/* Navegación */}
      <nav aria-label="Navegación principal" className="flex-1 overflow-y-auto px-3 py-2 space-y-4">
        {(['Operación', 'Catálogo y Bodega', 'Control y Sistema'] as const).map((group) => {
          const items = visibleNav.filter((item) => item.group === group);
          if (items.length === 0) return null;
          return (
            <div key={group} className="space-y-1">
              <div className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-[#6B655D]">
                {group}
              </div>
              {items.map((item) => {
                const Icon = item.icon;
                const active =
                  item.to === '/' ? pathname === '/' : pathname.startsWith(item.to);
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    aria-current={active ? 'page' : undefined}
                    onClick={() => setMobileMenu(false)}
                    className={clsx(
                      'group flex items-center gap-3 px-3 py-2 rounded-xl text-[13.5px] transition-all',
                      active
                        ? 'bg-[#262421] text-white font-semibold shadow-xs'
                        : 'text-[#A6A096] font-medium hover:text-white hover:bg-[#1E1C1A]'
                    )}
                  >
                    <Icon
                      aria-hidden="true"
                      className={clsx(
                        'w-[18px] h-[18px] shrink-0 transition-colors',
                        active ? 'text-[#DC141A]' : 'text-[#78726A] group-hover:text-zinc-200'
                      )}
                    />
                    <span className="truncate flex-1">{item.label}</span>
                    {item.to === '/requisas-sice' && pendingSiceCount > 0 && (
                      <span
                        aria-label={`${pendingSiceCount} requisas pendientes`}
                        className="px-1.5 py-0.5 rounded-full bg-[#DC141A] text-white font-mono text-[10px] font-bold"
                      >
                        {pendingSiceCount}
                      </span>
                    )}
                    {active && <span aria-hidden="true" className="w-1.5 h-1.5 rounded-full bg-[#DC141A]" />}
                  </Link>
                );
              })}
            </div>
          );
        })}
      </nav>

      {/* Perfil de Usuario */}
      {user && (
        <div className="p-3.5 m-3 rounded-xl bg-[#1C1A18] border border-white/[0.06]">
          <div className="flex items-center gap-3">
            <div
              className={clsx(
                'w-9 h-9 rounded-full flex items-center justify-center font-display text-xs font-bold shrink-0',
                user.role === 'SUPER_ADMIN'
                  ? 'bg-[#DC141A] text-white'
                  : 'bg-[#2F2C28] text-white'
              )}
            >
              {obtenerIniciales(user.fullName)}
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-[13px] font-semibold text-white truncate">
                {user.fullName}
              </div>
              <div className="text-[11px] text-[#9A948A] truncate">
                {ROLE_META[user.role].label}
              </div>
            </div>
          </div>
          <button
            onClick={() => void logout()}
            className="mt-3 w-full flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-xs font-medium text-[#C9C4BC] bg-white/[0.04] hover:bg-white/[0.1] hover:text-white transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" /> Cerrar sesión
          </button>
        </div>
      )}
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F5F3EF]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[60] focus:px-4 focus:py-2 focus:rounded-lg focus:bg-[#DC141A] focus:text-white focus:text-xs focus:font-semibold focus:shadow-lg"
      >
        Saltar al contenido principal
      </a>

      <aside className="hidden lg:block w-60 shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {mobileMenu && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Menú de navegación"
          className="fixed inset-0 z-50 lg:hidden flex"
        >
          <div className="w-68 h-full shadow-2xl">{sidebarContent}</div>
          <div className="flex-1 bg-black/55" onClick={() => setMobileMenu(false)} />
        </div>
      )}

      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 h-15 bg-[#F5F3EF]/85 backdrop-blur-md border-b border-[#E6E2D9] px-4 lg:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenu((v) => !v)}
              aria-expanded={mobileMenu}
              aria-label={mobileMenu ? 'Cerrar menú de navegación' : 'Abrir menú de navegación'}
              className="lg:hidden p-2.5 rounded-lg bg-white border border-[#E6E2D9] text-[#171614] cursor-pointer"
            >
              {mobileMenu ? (
                <X className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Menu className="w-4 h-4" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setCmdOpen(true)}
              aria-label="Buscar producto, lote o remisión (Ctrl K)"
              className="flex items-center gap-2.5 px-3.5 py-2 rounded-xl bg-white border border-[#E6E2D9] hover:border-[#C9C3B8] text-xs text-[#7D776E] transition-colors cursor-pointer w-56 sm:w-80 justify-between shadow-2xs"
            >
              <span className="flex items-center gap-2 truncate">
                <Search className="w-3.5 h-3.5 text-[#DC141A]" aria-hidden="true" />
                <span className="truncate">Buscar producto, lote o remisión...</span>
              </span>
              <kbd className="hidden sm:inline text-[10px] font-mono px-1.5 py-0.5 rounded bg-[#F5F3EF] border border-[#E6E2D9] text-[#69645C]">
                Ctrl K
              </kbd>
            </button>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={toggleTheme}
              title={isDark ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
              aria-label={isDark ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-white border border-[#E5E7EB] text-xs font-medium text-[#374151] hover:border-[#111827] transition-colors cursor-pointer"
            >
              {isDark ? (
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  className="w-4 h-4 text-amber-400 shrink-0"
                  aria-hidden="true"
                >
                  <circle cx="12" cy="12" r="4.25" fill="currentColor" fillOpacity="0.2" stroke="currentColor" strokeWidth="1.75" />
                  <path
                    d="M12 2.75v2.1M12 19.15v2.1M4.93 4.93l1.48 1.48M17.59 17.59l1.48 1.48M2.75 12h2.1M19.15 12h2.1M4.93 19.07l1.48-1.48M17.59 6.41l1.48-1.48"
                    stroke="currentColor"
                    strokeWidth="1.75"
                    strokeLinecap="round"
                  />
                </svg>
              ) : (
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  className="w-4 h-4 text-[#111827] shrink-0"
                  aria-hidden="true"
                >
                  <path
                    d="M20.354 15.354A8.5 8.5 0 0 1 8.646 3.646 8.503 8.503 0 0 0 12 20a8.503 8.503 0 0 0 8.354-4.646Z"
                    fill="currentColor"
                    fillOpacity="0.14"
                    stroke="currentColor"
                    strokeWidth="1.75"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <path
                    d="M17.5 4.5v2.5M16.25 5.75h2.5M19.75 9v1.5M19 9.75h1.5"
                    stroke="#DC141A"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                  />
                </svg>
              )}
              <span className="hidden sm:inline">{isDark ? 'Claro' : 'Oscuro'}</span>
            </button>
            <div className="text-xs font-medium text-[#69645C] tabular-nums capitalize">
              {clock}
            </div>
          </div>
        </header>

        <main id="main-content" tabIndex={-1} className="flex-1 p-4 lg:px-6 lg:py-6 max-w-[1520px] w-full mx-auto focus:outline-none">
          {children}
        </main>
      </div>

      <CommandPalette open={cmdOpen} onClose={() => setCmdOpen(false)} />
    </div>
  );
}
