import type { LedgerMovementType, ProductUnit } from '@sanmartin/shared';

export function formatDateTime(value: string | Date | null | undefined): string {
  if (!value) return '—';
  const d = typeof value === 'string' ? new Date(value) : value;
  return new Intl.DateTimeFormat('es-NI', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

export function formatDateShort(value: string | null | undefined): string {
  if (!value) return 'Sin vencimiento';
  const d = new Date(`${value}T00:00:00`);
  return new Intl.DateTimeFormat('es-NI', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(d);
}

export function dividirFechaHora(iso: string): { date: string; time: string } {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return { date: '—', time: '' };
  const date = new Intl.DateTimeFormat('es-NI', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(d);
  const time = new Intl.DateTimeFormat('es-NI', {
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
  return { date, time };
}

export function esMismoDiaLocal(iso: string, referencia: Date): boolean {
  const d = new Date(iso);
  return (
    d.getFullYear() === referencia.getFullYear() &&
    d.getMonth() === referencia.getMonth() &&
    d.getDate() === referencia.getDate()
  );
}

export function obtenerIniciales(nombre: string): string {
  const partes = nombre
    .replace(/^(Ing\.|Lic\.|Dr\.|Téc\.|Enc\.)\s*/i, '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  return ((partes[0]?.[0] ?? '') + (partes[1]?.[0] ?? partes[0]?.[1] ?? '')).toUpperCase();
}

export function normalizarNombrePersona(texto: string): string {
  const limpio = texto.trim();
  if (!limpio) return '—';
  const todoMayus = limpio === limpio.toUpperCase() && /[A-ZÁÉÍÓÚÑ]/.test(limpio);
  const todoMinus = limpio === limpio.toLowerCase() && /[a-záéíóúñ]/.test(limpio);
  if (!todoMayus && !todoMinus) return limpio;
  return limpio
    .toLowerCase()
    .replace(/(^|\s)([a-záéíóúñ])/g, (_, sep: string, ch: string) => `${sep}${ch.toUpperCase()}`);
}

export function separarDestino(etiqueta: string): { area: string | null; detail: string } {
  const partes = etiqueta
    .split('·')
    .map((p) => p.trim())
    .filter(Boolean);
  if (partes.length >= 2) {
    const area = partes[0]
      .replace(/_/g, ' ')
      .toLowerCase()
      .replace(/(^|\s)([a-záéíóúñ])/g, (_, sep: string, ch: string) => `${sep}${ch.toUpperCase()}`);
    return { area, detail: partes.slice(1).join(' · ') };
  }
  return { area: null, detail: etiqueta.trim() };
}

export function formatQty(value: number | string | null | undefined): string {
  if (value === null || value === undefined) return '0';
  const n = Number(value);
  if (Number.isNaN(n)) return '0';
  return Number.isInteger(n)
    ? new Intl.NumberFormat('es-NI').format(n)
    : new Intl.NumberFormat('es-NI', {
        minimumFractionDigits: 1,
        maximumFractionDigits: 2,
      }).format(n);
}

export function formatCurrencyUsd(value: number | string | null | undefined): string {
  if (value === null || value === undefined) return '—';
  const n = Number(value);
  if (Number.isNaN(n)) return 'US$ 0.00';
  return `US$ ${new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(n)}`;
}

export function formatDaysRemaining(days: number | null | undefined): string {
  if (days === null || days === undefined) return 'Sin vencimiento';
  if (days < 0) return `Vencido hace ${Math.abs(days)} días`;
  if (days === 0) return 'Vence hoy';
  if (days === 1) return 'Vence mañana';
  return `Vence en ${days} días`;
}

const UNIT_FORMS: Record<ProductUnit, [string, string]> = {
  ML: ['ml', 'ml'],
  CC: ['cc', 'cc'],
  UND: ['unidad', 'unidades'],
  FRASCO: ['frasco', 'frascos'],
  DOSIS: ['dosis', 'dosis'],
  SACO: ['saco', 'sacos'],
  KG: ['kg', 'kg'],
  LB: ['lb', 'lb'],
  LITRO: ['litro', 'litros'],
  GALON: ['galón', 'galones'],
  CAJA: ['caja', 'cajas'],
  ROLLO: ['rollo', 'rollos'],
  PAR: ['par', 'pares'],
  JUEGO: ['juego', 'juegos'],
  METRO: ['metro', 'metros'],
  BARRIL: ['barril', 'barriles'],
  BOLSA: ['bolsa', 'bolsas'],
  BOTELLA: ['botella', 'botellas'],
};

export function formatUnitHuman(unit: ProductUnit | string, qty: number): string {
  const pair = UNIT_FORMS[unit as ProductUnit];
  if (!pair) return unit.toLowerCase();
  return Math.abs(qty) === 1 ? pair[0] : pair[1];
}

export function formatQtyWithUnit(qty: number | string, unit: ProductUnit | string): string {
  const n = Number(qty);
  return `${formatQty(n)} ${formatUnitHuman(unit, n)}`;
}

export function formatPresentationEquiv(
  qtyBase: number,
  baseUnit: ProductUnit | string,
  presentationUnit?: ProductUnit | string,
  factor?: number
): string | null {
  const f = Number(factor ?? 1);
  if (!presentationUnit || f <= 1) return null;
  const equiv = Number((qtyBase / f).toFixed(2));
  return `≈ ${formatQty(equiv)} ${formatUnitHuman(presentationUnit, equiv)} (${formatQty(f)} ${formatUnitHuman(baseUnit, f)} c/u)`;
}

export const ZONE_SHORT_NAMES: Record<string, string> = {
  'Z-VET': 'Veterinaria',
  'Z-AGR': 'Agroquímicos',
  'Z-ALI': 'Alimentos y Sales',
  'Z-REP': 'Repuestos',
  'Z-FER': 'Ferretería',
  'Z-COM': 'Lubricantes',
};

export function formatZoneShort(code: string, fallback?: string): string {
  return ZONE_SHORT_NAMES[code] ?? fallback ?? code;
}

export function formatLocationCompact(code: string): string {
  // Convierte "Z-ALI-P03-R03-N1" -> "P03 · R03 · N1"
  const parts = code.split('-');
  if (parts.length >= 4 && parts[0] === 'Z') {
    return parts.slice(2).join(' · ');
  }
  return code;
}

const MOVEMENT_LABELS: Record<LedgerMovementType, string> = {
  ENTRADA: 'Entrada',
  ENTRADA_COMPRA: 'Entrada de compra',
  SALIDA: 'Salida',
  SALIDA_REQUISA: 'Salida por requisa',
  DEVOLUCION_REQUISA: 'Reintegro de requisa',
  DEVOLUCION_PARCIAL: 'Devolución parcial',
  REVERSION_ELIMINACION: 'Reintegro por anulación',
  BAJA_MERMA: 'Baja / Merma',
  AJUSTE_INV: 'Ajuste inventario',
  AJUSTE_POSITIVO: 'Ajuste (+)',
  AJUSTE_NEGATIVO: 'Ajuste (-)',
};

export function formatMovementType(type: LedgerMovementType): string {
  return MOVEMENT_LABELS[type] ?? type;
}
