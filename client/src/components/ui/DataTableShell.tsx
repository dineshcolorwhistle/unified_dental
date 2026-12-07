import React from 'react';
import { useTranslation } from 'react-i18next';
import { Pagination, type PaginationProps } from '../common/Pagination';
import { AppIcon } from './AppIcon';
import { EmptyState, type EmptyStateProps } from './AlertBanner';

export interface DataTableShellProps {
  children: React.ReactNode;
  /** Optional mobile stacked card layout rendered below `md` breakpoint (< 768px) */
  mobileCards?: React.ReactNode;
  loading?: boolean;
  isEmpty?: boolean;
  emptyState?: EmptyStateProps;
  pagination?: PaginationProps | null;
  className?: string;
}

/**
 * Standardized Bento table card container with loading, empty state, mobile cards, and Rule-11 pagination.
 */
export const DataTableShell: React.FC<DataTableShellProps> = ({
  children,
  mobileCards,
  loading = false,
  isEmpty = false,
  emptyState,
  pagination,
  className = '',
}) => {
  const { t } = useTranslation();

  return (
    <section
      className={`bg-light-surface rounded-lg border border-hairline-border shadow-bento overflow-hidden ${className}`.trim()}
    >
      {loading ? (
        <div className="py-14 px-4 flex flex-col items-center justify-center gap-3 text-light-on-surface-variant">
          <AppIcon name="progress_activity" size="xl" className="animate-spin text-light-primary" />
          <span className="font-body text-body-sm">{t('common.loading', 'Loading...')}</span>
        </div>
      ) : isEmpty ? (
        <div className="p-4">
          <EmptyState
            icon={emptyState?.icon || 'inbox'}
            title={emptyState?.title || t('common.noMatches', 'No matching records found')}
            description={emptyState?.description}
            action={emptyState?.action}
          />
        </div>
      ) : (
        <>
          <div className={mobileCards ? 'hidden md:block overflow-x-auto' : 'overflow-x-auto'}>
            {children}
          </div>
          {mobileCards && (
            <div className="md:hidden divide-y divide-hairline-border">{mobileCards}</div>
          )}
        </>
      )}

      {pagination && pagination.totalItems > 0 && <Pagination {...pagination} />}
    </section>
  );
};
