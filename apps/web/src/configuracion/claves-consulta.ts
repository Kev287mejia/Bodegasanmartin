import type { QueryClient } from '@tanstack/react-query';

export const QUERY_KEYS = {
  dashboard: ['dashboard-summary'] as const,
  warehouseOverview: ['warehouse-overview'] as const,
  inventoryProducts: ['inventory-products'] as const,
  dispatchProducts: ['dispatch-products'] as const,
  productKardex: (productId: string | null) => ['product-kardex', productId] as const,
  remissions: ['remissions'] as const,
  siceStatus: ['sice-status'] as const,
  siceRequisitions: ['sice-requisitions'] as const,
  siceAvailability: ['sice-availability'] as const,
  reportsOverview: ['reports-overview'] as const,
} as const;

export async function invalidateOperationalCaches(queryClient: QueryClient): Promise<void> {
  const roots = [
    QUERY_KEYS.dashboard,
    QUERY_KEYS.warehouseOverview,
    QUERY_KEYS.inventoryProducts,
    QUERY_KEYS.dispatchProducts,
    ['product-kardex'],
    QUERY_KEYS.remissions,
    QUERY_KEYS.siceStatus,
    QUERY_KEYS.siceRequisitions,
    QUERY_KEYS.siceAvailability,
    QUERY_KEYS.reportsOverview,
  ];

  await Promise.all(
    roots.map((queryKey) => queryClient.invalidateQueries({ queryKey }))
  );
}
