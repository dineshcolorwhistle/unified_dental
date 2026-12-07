import React from 'react';

export type AppIconSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';

const SIZE_CLASSES: Record<AppIconSize, string> = {
  xs: 'text-[14px]',
  sm: 'text-[16px]',
  md: 'text-[18px]',
  lg: 'text-[20px]',
  xl: 'text-[24px]',
};

export interface AppIconProps {
  /** Material Symbols Outlined ligature name (e.g. "space_dashboard", "assignment") */
  name: string;
  /** Render the filled icon variant (used for active navigation items) */
  filled?: boolean;
  size?: AppIconSize | number;
  className?: string;
  style?: React.CSSProperties;
  'aria-hidden'?: boolean;
}

/**
 * Renders a Google Material Symbols Outlined icon aligned to the Crisp Clinical Soft UI scale.
 */
export const AppIcon: React.FC<AppIconProps> = ({
  name,
  filled = false,
  size = 'md',
  className = '',
  style,
  'aria-hidden': ariaHidden = true,
}) => {
  const sizeClass = typeof size === 'string' ? SIZE_CLASSES[size] : '';
  const inlineStyle: React.CSSProperties = {
    ...(typeof size === 'number' ? { fontSize: `${size}px` } : {}),
    ...(filled ? { fontVariationSettings: "'FILL' 1, 'wght' 500" } : {}),
    ...style,
  };

  return (
    <span
      className={`material-symbols-outlined shrink-0 ${sizeClass} ${className}`.trim()}
      style={inlineStyle}
      aria-hidden={ariaHidden}
    >
      {name}
    </span>
  );
};
