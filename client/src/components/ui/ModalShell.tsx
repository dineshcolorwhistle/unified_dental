import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { AppIcon } from './AppIcon';
import { IconWell, normalizeStageVariant, type AlertOrStageVariant } from './StageBadge';

export type ModalSize = 'sm' | 'md' | 'lg' | 'xl' | '2xl' | '4xl';

const SIZE_MAP: Record<ModalSize, string> = {
  sm: 'sm:max-w-md',
  md: 'sm:max-w-lg',
  lg: 'sm:max-w-2xl',
  xl: 'sm:max-w-3xl',
  '2xl': 'sm:max-w-4xl',
  '4xl': 'sm:max-w-6xl',
};

export interface ModalShellProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  icon?: React.ReactNode;
  iconVariant?: AlertOrStageVariant;
  headerBadge?: React.ReactNode;
  size?: ModalSize;
  disableClose?: boolean;
  zIndex?: number;
  footer?: React.ReactNode;
  children: React.ReactNode;
  bodyClassName?: string;
}

/**
 * Standardized accessible modal dialog with mobile bottom-sheet adaptation and hairline surfaces.
 */
export const ModalShell: React.FC<ModalShellProps> = ({
  isOpen,
  onClose,
  title,
  subtitle,
  icon,
  iconVariant = 'blue',
  headerBadge,
  size = 'lg',
  disableClose = false,
  zIndex = 1200,
  footer,
  children,
  bodyClassName = '',
}) => {
  const { t } = useTranslation();

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !disableClose) {
        onClose();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, disableClose, onClose]);

  if (!isOpen || typeof document === 'undefined') {
    return null;
  }

  const normalizedVariant = normalizeStageVariant(iconVariant);

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="ui-modal-shell-title"
      style={{ zIndex }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !disableClose) {
          onClose();
        }
      }}
      className="fixed inset-0 bg-slate-950/60 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-y-auto"
    >
      <div
        className={`w-full ${SIZE_MAP[size]} bg-light-surface border border-hairline-border rounded-t-xl sm:rounded-xl shadow-bento-lg flex flex-col max-h-[92vh] sm:max-h-[88vh] overflow-hidden transition-transform duration-surface-enter ease-surface-enter`.trim()}
      >
        {/* Modal Header */}
        <div className="px-4 sm:px-6 py-4 border-b border-hairline-border flex items-start justify-between gap-3 shrink-0">
          <div className="flex items-start gap-3 min-w-0">
            {icon && <IconWell icon={icon} variant={normalizedVariant} size="md" iconSize="lg" />}
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2
                  id="ui-modal-shell-title"
                  className="font-headline text-headline-md text-light-on-surface leading-snug break-words"
                >
                  {title}
                </h2>
                {headerBadge}
              </div>
              {subtitle && (
                <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5">
                  {subtitle}
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={disableClose}
            aria-label={t('common.close', 'Close')}
            className="w-10 h-10 rounded-md text-light-on-surface-variant hover:bg-slate-well hover:text-light-on-surface inline-flex items-center justify-center shrink-0 transition-colors disabled:opacity-50"
          >
            <AppIcon name="close" size="lg" />
          </button>
        </div>

        {/* Scrollable Modal Body */}
        <div className={`px-4 sm:px-6 py-5 overflow-y-auto flex-1 ${bodyClassName}`.trim()}>
          {children}
        </div>

        {/* Sticky Modal Footer */}
        {footer && (
          <div className="px-4 sm:px-6 py-3.5 border-t border-hairline-border bg-light-surface-container-low flex flex-col-reverse sm:flex-row sm:items-center justify-end gap-2.5 shrink-0">
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
};
