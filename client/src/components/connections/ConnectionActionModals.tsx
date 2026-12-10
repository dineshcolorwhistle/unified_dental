import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Loader2, Unlink, XCircle } from 'lucide-react';
import { ModalShell } from '../ui';

interface RejectConnectionModalProps {
  isOpen: boolean;
  onClose: () => void;
  partnerName: string;
  submitting: boolean;
  onConfirm: (reason?: string) => Promise<void>;
}

export const RejectConnectionModal: React.FC<RejectConnectionModalProps> = ({
  isOpen,
  onClose,
  partnerName,
  submitting,
  onConfirm,
}) => {
  const { t } = useTranslation();
  const [reason, setReason] = useState('');

  useEffect(() => {
    if (isOpen) setReason('');
  }, [isOpen]);

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={() => !submitting && onClose()}
      title={t('partnerConnections.rejectModalTitle')}
      subtitle={t('partnerConnections.rejectModalSubtitle', { name: partnerName })}
      icon="cancel"
      iconVariant="rose"
      size="sm"
      zIndex={1200}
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
            className="min-h-[42px] px-4 py-2 rounded-xl bg-light-error text-white text-[13px] font-bold inline-flex items-center justify-center gap-1.5 hover:brightness-95 transition-all cursor-pointer disabled:opacity-60 w-full sm:w-auto"
          >
            {submitting ? <Loader2 size={15} className="animate-spin" /> : <XCircle size={15} />}
            <span>{t('partnerConnections.rejectConfirmBtn')}</span>
          </button>
        </div>
      }
    >
      <div className="flex flex-col gap-2">
        <label className="text-[12.5px] font-semibold text-light-on-surface">
          {t('partnerConnections.rejectReasonInputLabel')}
        </label>
        <textarea
          rows={3}
          maxLength={500}
          className="ui-input min-h-[96px] py-2.5 resize-y"
          placeholder={t('partnerConnections.rejectReasonPlaceholder')}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
      </div>
    </ModalShell>
  );
};

interface DisconnectConnectionModalProps {
  isOpen: boolean;
  onClose: () => void;
  partnerName: string;
  submitting: boolean;
  onConfirm: () => Promise<void>;
}

export const DisconnectConnectionModal: React.FC<DisconnectConnectionModalProps> = ({
  isOpen,
  onClose,
  partnerName,
  submitting,
  onConfirm,
}) => {
  const { t } = useTranslation();

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={() => !submitting && onClose()}
      title={t('partnerConnections.disconnectModalTitle')}
      subtitle={t('partnerConnections.disconnectModalSubtitle', { name: partnerName })}
      icon="link_off"
      iconVariant="amber"
      size="sm"
      zIndex={1200}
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
            onClick={onConfirm}
            disabled={submitting}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-warning text-white text-[13px] font-bold inline-flex items-center justify-center gap-1.5 hover:brightness-95 transition-all cursor-pointer disabled:opacity-60 w-full sm:w-auto"
          >
            {submitting ? <Loader2 size={15} className="animate-spin" /> : <Unlink size={15} />}
            <span>{t('partnerConnections.disconnectConfirmBtn')}</span>
          </button>
        </div>
      }
    >
      <div className="p-3 rounded-xl bg-stage-amber-bg border border-stage-amber-border text-stage-amber-text text-[13px] leading-relaxed">
        {t('partnerConnections.disconnectModalWarning')}
      </div>
    </ModalShell>
  );
};

interface CancelConnectionRequestModalProps {
  isOpen: boolean;
  onClose: () => void;
  partnerName: string;
  submitting: boolean;
  onConfirm: () => Promise<void>;
}

export const CancelConnectionRequestModal: React.FC<CancelConnectionRequestModalProps> = ({
  isOpen,
  onClose,
  partnerName,
  submitting,
  onConfirm,
}) => {
  const { t } = useTranslation();

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={() => !submitting && onClose()}
      title={t('partnerConnections.cancelRequestTitle')}
      icon="cancel"
      iconVariant="amber"
      size="sm"
      zIndex={1200}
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
            onClick={onConfirm}
            disabled={submitting}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-warning text-white text-[13px] font-bold inline-flex items-center justify-center gap-1.5 hover:brightness-95 transition-all cursor-pointer disabled:opacity-60 w-full sm:w-auto"
          >
            {submitting ? <Loader2 size={15} className="animate-spin" /> : <XCircle size={15} />}
            <span>{t('partnerConnections.actionCancelRequest')}</span>
          </button>
        </div>
      }
    >
      <p className="text-[13.5px] text-light-on-surface">
        {t('partnerConnections.cancelRequestConfirm', { name: partnerName })}
      </p>
    </ModalShell>
  );
};
