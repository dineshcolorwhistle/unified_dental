import React, { useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import api from '../../services/api';
import { useToast } from '../../core/context/ToastContext';
import { Pagination } from '../common/Pagination';
import { formatDateTime } from '../../core/utils/dateUtils';
import { AppIcon, ModalShell, StageBadge, EmptyState } from '../ui';
import type { StageVariant } from '../ui/StageBadge';
import { InventoryItem } from './ViewInventoryItemModal';

export interface InventoryActivityRecord {
  id: string;
  tenantId: string;
  itemId: string;
  userId?: string | null;
  action: 'CREATED' | 'MODIFIED' | 'STOCK_ADDED' | 'STOCK_ADJUSTED' | string;
  quantityChanged?: number | null;
  previousQuantity?: number | null;
  newQuantity?: number | null;
  reason?: string | null;
  changes?: Record<string, { old?: any; new?: any }> | null;
  createdAt: string;
  user?: {
    id: string;
    name: string;
    email: string;
  } | null;
}

interface InventoryActivityModalProps {
  isOpen: boolean;
  onClose: () => void;
  item: InventoryItem | null;
  onOpenAddStock?: (item: InventoryItem) => void;
}

export const InventoryActivityModal: React.FC<InventoryActivityModalProps> = ({
  isOpen,
  onClose,
  item,
  onOpenAddStock,
}) => {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const locale = i18n.language === 'es' ? 'es-MX' : 'en-US';

  const [activities, setActivities] = useState<InventoryActivityRecord[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [selectedAction, setSelectedAction] = useState<string>('all');
  const [page, setPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(10);
  const [totalPages, setTotalPages] = useState<number>(1);
  const [totalItems, setTotalItems] = useState<number>(0);

  const fetchActivities = useCallback(async () => {
    if (!item?.id) return;
    try {
      setLoading(true);
      const params: Record<string, any> = {
        page,
        limit: pageSize,
      };
      if (selectedAction !== 'all') {
        params.action = selectedAction;
      }

      const res = await api.get(`/inventory/items/${item.id}/activities`, { params });
      setActivities(res.data?.activities || []);
      if (res.data?.pagination) {
        setTotalPages(res.data.pagination.totalPages || 1);
        setTotalItems(res.data.pagination.totalItems || 0);
      }
    } catch {
      toast.error(t('inventory.toast.errorLoadActivities', 'Failed to load activity history.'));
    } finally {
      setLoading(false);
    }
  }, [item?.id, page, pageSize, selectedAction, t, toast]);

  useEffect(() => {
    if (isOpen && item?.id) {
      setPage(1);
      fetchActivities();
    }
  }, [isOpen, item?.id, selectedAction]);

  useEffect(() => {
    if (isOpen && item?.id) {
      fetchActivities();
    }
  }, [page, pageSize]);

  if (!isOpen || !item) return null;

  const actionFilterOptions = [
    { value: 'all', label: t('inventory.activities.filterAll', 'All Activities') },
    { value: 'STOCK_ADDED', label: t('inventory.activities.filterStockAdded', 'Stock Added') },
    { value: 'STOCK_ADJUSTED', label: t('inventory.activities.filterStockAdjusted', 'Stock Adjustments') },
    { value: 'MODIFIED', label: t('inventory.activities.filterModified', 'Modified') },
    { value: 'CREATED', label: t('inventory.activities.filterCreated', 'Created') },
  ];

  const getActionMeta = (
    action: string,
  ): { iconName: string; label: string; variant: StageVariant } => {
    switch (action) {
      case 'STOCK_ADDED':
        return {
          iconName: 'add',
          label: t('inventory.activities.actions.STOCK_ADDED', 'Stock Added'),
          variant: 'emerald',
        };
      case 'STOCK_ADJUSTED':
        return {
          iconName: 'tune',
          label: t('inventory.activities.actions.STOCK_ADJUSTED', 'Stock Adjusted'),
          variant: 'amber',
        };
      case 'MODIFIED':
        return {
          iconName: 'edit',
          label: t('inventory.activities.actions.MODIFIED', 'Item Modified'),
          variant: 'blue',
        };
      case 'CREATED':
      default:
        return {
          iconName: 'add_circle',
          label: t('inventory.activities.actions.CREATED', 'Item Created'),
          variant: 'violet',
        };
    }
  };

  return (
    <ModalShell
      isOpen={Boolean(isOpen && item)}
      onClose={onClose}
      title={t('inventory.modals.activityModalTitle', 'Activity History & Audit Log')}
      subtitle={t(
        'inventory.modals.activityModalSubtitle',
        'Complete chronological record of all changes, stock additions, and adjustments',
      )}
      icon={<AppIcon name="history" size="md" />}
      iconVariant="blue"
      size="2xl"
      zIndex={1060}
      bodyClassName="!p-0 flex flex-col overflow-hidden"
    >
      {/* Item Summary Bar */}
      <div className="px-4 sm:px-6 py-3.5 bg-light-surface-container-low border-b border-hairline-border flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="ui-action-well-blue w-8 h-8 rounded-md flex items-center justify-center shrink-0">
            <AppIcon name="inventory_2" size="sm" />
          </div>
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <span className="font-headline text-body-md font-bold text-light-on-surface truncate">
              {item.name}
            </span>
            <StageBadge variant="slate" size="sm" mono>
              {item.sku}
            </StageBadge>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between sm:justify-end gap-3 shrink-0">
          <div className="font-body text-body-sm text-light-on-surface-variant">
            {t('inventory.fields.currentStock', 'Current Stock')}:{' '}
            <strong className="font-mono text-light-on-surface">{item.quantity}</strong>{' '}
            <span className="font-mono text-label-sm">(Min: {item.minQuantity})</span>
          </div>

          {onOpenAddStock && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenAddStock(item);
              }}
              className="ui-btn-primary !min-h-[36px] !px-3 !py-1.5 text-label-md"
            >
              <AppIcon name="add" size="sm" />
              <span>{t('inventory.buttons.addStock', 'Add Stock')}</span>
            </button>
          )}
        </div>
      </div>

      {/* Action Filters Bar */}
      <div className="px-4 sm:px-6 py-3 border-b border-hairline-border flex items-center gap-2 overflow-x-auto no-scrollbar sm:flex-wrap shrink-0">
        <span className="inline-flex items-center gap-1 font-label text-label-sm font-semibold text-light-on-surface-variant mr-1 shrink-0">
          <AppIcon name="filter_list" size="xs" />
          <span>{t('common.filter', 'Filter')}:</span>
        </span>

        {actionFilterOptions.map((opt) => {
          const isActive = selectedAction === opt.value;
          return (
            <button
              key={opt.value}
              type="button"
              onClick={() => {
                setSelectedAction(opt.value);
                setPage(1);
              }}
              aria-pressed={isActive}
              className={`min-h-[34px] px-3 py-1 rounded-full font-label text-label-md font-medium whitespace-nowrap transition-colors shrink-0 ${
                isActive
                  ? 'bg-light-primary text-light-on-primary shadow-bento'
                  : 'bg-stage-slate-bg border border-hairline-border text-light-on-surface-variant hover:bg-slate-well hover:text-light-on-surface'
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>

      {/* Activity Timeline List */}
      <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 flex flex-col gap-3">
        {loading ? (
          <div className="py-12 flex items-center justify-center gap-2.5 font-body text-body-md text-light-on-surface-variant">
            <AppIcon name="progress_activity" size="lg" className="animate-spin text-light-primary" />
            <span>{t('common.loading', 'Loading activities...')}</span>
          </div>
        ) : activities.length === 0 ? (
          <div className="py-8">
            <EmptyState
              icon="history"
              title={t('inventory.activities.noActivities', 'No activity history found.')}
              description={t(
                'inventory.activities.noActivitiesDesc',
                'No transactions or changes match the selected filter.',
              )}
            />
          </div>
        ) : (
          activities.map((act) => {
            const meta = getActionMeta(act.action);
            const userName = act.user?.name || t('common.systemUser', 'System / Unknown');
            const userEmail = act.user?.email;

            return (
              <div
                key={act.id}
                className="rounded-xl border border-hairline-border bg-light-surface p-4 flex flex-col gap-2.5 shadow-bento"
              >
                {/* Top Bar: Action Badge + Delta + Date */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <StageBadge variant={meta.variant} size="sm">
                      <AppIcon name={meta.iconName} size="xs" />
                      <span>{meta.label}</span>
                    </StageBadge>

                    {act.action === 'STOCK_ADDED' && act.quantityChanged !== null && (
                      <StageBadge variant="emerald" size="sm" mono>
                        +{act.quantityChanged} {t('inventory.fields.itemsCount', 'Items')}
                      </StageBadge>
                    )}

                    {act.action === 'STOCK_ADJUSTED' && act.quantityChanged !== null && (
                      <StageBadge
                        variant={Number(act.quantityChanged) >= 0 ? 'emerald' : 'rose'}
                        size="sm"
                        mono
                      >
                        {Number(act.quantityChanged) > 0
                          ? `+${act.quantityChanged}`
                          : act.quantityChanged}{' '}
                        {t('inventory.fields.itemsCount', 'Items')}
                      </StageBadge>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 font-mono text-label-sm text-light-on-surface-variant">
                    <AppIcon name="schedule" size="xs" />
                    <span>{formatDateTime(act.createdAt, { locale })}</span>
                  </div>
                </div>

                {/* Performed By User */}
                <div className="flex items-center gap-2 font-body text-body-sm">
                  <div className="w-6 h-6 rounded-full bg-slate-well border border-hairline-border text-light-on-surface-variant flex items-center justify-center font-label text-label-sm font-bold shrink-0">
                    {userName.charAt(0).toUpperCase()}
                  </div>
                  <div className="min-w-0 truncate">
                    <strong className="text-light-on-surface">{userName}</strong>
                    {userEmail && (
                      <span className="text-light-on-surface-variant ml-1.5 text-label-sm">
                        ({userEmail})
                      </span>
                    )}
                  </div>
                </div>

                {/* Stock Details & Reason */}
                {(act.action === 'STOCK_ADDED' || act.action === 'STOCK_ADJUSTED') && (
                  <div className="px-3 py-2.5 rounded-lg bg-light-surface-container-low border border-hairline-border flex flex-wrap items-center justify-between gap-2 text-body-sm">
                    <div className="flex items-center gap-2 font-mono">
                      <span className="font-body text-light-on-surface-variant">
                        {t('inventory.fields.stockLevel', 'Stock Level')}:
                      </span>
                      <span className="font-semibold text-light-on-surface">
                        {act.previousQuantity ?? 0}
                      </span>
                      <AppIcon name="arrow_forward" size="xs" className="text-light-on-surface-variant" />
                      <span className="font-bold text-light-primary">{act.newQuantity ?? 0}</span>
                    </div>

                    {act.reason && (
                      <div className="font-body text-label-md text-light-on-surface-variant italic">
                        &ldquo;{act.reason}&rdquo;
                      </div>
                    )}
                  </div>
                )}

                {/* Modified Fields Diff Grid */}
                {act.action === 'MODIFIED' && act.changes && Object.keys(act.changes).length > 0 && (
                  <div className="px-3 py-2.5 rounded-lg bg-light-surface-container-low border border-hairline-border flex flex-col gap-1.5">
                    <div className="font-label text-label-sm font-bold uppercase tracking-wider text-light-on-surface-variant">
                      {t('inventory.fields.changes', 'Changes')}
                    </div>
                    <div className="flex flex-col gap-1">
                      {Object.entries(act.changes).map(([fieldName, diff]) => (
                        <div
                          key={fieldName}
                          className="flex flex-wrap items-center justify-between gap-2 text-body-sm py-0.5"
                        >
                          <span className="font-semibold text-light-on-surface">
                            {t(`inventory.fields.${fieldName}`, fieldName)}:
                          </span>
                          <div className="flex items-center gap-1.5 font-mono text-label-md">
                            <span className="text-stage-rose-text line-through">
                              {diff?.old !== undefined && diff?.old !== null ? String(diff.old) : '—'}
                            </span>
                            <AppIcon name="arrow_forward" size="xs" className="text-light-on-surface-variant" />
                            <span className="text-stage-emerald-text font-bold">
                              {diff?.new !== undefined && diff?.new !== null ? String(diff.new) : '—'}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Created Details */}
                {act.action === 'CREATED' && (
                  <div className="px-3 py-2.5 rounded-lg bg-light-surface-container-low border border-hairline-border font-body text-body-sm text-light-on-surface-variant">
                    <span>
                      {t('inventory.fields.initialStock', 'Initial stock')}:{' '}
                      <strong className="font-mono text-light-on-surface">{act.newQuantity ?? 0}</strong>
                    </span>
                    {act.reason && <span className="ml-2.5 italic">({act.reason})</span>}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Rule 11 Pagination */}
      {totalItems > 0 && (
        <Pagination
          currentPage={page}
          totalPages={totalPages}
          pageSize={pageSize}
          totalItems={totalItems}
          pageSizeOptions={[10, 25, 50, 100]}
          onPageChange={(p) => setPage(p)}
          onPageSizeChange={(newSize) => {
            setPageSize(newSize);
            setPage(1);
          }}
        />
      )}
    </ModalShell>
  );
};
