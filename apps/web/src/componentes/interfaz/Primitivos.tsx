import React from 'react';
import clsx from 'clsx';
import { X } from 'lucide-react';

interface OctagonButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'dark' | 'outline' | 'danger' | 'ghost';
  size?: 'sm' | 'md' | 'lg';
}

export function OctagonButton({
  variant = 'primary',
  size = 'md',
  className,
  children,
  ...props
}: OctagonButtonProps) {
  const variants = {
    primary:
      'bg-[#DC141A] text-white hover:bg-[#B80F14] active:bg-[#990B10] shadow-xs font-semibold',
    dark: 'bg-[#171614] text-white hover:bg-[#2C2A27] shadow-xs font-semibold',
    outline:
      'bg-white text-[#171614] border border-[#D8D3C8] hover:border-[#171614] hover:bg-[#FAF9F7] font-medium',
    danger:
      'bg-[#B91C1C] text-white hover:bg-[#991B1B] shadow-xs font-semibold',
    ghost: 'bg-transparent text-[#69645C] hover:text-[#171614] hover:bg-[#ECE8E0] font-medium',
  };

  const sizes = {
    sm: 'px-3 py-1.5 text-xs gap-1.5 rounded-md',
    md: 'px-4 py-2 text-sm gap-2 rounded-md',
    lg: 'px-5 py-2.5 text-sm gap-2 rounded-md',
  };

  return (
    <button
      {...props}
      className={clsx(
        'inline-flex items-center justify-center transition-all cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#DC141A] focus-visible:ring-offset-2',
        variants[variant],
        sizes[size],
        className
      )}
    >
      {children}
    </button>
  );
}

export function StatusBadge({
  tone = 'neutral',
  dot = false,
  children,
  className,
}: {
  tone?: 'red' | 'green' | 'amber' | 'dark' | 'neutral';
  dot?: boolean;
  children: React.ReactNode;
  className?: string;
}) {
  const styles = {
    red: 'sm-badge-red bg-[#FEF2F2] text-[#B91C1C] ring-1 ring-inset ring-[#FECACA]',
    green: 'sm-badge-green bg-[#ECFDF5] text-[#047857] ring-1 ring-inset ring-[#A7F3D0]',
    amber: 'sm-badge-amber bg-[#FFFBEB] text-[#B45309] ring-1 ring-inset ring-[#FDE68A]',
    dark: 'bg-[#171614] text-white',
    neutral: 'sm-badge-neutral bg-[#F2EFE9] text-[#4C4842] ring-1 ring-inset ring-[#E2DDD3]',
  };

  const dotColors = {
    red: 'bg-[#DC141A]',
    green: 'bg-[#10B981]',
    amber: 'bg-[#D97706]',
    dark: 'bg-white',
    neutral: 'bg-[#6B7280]',
  };

  return (
    <span
      className={clsx(
        'inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11.5px] font-semibold whitespace-nowrap',
        styles[tone],
        className
      )}
    >
      {dot && (
        <span
          aria-hidden="true"
          className={clsx('w-1.5 h-1.5 rounded-full shrink-0', dotColors[tone])}
        />
      )}
      {children}
    </span>
  );
}

export function KpiTile({
  label,
  value,
  sublabel,
  accent = 'ink',
  icon,
}: {
  label: string;
  value: string | number;
  sublabel?: string;
  accent?: 'red' | 'ink' | 'amber' | 'green';
  icon?: React.ReactNode;
}) {
  const accentBar = {
    red: 'border-t-2 border-t-[#DC141A]',
    ink: 'border-t-2 border-t-[#171614]/15',
    amber: 'border-t-2 border-t-[#D97706]',
    green: 'border-t-2 border-t-[#059669]',
  };

  const iconBg = {
    red: 'bg-[#FEF2F2] text-[#DC141A]',
    ink: 'bg-[#F5F3EF] text-[#3C3934]',
    amber: 'bg-[#FFFBEB] text-[#B45309]',
    green: 'bg-[#ECFDF5] text-[#047857]',
  };

  const valueTone = {
    red: 'text-[#B91C1C]',
    ink: 'text-[#171614]',
    amber: 'text-[#B45309]',
    green: 'text-[#047857]',
  };

  return (
    <div
      className={clsx(
        'sm-card p-5 flex flex-col justify-between transition-all duration-150 hover:border-[#CFC9BC] hover:shadow-md hover:-translate-y-0.5',
        accentBar[accent]
      )}
    >
      <div className="flex items-center justify-between gap-3">
        <span className="text-[13px] font-semibold text-[#69645C]">{label}</span>
        {icon && (
          <div
            className={clsx(
              'w-9 h-9 rounded-lg flex items-center justify-center shrink-0',
              iconBg[accent]
            )}
            aria-hidden="true"
          >
            {icon}
          </div>
        )}
      </div>
      <div
        className={clsx(
          'mt-3 font-display text-[32px] leading-none font-bold tracking-tight tabular-nums',
          valueTone[accent]
        )}
      >
        {value}
      </div>
      {sublabel && <div className="mt-2.5 text-xs text-[#7D776E]">{sublabel}</div>}
    </div>
  );
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  maxWidth = 'max-w-2xl',
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  maxWidth?: string;
  children: React.ReactNode;
}) {
  const titleId = React.useId();
  const dialogRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (!open) return;
    const prevFocused = document.activeElement as HTMLElement | null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const frame = requestAnimationFrame(() => {
      const target = dialogRef.current?.querySelector<HTMLElement>(
        'input:not([disabled]), select:not([disabled]), textarea:not([disabled]), button:not([disabled])'
      );
      (target ?? dialogRef.current)?.focus();
    });

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = prevOverflow;
      prevFocused?.focus?.();
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-[2px] p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className={clsx(
          'w-full bg-white border border-[#E6E2D9] rounded-2xl shadow-2xl my-auto overflow-hidden focus:outline-none',
          maxWidth
        )}
      >
        <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-[#ECE9E1] bg-[#FAF9F6]">
          <div>
            <h3 id={titleId} className="font-display text-lg font-bold text-[#171614]">
              {title}
            </h3>
            {subtitle && (
              <p className="text-xs text-[#69645C] mt-0.5">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 -mr-1 rounded-lg text-[#69645C] hover:text-[#171614] hover:bg-[#ECE8E0] cursor-pointer transition-colors"
            aria-label="Cerrar diálogo"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
        <div className="p-6 max-h-[78vh] overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 mb-6 border-b border-[#E6E2D9]">
      <div>
        {eyebrow && (
          <div className="text-[11px] font-mono font-semibold uppercase tracking-[0.12em] text-[#DC141A] mb-1">
            {eyebrow}
          </div>
        )}
        <h1 className="font-display text-[26px] md:text-[30px] font-bold tracking-tight text-[#171614] leading-tight">
          {title}
        </h1>
        {description && (
          <p className="mt-1 text-sm text-[#69645C]">{description}</p>
        )}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2.5">{actions}</div>}
    </div>
  );
}
