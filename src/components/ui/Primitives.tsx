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
    'bg-[#211811] text-[#F6EEE2] border border-[#211811] hover:bg-[#35271C] hover:border-[#35271C]',
  secondary:
    'bg-[#FFFDF9] text-[#211811] border border-[rgba(33,24,17,0.16)] hover:border-[#211811] hover:bg-[#F2E6D3]/60',
  ghost:
    'bg-transparent text-[#524334] border border-transparent hover:bg-[#F2E6D3]/70 hover:text-[#211811]',
  danger:
    'bg-[#8F3426] text-[#FFFDF9] border border-[#8F3426] hover:bg-[#73281C] hover:border-[#73281C]',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'h-8 px-3.5 text-[12.5px]',
  md: 'h-10 px-4.5 text-[13.5px]',
  lg: 'h-11 px-6 text-[14px]',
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
      className={`inline-flex items-center justify-center gap-2 rounded-full font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#8B5E2A] ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}

export type SemanticTone = 'nominal' | 'warning' | 'alert' | 'muted';

const TONE_DOT: Record<SemanticTone, string> = {
  nominal: 'bg-[#2D523A]',
  warning: 'bg-[#8B5E2A]',
  alert: 'bg-[#8F3426]',
  muted: 'bg-[#8C7D6B]',
};

const TONE_TEXT: Record<SemanticTone, string> = {
  nominal: 'text-[#2D523A]',
  warning: 'text-[#8B5E2A]',
  alert: 'text-[#8F3426]',
  muted: 'text-[#6E5F4E]',
};

/**
 * Quiet status indicator: subtle 6px rounded dot + calm regular-case label.
 */
export function StatusIndicator({
  tone,
  label,
}: {
  tone: SemanticTone;
  label: string;
}) {
  return (
    <span className={`inline-flex items-center gap-1.5 text-[12.5px] font-medium ${TONE_TEXT[tone]}`}>
      <span className={`h-1.5 w-1.5 rounded-full shrink-0 ${TONE_DOT[tone]}`} aria-hidden="true" />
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
      <span className={`font-mono tabular-nums text-[#211811] ${sizeClass}`}>
        {formatInrMinor(minorPaise)}
      </span>
      {showTaxNote && (
        <span className="text-xs text-[#766756]">incl. all taxes</span>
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
    <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4 border-b border-[rgba(33,24,17,0.1)] pb-5">
      <div className="max-w-2xl">
        <p className="text-[12.5px] font-normal text-[#8B5E2A]">{eyebrow}</p>
        <h2 className="mt-1 font-display text-3xl md:text-[34px] font-normal tracking-[-0.02em] text-[#211811]">
          {title}
        </h2>
        {description && (
          <p className="mt-1.5 text-[14.5px] leading-relaxed text-[#5C4C3D]">{description}</p>
        )}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}
