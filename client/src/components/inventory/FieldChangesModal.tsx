import React from 'react';
import { useTranslation } from 'react-i18next';
import { formatDateTime } from '../../core/utils/dateUtils';
import { AppIcon, ModalShell, StageBadge, EmptyState } from '../ui';
import { InventoryItem } from './ViewInventoryItemModal';
import { InventoryActivityRecord } from './InventoryActivityModal';

interface FieldChangesModalProps {
  isOpen: boolean;
  onClose: () => void;
  item: InventoryItem | null;
  activity: InventoryActivityRecord | null;
}

export const FieldChangesModal: React.FC<FieldChangesModalProps> = ({
  isOpen,
  onClose,
  item,
  activity,
}) => {
  const { t, i18n } = useTranslation();
  const locale = i18n.language === 'es' ? 'es-MX' : 'en-US';

  if (!isOpen || !activity || !item) return null;

  const userName = activity.user?.name || t('common.systemUser', 'System / Unknown');
  const changes = activity.changes || {};
  const changeEntries = Object.entries(changes).filter(
    ([, diff]) =>
      diff && (diff.old !== undefined || diff.new !== undefined) && diff.old !== diff.new,
  );

  const stockMovement =
    activity.quantityChanged !== null && activity.quantityChanged !== undefined
      ? Number(activity.quantityChanged) > 0
        ? `+${activity.quantityChanged}`
        : `${activity.quantityChanged}`
      : null;

  const getFieldLabel = (field: string) => {
    switch (field) {
      case 'quantity':
        return t('inventory.fields.currentQuantity', 'Current Quantity');
      case 'unitPrice':
        return t('inventory.fields.unitPrice', 'Unit Price');
      case 'minQuantity':
        return t('inventory.fields.minimumQuantity', 'Minimum Quantity');
      case 'name':
        return t('inventory.fields.itemName', 'Item Name');
      case 'sku':
        return t('inventory.fields.sku', 'SKU / Code');
      case 'brand':
        return t('inventory.fields.brand', 'Brand');
      case 'supplier':
        return t('inventory.fields.supplier', 'Supplier');
      case 'expiryDate':
        return t('inventory.fields.expiryDate', 'Expiry Date');
      case 'categoryId':
        return t('inventory.fields.category', 'Category');
      case 'description':
        return t('inventory.fields.description', 'Description');
      case 'status':
        return t('inventory.fields.status', 'Status');
      default:
        return t(`inventory.fields.${field}`, field);
    }
  };

  const formatFieldValue = (val: any) => {
    if (val === null || val === undefined || val === '') {
      return '—';
    }
    if (typeof val === 'boolean') {
      return val ? t('common.yes', 'Yes') : t('common.no', 'No');
    }
    return String(val);
  };

  return (
    <ModalShell
      isOpen={Boolean(isOpen && activity && item)}
      onClose={onClose}
      title={t('inventory.modals.fieldChangesTitle', 'Field Changes & Details')}
      subtitle={`${item.name} (${item.sku})`}
      icon={<AppIcon name="history" size="md" />}
      iconVariant="blue"
      size="lg"
      zIndex={1070}
      footer={
        <div className="flex justify-end w-full">
          <button
            type="button"
            onClick={onClose}
            className="ui-btn-secondary w-full sm:w-auto justify-center min-h-[42px]"
          >
            {t('common.close', 'Close')}
          </button>
        </div>
      }
    >
      <div className="flex flex-col gap-5">
        {/* Activity Summary Info Card */}
        <div className="p-4 rounded-xl border border-hairline-border bg-light-surface-container-low grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div>
            <div className="font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant">
              {t('inventory.fields.action', 'Action')}
            </div>
            <div className="mt-1.5">
              <StageBadge variant="blue" size="sm">
                {activity.action}
              </StageBadge>
            </div>
          </div>

          <div>
            <div className="font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant">
              {t('inventory.fields.performedBy', 'Performed By')}
            </div>
            <div className="font-body text-body-md font-bold text-light-on-surface mt-1 truncate">
              {userName}
            </div>
          </div>

          <div>
            <div className="font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant">
              {t('inventory.fields.dateTime', 'Date & Time')}
            </div>
            <div className="font-mono text-label-md font-semibold text-light-on-surface mt-1">
              {formatDateTime(activity.createdAt, { locale })}
            </div>
          </div>

          <div>
            <div className="font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant">
              {t('inventory.fields.stockMovement', 'Stock Movement')}
            </div>
            <div
              className={`font-mono text-title-md font-bold mt-1 tabular-nums ${
                stockMovement
                  ? Number(activity.quantityChanged) > 0
                    ? 'text-stage-emerald-text'
                    : 'text-stage-rose-text'
                  : 'text-light-on-surface-variant'
              }`}
            >
              {stockMovement || '—'}
            </div>
          </div>
        </div>

        {/* Adjustment Reason / Notes */}
        {activity.reason && (
          <div className="px-4 py-3 rounded-lg border border-hairline-border bg-light-surface-container-low text-body-sm leading-relaxed">
            <span className="font-bold text-light-on-surface mr-1.5">
              {t('inventory.fields.reasonOrNotes', 'Reason')}:
            </span>
            <span className="text-light-on-surface-variant">{activity.reason}</span>
          </div>
        )}

        {/* Modified Fields Section */}
        <div className="flex flex-col gap-3">
          <h3 className="font-headline text-title-md font-bold text-light-on-surface m-0">
            {t('inventory.modals.modifiedFields', 'Modified Fields')}
          </h3>

          {changeEntries.length === 0 ? (
            <div className="rounded-lg border border-hairline-border bg-light-surface-container-low p-4">
              <EmptyState
                icon="history"
                title={t(
                  'inventory.modals.noFieldChanges',
                  'No field modifications recorded for this activity.',
                )}
              />
            </div>
          ) : (
            <>
              {/* Mobile stacked change cards */}
              <div className="flex flex-col gap-2.5 md:hidden">
                {changeEntries.map(([fieldKey, diff]) => (
                  <div
                    key={fieldKey}
                    className="p-3 rounded-lg border border-hairline-border bg-light-surface-container-low flex flex-col gap-2"
                  >
                    <div className="font-label text-label-md font-bold text-light-on-surface">
                      {getFieldLabel(fieldKey)}
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-body-sm">
                      <div className="p-2 rounded bg-stage-rose-bg border border-stage-rose-border">
                        <div className="font-label text-[10px] uppercase tracking-wider text-stage-rose-text/80 mb-0.5">
                          {t('inventory.fields.previousValue', 'Previous Value')}
                        </div>
                        <div className="font-mono font-semibold text-stage-rose-text break-words">
                          {formatFieldValue(diff?.old)}
                        </div>
                      </div>
                      <div className="p-2 rounded bg-stage-emerald-bg border border-stage-emerald-border">
                        <div className="font-label text-[10px] uppercase tracking-wider text-stage-emerald-text/80 mb-0.5">
                          {t('inventory.fields.updatedValue', 'Updated Value')}
                        </div>
                        <div className="font-mono font-semibold text-stage-emerald-text break-words">
                          {formatFieldValue(diff?.new)}
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {/* Desktop table */}
              <div className="hidden md:block rounded-lg border border-hairline-border overflow-x-auto">
                <table className="w-full border-collapse text-left text-body-sm">
                  <thead>
                    <tr className="bg-slate-well border-b border-hairline-border">
                      <th className="px-4 py-2.5 font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant w-[40%]">
                        {t('inventory.fields.field', 'Field')}
                      </th>
                      <th className="px-4 py-2.5 font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant w-[30%]">
                        {t('inventory.fields.previousValue', 'Previous Value')}
                      </th>
                      <th className="px-4 py-2.5 font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant w-[30%]">
                        {t('inventory.fields.updatedValue', 'Updated Value')}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline-border">
                    {changeEntries.map(([fieldKey, diff]) => (
                      <tr key={fieldKey} className="bg-light-surface">
                        <td className="px-4 py-3 font-semibold text-light-on-surface">
                          {getFieldLabel(fieldKey)}
                        </td>
                        <td className="px-4 py-3 font-mono font-semibold text-stage-rose-text">
                          {formatFieldValue(diff?.old)}
                        </td>
                        <td className="px-4 py-3 font-mono font-semibold text-stage-emerald-text">
                          {formatFieldValue(diff?.new)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </div>
    </ModalShell>
  );
};
