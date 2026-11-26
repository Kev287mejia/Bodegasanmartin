import type {
  AuditAction,
  DeletionCategory,
  LedgerMovementType,
  Permission,
  ProductCategory,
  ProductUnit,
  RemissionStatus,
  RequisitionStatus,
  Role,
} from '@sanmartin/shared';

export interface SessionUser {
  id: string;
  username: string;
  fullName: string;
  email: string | null;
  role: Role;
  permissions: readonly Permission[];
}

export interface ProductBatchDTO {
  id: string;
  lotNumber: string;
  expiryDate: string | null;
  daysRemaining: number | null;
  isExpired: boolean;
  isExpiringSoon: boolean;
  initialQty: number;
  currentQty: number;
  equivalentPresentations?: number;
  unitCost: number | null;
  supplier: string;
  documentRef: string;
  locationId: string;
  locationCode: string;
  receivedAt: string;
}

export interface ProductDTO {
  id: string;
  sku: string;
  barcode: string | null;
  name: string;
  description: string;
  category: ProductCategory;
  unit: ProductUnit;
  presentationUnit?: ProductUnit;
  presentationFactor?: number;
  unitPrice: number | null;
  totalValue: number | null;
  minStock: number;
  maxStock: number;
  requiresLotExpiry: boolean;
  isActive: boolean;
  defaultLocationId: string;
  locationCode: string;
  zoneId: string;
  zoneCode: string;
  zoneName: string;
  totalStock: number;
  usableStock: number;
  committedStock?: number;
  freeStock?: number;
  equivalentPresentations?: number;
  stockStatus: 'AGOTADO' | 'CRITICO' | 'OPTIMO' | 'EXCEDENTE';
  expiryStatus: 'VENCIDO' | 'POR_VENCER' | 'VIGENTE' | 'SIN_VENCIMIENTO';
  nextExpiryDate: string | null;
  nextExpiryDays: number | null;
  nextUsableExpiryDate?: string | null;
  nextUsableExpiryDays?: number | null;
  batchCount: number;
  batches: ProductBatchDTO[];
}

export interface KardexEntryDTO {
  id: number;
  productId: string;
  batchId: string | null;
  lotNumber: string;
  movementType: LedgerMovementType;
  quantityDelta: number;
  balanceBefore: number;
  balanceAfter: number;
  referenceType: string;
  referenceId: string;
  referenceFolio: string;
  reason: string;
  performedByName: string;
  performedAt: string;
}

export interface RemissionItemDTO {
  id: string;
  productId: string;
  batchId: string;
  productSkuSnapshot: string;
  productNameSnapshot: string;
  unitSnapshot: string;
  lotNumberSnapshot: string;
  expiryDateSnapshot: string | null;
  locationCodeSnapshot: string;
  itemNote?: string;
  quantity: number;
  returnedQty?: number;
  stockBefore: number;
  stockAfter: number;
}

export interface RemissionReturnDTO {
  id: string;
  remissionId: string;
  remissionFolio: string;
  returnedByName: string;
  reason: string;
  receivedByName: string;
  returnedAt: string;
  itemsSnapshot: Array<{
    remissionItemId: string;
    sku: string;
    productName: string;
    unit: string;
    lotNumber: string;
    quantityReturned: number;
  }>;
}

export interface RemissionDTO {
  id: string;
  folio: string;
  status: RemissionStatus;
  destinationId: string;
  destinationLabel: string;
  recipientName: string;
  recipientIdDoc: string;
  recipientSignature?: string | null;
  notes: string;
  issuedBy: string;
  issuedByName: string;
  issuedByRole: Role;
  issuedAt: string;
  verificationHash: string;
  deletedBy: string | null;
  deletedByName: string | null;
  deletedAt: string | null;
  deletionCategory: DeletionCategory | null;
  deletionReason: string | null;
  itemCount?: number;
  totalQuantity?: number;
  totalReturned?: number;
  items: RemissionItemDTO[];
  returns?: RemissionReturnDTO[];
  auditTrail?: AuditLogDTO[];
}

