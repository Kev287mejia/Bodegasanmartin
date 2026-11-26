export const PRODUCT_CATEGORIES = [
  'FARMACIA_VETERINARIA',
  'AGROQUIMICOS',
  'ALIMENTOS_Y_SALES',
  'REPUESTOS_MAQUINARIA',
  'FERRETERIA_Y_CERCAS',
  'COMBUSTIBLES_LUBRICANTES',
  'INSUMOS_GENERALES_EPP',
] as const;

export type ProductCategory = (typeof PRODUCT_CATEGORIES)[number];

export const CATEGORY_LABELS: Record<ProductCategory, string> = {
  FARMACIA_VETERINARIA: 'Farmacia Veterinaria',
  AGROQUIMICOS: 'Agroquímicos y Pasturas',
  ALIMENTOS_Y_SALES: 'Alimentos y Sales Minerales',
  REPUESTOS_MAQUINARIA: 'Repuestos y Maquinaria',
  FERRETERIA_Y_CERCAS: 'Ferretería y Cercas',
  COMBUSTIBLES_LUBRICANTES: 'Combustibles y Lubricantes',
  INSUMOS_GENERALES_EPP: 'Insumos Generales y EPP',
};

export const PRODUCT_UNITS = [
  'ML',
  'CC',
  'UND',
  'FRASCO',
  'DOSIS',
  'SACO',
  'KG',
  'LB',
  'LITRO',
  'GALON',
  'CAJA',
  'ROLLO',
  'PAR',
  'JUEGO',
  'METRO',
  'BARRIL',
  'BOLSA',
  'BOTELLA',
] as const;

export type ProductUnit = (typeof PRODUCT_UNITS)[number];

export const REQUISITION_STATUSES = [
  'PENDIENTE',
  'DESPACHADA',
  'PARCIAL',
  'ANULADA',
] as const;
export type RequisitionStatus = (typeof REQUISITION_STATUSES)[number];

export const SICE_AREAS = [
  { code: 'MANEJO', name: 'Área de Manejo Ganadero' },
  { code: 'SANIDAD', name: 'Sanidad Animal y Veterinaria' },
  { code: 'CORRALES', name: 'Corrales de Engorde y Báscula' },
  { code: 'POTREROS_NORTE', name: 'Potreros Sector Norte (Ceba)' },
  { code: 'POTREROS_SUR', name: 'Potreros Sector Sur (Cría y Desarrollo)' },
  { code: 'CUARENTENA', name: 'Corrales de Recepción y Cuarentena' },
] as const;

export const REMISSION_STATUSES = ['ACTIVA', 'ELIMINADA'] as const;
export type RemissionStatus = (typeof REMISSION_STATUSES)[number];

export const LEDGER_MOVEMENT_TYPES = [
  'ENTRADA',
  'ENTRADA_COMPRA',
  'SALIDA',
  'SALIDA_REQUISA',
  'DEVOLUCION_REQUISA',
  'DEVOLUCION_PARCIAL',
  'REVERSION_ELIMINACION',
  'BAJA_MERMA',
  'AJUSTE_INV',
  'AJUSTE_POSITIVO',
  'AJUSTE_NEGATIVO',
] as const;
export type LedgerMovementType = (typeof LEDGER_MOVEMENT_TYPES)[number];

export const WRITEOFF_REASONS = [
  'VENCIMIENTO',
  'DANO_ROTURA',
  'MERMA_FISICA',
  'CONTAMINACION',
] as const;
export type WriteoffReason = (typeof WRITEOFF_REASONS)[number];

export const WRITEOFF_REASON_LABELS: Record<WriteoffReason, string> = {
  VENCIMIENTO: 'Producto vencido',
  DANO_ROTURA: 'Envase roto o dañado',
  MERMA_FISICA: 'Merma o derrame',
  CONTAMINACION: 'Contaminación o pérdida de cadena fría',
};

export const TOOL_LOAN_STATUSES = ['PRESTADO', 'DEVUELTO'] as const;
export type ToolLoanStatus = (typeof TOOL_LOAN_STATUSES)[number];

export const DELETION_CATEGORIES = [
  'ERROR_CAPTURA',
  'DEVOLUCION_TOTAL',
  'DUPLICIDAD_DOCUMENTO',
  'CANCELACION_OPERATIVA',
  'AJUSTE_AUDITORIA',
] as const;
export type DeletionCategory = (typeof DELETION_CATEGORIES)[number];

