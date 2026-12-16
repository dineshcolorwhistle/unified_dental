import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { QrCode, Copy, Check, ExternalLink, Clock } from 'lucide-react';
import type { RegistrationQrInfo } from '../../services/userRegistrationService';
import { getTenantPublicRegistrationUrl } from '../../core/utils/tenantContext';
import { useToast } from '../../core/context/ToastContext';
import { IconWell } from '../ui';

export interface UserRegistrationQrBannerProps {
  qrInfo: RegistrationQrInfo | null;
  loading?: boolean;
  pendingCount?: number;
  onOpenQrModal: () => void;
  onViewIncomingRequests?: () => void;
}

export const UserRegistrationQrBanner: React.FC<UserRegistrationQrBannerProps> = ({
  qrInfo,
  loading = false,
  pendingCount = 0,
  onOpenQrModal,
  onViewIncomingRequests,
}) => {
  const { t } = useTranslation();
  const { toast } = useToast();
  const [copied, setCopied] = useState(false);

  if (loading && !qrInfo) {
    return (
      <div className="rounded-xl border border-hairline-border bg-light-surface p-4 shadow-bento animate-pulse flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-md bg-slate-well shrink-0" />
          <div className="space-y-2">
            <div className="h-3 w-28 rounded bg-slate-well" />
            <div className="h-4 w-52 rounded bg-slate-well" />
          </div>
        </div>
        <div className="flex items-center gap-2">
          <div className="h-10 w-28 rounded-md bg-slate-well" />
          <div className="h-10 w-32 rounded-md bg-slate-well" />
        </div>
      </div>
    );
  }

  if (!qrInfo) {
    return null;
  }

  const registrationUrl = getTenantPublicRegistrationUrl(qrInfo.tenant.slug, qrInfo.token);
  const roleLabel = t(`userRegistration.roles.${qrInfo.targetRole}`);
  const scopeLabel = qrInfo.branch
    ? t('userRegistration.banner.scopeBranch', { branch: qrInfo.branch.name })
    : t('userRegistration.banner.scopeTenant', { count: qrInfo.branchCount || 1 });

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(registrationUrl);
      setCopied(true);
      toast.success(t('userRegistration.qrModal.alerts.copySuccess'));
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.error(t('userRegistration.qrModal.alerts.copyError'));
    }
  };

  return (
    <div className="rounded-xl border border-stage-blue-border bg-light-surface p-3.5 sm:px-4 sm:py-3.5 shadow-bento flex flex-col lg:flex-row lg:items-center justify-between gap-3">
      <div className="flex items-start sm:items-center gap-3 min-w-0">
        <IconWell icon={<QrCode size={18} />} variant="blue" size="md" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-label text-[11px] font-bold uppercase tracking-wider text-light-primary">
              {t('userRegistration.banner.eyebrow')}
            </span>
            <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-stage-slate-bg border border-stage-slate-border font-label text-[11px] font-medium text-light-on-surface-variant">
              {scopeLabel}
            </span>
            {pendingCount > 0 && onViewIncomingRequests && (
              <button
                type="button"
                onClick={onViewIncomingRequests}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-stage-amber-bg border border-stage-amber-border text-stage-amber-text font-label text-[11px] font-semibold hover:brightness-95 transition-all cursor-pointer"
              >
                <Clock size={11} />
                <span>{t('userRegistration.banner.pendingBadge', { count: pendingCount })}</span>
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-0.5">
            <span className="font-headline text-[14.5px] font-bold text-light-on-surface">
              {t('userRegistration.banner.title', { role: roleLabel })}
            </span>
            <span className="hidden xl:inline-block font-mono text-[11.5px] text-light-on-surface-variant truncate max-w-[340px]">
              {registrationUrl}
            </span>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={handleCopy}
          className="ui-btn-secondary flex-1 sm:flex-initial min-h-[40px] px-3 text-[12.5px]"
        >
          {copied ? <Check size={14} className="text-success" /> : <Copy size={14} />}
          <span>
            {copied
              ? t('userRegistration.banner.copied')
              : t('userRegistration.banner.copyLink')}
          </span>
        </button>

        <a
          href={registrationUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="ui-btn-secondary flex-1 sm:flex-initial min-h-[40px] px-3 text-[12.5px] no-underline"
        >
          <ExternalLink size={14} />
          <span>{t('userRegistration.banner.openForm')}</span>
        </a>

        <button
          type="button"
          onClick={onOpenQrModal}
          className="ui-btn-primary w-full sm:w-auto min-h-[40px] px-3.5 text-[12.5px]"
        >
          <QrCode size={15} />
          <span>{t('userRegistration.banner.viewQr')}</span>
        </button>
      </div>
    </div>
  );
};
