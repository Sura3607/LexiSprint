import type { HTMLAttributes, ReactNode } from 'react';

export type GlassCardVariant = 'hero' | 'secondary' | 'option';

export interface GlassCardProps extends HTMLAttributes<HTMLDivElement> {
  variant?: GlassCardVariant;
  children: ReactNode;
}

const VARIANT_RADIUS: Record<GlassCardVariant, string> = {
  hero: 'rounded-[34px]',
  secondary: 'rounded-[26px]',
  option: 'rounded-[22px]',
};

export function GlassCard({
  variant = 'secondary',
  className = '',
  children,
  ...rest
}: GlassCardProps) {
  return (
    <div
      className={`mat-ios-glass ${VARIANT_RADIUS[variant]} ${className}`.trim()}
      {...rest}
    >
      {children}
    </div>
  );
}
