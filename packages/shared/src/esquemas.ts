import { z } from 'zod';
import {
  DELETION_CATEGORIES,
  PRODUCT_CATEGORIES,
  PRODUCT_UNITS,
  WRITEOFF_REASONS,
} from './constantes.js';
import { ROLES } from './roles.js';

export const loginSchema = z.object({
  username: z.string().trim().min(2, 'Ingrese su usuario').max(60),
  password: z.string().min(4, 'Ingrese su contraseña').max(128),
});

export const createUserSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3, 'Mínimo 3 caracteres')
    .max(40)
    .regex(/^[a-zA-Z0-9._-]+$/, 'Solo letras, números, punto, guión o guión bajo'),
  fullName: z.string().trim().min(3, 'Nombre completo requerido').max(120),
  email: z.string().trim().email('Correo inválido').max(140).optional().or(z.literal('')),
  password: z.string().min(8, 'Mínimo 8 caracteres').max(128),
  role: z.enum(ROLES),
});

export const updateUserSchema = z.object({
  fullName: z.string().trim().min(3).max(120).optional(),
  email: z.string().trim().email().max(140).optional().or(z.literal('')),
  role: z.enum(ROLES).optional(),
  isActive: z.boolean().optional(),
});

export const resetPasswordSchema = z.object({
  newPassword: z.string().min(8, 'Mínimo 8 caracteres').max(128),
});

export const createZoneSchema = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .min(2)
    .max(16)
    .regex(/^[A-Z0-9-]+$/, 'Código alfanumérico en mayúsculas'),
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(240).optional().default(''),
  temperatureControl: z.string().trim().max(60).optional().default('Ambiente'),
});

export const createLocationSchema = z.object({
  zoneId: z.string().uuid('Zona inválida'),
  aisle: z.string().trim().toUpperCase().min(1).max(12),
  rack: z.string().trim().toUpperCase().min(1).max(12),
  level: z.string().trim().toUpperCase().min(1).max(12),
  bin: z.string().trim().toUpperCase().max(12).optional().default('A'),
  capacityNote: z.string().trim().max(160).optional().default(''),
});

export const createDestinationSchema = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .min(2)
    .max(20)
    .regex(/^[A-Z0-9-]+$/),
  name: z.string().trim().min(2).max(100),
  supervisor: z.string().trim().max(100).optional().default(''),
});

export const createProductSchema = z.object({
  sku: z
    .string()
    .trim()
    .toUpperCase()
    .min(2, 'SKU requerido')
    .max(40),
  barcode: z.string().trim().max(64).optional().or(z.literal('')),
  name: z.string().trim().min(2, 'Nombre requerido').max(160),
  description: z.string().trim().max(400).optional().default(''),
  category: z.enum(PRODUCT_CATEGORIES),
  unit: z.enum(PRODUCT_UNITS),
  presentationUnit: z.enum(PRODUCT_UNITS).optional(),
  presentationFactor: z.coerce
    .number()
    .positive('El factor de presentación debe ser mayor a 0')
    .optional()
    .default(1),
  unitPrice: z.coerce.number().min(0, 'El precio no puede ser negativo').optional().default(0),
  minStock: z.coerce.number().min(0),
  maxStock: z.coerce.number().min(0),
  defaultLocationId: z.string().uuid('Seleccione ubicación en bodega'),
  requiresLotExpiry: z.boolean().default(true),
  // Lote inicial opcional al crear el producto
  initialStock: z.coerce.number().min(0).optional().default(0),
  initialLotNumber: z.string().trim().max(50).optional().default(''),
  initialExpiryDate: z.string().trim().optional().or(z.literal('')),
  initialSupplier: z.string().trim().max(120).optional().default(''),
  initialDocumentRef: z.string().trim().max(80).optional().default(''),
});

export const updateProductSchema = z.object({
  sku: z.string().trim().toUpperCase().min(2).max(40).optional(),
  barcode: z.string().trim().max(64).optional().or(z.literal('')),
  name: z.string().trim().min(2).max(160).optional(),
  description: z.string().trim().max(400).optional(),
  category: z.enum(PRODUCT_CATEGORIES).optional(),
  unit: z.enum(PRODUCT_UNITS).optional(),
  presentationUnit: z.enum(PRODUCT_UNITS).optional(),
  presentationFactor: z.coerce.number().positive().optional(),
  unitPrice: z.coerce.number().min(0, 'El precio no puede ser negativo').optional(),
  minStock: z.coerce.number().min(0).optional(),
  maxStock: z.coerce.number().min(0).optional(),
  defaultLocationId: z.string().uuid().optional(),
  requiresLotExpiry: z.boolean().optional(),
  isActive: z.boolean().optional(),
});

