import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertCircle,
  Building2,
  Calendar,
  Check,
  Copy,
  Globe,
  KeyRound,
  MapPin,
  Phone,
} from 'lucide-react';
import { StageBadge } from '../ui';
import { formatDate } from '../../core/utils/dateUtils';
import { ConnectionStatusBadge } from './connectionStatusUtils';
import type { PartnerConnectionStatus } from '../../services/labClinicService';

export interface PartnerDetailsCardProps {
  title: string;
  icon: React.ReactNode;
  remoteTenantName?: string | null;
  branchName?: string | null;
  isSameTenant?: boolean;
  hasConnectionContext?: boolean;
  connectionStatus: PartnerConnectionStatus;
  partnerCode?: string | null;
  websiteUrl: string;
  websiteUrlLabel: string;
  integrationDate?: string | null;
  requestedAt?: string | null;
  rejectedReason?: string | null;
  address?: string | null;
  addressLabel: string;
  phone?: string | null;
  contactLabel: string;
  notes?: string | null;
  children?: React.ReactNode;
}

/**
 * Shared responsive partner details card used inside expandable table rows and detail modals.
 * Displays Partner Branch Code, Connection Date, Website URL, Status, and contact metadata.
 */
export const PartnerDetailsCard: React.FC<PartnerDetailsCardProps> = ({
  title,
  icon,
  remoteTenantName,
  branchName,
  isSameTenant,
  hasConnectionContext,
  connectionStatus,
  partnerCode,
  websiteUrl,
  websiteUrlLabel,
  integrationDate,
  requestedAt,
  rejectedReason,
  address,
  addressLabel,
  phone,
  contactLabel,
  notes,
  children,
}) => {
  const { t } = useTranslation();
  const [copiedCode, setCopiedCode] = useState(false);

  const handleCopyPartnerCode = async () => {
    if (!partnerCode) return;
    try {
      await navigator.clipboard.writeText(partnerCode);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // Clipboard API fallback ignored cleanly
    }
  };

  const hasConnectedDate = Boolean(integrationDate);
  const dateLabel =
    hasConnectedDate || connectionStatus !== 'PENDING'
      ? t('partnerConnections.connectionDateLabel')
      : t('partnerConnections.requestedOnLabel');

  const formattedDateValue = hasConnectedDate
    ? formatDate(integrationDate as string, { format: 'medium' })
    : connectionStatus === 'PENDING' && requestedAt
      ? formatDate(requestedAt, { format: 'medium' })
      : null;

  return (
    <div className="rounded-xl border border-hairline-border bg-light-surface p-4 flex flex-col gap-3.5">
      {/* Header Strip */}
      <div className="flex items-center justify-between gap-2.5 flex-wrap">
        <div className="flex items-center gap-2 flex-wrap min-w-0">
          {icon}
          <span className="text-[14px] font-bold text-light-on-surface">{title}</span>
          {branchName && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-well text-light-on-surface-variant border border-hairline-border">
              <Building2 size={11} />
              <span>{branchName}</span>
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {(hasConnectionContext || remoteTenantName) && (
            <StageBadge variant={isSameTenant ? 'blue' : 'violet'} size="sm">
              {isSameTenant
                ? t('partnerConnections.sameOrgBadge')
                : remoteTenantName
                  ? `${t('partnerConnections.crossTenantBadge')} · ${remoteTenantName}`
                  : t('partnerConnections.crossTenantBadge')}
            </StageBadge>
          )}
          <ConnectionStatusBadge status={connectionStatus} t={t} />
        </div>
      </div>

      {/* Partner Branch Code, Connection Date & Website Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 p-3.5 rounded-xl bg-light-surface-container-low border border-hairline-border">
        {/* Partner Branch Code */}
        <div className="flex flex-col gap-1 min-w-0">
          <div className="text-[11px] font-bold uppercase tracking-wider text-light-on-surface-variant">
            {t('partnerConnections.partnerCodeLabel')}
          </div>
          {partnerCode ? (
            <div className="flex items-center gap-2 flex-wrap">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-light-surface border border-hairline-border font-mono text-[12.5px] font-bold text-light-primary">
                <KeyRound size={12} className="shrink-0" />
                <span>{partnerCode}</span>
              </span>
              <button
                type="button"
                onClick={handleCopyPartnerCode}
                title={t('partnerConnections.copyCode')}
                className="min-h-[28px] px-2 py-0.5 rounded-lg border border-stage-blue-border bg-stage-blue-bg text-stage-blue-text text-[11px] font-semibold inline-flex items-center gap-1 hover:brightness-95 transition-all cursor-pointer"
              >
                {copiedCode ? <Check size={12} /> : <Copy size={12} />}
                <span>
                  {copiedCode ? t('partnerConnections.copied') : t('partnerConnections.copyCode')}
                </span>
              </button>
            </div>
          ) : (
            <span className="text-[13px] font-medium text-light-on-surface-variant">—</span>
          )}
        </div>

        {/* Connection Date */}
        <div className="flex flex-col gap-1 min-w-0">
          <div className="text-[11px] font-bold uppercase tracking-wider text-light-on-surface-variant">
            {dateLabel}
          </div>
          <div className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-light-on-surface mt-0.5">
            <Calendar size={14} className="text-light-on-surface-variant opacity-75 shrink-0" />
            <span
              className={
                formattedDateValue
                  ? 'text-light-on-surface'
                  : 'text-light-on-surface-variant font-medium'
              }
            >
              {formattedDateValue || t('partnerConnections.notYetConnectedDate')}
            </span>
          </div>
        </div>

        {/* Website / Portal URL */}
        <div className="flex flex-col gap-1 min-w-0 sm:col-span-2 lg:col-span-1">
          <div className="text-[11px] font-bold uppercase tracking-wider text-light-on-surface-variant">
            {websiteUrlLabel.replace(/:$/, '')}
          </div>
          <div className="inline-flex items-center gap-1.5 min-w-0 mt-0.5">
            <Globe size={14} className="text-sky-500 shrink-0" />
            <a
              href={websiteUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[13px] font-semibold text-light-primary hover:underline break-all"
            >
              {websiteUrl}
            </a>
          </div>
        </div>
      </div>

      {/* Rejection Reason */}
      {connectionStatus === 'REJECTED' && rejectedReason && (
        <div className="p-2.5 rounded-lg bg-stage-rose-bg border border-stage-rose-border text-stage-rose-text text-[12.5px] flex items-start gap-2">
          <AlertCircle size={15} className="shrink-0 mt-0.5" />
          <span>
            <strong>{t('partnerConnections.rejectedReasonLabel')}:</strong> {rejectedReason}
          </span>
        </div>
      )}

      {/* Address, Contact & Notes */}
      {(address || phone || notes) && (
        <div className="flex flex-wrap gap-x-5 gap-y-2 text-[12.5px] text-light-on-surface-variant">
          {address && (
            <div className="inline-flex items-center gap-1.5">
              <MapPin size={14} className="opacity-70 shrink-0" />
              <span>
                <strong className="text-light-on-surface">{addressLabel}:</strong> {address}
              </span>
            </div>
          )}
          {phone && (
            <div className="inline-flex items-center gap-1.5">
              <Phone size={14} className="opacity-70 shrink-0" />
              <span>
                <strong className="text-light-on-surface">{contactLabel}:</strong> {phone}
              </span>
            </div>
          )}
          {notes && (
            <div className="inline-flex items-center gap-1.5">
              <span>
                <strong className="text-light-on-surface">
                  {t('partnerConnections.notesLabel')}:
                </strong>{' '}
                {notes}
              </span>
            </div>
          )}
        </div>
      )}

      {children}
    </div>
  );
};
