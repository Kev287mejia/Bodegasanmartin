import {
  pgTable,
  uuid,
  varchar,
  text,
  boolean,
  timestamp,
  numeric,
  date,
  jsonb,
  serial,
  integer,
} from 'drizzle-orm/pg-core';
import type {
  Role,
  ProductCategory,
  ProductUnit,
  RemissionStatus,
  RequisitionStatus,
  LedgerMovementType,
  AuditAction,
  ToolLoanStatus,
} from '@sanmartin/shared';

export const users = pgTable('users', {
  id: uuid('id').defaultRandom().primaryKey(),
  username: varchar('username', { length: 50 }).notNull().unique(),
  fullName: varchar('full_name', { length: 120 }).notNull(),
  email: varchar('email', { length: 140 }),
  passwordHash: text('password_hash').notNull(),
  role: varchar('role', { length: 24 }).$type<Role>().notNull(),
  isActive: boolean('is_active').notNull().default(true),
  lastLoginAt: timestamp('last_login_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const sessions = pgTable('sessions', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  tokenHash: varchar('token_hash', { length: 128 }).notNull().unique(),
  ipAddress: varchar('ip_address', { length: 64 }).notNull().default('desconocida'),
  userAgent: text('user_agent').notNull().default(''),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
  revokedBy: uuid('revoked_by').references(() => users.id),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const warehouseZones = pgTable('warehouse_zones', {
  id: uuid('id').defaultRandom().primaryKey(),
  code: varchar('code', { length: 20 }).notNull().unique(),
  name: varchar('name', { length: 100 }).notNull(),
  description: text('description').notNull().default(''),
  temperatureControl: varchar('temperature_control', { length: 60 })
    .notNull()
    .default('Ambiente'),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const warehouseLocations = pgTable('warehouse_locations', {
  id: uuid('id').defaultRandom().primaryKey(),
  zoneId: uuid('zone_id')
    .notNull()
    .references(() => warehouseZones.id),
  code: varchar('code', { length: 50 }).notNull().unique(),
  aisle: varchar('aisle', { length: 16 }).notNull(),
  rack: varchar('rack', { length: 16 }).notNull(),
  level: varchar('level', { length: 16 }).notNull(),
  bin: varchar('bin', { length: 16 }).notNull().default('A'),
  capacityNote: text('capacity_note').notNull().default(''),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const farmDestinations = pgTable('farm_destinations', {
  id: uuid('id').defaultRandom().primaryKey(),
  code: varchar('code', { length: 24 }).notNull().unique(),
  name: varchar('name', { length: 120 }).notNull(),
  supervisor: varchar('supervisor', { length: 100 }).notNull().default(''),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const products = pgTable('products', {
  id: uuid('id').defaultRandom().primaryKey(),
  sku: varchar('sku', { length: 40 }).notNull().unique(),
  barcode: varchar('barcode', { length: 64 }).unique(),
  name: varchar('name', { length: 160 }).notNull(),
  description: text('description').notNull().default(''),
  category: varchar('category', { length: 40 }).$type<ProductCategory>().notNull(),
  unit: varchar('unit', { length: 20 }).$type<ProductUnit>().notNull(),
  presentationUnit: varchar('presentation_unit', { length: 20 })
    .$type<ProductUnit>()
    .notNull()
    .default('UND'),
  presentationFactor: numeric('presentation_factor', { precision: 18, scale: 3 })
    .notNull()
    .default('1'),
  unitPrice: numeric('unit_price', { precision: 14, scale: 2 }).notNull().default('0'),
  minStock: numeric('min_stock', { precision: 18, scale: 3 }).notNull().default('0'),
  maxStock: numeric('max_stock', { precision: 18, scale: 3 }).notNull().default('0'),
  defaultLocationId: uuid('default_location_id')
    .notNull()
    .references(() => warehouseLocations.id),
  requiresLotExpiry: boolean('requires_lot_expiry').notNull().default(true),
  isActive: boolean('is_active').notNull().default(true),
  createdBy: uuid('created_by').references(() => users.id),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const productBatches = pgTable('product_batches', {
  id: uuid('id').defaultRandom().primaryKey(),
  productId: uuid('product_id')
    .notNull()
    .references(() => products.id),
  locationId: uuid('location_id')
    .notNull()
    .references(() => warehouseLocations.id),
  lotNumber: varchar('lot_number', { length: 60 }).notNull(),
  expiryDate: date('expiry_date'),
  initialQty: numeric('initial_qty', { precision: 18, scale: 3 }).notNull(),
  currentQty: numeric('current_qty', { precision: 18, scale: 3 }).notNull(),
  unitCost: numeric('unit_cost', { precision: 14, scale: 2 }),
  supplier: varchar('supplier', { length: 120 }).notNull().default(''),
  documentRef: varchar('document_ref', { length: 80 }).notNull().default(''),
  receivedBy: uuid('received_by').references(() => users.id),
  receivedAt: timestamp('received_at', { withTimezone: true }).notNull().defaultNow(),
});

export const remissions = pgTable('remissions', {
  id: uuid('id').defaultRandom().primaryKey(),
  folio: varchar('folio', { length: 40 }).notNull().unique(),
  status: varchar('status', { length: 20 })
    .$type<RemissionStatus>()
    .notNull()
    .default('ACTIVA'),
  destinationId: uuid('destination_id')
    .notNull()
    .references(() => farmDestinations.id),
  destinationLabel: varchar('destination_label', { length: 140 }).notNull(),
  recipientName: varchar('recipient_name', { length: 120 }).notNull(),
  recipientIdDoc: varchar('recipient_id_doc', { length: 40 }).notNull().default(''),
  recipientSignature: text('recipient_signature'),
  notes: text('notes').notNull().default(''),
  issuedBy: uuid('issued_by')
    .notNull()
    .references(() => users.id),
  issuedByName: varchar('issued_by_name', { length: 120 }).notNull(),
  issuedByRole: varchar('issued_by_role', { length: 24 }).$type<Role>().notNull(),
  issuedAt: timestamp('issued_at', { withTimezone: true }).notNull().defaultNow(),
  verificationHash: varchar('verification_hash', { length: 64 }).notNull(),
  // Campos de eliminación auditada (exclusivo SUPER_ADMIN)
  deletedBy: uuid('deleted_by').references(() => users.id),
  deletedByName: varchar('deleted_by_name', { length: 120 }),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
  deletionCategory: varchar('deletion_category', { length: 40 }),
  deletionReason: text('deletion_reason'),
  deletedSnapshot: jsonb('deleted_snapshot'),
});

export const remissionItems = pgTable('remission_items', {
  id: uuid('id').defaultRandom().primaryKey(),
  remissionId: uuid('remission_id')
    .notNull()
    .references(() => remissions.id),
  productId: uuid('product_id')
    .notNull()
    .references(() => products.id),
  batchId: uuid('batch_id')
    .notNull()
    .references(() => productBatches.id),
  productSkuSnapshot: varchar('product_sku_snapshot', { length: 40 }).notNull(),
  productNameSnapshot: varchar('product_name_snapshot', { length: 160 }).notNull(),
  unitSnapshot: varchar('unit_snapshot', { length: 20 }).notNull(),
  lotNumberSnapshot: varchar('lot_number_snapshot', { length: 60 }).notNull(),
  expiryDateSnapshot: date('expiry_date_snapshot'),
  locationCodeSnapshot: varchar('location_code_snapshot', { length: 50 }).notNull(),
  itemNote: text('item_note').notNull().default(''),
  quantity: numeric('quantity', { precision: 18, scale: 3 }).notNull(),
  returnedQty: numeric('returned_qty', { precision: 18, scale: 3 }).notNull().default('0'),
  stockBefore: numeric('stock_before', { precision: 18, scale: 3 }).notNull(),
  stockAfter: numeric('stock_after', { precision: 18, scale: 3 }).notNull(),
});

export const remissionReturns = pgTable('remission_returns', {
  id: uuid('id').defaultRandom().primaryKey(),
  remissionId: uuid('remission_id')
    .notNull()
    .references(() => remissions.id),
  remissionFolio: varchar('remission_folio', { length: 40 }).notNull(),
  returnedByName: varchar('returned_by_name', { length: 120 }).notNull(),
  reason: text('reason').notNull(),
  receivedBy: uuid('received_by')
    .notNull()
    .references(() => users.id),
  receivedByName: varchar('received_by_name', { length: 120 }).notNull(),
  returnedAt: timestamp('returned_at', { withTimezone: true }).notNull().defaultNow(),
  itemsSnapshot: jsonb('items_snapshot').notNull(),
});

export const toolLoans = pgTable('tool_loans', {
  id: uuid('id').defaultRandom().primaryKey(),
  code: varchar('code', { length: 40 }).notNull().unique(),
  toolName: varchar('tool_name', { length: 140 }).notNull(),
  serialOrTag: varchar('serial_or_tag', { length: 60 }).notNull().default(''),
  quantity: integer('quantity').notNull().default(1),
  borrowerName: varchar('borrower_name', { length: 120 }).notNull(),
  borrowerDoc: varchar('borrower_doc', { length: 40 }).notNull().default(''),
  destinationId: uuid('destination_id').references(() => farmDestinations.id),
  destinationLabel: varchar('destination_label', { length: 140 }).notNull().default(''),
  conditionOut: varchar('condition_out', { length: 200 }).notNull().default('Buen estado'),
  conditionIn: varchar('condition_in', { length: 200 }),
  status: varchar('status', { length: 20 }).$type<ToolLoanStatus>().notNull().default('PRESTADO'),
  loanedBy: uuid('loaned_by')
    .notNull()
    .references(() => users.id),
  loanedByName: varchar('loaned_by_name', { length: 120 }).notNull(),
  loanedAt: timestamp('loaned_at', { withTimezone: true }).notNull().defaultNow(),
  expectedReturnDate: date('expected_return_date').notNull(),
  returnedBy: uuid('returned_by').references(() => users.id),
  returnedByName: varchar('returned_by_name', { length: 120 }),
  returnedAt: timestamp('returned_at', { withTimezone: true }),
  notes: text('notes').notNull().default(''),
});

export const inventoryLedger = pgTable('inventory_ledger', {
  id: serial('id').primaryKey(),
  productId: uuid('product_id')
    .notNull()
    .references(() => products.id),
  batchId: uuid('batch_id').references(() => productBatches.id),
  movementType: varchar('movement_type', { length: 30 })
    .$type<LedgerMovementType>()
    .notNull(),
  quantityDelta: numeric('quantity_delta', { precision: 18, scale: 3 }).notNull(),
  balanceBefore: numeric('balance_before', { precision: 18, scale: 3 }).notNull(),
  balanceAfter: numeric('balance_after', { precision: 18, scale: 3 }).notNull(),
  referenceType: varchar('reference_type', { length: 30 }).notNull(),
  referenceId: varchar('reference_id', { length: 80 }).notNull(),
  referenceFolio: varchar('reference_folio', { length: 60 }).notNull().default(''),
  reason: text('reason').notNull().default(''),
  performedBy: uuid('performed_by')
    .notNull()
    .references(() => users.id),
  performedByName: varchar('performed_by_name', { length: 120 }).notNull(),
  performedAt: timestamp('performed_at', { withTimezone: true }).notNull().defaultNow(),
});

export const auditLogs = pgTable('audit_logs', {
  id: serial('id').primaryKey(),
  action: varchar('action', { length: 40 }).$type<AuditAction>().notNull(),
  entityType: varchar('entity_type', { length: 40 }).notNull(),
  entityId: varchar('entity_id', { length: 80 }).notNull(),
  entityLabel: varchar('entity_label', { length: 160 }).notNull().default(''),
  actorUserId: uuid('actor_user_id').references(() => users.id),
  actorUsername: varchar('actor_username', { length: 50 }).notNull(),
  actorFullName: varchar('actor_full_name', { length: 120 }).notNull(),
  actorRole: varchar('actor_role', { length: 24 }).notNull(),
  ipAddress: varchar('ip_address', { length: 64 }).notNull().default('desconocida'),
  userAgent: text('user_agent').notNull().default(''),
  beforeData: jsonb('before_data'),
  afterData: jsonb('after_data'),
  metadata: jsonb('metadata'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

// Tablas sincronizadas / espejo transaccional de inv_Requisas_Enc e inv_Requisas_Det (SICE Desktop <-> Almacén)
export const siceRequisitions = pgTable('inv_requisitions', {
  id: serial('id').primaryKey(),
  externalSiceId: integer('external_sice_id'),
  folio: varchar('folio', { length: 40 }).notNull().unique(),
  requestedAt: timestamp('requested_at', { withTimezone: true }).notNull().defaultNow(),
  requesterCode: varchar('requester_code', { length: 60 }).notNull(),
  requesterName: varchar('requester_name', { length: 120 }).notNull().default(''),
  areaCode: varchar('area_code', { length: 40 }).notNull(),
  areaName: varchar('area_name', { length: 120 }).notNull().default(''),
  corralCode: varchar('corral_code', { length: 40 }),
  sourceSystem: varchar('source_system', { length: 30 }).notNull().default('SICE_DESKTOP'),
  status: varchar('status', { length: 20 })
    .$type<RequisitionStatus>()
    .notNull()
    .default('PENDIENTE'),
  notes: text('notes').notNull().default(''),
  dispatchedByCode: varchar('dispatched_by_code', { length: 60 }),
  dispatchedByName: varchar('dispatched_by_name', { length: 120 }),
  dispatchedAt: timestamp('dispatched_at', { withTimezone: true }),
  remissionId: uuid('remission_id').references(() => remissions.id),
  remissionFolio: varchar('remission_folio', { length: 40 }),
  cancelledByCode: varchar('cancelled_by_code', { length: 60 }),
  cancelledByName: varchar('cancelled_by_name', { length: 120 }),
  cancelReason: text('cancel_reason'),
  cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
});

export const siceRequisitionItems = pgTable('inv_requisition_items', {
  id: serial('id').primaryKey(),
  requisitionId: integer('requisition_id')
    .notNull()
    .references(() => siceRequisitions.id, { onDelete: 'cascade' }),
  productId: uuid('product_id')
    .notNull()
    .references(() => products.id),
  productSku: varchar('product_sku', { length: 40 }).notNull(),
  productNameSnapshot: varchar('product_name_snapshot', { length: 160 }).notNull(),
  baseUnitSnapshot: varchar('base_unit_snapshot', { length: 20 }).notNull(),
  presentationUnitSnapshot: varchar('presentation_unit_snapshot', { length: 20 }).notNull(),
  presentationFactorSnapshot: numeric('presentation_factor_snapshot', {
    precision: 14,
    scale: 3,
  })
    .notNull()
    .default('1'),
  requestedQtyBase: numeric('requested_qty_base', { precision: 18, scale: 3 }).notNull(),
  dispatchedQtyBase: numeric('dispatched_qty_base', { precision: 18, scale: 3 })
    .notNull()
    .default('0'),
  batchId: uuid('batch_id').references(() => productBatches.id),
  lotNumberSnapshot: varchar('lot_number_snapshot', { length: 60 }),
  expiryDateSnapshot: date('expiry_date_snapshot'),
  lineNote: text('line_note').notNull().default(''),
  allocationsSnapshot: jsonb('allocations_snapshot'),
});

export const operationalActas = pgTable('operational_actas', {
  id: uuid('id').defaultRandom().primaryKey(),
  folio: varchar('folio', { length: 40 }).notNull().unique(),
  formatId: varchar('format_id', { length: 40 }).notNull(),
  actaDate: date('acta_date').notNull(),
  location: varchar('location', { length: 140 }).notNull().default('Finca El Paraíso'),
  summary: text('summary').notNull().default(''),
  payload: jsonb('payload').notNull(),
  createdBy: uuid('created_by')
    .notNull()
    .references(() => users.id),
  createdByName: varchar('created_by_name', { length: 120 }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});
