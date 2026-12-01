import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, Loader2, ShieldAlert, X } from 'lucide-react';
import { getApiErrorMessage, isDeleteRestrictionError } from '../../core/utils/apiError';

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

  if (!isOpen) {
    return null;
  }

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

  const handleBackdropClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget && !isBusy) {
      onClose();
    }
  };

  return (
    <div
      className="modal-backdrop"
      style={{ zIndex }}
      onClick={handleBackdropClick}
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-confirmation-modal-title"
    >
      <div
        className="modal-dialog delete-confirm-modal-dialog"
        style={{ maxWidth: '480px', width: '100%' }}
      >
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 }}>
            <div
              style={{
                width: '40px',
                height: '40px',
                borderRadius: '10px',
                backgroundColor: effectiveBlocked
                  ? 'var(--badge-warning-bg)'
                  : 'var(--badge-danger-bg)',
                color: effectiveBlocked ? 'var(--amber-600)' : 'var(--rose-600)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              {effectiveBlocked ? <ShieldAlert size={20} /> : <AlertTriangle size={20} />}
            </div>
            <h3
              id="delete-confirmation-modal-title"
              style={{
                margin: 0,
                fontSize: '17px',
                fontWeight: 800,
                color: 'var(--text-heading)',
                lineHeight: 1.3,
                wordBreak: 'break-word',
              }}
            >
              {effectiveBlocked
                ? effectiveBlockedTitle
                : title || t('common.deleteModal.confirmTitle', 'Confirm Deletion')}
            </h3>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isBusy}
            aria-label={t('common.close', 'Close')}
            style={{
              width: '36px',
              height: '36px',
              minWidth: '36px',
              borderRadius: '8px',
              border: 'none',
              background: 'transparent',
              color: 'var(--text-muted)',
              cursor: isBusy ? 'not-allowed' : 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <X size={18} />
          </button>
        </div>

        <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          {entityName && (
            <div
              style={{
                padding: '10px 14px',
                borderRadius: '8px',
                backgroundColor: 'var(--bg-surface-muted)',
                border: '1px solid var(--border-color)',
                fontSize: '13.5px',
                fontWeight: 700,
                color: 'var(--text-heading)',
                wordBreak: 'break-word',
              }}
            >
              {entityName}
            </div>
          )}

          {effectiveBlocked ? (
            <>
              <div
                style={{
                  padding: '12px 14px',
                  borderRadius: '10px',
                  backgroundColor: 'var(--badge-warning-bg)',
                  border: '1px solid rgba(245, 158, 11, 0.35)',
                  color: 'var(--badge-warning-text)',
                  fontSize: '13.5px',
                  lineHeight: 1.55,
                  wordBreak: 'break-word',
                }}
              >
                {effectiveBlockedMessage}
              </div>

              {visibleDependencies.length > 0 && (
                <div
                  style={{
                    padding: '12px 14px',
                    borderRadius: '10px',
                    backgroundColor: 'var(--bg-surface-muted)',
                    border: '1px solid var(--border-color)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '8px',
                  }}
                >
                  <div
                    style={{
                      fontSize: '12px',
                      fontWeight: 700,
                      textTransform: 'uppercase',
                      letterSpacing: '0.04em',
                      color: 'var(--text-muted)',
                    }}
                  >
                    {t('common.deleteModal.dependenciesLabel', 'Associated Records')}
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    {visibleDependencies.map((dep, idx) => (
                      <div key={idx} style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: '8px',
                            fontSize: '13px',
                            fontWeight: 600,
                            color: 'var(--text-heading)',
                          }}
                        >
                          <span>{dep.label}</span>
                          {typeof dep.count === 'number' && (
                            <span
                              className="badge badge-warning"
                              style={{ fontSize: '11.5px', fontWeight: 700 }}
                            >
                              {dep.count}
                            </span>
                          )}
                        </div>
                        {dep.items && dep.items.length > 0 && (
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                            {dep.items.map((itemLabel, itemIdx) => (
                              <span
                                key={itemIdx}
                                style={{
                                  fontSize: '11.5px',
                                  padding: '2px 8px',
                                  borderRadius: '6px',
                                  backgroundColor: 'var(--bg-card)',
                                  border: '1px solid var(--border-color)',
                                  color: 'var(--text-main)',
                                }}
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
                <p
                  style={{
                    margin: 0,
                    fontSize: '12.5px',
                    color: 'var(--text-muted)',
                    lineHeight: 1.5,
                  }}
                >
                  {effectiveBlockedHint}
                </p>
              )}
            </>
          ) : (
            <>
              <p
                style={{
                  margin: 0,
                  fontSize: '14px',
                  color: 'var(--text-main)',
                  lineHeight: 1.55,
                  wordBreak: 'break-word',
                }}
              >
                {message ||
                  t(
                    'common.deleteModal.defaultConfirmMessage',
                    'Are you sure you want to delete this record? This action cannot be undone.',
                  )}
              </p>

              {warning && (
                <div
                  style={{
                    padding: '10px 14px',
                    borderRadius: '8px',
                    backgroundColor: 'var(--badge-danger-bg)',
                    border: '1px solid rgba(244, 63, 94, 0.3)',
                    color: 'var(--badge-danger-text)',
                    fontSize: '12.5px',
                    lineHeight: 1.5,
                  }}
                >
                  {warning}
                </div>
              )}
            </>
          )}
        </div>

        <div className="modal-footer delete-confirm-modal-footer">
          {effectiveBlocked ? (
            <button
              type="button"
              className="btn btn-secondary delete-confirm-btn"
              onClick={onClose}
            >
              {closeText || t('common.deleteModal.close', 'Close')}
            </button>
          ) : (
            <>
              <button
                type="button"
                className="btn btn-secondary delete-confirm-btn"
                onClick={onClose}
                disabled={isBusy}
              >
                {cancelText || t('common.deleteModal.cancel', 'Cancel')}
              </button>
              <button
                type="button"
                className="btn btn-danger delete-confirm-btn"
                onClick={handleConfirmClick}
                disabled={isBusy}
              >
                {isBusy && <Loader2 size={15} className="animate-spin" />}
                {isBusy
                  ? t('common.deleteModal.deleting', 'Deleting...')
                  : confirmText || t('common.deleteModal.delete', 'Delete')}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
