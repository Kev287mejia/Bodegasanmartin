import { REMISSION_AREA_FORMATS } from '@sanmartin/shared';

export type FormatoTalonarioArea = (typeof REMISSION_AREA_FORMATS)[number];

export function agruparTalonariosPorArea(): Array<[string, FormatoTalonarioArea[]]> {
  const grupos = new Map<string, FormatoTalonarioArea[]>();
  for (const formato of REMISSION_AREA_FORMATS ?? []) {
    const lista = grupos.get(formato.inventoryArea) ?? [];
    lista.push(formato);
    grupos.set(formato.inventoryArea, lista);
  }
  return Array.from(grupos.entries());
}
