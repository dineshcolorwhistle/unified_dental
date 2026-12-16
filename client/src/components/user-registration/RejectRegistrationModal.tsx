import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Loader2, XCircle, AlertCircle } from 'lucide-react';
import type { RegistrationRequestItem } from '../../services/userRegistrationService';
import { ModalShell } from '../ui';

export interface RejectRegistrationModalProps {
  isOpen: boolean;
  onClose: () => void;
  request: RegistrationRequestItem | null;
  submitting: boolean;
  onConfirm: (reason?: string) => Promise<void>;
}

export const RejectRegistrationModal: React.FC<RejectRegistrationModalProps> = ({
  isOpen,
  onClose,
  request,
  submitting,
  onConfirm,
}) => {
  const { t } = useTranslation();
  const [reason, setReason] = useState('');

  useEffect(() => {
    if (isOpen) {
      setReason('');
    }
  }, [isOpen]);

  if (!request) return null;

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={() => !submitting && onClose()}
      title={t('userRegistration.rejectModal.title')}
      subtitle={t('userRegistration.rejectModal.subtitle', { name: request.fullName })}
      icon="cancel"
      iconVariant="rose"
      size="sm"
      disableClose={submitting}
      footer={
        <div className="flex flex-col-reverse sm:flex-row w-full justify-end gap-2.5">
          <button
            type="button"
            className="ui-btn-secondary w-full sm:w-auto min-h-[42px]"
            onClick={onClose}
            disabled={submitting}
          >
            {t('common.cancel', 'Cancel')}
          </button>
          <button
            type="button"
            onClick={() => onConfirm(reason.trim() || undefined)}
            disabled={submitting}
            className="min-h-[42px] px-4 py-2 rounded-lg bg-light-error text-light-on-error font-label text-[13px] font-bold inline-flex items-center justify-center gap-1.5 hover:brightness-95 transition-all cursor-pointer disabled:opacity-60 w-full sm:w-auto"
          >
            {submitting ? <Loader2 size={15} className="animate-spin" /> : <XCircle size={15} />}
            <span>
              {submitting
                ? t('userRegistration.rejectModal.rejecting')
                : t('userRegistration.rejectModal.confirmBtn')}
            </span>
          </button>
        </div>
      }
    >
      <div className="flex flex-col gap-3.5">
        <div className="rounded-lg border border-stage-rose-border bg-stage-rose-bg px-3.5 py-2.5 flex items-start gap-2 text-[12.5px] text-stage-rose-text leading-snug">
          <AlertCircle size={16} className="shrink-0 mt-0.5" />
          <span>{t('userRegistration.rejectModal.warningNotice')}</span>
        </div>

        <div className="flex flex-col gap-1.5">
          <label className="font-label text-[12.5px] font-semibold text-light-on-surface">
            {t('userRegistration.rejectModal.reasonLabel')}
          </label>
          <textarea
            rows={3}
            maxLength={500}
            className="ui-input min-h-[96px] py-2.5 resize-y"
            placeholder={t('userRegistration.rejectModal.reasonPlaceholder')}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </div>
      </div>
    </ModalShell>
  );
};