export const DELETION_CATEGORY_LABELS: Record<DeletionCategory, string> = {
  ERROR_CAPTURA: 'Error de captura o cantidad',
  DEVOLUCION_TOTAL: 'Devolución total de material a bodega',
  DUPLICIDAD_DOCUMENTO: 'Documento duplicado',
  CANCELACION_OPERATIVA: 'Cancelación de orden operativa en finca',
  AJUSTE_AUDITORIA: 'Corrección solicitada por auditoría interna',
};

export const AUDIT_ACTIONS = [
  'AUTH_LOGIN',
  'AUTH_LOGIN_FAILED',
  'AUTH_LOGOUT',
  'SESSION_REVOKED',
  'PRODUCT_CREATED',
  'PRODUCT_UPDATED',
  'PRODUCT_PRICE_UPDATED',
  'PRODUCT_IMPORTED',
  'PRODUCT_DELETED',
  'INVENTORY_PURGED',
  'STOCK_ENTRY',
  'STOCK_ADJUSTED',
  'BATCH_WRITEOFF',
  'REMISSION_ISSUED',
  'REMISSION_RETURNED',
  'REMISSION_DELETED',
  'REQUISITION_CREATED',
  'REQUISITION_DISPATCHED',
  'REQUISITION_CANCELLED',
  'TOOL_LOANED',
  'TOOL_RETURNED',
  'BACKUP_EXPORTED',
  'ZONE_CREATED',
  'LOCATION_CREATED',
  'DESTINATION_CREATED',
  'USER_CREATED',
  'USER_UPDATED',
  'USER_PASSWORD_RESET',
] as const;

export type AuditAction = (typeof AUDIT_ACTIONS)[number];

export const AUDIT_ACTION_LABELS: Record<AuditAction, string> = {
  AUTH_LOGIN: 'Inicio de sesión',
  AUTH_LOGIN_FAILED: 'Intento fallido de acceso',
  AUTH_LOGOUT: 'Cierre de sesión',
  SESSION_REVOKED: 'Sesión revocada',
  PRODUCT_CREATED: 'Producto registrado',
  PRODUCT_UPDATED: 'Producto actualizado',
  PRODUCT_PRICE_UPDATED: 'Precio unitario actualizado',
  PRODUCT_IMPORTED: 'Carga masiva de productos',
  PRODUCT_DELETED: 'Producto eliminado',
  INVENTORY_PURGED: 'Inventario vaciado',
  STOCK_ENTRY: 'Entrada de mercancía',
  STOCK_ADJUSTED: 'Ajuste de inventario',
  BATCH_WRITEOFF: 'Baja por vencimiento / merma',
  REMISSION_ISSUED: 'Salida emitida',
  REMISSION_RETURNED: 'Devolución parcial',
  REMISSION_DELETED: 'Remisión eliminada',
  REQUISITION_CREATED: 'Requisa SICE registrada',
  REQUISITION_DISPATCHED: 'Requisa SICE despachada',
  REQUISITION_CANCELLED: 'Requisa SICE anulada (reversión)',
  TOOL_LOANED: 'Herramienta prestada',
  TOOL_RETURNED: 'Herramienta devuelta',
  BACKUP_EXPORTED: 'Respaldo descargado',
  ZONE_CREATED: 'Zona creada',
  LOCATION_CREATED: 'Ubicación creada',
  DESTINATION_CREATED: 'Destino creado',
  USER_CREATED: 'Usuario creado',
  USER_UPDATED: 'Usuario actualizado',
  USER_PASSWORD_RESET: 'Contraseña restablecida',
};

export interface RemissionAreaFormatDef {
  id: string;
  inventoryArea: string;
  title: string;
  subtitle: string;
  paperTone: 'white' | 'cream';
  accentColor: 'blue' | 'red';
  checkboxes: readonly string[];
  categories: readonly ProductCategory[];
}

