import React from 'react';
import { useTranslation } from 'react-i18next';
import { formatDate, formatDateTime, formatCurrency } from '../../core/utils/dateUtils';
import { AppIcon, ModalShell, StageBadge } from '../ui';

export interface Expense {
  id: string;
  title: string;
  description?: string;
  amount: number | string;
  expenseDate: string;
  paymentMethod: string;
  branchId: string;
  categoryId: string;
  subcategoryId?: string;
  category?: { id: string; name: string };
  subcategory?: { id: string; name: string };
  branch?: { id: string; name: string; code?: string };
  createdBy?: { id: string; name: string; email: string };
  createdAt?: string;
  updatedAt?: string;
}

interface ViewExpenseModalProps {
  expense: Expense | null;
  isOpen: boolean;
  onClose: () => void;
  onEdit?: (expense: Expense) => void;
  onDelete?: (expense: Expense) => void;
  isTenantAdmin: boolean;
}

export const ViewExpenseModal: React.FC<ViewExpenseModalProps> = ({
  expense,
  isOpen,
  onClose,
  onEdit,
  onDelete,
  isTenantAdmin,
}) => {
  const { t, i18n } = useTranslation();

  if (!isOpen || !expense) return null;

  const locale = i18n.language === 'es' ? 'es-MX' : 'en-US';

  const metadataItems = [
    {
      icon: 'event',
      label: t('expenses.fields.date'),
      value: formatDate(expense.expenseDate, { locale }),
      subValue: undefined,
    },
    {
      icon: 'apartment',
      label: t('expenses.fields.branch'),
      value: expense.branch?.name || '—',
      subValue: expense.branch?.code ? `(${expense.branch.code})` : undefined,
    },
    {
      icon: 'person',
      label: t('expenses.fields.createdBy'),
      value: expense.createdBy?.name || '—',
      subValue: expense.createdBy?.email,
    },
    {
      icon: 'schedule',
      label: t('expenses.fields.createdAt'),
      value: expense.createdAt ? formatDateTime(expense.createdAt, { locale }) : '—',
      subValue: undefined,
    },
  ];

  return (
    <ModalShell
      isOpen={Boolean(isOpen && expense)}
      onClose={onClose}
      title={t('expenses.modals.viewExpenseTitle')}
      subtitle={t('expenses.modals.viewExpenseSubtitle')}
      icon={<AppIcon name="receipt_long" size="md" />}
      iconVariant="blue"
      size="lg"
      zIndex={1050}
      footer={
        <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2.5 w-full">
          <div>
            {isTenantAdmin && onDelete && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onDelete(expense);
                }}
                className="ui-btn-danger w-full sm:w-auto justify-center min-h-[42px]"
              >
                <AppIcon name="delete" size="sm" />
                <span>{t('expenses.deleteModal.titleExpense')}</span>
              </button>
            )}
          </div>

          <div className="flex flex-col-reverse sm:flex-row sm:items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="ui-btn-secondary w-full sm:w-auto justify-center min-h-[42px]"
            >
              {t('expenses.buttons.cancel')}
            </button>

            {!isTenantAdmin && onEdit && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onEdit(expense);
                }}
                className="ui-btn-primary w-full sm:w-auto justify-center min-h-[42px]"
              >
                <AppIcon name="edit" size="sm" />
                <span>{t('expenses.editExpense')}</span>
              </button>
            )}
          </div>
        </div>
      }
    >
      <div className="flex flex-col gap-5">
        {/* Highlight Hero Card */}
        <div className="p-4 sm:p-5 rounded-xl bg-light-surface-container-low border border-hairline-border flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant">
              {t('expenses.fields.amount')}
            </div>
            <div className="font-display text-display-lg text-light-on-surface tabular-nums mt-0.5">
              {formatCurrency(expense.amount)}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <StageBadge variant="blue" size="md">
              <AppIcon name="sell" size="xs" />
              <span>{expense.category?.name || '—'}</span>
            </StageBadge>

            {expense.subcategory?.name && (
              <StageBadge variant="slate" size="md">
                <AppIcon name="sell" size="xs" />
                <span>{expense.subcategory.name}</span>
              </StageBadge>
            )}

            <StageBadge variant="violet" size="md">
              <AppIcon name="credit_card" size="xs" />
              <span>{expense.paymentMethod}</span>
            </StageBadge>
          </div>
        </div>

        {/* Title Row */}
        <div>
          <div className="font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant mb-1">
            {t('expenses.fields.title')}
          </div>
          <div className="font-headline text-title-md font-bold text-light-on-surface break-words">
            {expense.title}
          </div>
        </div>

        {/* Details Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          {metadataItems.map((meta) => (
            <div
              key={meta.label}
              className="p-3.5 rounded-lg bg-light-surface-container-low border border-hairline-border flex items-start gap-3"
            >
              <div className="ui-action-well-blue w-8 h-8 rounded-md flex items-center justify-center shrink-0">
                <AppIcon name={meta.icon} size="sm" />
              </div>
              <div className="min-w-0">
                <div className="font-label text-label-sm font-semibold text-light-on-surface-variant">
                  {meta.label}
                </div>
                <div className="font-body text-body-md font-bold text-light-on-surface mt-0.5 break-words">
                  {meta.value}
                </div>
                {meta.subValue && (
                  <div className="font-body text-label-sm text-light-on-surface-variant mt-0.5 truncate">
                    {meta.subValue}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>

        {/* Description / Notes Box */}
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-1.5 font-label text-label-sm font-bold uppercase tracking-wider text-light-on-surface">
            <AppIcon name="description" size="xs" className="text-light-on-surface-variant" />
            <span>{t('expenses.fields.description')}</span>
          </div>
          <div
            className={`p-4 rounded-lg bg-light-surface-container-low border border-hairline-border font-body text-body-sm leading-relaxed whitespace-pre-wrap min-h-[64px] ${
              expense.description ? 'text-light-on-surface' : 'text-light-on-surface-variant italic'
            }`}
          >
            {expense.description || t('expenses.noDescription')}
          </div>
        </div>
      </div>
    </ModalShell>
  );
};
