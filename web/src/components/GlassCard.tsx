import type { HTMLAttributes, ReactNode } from 'react';
import { cn } from '../lib/cn';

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
  className,
  children,
  ...rest
}: GlassCardProps) {
  return (
    <div
      className={cn('mat-ios-glass', VARIANT_RADIUS[variant], className)}
      {...rest}
    >
      {children}
    </div>
  );
}