export const REMISSION_AREA_FORMATS: readonly RemissionAreaFormatDef[] = [
  {
    id: 'VET_SANIDAD',
    inventoryArea: 'Sanidad y Veterinaria',
    title: 'Producto Veterinario (Sanidad)',
    subtitle: 'PRODUCTO VETERINARIO (SANIDAD)',
    paperTone: 'white',
    accentColor: 'blue',
    checkboxes: [],
    categories: ['FARMACIA_VETERINARIA'],
  },
  {
    id: 'VET_BOTIQUIN_HOTELERIA',
    inventoryArea: 'Sanidad y Veterinaria',
    title: 'Botiquín Veterinario Hotelería y Maquila',
    subtitle: 'BOTIQUÍN VETERINARIO HOTELERÍA Y MAQUILA',
    paperTone: 'white',
    accentColor: 'blue',
    checkboxes: [],
    categories: ['FARMACIA_VETERINARIA'],
  },
  {
    id: 'VET_HOTELERIA_MAQUILA',
    inventoryArea: 'Sanidad y Veterinaria',
    title: 'Producto Veterinario Hotelería y Maquila',
    subtitle: 'PRODUCTO VETERINARIO HOTELERÍA Y MAQUILA',
    paperTone: 'white',
    accentColor: 'blue',
    checkboxes: [],
    categories: ['FARMACIA_VETERINARIA'],
  },
  {
    id: 'VET_MANEJO_1',
    inventoryArea: 'Manejo Ganadero',
    title: 'Producto Veterinario (Manejo)',
    subtitle: 'PRODUCTO VETERINARIO (MANEJO)',
    paperTone: 'white',
    accentColor: 'blue',
    checkboxes: ['PROD. VETERINARIO', 'SUMINISTRO', 'PROD. LIMPIEZA', 'EPP.'],
    categories: ['FARMACIA_VETERINARIA', 'INSUMOS_GENERALES_EPP'],
  },
  {
    id: 'VET_MANEJO_2',
    inventoryArea: 'Manejo Ganadero',
    title: 'Producto Veterinario (Manejo #2)',
    subtitle: 'PRODUCTO VETERINARIO (MANEJO #2)',
    paperTone: 'white',
    accentColor: 'blue',
    checkboxes: ['PROD. VETERINARIO', 'SUMINISTRO', 'PROD. LIMPIEZA', 'EPP.'],
    categories: ['FARMACIA_VETERINARIA', 'INSUMOS_GENERALES_EPP'],
  },
  {
    id: 'AGROQUIMICOS',
    inventoryArea: 'Agroquímicos y Pasturas',
    title: 'Agroquímicos',
    subtitle: 'AGROQUÍMICOS',
    paperTone: 'white',
    accentColor: 'blue',
    checkboxes: ['PROD. AGROQUÍMICO', 'SUMINISTRO', 'PROD. LIMPIEZA', 'EPP.'],
    categories: ['AGROQUIMICOS', 'INSUMOS_GENERALES_EPP'],
  },
  {
    id: 'AREA_ALIMENTACION',
    inventoryArea: 'Alimentación y Planta',
    title: 'Área: Alimentación',
    subtitle: 'ÁREA: ALIMENTACIÓN',
    paperTone: 'white',
    accentColor: 'blue',
    checkboxes: [
      'Productos Dieta',
      'Productos Químicos',
      'Materiales y Suministros',
      'Papelería y Útiles de Oficina',
      'Piezas y Repuestos',
      '(EPP) Equipo de Trabajo',
    ],
    categories: ['ALIMENTOS_Y_SALES', 'AGROQUIMICOS', 'INSUMOS_GENERALES_EPP'],
  },
  {
    id: 'AREA_PLANTA_ALIMENTOS',
    inventoryArea: 'Alimentación y Planta',
    title: 'Área: Planta de Alimentos',
    subtitle: 'ÁREA: PLANTA DE ALIMENTOS',
    paperTone: 'white',
    accentColor: 'blue',
    checkboxes: [
      'Productos Dieta',
      'Productos Químicos',
      'Materiales y Suministros',
      'Papelería y Útiles de Oficina',
      'Piezas y Repuestos',
      '(EPP) Equipo de Trabajo',
    ],
    categories: ['ALIMENTOS_Y_SALES', 'REPUESTOS_MAQUINARIA', 'INSUMOS_GENERALES_EPP'],
  },
  {
    id: 'TALLER_MECANICA',
    inventoryArea: 'Mantenimiento y Taller',
    title: 'Taller de Mecánica',
    subtitle: 'TALLER DE MECÁNICA',
    paperTone: 'white',
    accentColor: 'blue',
    checkboxes: [
      'Materiales y Suministros',
      'Papelería y Útiles de Oficina',
      'Piezas y Repuestos',
      '(EPP) Equipo de Trabajo',
    ],
    categories: ['REPUESTOS_MAQUINARIA', 'FERRETERIA_Y_CERCAS', 'INSUMOS_GENERALES_EPP'],
  },
  {
    id: 'AREA_MANTENIMIENTOS',
    inventoryArea: 'Mantenimiento y Taller',
    title: 'Área: Mantenimientos',
    subtitle: 'ÁREA: MANTENIMIENTOS',
    paperTone: 'white',
    accentColor: 'blue',
    checkboxes: [
      'Materiales y Suministros',
      'Papelería y Útiles de Oficina',
      'Piezas y Repuestos',
      '(EPP) Equipo de Trabajo',
    ],
    categories: ['FERRETERIA_Y_CERCAS', 'REPUESTOS_MAQUINARIA', 'INSUMOS_GENERALES_EPP'],
  },
  {
    id: 'AREA_MANTENIMIENTO_CORRALES',
    inventoryArea: 'Mantenimiento y Taller',
    title: 'Área: Mantenimiento Corrales',
    subtitle: 'ÁREA: MANTENIMIENTO CORRALES',
    paperTone: 'white',
    accentColor: 'blue',
    checkboxes: [
      'Materiales y Suministros',
      'Papelería y Útiles de Oficina',
      'Piezas y Repuestos',
      '(EPP) Equipo de Trabajo',
    ],
    categories: ['FERRETERIA_Y_CERCAS', 'INSUMOS_GENERALES_EPP'],
  },
  {
    id: 'COMBUSTIBLE_LUBRICANTES',
    inventoryArea: 'Combustibles y Lubricantes',
    title: 'Combustible y Lubricantes',
    subtitle: 'COMBUSTIBLE Y LUBRICANTES',
    paperTone: 'cream',
    accentColor: 'red',
    checkboxes: [],
    categories: ['COMBUSTIBLES_LUBRICANTES'],
  },
  {
    id: 'AREA_PROYECTO',
    inventoryArea: 'Proyectos',
    title: 'Área: Proyecto',
    subtitle: 'ÁREA: PROYECTO',
    paperTone: 'white',
    accentColor: 'blue',
    checkboxes: [
      'Materiales y Suministros',
      'Papelería y Útiles de Oficina',
      'Piezas y Repuestos',
      '(EPP) Equipo de Trabajo',
    ],
    categories: ['FERRETERIA_Y_CERCAS', 'REPUESTOS_MAQUINARIA', 'INSUMOS_GENERALES_EPP'],
  },
  {
    id: 'SUMINISTRO',
    inventoryArea: 'Insumos y Suministros',
    title: 'Suministro',
    subtitle: 'SUMINISTRO',
    paperTone: 'white',
    accentColor: 'red',
    checkboxes: [
      'Materiales y Suministros',
      'Papelería y Útiles de Oficina',
      'Piezas y Repuestos',
      '(EPP) Equipo de Trabajo',
    ],
    categories: ['INSUMOS_GENERALES_EPP', 'FERRETERIA_Y_CERCAS', 'REPUESTOS_MAQUINARIA'],
  },
] as const;