export interface ToolLoanDTO {
  id: string;
  code: string;
  toolName: string;
  serialOrTag: string;
  quantity: number;
  borrowerName: string;
  borrowerDoc: string;
  destinationId: string | null;
  destinationLabel: string;
  conditionOut: string;
  conditionIn: string | null;
  status: 'PRESTADO' | 'DEVUELTO';
  loanedByName: string;
  loanedAt: string;
  expectedReturnDate: string;
  returnedByName: string | null;
  returnedAt: string | null;
  notes: string;
  daysOut: number;
  daysOverdue: number;
  isOverdue: boolean;
}

export interface ReportsOverviewDTO {
  totals: {
    activeRemissions: number;
    netUnitsDelivered: number;
    netValueDelivered: number;
    returnedUnits: number;
    writeoffsCount: number;
    totalWarehouseValue: number;
  };
  valuationByZone: Array<{
    zoneId: string;
    zoneCode: string;
    zoneName: string;
    productsCount: number;
    totalUnits: number;
    totalValue: number;
    sharePct: number;
  }>;
  byDestination: Array<{
    destinationLabel: string;
    remissionsCount: number;
    netUnits: number;
    netValue: number;
    returnedUnits: number;
    topProducts: Array<{ sku: string; name: string; unit: string; qty: number }>;
  }>;
  byRecipient: Array<{
    recipientName: string;
    remissionsCount: number;
    netUnits: number;
    lastIssuedAt: string;
    destinations: string[];
  }>;
  byIssuer: Array<{
    issuedByName: string;
    issuedByRole: string;
    remissionsCount: number;
    totalLines: number;
    netUnits: number;
  }>;
  productConsumption: Array<{
    productId: string;
    sku: string;
    name: string;
    category: string;
    unit: string;
    dispatchedQty: number;
    returnedQty: number;
    writeoffQty: number;
    netConsumedQty: number;
    currentStock: number;
    dropPct: number;
    consumedValue: number;
    remissionsCount: number;
  }>;
  writeoffs: Array<{
    id: number;
    productSku: string;
    productName: string;
    unit: string;
    quantity: number;
    estimatedValue: number;
    referenceFolio: string;
    reason: string;
    performedByName: string;
    performedAt: string;
  }>;
}

export interface AuditLogDTO {
  id: number;
  action: AuditAction;
  entityType: string;
  entityId: string;
  entityLabel: string;
  actorUserId: string | null;
  actorUsername: string;
  actorFullName: string;
  actorRole: string;
  ipAddress: string;
  userAgent: string;
  beforeData: unknown;
  afterData: unknown;
  metadata: unknown;
  createdAt: string;
}

export interface WarehouseZoneProductDTO {
  id: string;
  sku: string;
  name: string;
  unit: string;
  locationCode: string;
  totalStock: number;
  unitPrice: number | null;
  totalValue: number | null;
}

export interface WarehouseOverviewDTO {
  valuation: {
    currency: 'USD';
    totalWarehouseValue: number;
    valuedProductsCount: number;
    unpricedProductsCount: number;
  } | null;
  zones: Array<{
    id: string;
    code: string;
    name: string;
    description: string;
    temperatureControl: string;
    isActive: boolean;
    locationCount: number;
    productCount: number;
    totalUnits: number;
    totalValue: number | null;
    products: WarehouseZoneProductDTO[];
  }>;
  locations: Array<{
    id: string;
    zoneId: string;
    zoneCode: string;
    zoneName: string;
    code: string;
    aisle: string;
    rack: string;
    level: string;
    bin: string;
    capacityNote: string;
    activeBatchesCount: number;
    totalUnits: number;
    totalValue: number | null;
  }>;
  destinations: Array<{
    id: string;
    code: string;
    name: string;
    supervisor: string;
    isActive: boolean;
  }>;
}