export const updateProductPriceSchema = z.object({
  unitPrice: z.coerce.number().min(0, 'El precio unitario no puede ser negativo'),
  syncActiveBatches: z.boolean().optional().default(true),
});

export const stockEntrySchema = z.object({
  productId: z.string().uuid('Producto inválido'),
  locationId: z.string().uuid('Ubicación inválida').optional(),
  lotNumber: z.string().trim().min(1, 'Número de lote requerido').max(50),
  expiryDate: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Formato de fecha YYYY-MM-DD')
    .optional()
    .or(z.literal('')),
  entryMode: z.enum(['BASE', 'PRESENTATION']).optional().default('BASE'),
  quantity: z.coerce.number().positive('La cantidad debe ser mayor a 0'),
  unitCost: z.coerce.number().min(0).optional(),
  supplier: z.string().trim().max(120).optional().default(''),
  documentRef: z.string().trim().max(80).optional().default(''),
  notes: z.string().trim().max(300).optional().default(''),
});

export const stockAdjustmentSchema = z.object({
  productId: z.string().uuid(),
  batchId: z.string().uuid('Seleccione el lote a ajustar'),
  newQuantity: z.coerce.number().min(0, 'La cantidad no puede ser negativa'),
  reason: z.string().trim().min(6, 'Especifique un motivo detallado (mín. 6 caracteres)').max(300),
});

export const remissionItemInputSchema = z.object({
  productId: z.string().uuid('Producto inválido'),
  batchId: z.string().uuid('Lote inválido').optional(),
  quantity: z.coerce.number().positive('Cantidad debe ser mayor a 0'),
  itemNote: z.string().trim().max(240).optional().default(''),
});

export const createRemissionSchema = z.object({
  destinationId: z.string().uuid('Seleccione el destino en Finca El Paraíso'),
  recipientName: z.string().trim().min(3, 'Indique quién retira el material').max(120),
  recipientIdDoc: z.string().trim().max(40).optional().default(''),
  recipientSignature: z
    .string()
    .max(250_000, 'Firma demasiado grande')
    .optional()
    .default(''),
  notes: z.string().trim().max(400).optional().default(''),
  allowExpiredBatch: z.boolean().optional().default(false),
  items: z.array(remissionItemInputSchema).min(1, 'Agregue al menos un ítem a la remisión'),
});

export const createRemissionReturnSchema = z.object({
  returnedByName: z.string().trim().min(3, 'Indique quién devuelve el material').max(120),
  reason: z.string().trim().min(5, 'Indique el motivo de la devolución').max(400),
  items: z
    .array(
      z.object({
        remissionItemId: z.string().uuid('Línea de remisión inválida'),
        quantity: z.coerce.number().positive('La cantidad a devolver debe ser mayor a 0'),
      })
    )
    .min(1, 'Seleccione al menos un producto a devolver'),
});

export const batchWriteoffSchema = z.object({
  batchId: z.string().uuid('Lote inválido'),
  quantity: z.coerce.number().positive('La cantidad debe ser mayor a 0'),
  category: z.enum(WRITEOFF_REASONS),
  reason: z.string().trim().min(6, 'Indique el motivo de baja (mín. 6 caracteres)').max(400),
});

export const createToolLoanSchema = z.object({
  toolName: z.string().trim().min(2, 'Nombre de herramienta requerido').max(140),
  serialOrTag: z.string().trim().max(60).optional().default(''),
  quantity: z.coerce.number().int().positive().default(1),
  borrowerName: z.string().trim().min(3, 'Indique a quién se presta').max(120),
  borrowerDoc: z.string().trim().max(40).optional().default(''),
  destinationId: z.string().uuid().optional().or(z.literal('')),
  expectedReturnDate: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha estimada YYYY-MM-DD'),
  conditionOut: z.string().trim().max(200).optional().default('Buen estado'),
  notes: z.string().trim().max(300).optional().default(''),
});

export const returnToolLoanSchema = z.object({
  conditionIn: z.string().trim().min(2, 'Indique estado al devolver').max(200),
  notes: z.string().trim().max(300).optional().default(''),
});

