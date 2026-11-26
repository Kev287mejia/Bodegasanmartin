import { CalendarClock, FileOutput, Package, PackageMinus, Warehouse } from 'lucide-react';

interface IconProps {
  className?: string;
}

/*
 * Íconos de las tarjetas del Inicio.
 * Misma familia de trazo lineal que el resto del sistema: un solo color,
 * grosor uniforme y esquinas redondeadas, para que se vean sobrios y consistentes.
 */
const STROKE = 1.75;

/** Productos del catálogo */
export function CatalogRackIcon({ className = 'w-5 h-5' }: IconProps) {
  return <Package className={className} strokeWidth={STROKE} aria-hidden="true" />;
}

/** Existencias guardadas en bodega */
export function PalletStackIcon({ className = 'w-5 h-5' }: IconProps) {
  return <Warehouse className={className} strokeWidth={STROKE} aria-hidden="true" />;
}

/** Salidas (remisiones) del día */
export function RemissionOutIcon({ className = 'w-5 h-5' }: IconProps) {
  return <FileOutput className={className} strokeWidth={STROKE} aria-hidden="true" />;
}

/** Productos con poca existencia */
export function ReorderGaugeIcon({ className = 'w-5 h-5' }: IconProps) {
  return <PackageMinus className={className} strokeWidth={STROKE} aria-hidden="true" />;
}

/** Lotes próximos a vencer */
export function ExpiryCalendarIcon({ className = 'w-5 h-5' }: IconProps) {
  return <CalendarClock className={className} strokeWidth={STROKE} aria-hidden="true" />;
}
