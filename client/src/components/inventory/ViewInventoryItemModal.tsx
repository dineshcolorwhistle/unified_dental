import React, { useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import api from '../../services/api';
import { useToast } from '../../core/context/ToastContext';
import { Pagination } from '../common/Pagination';
import { formatDate, formatDateTime, formatCurrency } from '../../core/utils/dateUtils';
import { FieldChangesModal } from './FieldChangesModal';
import {
  AppIcon,
  ModalShell,
  StageBadge,
  SegmentedTabs,
  EmptyState,
} from '../ui';
import type { StageVariant } from '../ui/StageBadge';

export interface InventoryItem {
  id: string;
  name: string;
  sku: string;
  status: string;
  quantity: number;
  minQuantity: number;
  unitPrice: number | string;
  brand?: string;
  supplier?: string;
  expiryDate?: string;
  description?: string;
  branchId: string;
  categoryId: string;
  moduleKey?: string;
  category?: { id: string; name: string; productType?: string; status?: string };
  branch?: { id: string; name: string; code?: string };
  createdBy?: { id: string; name: string; email: string };
  createdAt?: string;
  updatedAt?: string;
  _count?: {
    incomeProductLines: number;
  };
}

export interface InventoryActivityRecord {
  id: string;
  tenantId: string;
  itemId: string;
  userId?: string | null;
  action: 'CREATED' | 'MODIFIED' | 'ITEM_UPDATED' | 'STOCK_ADDED' | 'STOCK_ADJUSTED' | string;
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

interface ViewInventoryItemModalProps {
  item: InventoryItem | null;
  isOpen: boolean;
  onClose: () => void;
  onEdit?: (item: InventoryItem) => void;
  onDelete?: (item: InventoryItem) => void;
  onAddStock?: (item: InventoryItem) => void;
  onViewHistory?: (item: InventoryItem) => void;
  initialTab?: 'overview' | 'history';
  isTenantAdmin: boolean;
}

export const ViewInventoryItemModal: React.FC<ViewInventoryItemModalProps> = ({
  item,
  isOpen,
  onClose,
  onEdit,
  onDelete,
  onAddStock,
  initialTab = 'overview',
  isTenantAdmin,
}) => {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const locale = i18n.language === 'es' ? 'es-MX' : 'en-US';

  const [activeTab, setActiveTab] = useState<'overview' | 'history'>(initialTab);

  // Activity History State
  const [activities, setActivities] = useState<InventoryActivityRecord[]>([]);
  const [loadingActivities, setLoadingActivities] = useState<boolean>(false);
  const [page, setPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(10);
  const [totalPages, setTotalPages] = useState<number>(1);
  const [totalItems, setTotalItems] = useState<number>(0);

  // Field Changes Diff Modal State
  const [selectedActivityForChanges, setSelectedActivityForChanges] =
    useState<InventoryActivityRecord | null>(null);

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
    }
  }, [isOpen, initialTab, item?.id]);

  const fetchActivities = useCallback(async () => {
    if (!item?.id) return;
    try {
      setLoadingActivities(true);
      const params: Record<string, any> = {
        page,
        limit: pageSize,
      };

      const res = await api.get(`/inventory/items/${item.id}/activities`, { params });
      setActivities(res.data?.activities || []);
      if (res.data?.pagination) {
        setTotalPages(res.data.pagination.totalPages || 1);
        setTotalItems(res.data.pagination.totalItems || 0);
      }
    } catch {
      toast.error(t('inventory.toast.errorLoadActivities', 'Failed to load activity history.'));
    } finally {
      setLoadingActivities(false);
    }
  }, [item?.id, page, pageSize, t, toast]);

  useEffect(() => {
    if (isOpen && activeTab === 'history' && item?.id) {
      fetchActivities();
    }
  }, [isOpen, activeTab, item?.id, page, pageSize, fetchActivities]);

  if (!isOpen || !item) return null;

  const qty = Number(item.quantity) || 0;
  const minQty = Number(item.minQuantity) || 0;
  const unitPrice = Number(item.unitPrice) || 0;

  const getStatusMeta = (): { variant: StageVariant; label: string } => {
    switch (item.status) {
      case 'IN_STOCK':
        return { variant: 'emerald', label: t('inventory.statusOptions.IN_STOCK', 'In Stock') };
      case 'LOW_STOCK':
        return { variant: 'amber', label: t('inventory.statusOptions.LOW_STOCK', 'Low Stock') };
      case 'OUT_OF_STOCK':
        return { variant: 'rose', label: t('inventory.statusOptions.OUT_OF_STOCK', 'Out of Stock') };
      case 'DISCONTINUED':
      default:
        return {
          variant: 'slate',
          label: t('inventory.statusOptions.DISCONTINUED', 'Discontinued'),
        };
    }
  };

  const statusMeta = getStatusMeta();

  const getActivityActionMeta = (
    action: string,
  ): { variant: StageVariant; label: string } => {
    switch (action) {
      case 'ITEM_UPDATED':
      case 'MODIFIED':
        return {
          label: t('inventory.activities.actions.ITEM_UPDATED', 'Edited'),
          variant: 'blue',
        };
      case 'STOCK_ADDED':
        return {
          label: t('inventory.activities.actions.STOCK_ADDED', 'Stock Added'),
          variant: 'emerald',
        };
      case 'STOCK_ADJUSTED':
        return {
          label: t('inventory.activities.actions.STOCK_ADJUSTED', 'Stock Adjusted'),
          variant: 'amber',
        };
      case 'CREATED':
      default:
        return {
          label: t('inventory.activities.actions.CREATED', 'Created'),
          variant: 'violet',
        };
    }
  };

  return (
    <>
      <ModalShell
        isOpen={Boolean(isOpen && item)}
        onClose={onClose}
        title={t('inventory.modals.viewItemTitle', 'Item Details')}
        subtitle={item.name}
        icon={<AppIcon name="inventory_2" size="md" />}
        iconVariant="blue"
        size="xl"
        zIndex={1050}
        disableClose={Boolean(selectedActivityForChanges)}
        bodyClassName="!p-0 flex flex-col overflow-hidden"
        footer={
          <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2.5 w-full">
            <div>
              {isTenantAdmin && onDelete && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onDelete(item);
                  }}
                  className="ui-btn-danger w-full sm:w-auto justify-center min-h-[42px]"
                >
                  <AppIcon name="delete" size="sm" />
                  <span>{t('inventory.deleteModal.titleItem', 'Delete Item')}</span>
                </button>
              )}
            </div>

            <div className="flex flex-col-reverse sm:flex-row sm:items-center gap-2.5">
              <button
                type="button"
                onClick={onClose}
                className="ui-btn-secondary w-full sm:w-auto justify-center min-h-[42px]"
              >
                {t('common.close', 'Close')}
              </button>

              {!isTenantAdmin && onAddStock && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onAddStock(item);
                  }}
                  className="ui-btn-secondary w-full sm:w-auto justify-center min-h-[42px] !bg-stage-emerald-bg !border-stage-emerald-border !text-stage-emerald-text hover:!bg-stage-emerald-bg/80"
                >
                  <AppIcon name="add" size="sm" />
                  <span>{t('inventory.buttons.increaseStock', 'Increase Stock')}</span>
                </button>
              )}

              {!isTenantAdmin && onEdit && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onEdit(item);
                  }}
                  className="ui-btn-primary w-full sm:w-auto justify-center min-h-[42px]"
                >
                  <AppIcon name="edit" size="sm" />
                  <span>{t('inventory.editItem', 'Edit')}</span>
                </button>
              )}
            </div>
          </div>
        }
      >
        {/* Sub-Header Tabs */}
        <div className="px-4 sm:px-6 py-2.5 border-b border-hairline-border bg-light-surface-container-low shrink-0">
          <SegmentedTabs<'overview' | 'history'>
            value={activeTab}
            onChange={(tab) => {
              setActiveTab(tab);
              if (tab === 'history') {
                setPage(1);
              }
            }}
            items={[
              {
                key: 'overview',
                label: t('inventory.tabs.overview', 'Overview'),
                icon: <AppIcon name="inventory_2" size="sm" />,
              },
              {
                key: 'history',
                label: t('inventory.tabs.auditHistory', 'Audit & Stock History'),
                icon: <AppIcon name="history" size="sm" />,
              },
            ]}
          />
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 flex flex-col gap-4">
          {activeTab === 'overview' ? (
            <>
              {/* 1. Item Header Card */}
              <div className="p-4 sm:p-5 rounded-xl bg-light-surface-container-low border border-hairline-border flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="font-headline text-title-md sm:text-headline-md font-bold text-light-on-surface m-0 break-words">
                    {item.name}
                  </h3>
                  <div className="mt-2">
                    <StageBadge variant="slate" size="sm" mono>
                      {item.sku}
                    </StageBadge>
                  </div>
                </div>

                <StageBadge variant={statusMeta.variant} showDot size="md">
                  {statusMeta.label}
                </StageBadge>
              </div>

              {/* 2. Stock Metrics Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="p-4 rounded-xl bg-light-surface border border-hairline-border text-center">
                  <div className="font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant">
                    {t('inventory.fields.currentQuantity', 'Current Quantity')}
                  </div>
                  <div className="font-display text-display-lg text-light-on-surface tabular-nums mt-1.5">
                    {qty}
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-light-surface border border-hairline-border text-center">
                  <div className="font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant">
                    {t('inventory.fields.minimumQuantity', 'Minimum Quantity')}
                  </div>
                  <div className="font-display text-display-lg text-light-on-surface tabular-nums mt-1.5">
                    {minQty}
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-light-surface border border-hairline-border text-center">
                  <div className="font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant">
                    {t('inventory.fields.unitPrice', 'Unit Price')}
                  </div>
                  <div className="font-display text-display-lg text-light-primary tabular-nums mt-1.5">
                    {formatCurrency(unitPrice)}
                  </div>
                </div>
              </div>

              {/* 3. Specifications Card */}
              <div className="p-4 sm:p-5 rounded-xl bg-light-surface border border-hairline-border grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <div className="font-label text-label-sm font-semibold text-light-on-surface-variant">
                    {t('inventory.fields.category', 'Category')}
                  </div>
                  <div className="font-body text-body-md font-bold text-light-on-surface mt-1">
                    {item.category?.name || '—'}
                    {item.category?.productType && (
                      <span className="text-label-md font-medium text-light-on-surface-variant ml-1.5">
                        ({item.category.productType})
                      </span>
                    )}
                  </div>
                </div>

                <div>
                  <div className="font-label text-label-sm font-semibold text-light-on-surface-variant">
                    {t('inventory.fields.supplier', 'Supplier')}
                  </div>
                  <div className="font-body text-body-md font-bold text-light-on-surface mt-1">
                    {item.supplier || '—'}
                  </div>
                </div>

                <div>
                  <div className="font-label text-label-sm font-semibold text-light-on-surface-variant">
                    {t('inventory.fields.brand', 'Brand')}
                  </div>
                  <div className="font-body text-body-md font-bold text-light-on-surface mt-1">
                    {item.brand || '—'}
                  </div>
                </div>

                <div>
                  <div className="font-label text-label-sm font-semibold text-light-on-surface-variant">
                    {t('inventory.fields.expiryDate', 'Expiry Date')}
                  </div>
                  <div className="font-mono text-body-md font-bold text-light-on-surface mt-1">
                    {item.expiryDate ? formatDate(item.expiryDate, { locale }) : '—'}
                  </div>
                </div>

                {item.description && (
                  <div className="col-span-full pt-3 border-t border-hairline-border">
                    <div className="font-label text-label-sm font-semibold text-light-on-surface-variant">
                      {t('inventory.fields.description', 'Description')}
                    </div>
                    <p className="font-body text-body-sm text-light-on-surface mt-1 mb-0 leading-relaxed whitespace-pre-wrap">
                      {item.description}
                    </p>
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="flex flex-col gap-3">
              {loadingActivities ? (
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
                      'No activity history recorded yet for this item.',
                    )}
                  />
                </div>
              ) : (
                <div className="flex flex-col gap-3">
                  {activities.map((act) => {
                    const actionMeta = getActivityActionMeta(act.action);
                    const userName = act.user?.name || t('common.systemUser', 'System / Unknown');
                    const userEmail = act.user?.email;
                    const hasStockMovement =
                      act.quantityChanged !== null && act.quantityChanged !== undefined;
                    const isCreation = act.action === 'CREATED';
                    const validChanges = Object.entries(act.changes || {}).filter(
                      ([, diff]) =>
                        diff &&
                        (diff.old !== undefined || diff.new !== undefined) &&
                        diff.old !== diff.new,
                    );
                    const hasActualFieldChanges = !isCreation && validChanges.length > 0;

                    return (
                      <div
                        key={act.id}
                        className="rounded-xl border border-hairline-border bg-light-surface p-4 flex flex-col gap-2.5 shadow-bento"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <StageBadge variant={actionMeta.variant} size="sm">
                              {actionMeta.label}
                            </StageBadge>

                            {hasStockMovement && (
                              <StageBadge
                                variant={Number(act.quantityChanged) >= 0 ? 'emerald' : 'rose'}
                                size="sm"
                                mono
                              >
                                {Number(act.quantityChanged) > 0
                                  ? `+${act.quantityChanged}`
                                  : act.quantityChanged}
                              </StageBadge>
                            )}
                          </div>

                          <div className="flex items-center gap-1.5 font-mono text-label-sm text-light-on-surface-variant">
                            <AppIcon name="schedule" size="xs" />
                            <span>{formatDateTime(act.createdAt, { locale })}</span>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2.5">
                          <div className="flex items-center gap-2 font-body text-body-sm min-w-0">
                            <AppIcon
                              name="person"
                              size="sm"
                              className="text-light-on-surface-variant shrink-0"
                            />
                            <span className="font-semibold text-light-on-surface truncate">
                              {userName}
                            </span>
                            {userEmail && (
                              <span className="text-light-on-surface-variant text-label-sm truncate">
                                ({userEmail})
                              </span>
                            )}
                          </div>

                          {hasActualFieldChanges && (
                            <button
                              type="button"
                              onClick={() => setSelectedActivityForChanges(act)}
                              className="ui-btn-secondary !min-h-[34px] !px-3 !py-1 rounded-full text-label-sm"
                            >
                              {t('inventory.buttons.viewChangesWithCount', 'View Changes ({{count}})', {
                                count: validChanges.length,
                              })}
                            </button>
                          )}
                        </div>

                        {act.reason && (
                          <div className="font-body text-body-sm text-light-on-surface-variant leading-relaxed break-words">
                            {act.reason}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Mandatory Rule 11 Pagination */}
              {totalItems > 0 && (
                <div className="rounded-lg border border-hairline-border overflow-hidden mt-1">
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
                </div>
              )}
            </div>
          )}
        </div>
      </ModalShell>

      {/* Field Changes & Details Secondary Modal */}
      {selectedActivityForChanges && (
        <FieldChangesModal
          isOpen={Boolean(selectedActivityForChanges)}
          onClose={() => setSelectedActivityForChanges(null)}
          item={item}
          activity={selectedActivityForChanges}
        />
      )}
    </>
  );
};
