import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { formatInrMinor } from '../../lib/format-inr.ts';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  children: ReactNode;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'bg-[#7C2D12] text-white border border-[#7C2D12] hover:bg-[#62220C] hover:border-[#62220C]',
  secondary:
    'bg-white text-[#1C1714] border border-[#DFD6C7] hover:border-[#9A6B2F] hover:bg-[#FAF7F2]',
  ghost:
    'bg-transparent text-[#3E352F] border border-transparent hover:bg-[#F3ECE1] hover:text-[#1C1714]',
  danger:
    'bg-[#B91C1C] text-white border border-[#B91C1C] hover:bg-[#991B1B] hover:border-[#991B1B]',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'px-3 py-1.5 text-xs',
  md: 'px-4 py-2.5 text-sm',
  lg: 'px-6 py-3 text-sm tracking-wide',
};

export function Button({
  variant = 'primary',
  size = 'md',
  className = '',
  type = 'button',
  children,
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={`inline-flex items-center justify-center gap-2 rounded-[2px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#9A6B2F] ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}

export type SemanticTone = 'nominal' | 'warning' | 'alert' | 'muted';

const TONE_DOT: Record<SemanticTone, string> = {
  nominal: 'bg-[#2D5A3D]',
  warning: 'bg-[#B45309]',
  alert: 'bg-[#B91C1C]',
  muted: 'bg-[#786B60]',
};

const TONE_TEXT: Record<SemanticTone, string> = {
  nominal: 'text-[#2D5A3D]',
  warning: 'text-[#B45309]',
  alert: 'text-[#B91C1C]',
  muted: 'text-[#5A4F47]',
};

/**
 * Architectural status indicator — adheres strictly to zero-pill discipline:
 * crisp 6px geometric marker + uppercase tracked label, never rounded pill spam.
 */
export function StatusIndicator({
  tone,
  label,
}: {
  tone: SemanticTone;
  label: string;
}) {
  return (
    <span className={`inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] ${TONE_TEXT[tone]}`}>
      <span className={`h-1.5 w-1.5 shrink-0 ${TONE_DOT[tone]}`} aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}

export function PriceDisplay({
  minorPaise,
  showTaxNote = false,
  size = 'md',
}: {
  minorPaise: number;
  showTaxNote?: boolean;
  size?: 'sm' | 'md' | 'lg';
}) {
  const sizeClass =
    size === 'lg'
      ? 'text-xl font-medium'
      : size === 'sm'
        ? 'text-sm font-medium'
        : 'text-[15px] font-medium';

  return (
    <span className="inline-flex items-baseline gap-2">
      <span className={`font-mono tabular-nums text-[#1C1714] ${sizeClass}`}>
        {formatInrMinor(minorPaise)}
      </span>
      {showTaxNote && (
        <span className="text-xs text-[#5A4F47]">Incl. of all taxes</span>
      )}
    </span>
  );
}

export function SectionHeader({
  eyebrow,
  title,
  description,
  action,
}: {
  eyebrow: string;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4 border-b border-[#DFD6C7] pb-5">
      <div className="max-w-2xl">
        <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#9A6B2F]">
          {eyebrow}
        </p>
        <h2 className="mt-2 font-display text-3xl md:text-4xl font-semibold tracking-tight text-[#1C1714]">
          {title}
        </h2>
        {description && (
          <p className="mt-2 text-sm leading-relaxed text-[#5A4F47]">{description}</p>
        )}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}
