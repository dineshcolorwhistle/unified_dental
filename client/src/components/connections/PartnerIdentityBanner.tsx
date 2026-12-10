import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, Copy, Globe, KeyRound, Building2 } from 'lucide-react';
import type { BranchPartnerInfo } from '../../services/labClinicService';

interface PartnerIdentityBannerProps {
  info: BranchPartnerInfo | null;
}

export const PartnerIdentityBanner: React.FC<PartnerIdentityBannerProps> = ({ info }) => {
  const { t } = useTranslation();
  const [copiedField, setCopiedField] = useState<'code' | 'url' | null>(null);

  if (!info) return null;

  const handleCopy = async (value: string, field: 'code' | 'url') => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(field);
      window.setTimeout(() => setCopiedField(null), 1800);
    } catch {
      // Clipboard API fallback ignored cleanly
    }
  };

  return (
    <section className="bg-light-surface rounded-lg border border-hairline-border p-4 shadow-bento flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
      <div className="flex items-start gap-3 min-w-0">
        <div className="w-10 h-10 rounded-xl bg-stage-blue-bg border border-stage-blue-border text-stage-blue-text flex items-center justify-center shrink-0">
          <KeyRound size={18} />
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-[14px] font-bold text-light-on-surface">
              {t('partnerConnections.partnerCodeTitle')}
            </h2>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-well text-light-on-surface-variant border border-hairline-border">
              <Building2 size={11} />
              <span className="truncate max-w-[180px]">{info.branchName}</span>
            </span>
          </div>
          <p className="text-[12.5px] text-light-on-surface-variant mt-0.5">
            {t('partnerConnections.partnerCodeSubtitle')}
          </p>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 shrink-0">
        {/* Partner Branch Code Pill */}
        <div className="flex items-center justify-between sm:justify-start gap-2.5 px-3 py-2 rounded-xl bg-light-surface-container-low border border-hairline-border">
          <div className="min-w-0">
            <div className="text-[10.5px] font-semibold uppercase tracking-wide text-light-on-surface-variant">
              {t('partnerConnections.branchPartnerCode')}
            </div>
            <div className="font-mono text-[13.5px] font-bold text-light-primary tracking-wider">
              {info.partnerCode}
            </div>
          </div>
          <button
            type="button"
            onClick={() => handleCopy(info.partnerCode, 'code')}
            className="min-h-[36px] sm:min-h-[32px] px-2.5 py-1 rounded-lg border border-stage-blue-border bg-stage-blue-bg text-stage-blue-text text-[11.5px] font-semibold inline-flex items-center gap-1 hover:brightness-95 transition-all cursor-pointer shrink-0"
          >
            {copiedField === 'code' ? <Check size={13} /> : <Copy size={13} />}
            <span>
              {copiedField === 'code'
                ? t('partnerConnections.copied')
                : t('partnerConnections.copyCode')}
            </span>
          </button>
        </div>

        {/* Website / Portal URL Pill */}
        <div className="flex items-center justify-between sm:justify-start gap-2.5 px-3 py-2 rounded-xl bg-light-surface-container-low border border-hairline-border max-w-full sm:max-w-[340px]">
          <div className="min-w-0 flex-1">
            <div className="text-[10.5px] font-semibold uppercase tracking-wide text-light-on-surface-variant flex items-center gap-1">
              <Globe size={11} />
              <span>{t('partnerConnections.portalUrlLabel')}</span>
            </div>
            <div
              className="text-[12.5px] font-semibold text-light-on-surface truncate"
              title={info.websiteUrl}
            >
              {info.websiteUrl}
            </div>
          </div>
          <button
            type="button"
            onClick={() => handleCopy(info.websiteUrl, 'url')}
            className="min-h-[36px] sm:min-h-[32px] px-2.5 py-1 rounded-lg border border-hairline-border bg-light-surface text-light-on-surface-variant hover:text-light-on-surface text-[11.5px] font-semibold inline-flex items-center gap-1 transition-all cursor-pointer shrink-0"
          >
            {copiedField === 'url' ? <Check size={13} /> : <Copy size={13} />}
            <span>
              {copiedField === 'url'
                ? t('partnerConnections.copied')
                : t('partnerConnections.copyUrl')}
            </span>
          </button>
        </div>
      </div>
    </section>
  );
};
