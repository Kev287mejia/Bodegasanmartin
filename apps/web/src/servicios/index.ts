import { servicioAuditoria } from './auditoria';
import { servicioAutenticacion } from './autenticacion';
import { servicioBodega } from './bodega';
import { servicioHerramientas } from './herramientas';
import { servicioInventario } from './inventario';
import { servicioPanel } from './panel';
import { servicioRemisiones } from './remisiones';
import { servicioReportes } from './reportes';
import { servicioRequisasSice } from './requisas-sice';
import { servicioUsuarios } from './usuarios';

export { ApiError, apiRequest } from './cliente-http';
export * from './tipos';

export const api = {
  auth: servicioAutenticacion,
  dashboard: servicioPanel,
  warehouse: servicioBodega,
  inventory: servicioInventario,
  remissions: servicioRemisiones,
  sice: servicioRequisasSice,
  tools: servicioHerramientas,
  reports: servicioReportes,
  audit: servicioAuditoria,
  users: servicioUsuarios,
};
