import React from 'react';

export interface BentoCardProps extends React.HTMLAttributes<HTMLElement> {
  children: React.ReactNode;
  padding?: 'none' | 'sm' | 'md' | 'lg';
  radius?: 'lg' | 'xl';
  className?: string;
}

const PADDING_MAP: Record<'none' | 'sm' | 'md' | 'lg', string> = {
  none: '',
  sm: 'p-4',
  md: 'p-5',
  lg: 'p-5 sm:p-6',
};

/**
 * Elevated Crisp Clinical Soft UI card container with hairline border and subtle elevation.
 */
export const BentoCard = React.forwardRef<HTMLElement, BentoCardProps>(
  ({ children, padding = 'md', radius = 'lg', className = '', ...rest }, ref) => {
    const radiusClass = radius === 'xl' ? 'rounded-xl' : 'rounded-lg';
    return (
      <section
        ref={ref}
        {...rest}
        className={`bg-light-surface ${radiusClass} border border-hairline-border shadow-bento ${PADDING_MAP[padding]} ${className}`.trim()}
      >
        {children}
      </section>
    );
  },
);

BentoCard.displayName = 'BentoCard';
