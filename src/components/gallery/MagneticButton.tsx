import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { LuxButton, type LuxButtonSize, type LuxButtonVariant } from '../storefront/StorefrontMotifs.tsx';

export type MagneticButtonVariant = LuxButtonVariant;
export type MagneticButtonSize = LuxButtonSize;

/**
 * Taste-Skill 2.5 compliant button export.
 * Magnetic cursor pull is removed per Taste-Skill motion rules; uses the single .btn hover/press system.
 */
export function MagneticButton({
  variant = 'primary',
  size = 'md',
  className = '',
  type = 'button',
  children,
  // Accept legacy maxPullPx prop without applying magnetic drift
  maxPullPx: _maxPullPx,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: MagneticButtonVariant;
  size?: MagneticButtonSize;
  maxPullPx?: number;
  children: ReactNode;
}) {
  return (
    <LuxButton variant={variant} size={size} type={type} className={className} {...rest}>
      {children}
    </LuxButton>
  );
}
