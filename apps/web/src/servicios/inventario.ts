import { apiRequest, construirQuery } from './cliente-http';
import type { KardexEntryDTO, ProductBatchDTO, ProductDTO } from './tipos';

export const servicioInventario = {
  products: (params?: Record<string, string>) =>
    apiRequest<{ items: ProductDTO[]; total: number }>(
      `/api/inventory/products${construirQuery(params)}`
    ),
  kardex: (productId: string) =>
    apiRequest<{
      product: ProductDTO;
      batches: ProductBatchDTO[];
      ledger: KardexEntryDTO[];
    }>(`/api/inventory/products/${productId}/kardex`),
  createProduct: (body: unknown) =>
    apiRequest('/api/inventory/products', { method: 'POST', body: JSON.stringify(body) }),
  updateProduct: (id: string, body: unknown) =>
    apiRequest(`/api/inventory/products/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  updatePrice: (id: string, unitPrice: number, syncActiveBatches = true) =>
    apiRequest<{
      id: string;
      sku: string;
      name: string;
      unitPrice: number;
      totalStock: number;
      totalValue: number;
    }>(`/api/inventory/products/${id}/price`, {
      method: 'PATCH',
      body: JSON.stringify({ unitPrice, syncActiveBatches }),
    }),
  stockEntry: (body: unknown) =>
    apiRequest('/api/inventory/entries', { method: 'POST', body: JSON.stringify(body) }),
  stockAdjustment: (body: unknown) =>
    apiRequest('/api/inventory/adjustments', { method: 'POST', body: JSON.stringify(body) }),
  writeOff: (body: unknown) =>
    apiRequest('/api/inventory/write-offs', { method: 'POST', body: JSON.stringify(body) }),
  parseFile: (body: { fileName: string; base64: string }) =>
    apiRequest<{ rows: unknown[]; warnings: string[] }>('/api/inventory/parse-file', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  bulkImport: (rows: unknown[]) =>
    apiRequest<{ createdProductsCount: number; createdBatchesCount: number; skippedCount?: number }>(
      '/api/inventory/import',
      { method: 'POST', body: JSON.stringify({ rows }) }
    ),
  deleteProduct: (id: string) =>
    apiRequest<{ ok: boolean; deletedSku: string }>(`/api/inventory/products/${id}`, {
      method: 'DELETE',
    }),
  purgeAll: () =>
    apiRequest<{ deletedProductsCount: number; deletedBatchesCount: number }>(
      '/api/inventory/purge',
      { method: 'DELETE' }
    ),
  importTemplateXlsxUrl: () => '/api/inventory/import-template.xlsx',
  importTemplateUrl: () => '/api/inventory/import-template.xlsx',
};