export type RemissionAreaFormatId = (typeof REMISSION_AREA_FORMATS)[number]['id'];

export interface OperationalActaFormatDef {
  id:
    | 'GANADO_SALIDAS'
    | 'ACTA_VET_GANADO_ENFERMO'
    | 'ACTA_TRASLADO_GANADO'
    | 'ACTA_HOTELERIA_MAQUILA'
    | 'ACTA_TRASLADO_ALIMENTO';
  area: string;
  title: string;
  description: string;
  paperTone: 'white' | 'cream';
}

export const OPERATIONAL_ACTA_FORMATS: readonly OperationalActaFormatDef[] = [
  {
    id: 'GANADO_SALIDAS',
    area: 'Ganado y Feedlot',
    title: 'Salidas de Ganado · Feedlot El Paraíso',
    description: 'Muertes, Ventas - Caídos, # Arete, Peso neto a báscula camionera, Comprador y Cédula.',
    paperTone: 'cream',
  },
  {
    id: 'ACTA_VET_GANADO_ENFERMO',
    area: 'Ganado y Feedlot',
    title: 'Acta de Entrega · Productos Veterinarios',
    description: 'Documento oficial de acta de entrega para uso exclusivo de productos veterinarios (conductor y placas).',
    paperTone: 'white',
  },
  {
    id: 'ACTA_TRASLADO_GANADO',
    area: 'Ganado y Feedlot',
    title: 'Acta de Entrega · Traslado de Ganado',
    description: 'Documento oficial de acta de entrega para traslado de ganado con tabla de ID Arete IPSA, # Corral y # Guía.',
    paperTone: 'white',
  },
  {
    id: 'ACTA_HOTELERIA_MAQUILA',
    area: 'Hotelería y Maquila',
    title: 'Hotelería y Maquila · Entrega y Retiro de Ganado',
    description: 'Acta de entrega y retiro de ganado con detalle por Corral, Cant. Cabezas, Kilos Totales y Promedio.',
    paperTone: 'white',
  },
  {
    id: 'ACTA_TRASLADO_ALIMENTO',
    area: 'Alimentación y Planta',
    title: 'Acta de Entrega · Traslado de Alimento',
    description: 'Documento oficial para traslado de alimento con Peso con Carga, Peso Tara, Peso Neto, Conductor, Placa y Ticket Báscula FP.',
    paperTone: 'white',
  },
] as const;
