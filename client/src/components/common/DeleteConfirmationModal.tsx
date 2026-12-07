import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getApiErrorMessage, isDeleteRestrictionError } from '../../core/utils/apiError';
import { ModalShell } from '../ui/ModalShell';
import { AlertBanner } from '../ui/AlertBanner';
import { StageBadge } from '../ui/StageBadge';
import { AppIcon } from '../ui/AppIcon';

export interface DeleteDependencyItem {
  label: string;
  count?: number;
  items?: string[];
}

export interface DeleteConfirmationModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm?: () => Promise<void> | void;
  title?: string;
  entityName?: string;
  message?: string;
  warning?: string;
  isBlocked?: boolean;
  blockedTitle?: string;
  blockedMessage?: string;
  blockedHint?: string;
  dependencies?: DeleteDependencyItem[];
  confirmText?: string;
  cancelText?: string;
  closeText?: string;
  loading?: boolean;
  zIndex?: number;
}

export const DeleteConfirmationModal: React.FC<DeleteConfirmationModalProps> = ({
  isOpen,
  onClose,
  onConfirm,
  title,
  entityName,
  message,
  warning,
  isBlocked = false,
  blockedTitle,
  blockedMessage,
  blockedHint,
  dependencies,
  confirmText,
  cancelText,
  closeText,
  loading: externalLoading = false,
  zIndex = 1200,
}) => {
  const { t } = useTranslation();
  const [internalLoading, setInternalLoading] = useState(false);
  const [apiError, setApiError] = useState<{
    message: string;
    isRestriction: boolean;
  } | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setInternalLoading(false);
      setApiError(null);
    }
  }, [isOpen, entityName]);

  const isBusy = externalLoading || internalLoading;
  const effectiveBlocked = Boolean(isBlocked || apiError);
  const effectiveBlockedTitle =
    apiError && !apiError.isRestriction
      ? t('common.deleteModal.errorTitle', 'Unable to Delete Record')
      : blockedTitle || t('common.deleteModal.blockedTitle', 'Cannot Delete Record');
  const effectiveBlockedMessage =
    apiError?.message ||
    blockedMessage ||
    t(
      'common.deleteModal.defaultBlockedMessage',
      'The selected record is already assigned or associated with existing data and cannot be deleted.',
    );
  const effectiveBlockedHint =
    apiError && !apiError.isRestriction
      ? undefined
      : blockedHint ??
        t(
          'common.deleteModal.blockedHint',
          'Please unassign or remove the associated records first before attempting to delete.',
        );

  const visibleDependencies = (dependencies || []).filter(
    (d) => (d.count === undefined || d.count > 0) && (d.label || (d.items && d.items.length > 0)),
  );

  const handleConfirmClick = async () => {
    if (!onConfirm || isBusy || effectiveBlocked) return;
    try {
      setInternalLoading(true);
      setApiError(null);
      await onConfirm();
    } catch (err) {
      const restriction = isDeleteRestrictionError(err);
      const fallback = t(
        'common.deleteModal.defaultBlockedMessage',
        'The selected record is already assigned or associated with existing data and cannot be deleted.',
      );
      setApiError({
        message: getApiErrorMessage(err, fallback),
        isRestriction: restriction,
      });
    } finally {
      setInternalLoading(false);
    }
  };

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={onClose}
      disableClose={isBusy}
      size="sm"
      zIndex={zIndex}
      icon={effectiveBlocked ? 'gpp_maybe' : 'warning'}
      iconVariant={effectiveBlocked ? 'amber' : 'rose'}
      title={
        effectiveBlocked
          ? effectiveBlockedTitle
          : title || t('common.deleteModal.confirmTitle', 'Confirm Deletion')
      }
      bodyClassName="space-y-3.5"
      footer={
        effectiveBlocked ? (
          <button type="button" className="ui-btn-secondary w-full sm:w-auto" onClick={onClose}>
            {closeText || t('common.deleteModal.close', 'Close')}
          </button>
        ) : (
          <>
            <button
              type="button"
              className="ui-btn-secondary w-full sm:w-auto"
              onClick={onClose}
              disabled={isBusy}
            >
              {cancelText || t('common.deleteModal.cancel', 'Cancel')}
            </button>
            <button
              type="button"
              className="ui-btn-danger w-full sm:w-auto"
              onClick={handleConfirmClick}
              disabled={isBusy}
            >
              {isBusy && <AppIcon name="progress_activity" size="sm" className="animate-spin" />}
              <span>
                {isBusy
                  ? t('common.deleteModal.deleting', 'Deleting...')
                  : confirmText || t('common.deleteModal.delete', 'Delete')}
              </span>
            </button>
          </>
        )
      }
    >
      {entityName && (
        <div className="px-3.5 py-2.5 rounded-md bg-stage-slate-bg border border-hairline-border font-headline text-body-sm font-semibold text-light-on-surface break-words">
          {entityName}
        </div>
      )}

      {effectiveBlocked ? (
        <>
          <AlertBanner variant="amber" message={effectiveBlockedMessage} />

          {visibleDependencies.length > 0 && (
            <div className="p-3.5 rounded-lg bg-stage-slate-bg border border-hairline-border space-y-2.5">
              <div className="font-label text-[11px] font-semibold uppercase tracking-wider text-light-on-surface-variant">
                {t('common.deleteModal.dependenciesLabel', 'Associated Records')}
              </div>
              <div className="space-y-2">
                {visibleDependencies.map((dep, idx) => (
                  <div key={idx} className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-body-sm font-semibold text-light-on-surface">
                      <span>{dep.label}</span>
                      {typeof dep.count === 'number' && (
                        <StageBadge variant="amber" size="sm" mono>
                          {dep.count}
                        </StageBadge>
                      )}
                    </div>
                    {dep.items && dep.items.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {dep.items.map((itemLabel, itemIdx) => (
                          <span
                            key={itemIdx}
                            className="text-[11.5px] px-2 py-0.5 rounded-sm bg-light-surface border border-hairline-border text-light-on-surface"
                          >
                            {itemLabel}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {effectiveBlockedHint && (
            <p className="font-body text-body-sm text-light-on-surface-variant leading-relaxed">
              {effectiveBlockedHint}
            </p>
          )}
        </>
      ) : (
        <>
          <p className="font-body text-body-md text-light-on-surface leading-relaxed break-words">
            {message ||
              t(
                'common.deleteModal.defaultConfirmMessage',
                'Are you sure you want to delete this record? This action cannot be undone.',
              )}
          </p>

          {warning && <AlertBanner variant="rose" message={warning} />}
        </>
      )}
    </ModalShell>
  );
};
