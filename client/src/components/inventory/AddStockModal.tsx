import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import api from '../../services/api';
import { useToast } from '../../core/context/ToastContext';
import { AppIcon, ModalShell, StageBadge } from '../ui';
import type { StageVariant } from '../ui/StageBadge';
import { InventoryItem } from './ViewInventoryItemModal';

interface AddStockModalProps {
  isOpen: boolean;
  onClose: () => void;
  item: InventoryItem | null;
  onStockAdded: (updatedItem: InventoryItem) => void;
}

export const AddStockModal: React.FC<AddStockModalProps> = ({
  isOpen,
  onClose,
  item,
  onStockAdded,
}) => {
  const { t } = useTranslation();
  const toast = useToast();

  const [quantity, setQuantity] = useState<string>('1');
  const [reason, setReason] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(false);

  useEffect(() => {
    if (isOpen) {
      setQuantity('1');
      setReason('');
      setLoading(false);
    }
  }, [isOpen, item]);

  if (!isOpen || !item) return null;

  const currentQty = Number(item.quantity) || 0;
  const minQty = Number(item.minQuantity) || 0;
  const parsedAddQty = parseInt(quantity, 10);
  const validAddQty = !isNaN(parsedAddQty) && parsedAddQty > 0 ? parsedAddQty : 0;
  const newCalculatedQty = currentQty + validAddQty;

  const isDiscontinued = item.status === 'DISCONTINUED';
  const newCalculatedStatus = isDiscontinued
    ? 'DISCONTINUED'
    : newCalculatedQty <= 0
      ? 'OUT_OF_STOCK'
      : newCalculatedQty <= minQty
        ? 'LOW_STOCK'
        : 'IN_STOCK';

  const getStatusVariant = (status: string): StageVariant => {
    if (status === 'LOW_STOCK') return 'amber';
    if (status === 'OUT_OF_STOCK') return 'rose';
    if (status === 'DISCONTINUED') return 'slate';
    return 'emerald';
  };

  const getStatusTextClass = (status: string): string => {
    if (status === 'LOW_STOCK') return 'text-stage-amber-text';
    if (status === 'OUT_OF_STOCK') return 'text-stage-rose-text';
    if (status === 'DISCONTINUED') return 'text-light-on-surface-variant';
    return 'text-stage-emerald-text';
  };

  const handleQuickAdd = (amount: number) => {
    const current = parseInt(quantity, 10) || 0;
    setQuantity(String(Math.max(1, current + amount)));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (validAddQty <= 0) {
      toast.error(
        t('inventory.toast.invalidQuantity', 'Please enter a valid stock quantity greater than 0.'),
      );
      return;
    }

    try {
      setLoading(true);
      const res = await api.post(`/inventory/items/${item.id}/add-stock`, {
        quantity: validAddQty,
        reason: reason.trim() || undefined,
      });

      const updated = res.data?.item || res.data;
      toast.success(t('inventory.toast.stockAdded', 'Stock added successfully.'));
      onStockAdded(updated);
      onClose();
    } catch (err: any) {
      const errMsg =
        err?.response?.data?.message || t('inventory.toast.errorAddStock', 'Failed to add stock.');
      toast.error(errMsg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <ModalShell
      isOpen={isOpen && Boolean(item)}
      onClose={onClose}
      title={t('inventory.modals.addStockTitle', 'Add Stock')}
      subtitle={t(
        'inventory.modals.addStockSubtitle',
        'Increase available stock count for this inventory item',
      )}
      icon={<AppIcon name="add" size="md" />}
      iconVariant="emerald"
      size="md"
      zIndex={1060}
      disableClose={loading}
      footer={
        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 w-full">
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            className="ui-btn-secondary w-full sm:w-auto justify-center min-h-[42px]"
          >
            {t('common.cancel', 'Cancel')}
          </button>
          <button
            type="submit"
            form="add-stock-form"
            disabled={loading || validAddQty <= 0}
            className="ui-btn-primary w-full sm:w-auto justify-center min-h-[42px]"
          >
            {loading ? (
              <>
                <AppIcon name="progress_activity" size="sm" className="animate-spin" />
                <span>{t('common.saving', 'Saving...')}</span>
              </>
            ) : (
              <>
                <AppIcon name="add" size="sm" />
                <span>
                  {t('inventory.buttons.confirmAddStock', 'Add to Stock')} (+{validAddQty})
                </span>
              </>
            )}
          </button>
        </div>
      }
    >
      <form id="add-stock-form" onSubmit={handleSubmit} className="flex flex-col gap-4">
        {/* Item Identification Card */}
        <div className="p-3.5 rounded-lg bg-light-surface-container-low border border-hairline-border flex items-center justify-between flex-wrap gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="ui-action-well-blue w-9 h-9 rounded-md flex items-center justify-center shrink-0">
              <AppIcon name="inventory_2" size="md" />
            </div>
            <div className="min-w-0">
              <div className="font-headline font-bold text-body-md text-light-on-surface truncate">
                {item.name}
              </div>
              <div className="font-mono text-label-sm text-light-on-surface-variant">{item.sku}</div>
            </div>
          </div>

          <StageBadge variant={getStatusVariant(item.status)} size="sm">
            {t(`inventory.statusOptions.${item.status}`, item.status)}
          </StageBadge>
        </div>

        {/* Current vs New Quantity Preview */}
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 p-4 rounded-xl bg-light-surface-container-low border border-hairline-border">
          <div className="text-center">
            <div className="font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant">
              {t('inventory.fields.currentStock', 'Current Stock')}
            </div>
            <div className="font-display text-headline-lg text-light-on-surface tabular-nums mt-0.5">
              {currentQty}
            </div>
            <div className="font-label text-label-sm text-light-on-surface-variant">
              Min: {minQty}
            </div>
          </div>

          <div className="flex items-center justify-center text-light-primary">
            <AppIcon name="arrow_forward" size="lg" />
          </div>

          <div className="text-center">
            <div className="font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant">
              {t('inventory.fields.newCalculatedStock', 'New Total')}
            </div>
            <div
              className={`font-display text-headline-lg tabular-nums mt-0.5 ${getStatusTextClass(newCalculatedStatus)}`}
            >
              {newCalculatedQty}
            </div>
            <div className="mt-1 inline-flex justify-center">
              <StageBadge variant={getStatusVariant(newCalculatedStatus)} size="sm">
                {t(`inventory.statusOptions.${newCalculatedStatus}`, newCalculatedStatus)}
              </StageBadge>
            </div>
          </div>
        </div>

        {/* Quantity Input Field */}
        <div className="flex flex-col gap-2">
          <label
            htmlFor="add-quantity-input"
            className="font-label text-label-md font-semibold text-light-on-surface"
          >
            {t('inventory.fields.additionalQuantity', 'Quantity to Add')}{' '}
            <span className="text-light-error">*</span>
          </label>
          <input
            id="add-quantity-input"
            type="number"
            min="1"
            step="1"
            autoFocus
            required
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
            placeholder="1"
            className="ui-input min-h-[44px] font-mono text-title-md font-bold"
          />

          {/* Quick Increment Chips */}
          <div className="flex items-center gap-2 flex-wrap pt-0.5">
            <span className="font-label text-label-sm font-semibold text-light-on-surface-variant">
              {t('common.quickAdd', 'Quick add')}:
            </span>
            {[5, 10, 25, 50].map((amt) => (
              <button
                key={amt}
                type="button"
                onClick={() => handleQuickAdd(amt)}
                className="min-h-[36px] px-3 py-1 rounded-md border border-hairline-border bg-light-surface hover:bg-slate-well font-mono text-label-md font-semibold text-light-on-surface transition-colors"
              >
                +{amt}
              </button>
            ))}
          </div>
        </div>

        {/* Reason / Notes */}
        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="add-reason-input"
            className="font-label text-label-md font-semibold text-light-on-surface"
          >
            {t('inventory.fields.reasonOrNotes', 'Reason or Notes')}{' '}
            <span className="font-normal text-label-sm text-light-on-surface-variant">
              ({t('common.optional', 'Optional')})
            </span>
          </label>
          <input
            id="add-reason-input"
            type="text"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder={t(
              'inventory.placeholders.addReason',
              'e.g. Weekly restock order, delivery from vendor',
            )}
            className="ui-input min-h-[42px]"
          />
        </div>
      </form>
    </ModalShell>
  );
};
