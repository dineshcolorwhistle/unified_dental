import React from 'react';
import { useTranslation } from 'react-i18next';
import { AppIcon } from '../ui/AppIcon';

export interface PaginationProps {
  currentPage: number;
  totalPages: number;
  totalItems: number;
  pageSize: number;
  pageSizeOptions?: number[];
  onPageChange: (page: number) => void;
  onPageSizeChange?: (pageSize: number) => void;
  variant?: 'attached' | 'standalone';
}

export const Pagination: React.FC<PaginationProps> = ({
  currentPage,
  totalPages,
  totalItems,
  pageSize,
  pageSizeOptions = [10, 25, 50, 100],
  onPageChange,
  onPageSizeChange,
  variant = 'attached',
}) => {
  const { t } = useTranslation();

  // Rule 11: Never hide behind totalPages > 1; only hide when there are 0 items
  if (totalItems === 0) return null;

  const startItem = (currentPage - 1) * pageSize + 1;
  const endItem = Math.min(currentPage * pageSize, totalItems);

  const getPageNumbers = () => {
    const pages: (number | string)[] = [];
    const maxVisiblePages = 5;

    if (totalPages <= maxVisiblePages) {
      for (let i = 1; i <= totalPages; i++) {
        pages.push(i);
      }
    } else if (currentPage <= 3) {
      pages.push(1, 2, 3, 4, '...', totalPages);
    } else if (currentPage >= totalPages - 2) {
      pages.push(1, '...', totalPages - 3, totalPages - 2, totalPages - 1, totalPages);
    } else {
      pages.push(1, '...', currentPage - 1, currentPage, currentPage + 1, '...', totalPages);
    }
    return pages;
  };

  const pageNumbers = getPageNumbers();

  const containerSurfaceClass =
    variant === 'standalone'
      ? 'border border-hairline-border bg-light-surface rounded-lg shadow-bento'
      : 'border-t border-hairline-border bg-light-surface-container-low rounded-b-lg';

  return (
    <div className={`px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 w-full ${containerSurfaceClass}`}>
      {/* Range Info */}
      <div className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
        {t('common.paginationShowing', {
          from: startItem,
          to: endItem,
          total: totalItems,
          defaultValue: `Showing ${startItem} to ${endItem} of ${totalItems} entries`,
        })}
      </div>

      {/* Page Size Selector + Page Controls */}
      <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2.5 sm:gap-3">
        {onPageSizeChange && (
          <select
            value={pageSize}
            onChange={(e) => onPageSizeChange(Number(e.target.value))}
            aria-label={t('common.rowsPerPage', 'Rows per page')}
            title={t('common.rowsPerPage', 'Rows per page')}
            className="ui-select w-auto min-w-[66px] min-h-[38px] sm:min-h-[32px] sm:h-8 py-0 pl-2.5 pr-7 font-mono text-label-md font-semibold bg-light-surface rounded-md"
          >
            {pageSizeOptions.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        )}

        <div className="inline-flex items-center gap-1">
          <button
            type="button"
            onClick={() => onPageChange(1)}
            disabled={currentPage <= 1}
            title={t('common.firstPage', 'First Page')}
            aria-label={t('common.firstPage', 'First Page')}
            className="w-8 h-8 rounded-md border border-hairline-border bg-light-surface text-light-on-surface-variant hover:bg-slate-well hover:text-light-on-surface inline-flex items-center justify-center transition-colors disabled:opacity-45 disabled:cursor-not-allowed"
          >
            <AppIcon name="first_page" size="md" />
          </button>

          <button
            type="button"
            onClick={() => onPageChange(currentPage - 1)}
            disabled={currentPage <= 1}
            title={t('common.prevPage', 'Previous Page')}
            aria-label={t('common.prevPage', 'Previous Page')}
            className="px-2.5 h-8 rounded-md border border-hairline-border bg-light-surface text-light-on-surface-variant hover:bg-slate-well hover:text-light-on-surface inline-flex items-center justify-center gap-1 font-label text-label-md transition-colors disabled:opacity-45 disabled:cursor-not-allowed"
          >
            <AppIcon name="chevron_left" size="md" />
          </button>

          {/* Mobile Page Counter */}
          <span className="sm:hidden px-2 font-mono text-label-md font-semibold text-light-on-surface tabular-nums">
            {currentPage} / {totalPages}
          </span>

          {/* Desktop Page Number Buttons */}
          <div className="hidden sm:inline-flex items-center gap-1">
            {pageNumbers.map((p, idx) => {
              if (p === '...') {
                return (
                  <span
                    key={`ellipsis-${idx}`}
                    className="px-1.5 text-light-on-surface-variant font-mono text-label-md select-none"
                  >
                    ...
                  </span>
                );
              }
              const pageNum = p as number;
              const isActive = pageNum === currentPage;
              return (
                <button
                  key={pageNum}
                  type="button"
                  onClick={() => onPageChange(pageNum)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`min-w-[32px] h-8 px-2 rounded-md font-mono text-label-md tabular-nums inline-flex items-center justify-center transition-colors ${
                    isActive
                      ? 'bg-light-primary text-light-on-primary font-semibold shadow-bento'
                      : 'border border-hairline-border bg-light-surface text-light-on-surface-variant hover:bg-slate-well hover:text-light-on-surface font-medium'
                  }`}
                >
                  {pageNum}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => onPageChange(currentPage + 1)}
            disabled={currentPage >= totalPages}
            title={t('common.nextPage', 'Next Page')}
            aria-label={t('common.nextPage', 'Next Page')}
            className="px-2.5 h-8 rounded-md border border-hairline-border bg-light-surface text-light-on-surface-variant hover:bg-slate-well hover:text-light-on-surface inline-flex items-center justify-center gap-1 font-label text-label-md transition-colors disabled:opacity-45 disabled:cursor-not-allowed"
          >
            <AppIcon name="chevron_right" size="md" />
          </button>

          <button
            type="button"
            onClick={() => onPageChange(totalPages)}
            disabled={currentPage >= totalPages}
            title={t('common.lastPage', 'Last Page')}
            aria-label={t('common.lastPage', 'Last Page')}
            className="w-8 h-8 rounded-md border border-hairline-border bg-light-surface text-light-on-surface-variant hover:bg-slate-well hover:text-light-on-surface inline-flex items-center justify-center transition-colors disabled:opacity-45 disabled:cursor-not-allowed"
          >
            <AppIcon name="last_page" size="md" />
          </button>
        </div>
      </div>
    </div>
  );
};
