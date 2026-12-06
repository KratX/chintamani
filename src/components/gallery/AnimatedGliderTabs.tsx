import { motion } from 'motion/react';
import { usePrefersReducedMotion } from '../motion/AnimePrimitives.tsx';

export interface GliderTabOption<T extends string = string> {
  id: T;
  label: string;
  count?: number;
}

/**
 * Unified Clay & Pine tab switcher (underline or segmented) with 44px minimum tap targets.
 */
export function AnimatedGliderTabs<T extends string = string>({
  options,
  value,
  onChange,
  layoutGroupId,
  variant = 'underline',
  ariaLabel,
  className = '',
}: {
  options: readonly GliderTabOption<T>[];
  value: T;
  onChange: (next: T) => void;
  layoutGroupId: string;
  variant?: 'underline' | 'segmented';
  ariaLabel: string;
  className?: string;
}) {
  const reduced = usePrefersReducedMotion();

  if (variant === 'segmented') {
    return (
      <div
        role="tablist"
        aria-label={ariaLabel}
        className={`inline-flex items-center gap-1 rounded-[var(--r-btn)] bg-[var(--g-alt)] border border-[var(--line)] p-1 overflow-x-auto max-w-full ${className}`}
      >
        {options.map((option) => {
          const active = option.id === value;
          return (
            <button
              key={option.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onChange(option.id)}
              className={`relative min-h-[40px] px-4 rounded-[8px] text-[14px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                active ? 'text-[var(--ink)]' : 'text-[var(--muted)] hover:text-[var(--ink)]'
              }`}
            >
              {active && (
                <motion.span
                  layoutId={layoutGroupId}
                  transition={reduced ? { duration: 0 } : { duration: 0.18, ease: [0.2, 0.8, 0.2, 1] }}
                  className="absolute inset-0 rounded-[8px] bg-[var(--card)] border border-[var(--line)]"
                  aria-hidden="true"
                />
              )}
              <span className="relative z-10 inline-flex items-center gap-1.5">
                <span>{option.label}</span>
                {typeof option.count === 'number' && (
                  <span className="font-mono tabular-nums text-[13px] text-[var(--muted)]">
                    {option.count}
                  </span>
                )}
              </span>
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={`flex items-center gap-7 border-b border-[var(--line)] overflow-x-auto gallery-scroll ${className}`}
    >
      {options.map((option) => {
        const active = option.id === value;
        return (
          <button
            key={option.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(option.id)}
            className={`relative min-h-[44px] pb-3 text-[15px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              active ? 'text-[var(--ink)]' : 'text-[var(--muted)] hover:text-[var(--ink)]'
            }`}
          >
            <span className="inline-flex items-center gap-1.5">
              <span>{option.label}</span>
              {typeof option.count === 'number' && (
                <span className="font-mono tabular-nums text-[13px] text-[var(--muted)]">
                  ({option.count})
                </span>
              )}
            </span>
            {active && (
              <motion.span
                layoutId={layoutGroupId}
                transition={reduced ? { duration: 0 } : { duration: 0.18, ease: [0.2, 0.8, 0.2, 1] }}
                className="absolute left-0 right-0 -bottom-[1px] h-[2px] bg-[var(--action)]"
                aria-hidden="true"
              />
            )}
          </button>
        );
      })}
    </div>
  );
}