export interface DashboardSummaryDTO {
  system: {
    dbDriver: 'postgres' | 'pglite' | 'mysql';
    serverTime: string;
    warehouseName: string;
    owner: string;
  };
  kpis: {
    activeProducts: number;
    totalUnitsInStock: number;
    totalWarehouseValue: number | null;
    lowStockCount: number;
    expiredBatchCount: number;
    expiringSoonCount: number;
    todayRemissionsCount: number;
    activeRemissionsCount: number;
    pendingRequisitionsCount?: number;
    deletedRemissionsCount: number | null;
    totalZones: number;
    totalLocations: number;
  };
  lowStockProducts: Array<{
    id: string;
    sku: string;
    name: string;
    unit: string;
    category: ProductCategory;
    currentStock: number;
    minStock: number;
    locationCode: string;
    zoneCode: string;
  }>;
  expiringBatches: Array<{
    batchId: string;
    productId: string;
    sku: string;
    productName: string;
    unit: string;
    lotNumber: string;
    expiryDate: string;
    daysRemaining: number;
    currentQty: number;
    locationCode: string;
    status: 'VENCIDO' | 'CRITICO_15D' | 'PROXIMO_30D';
  }>;
  zones: Array<{
    zoneId: string;
    code: string;
    name: string;
    temperatureControl: string;
    skuCount: number;
    totalUnits: number;
    totalValue: number | null;
    locationCount: number;
  }>;
  recentOutputs: Array<{
    id: string;
    folio: string;
    status: RemissionStatus;
    destinationLabel: string;
    recipientName: string;
    issuedByName: string;
    issuedByRole: Role;
    issuedAt: string;
    deletedByName: string | null;
    deletedAt: string | null;
    itemCount: number;
  }>;
  recentAuditEvents: AuditLogDTO[];
}

export interface UsersOverviewDTO {
  users: Array<{
    id: string;
    username: string;
    fullName: string;
    email: string | null;
    role: Role;
    isActive: boolean;
    lastLoginAt: string | null;
    createdAt: string;
    activeSessionsCount: number;
  }>;
  activeSessions: Array<{
    id: string;
    userId: string;
    username: string;
    fullName: string;
    role: Role;
    ipAddress: string;
    userAgent: string;
    createdAt: string;
    expiresAt: string;
  }>;
}

export interface SiceStatusDTO {
  connection: {
    configured: boolean;
    connected: boolean;
    mode: 'DBSICEV2_SQLSERVER' | 'LOCAL_SYNC';
    database: string;
    serverHost: string;
    error?: string;
  };
  areas: ReadonlyArray<{ code: string; name: string }>;
  summary: {
    pendingCount: number;
    partialCount: number;
    dispatchedCount: number;
    cancelledCount: number;
    committedUnitsBase: number;
  };
}

export interface SiceAvailabilityItemDTO {
  productId: string;
  sku: string;
  name: string;
  category: ProductCategory;
  baseUnit: ProductUnit;
  presentationUnit: ProductUnit;
  presentationFactor: number;
  minStockBase: number;
  locationCode: string;
  totalStockBase: number;
  usableStockBase: number;
  committedStockBase: number;
  freeRequestableBase: number;
  equivalentPresentations: number;
  nextFefoExpiry: string | null;
  nextFefoLot: string | null;
  activeBatchesCount: number;
}

export interface SiceFefoLotDTO {
  batchId: string;
  lotNumber: string;
  expiryDate: string | null;
  daysRemaining: number | null;
  availableQtyBase: number;
  locationCode: string;
  isSuggestedFefo: boolean;
}

export interface SiceRequisitionLineDTO {
  id: number;
  requisitionId: number;
  productId: string;
  productSku: string;
  productName: string;
  baseUnit: ProductUnit;
  presentationUnit: ProductUnit;
  presentationFactor: number;
  requestedQtyBase: number;
  dispatchedQtyBase: number;
  pendingQtyBase: number;
  requestedPresentations: number;
  batchId: string | null;
  lotNumberSnapshot: string | null;
  expiryDateSnapshot: string | null;
  lineNote: string;
  allocationsSnapshot: Array<{
    batchId: string;
    lotNumber: string;
    expiryDate: string | null;
    locationCode: string;
    dispatchedQtyBase: number;
  }>;
  totalAvailableBase: number;
  locationCode: string;
  fefoLots: SiceFefoLotDTO[];
}

export interface SiceRequisitionDTO {
  id: number;
  externalSiceId: number | null;
  folio: string;
  requestedAt: string;
  requesterCode: string;
  requesterName: string;
  areaCode: string;
  areaName: string;
  corralCode: string | null;
  sourceSystem: string;
  status: RequisitionStatus;
  notes: string;
  dispatchedByCode: string | null;
  dispatchedByName: string | null;
  dispatchedAt: string | null;
  remissionId: string | null;
  remissionFolio: string | null;
  cancelledByCode: string | null;
  cancelledByName: string | null;
  cancelReason: string | null;
  cancelledAt: string | null;
  itemCount: number;
  totalRequestedBase: number;
  totalDispatchedBase: number;
  items: SiceRequisitionLineDTO[];
}