export const bulkImportRowSchema = z.object({
  sku: z.string().trim().toUpperCase().min(2).max(40),
  barcode: z.string().trim().max(64).optional().default(''),
  name: z.string().trim().min(2).max(160),
  category: z.enum(PRODUCT_CATEGORIES),
  unit: z.enum(PRODUCT_UNITS),
  unitPrice: z.coerce.number().min(0).optional().default(0),
  minStock: z.coerce.number().min(0).default(0),
  maxStock: z.coerce.number().min(0).default(0),
  locationCode: z.string().trim().toUpperCase().min(2),
  requiresLotExpiry: z.boolean().default(false),
  initialStock: z.coerce.number().min(0).default(0),
  lotNumber: z.string().trim().max(50).optional().default(''),
  expiryDate: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .or(z.literal('')),
  supplier: z.string().trim().max(120).optional().default(''),
  documentRef: z.string().trim().max(80).optional().default(''),
});

export const bulkImportSchema = z.object({
  rows: z.array(bulkImportRowSchema).min(1, 'Incluya al menos una fila').max(500),
});

export const deleteRemissionSchema = z.object({
  category: z.enum(DELETION_CATEGORIES),
  reason: z
    .string()
    .trim()
    .min(8, 'El motivo de eliminación debe tener al menos 8 caracteres para auditoría')
    .max(500),
});

export const createSiceRequisitionSchema = z.object({
  requesterCode: z.string().trim().min(2, 'Usuario solicitante requerido').max(60),
  requesterName: z.string().trim().min(2, 'Nombre del solicitante requerido').max(120),
  areaCode: z.string().trim().toUpperCase().min(2, 'Área destino requerida').max(40),
  areaName: z.string().trim().max(120).optional().default(''),
  corralCode: z.string().trim().max(40).optional().or(z.literal('')),
  notes: z.string().trim().max(500).optional().default(''),
  sourceSystem: z.enum(['SICE_DESKTOP', 'ALMACEN_WEB']).optional().default('SICE_DESKTOP'),
  enforceAvailableStock: z.boolean().optional().default(false),
  items: z
    .array(
      z.object({
        productSku: z.string().trim().toUpperCase().min(2, 'Código de producto requerido').max(40),
        requestedQtyBase: z.coerce
          .number()
          .positive('La cantidad solicitada en unidad base (ML/UND) debe ser mayor a 0'),
        lineNote: z.string().trim().max(300).optional().default(''),
      })
    )
    .min(1, 'Agregue al menos un producto a la requisa'),
});

export const dispatchSiceRequisitionSchema = z.object({
  allowExpiredBatch: z.boolean().optional().default(false),
  dispatchNotes: z.string().trim().max(300).optional().default(''),
  allocations: z
    .array(
      z.object({
        detailId: z.coerce.number().int().positive('Línea de detalle inválida'),
        batchId: z.string().min(1, 'Seleccione el lote físico a entregar'),
        dispatchedQtyBase: z.coerce
          .number()
          .min(0, 'La cantidad a despachar no puede ser negativa'),
      })
    )
    .min(1, 'Incluya al menos una asignación de lote'),
});

export const cancelSiceRequisitionSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(6, 'Indique el motivo de anulación / reversión (mín. 6 caracteres)')
    .max(500),
});

export type CreateSiceRequisitionInput = z.infer<typeof createSiceRequisitionSchema>;
export type DispatchSiceRequisitionInput = z.infer<typeof dispatchSiceRequisitionSchema>;
export type CancelSiceRequisitionInput = z.infer<typeof cancelSiceRequisitionSchema>;

export type LoginInput = z.infer<typeof loginSchema>;
export type CreateUserInput = z.infer<typeof createUserSchema>;
export type UpdateUserInput = z.infer<typeof updateUserSchema>;
export type CreateProductInput = z.infer<typeof createProductSchema>;
export type UpdateProductInput = z.infer<typeof updateProductSchema>;
export type StockEntryInput = z.infer<typeof stockEntrySchema>;
export type StockAdjustmentInput = z.infer<typeof stockAdjustmentSchema>;
export type CreateRemissionInput = z.infer<typeof createRemissionSchema>;
export type CreateRemissionReturnInput = z.infer<typeof createRemissionReturnSchema>;
export type BatchWriteoffInput = z.infer<typeof batchWriteoffSchema>;
export type CreateToolLoanInput = z.infer<typeof createToolLoanSchema>;
export type ReturnToolLoanInput = z.infer<typeof returnToolLoanSchema>;
export type BulkImportRow = z.infer<typeof bulkImportRowSchema>;
export type DeleteRemissionInput = z.infer<typeof deleteRemissionSchema>;
