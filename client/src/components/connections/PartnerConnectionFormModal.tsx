import React, { useState, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Link2,
  Bookmark,
  Building2,
  Globe,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  SearchCheck,
} from 'lucide-react';
import { ModalShell } from '../ui';
import { SearchableSelect, type SearchableSelectOption } from '../common/SearchableSelect';
import {
  COUNTRY_DIALING_CODES,
  isValidPartnerUrl,
  splitPhoneNumber,
} from './connectionStatusUtils';
import type {
  ConnectionActionMode,
  ConnectionScopeType,
  SameTenantBranchesResponse,
  VerifiedPartnerTarget,
  VerifyPartnerTargetPayload,
} from '../../services/labClinicService';
import { getApiErrorMessage } from '../../core/utils/apiError';

export type PartnerModalMode = 'CREATE' | 'CONNECT_EXISTING' | 'EDIT';

export interface PartnerFormInitialRecord {
  id: string;
  name: string;
  websiteUrl: string;
  address?: string | null;
  phone?: string | null;
  partnerCode?: string | null;
  notes?: string | null;
  remoteBranchId?: string | null;
  isSameTenant?: boolean;
}

export interface PartnerFormSubmitPayload {
  actionMode: ConnectionActionMode;
  connectionScope?: ConnectionScopeType;
  targetBranchId?: string;
  partnerCode?: string;
  name: string;
  websiteUrl: string;
  address?: string;
  phone?: string;
  notes?: string;
}

interface PartnerConnectionFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  side: 'LAB' | 'CLINIC';
  mode: PartnerModalMode;
  initialRecord?: PartnerFormInitialRecord | null;
  sameTenantInfo: SameTenantBranchesResponse | null;
  onVerifyTarget: (payload: VerifyPartnerTargetPayload) => Promise<VerifiedPartnerTarget>;
  onSubmit: (payload: PartnerFormSubmitPayload) => Promise<void>;
}

export const PartnerConnectionFormModal: React.FC<PartnerConnectionFormModalProps> = ({
  isOpen,
  onClose,
  side,
  mode,
  initialRecord,
  sameTenantInfo,
  onVerifyTarget,
  onSubmit,
}) => {
  const { t } = useTranslation();
  const ns = side === 'LAB' ? 'labClinics' : 'clinicLabs';
  const isCombinedTenant = Boolean(sameTenantInfo?.isCombinedTenant);

  const [actionMode, setActionMode] = useState<ConnectionActionMode>('CONNECT_NOW');
  const [connectionScope, setConnectionScope] = useState<ConnectionScopeType>('CROSS_TENANT');
  const [targetBranchId, setTargetBranchId] = useState('');
  const [partnerCode, setPartnerCode] = useState('');
  const [websiteUrl, setWebsiteUrl] = useState('');
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [phoneCountryCode, setPhoneCountryCode] = useState('+52');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [notes, setNotes] = useState('');

  const [verifying, setVerifying] = useState(false);
  const [verifiedTarget, setVerifiedTarget] = useState<VerifiedPartnerTarget | null>(null);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!isOpen) return;

    const phoneParts = splitPhoneNumber(initialRecord?.phone);
    setPhoneCountryCode(phoneParts.countryCode);
    setPhoneNumber(phoneParts.number);
    setName(initialRecord?.name || '');
    setWebsiteUrl(initialRecord?.websiteUrl || '');
    setAddress(initialRecord?.address || '');
    setPartnerCode(initialRecord?.partnerCode || '');
    setNotes(initialRecord?.notes || '');
    setTargetBranchId(initialRecord?.remoteBranchId || '');
    setVerifiedTarget(null);
    setVerifyError(null);
    setErrors({});

    if (mode === 'CONNECT_EXISTING') {
      setActionMode('CONNECT_NOW');
      setConnectionScope(
        initialRecord?.isSameTenant && isCombinedTenant ? 'SAME_TENANT' : 'CROSS_TENANT',
      );
    } else if (mode === 'EDIT') {
      setActionMode('SAVE_FOR_LATER');
      setConnectionScope('CROSS_TENANT');
    } else {
      setActionMode('CONNECT_NOW');
      setConnectionScope('CROSS_TENANT');
    }
  }, [isOpen, mode, initialRecord, isCombinedTenant]);

  const sameTenantBranchOptions: SearchableSelectOption[] = useMemo(() => {
    const list = sameTenantInfo?.branches || [];
    return list.map((b) => {
      let suffix = '';
      if (b.existingConnectionStatus === 'CONNECTED') {
        suffix = ` (${t('partnerConnections.sameTenantAlreadyConnected')})`;
      } else if (b.opposingPending) {
        suffix = ` (${t('partnerConnections.sameTenantOpposingPending')})`;
      } else if (b.existingConnectionStatus === 'PENDING') {
        suffix = ` (${t('partnerConnections.sameTenantPendingOutgoing')})`;
      }
      return {
        value: b.branchId,
        label: `${b.name}${b.code ? ` [${b.code}]` : ''}${suffix}`,
      };
    });
  }, [sameTenantInfo, t]);

  const selectedSameTenantBranch = useMemo(
    () => (sameTenantInfo?.branches || []).find((b) => b.branchId === targetBranchId) || null,
    [sameTenantInfo, targetBranchId],
  );

  // Auto-fill display fields when selecting a Same-Tenant branch
  const handleSelectSameTenantBranch = (branchId: string) => {
    setTargetBranchId(branchId);
    setVerifiedTarget(null);
    setVerifyError(null);
    if (errors.targetBranchId) setErrors((p) => ({ ...p, targetBranchId: '' }));

    const chosen = (sameTenantInfo?.branches || []).find((b) => b.branchId === branchId);
    if (chosen) {
      if (mode === 'CREATE' || !name.trim()) setName(chosen.name);
      if (chosen.websiteUrl) setWebsiteUrl(chosen.websiteUrl);
      if (chosen.partnerCode) setPartnerCode(chosen.partnerCode);
      if (!address.trim() && chosen.address) setAddress(chosen.address);
      if (!phoneNumber.trim() && chosen.phone) {
        const parts = splitPhoneNumber(chosen.phone);
        setPhoneCountryCode(parts.countryCode);
        setPhoneNumber(parts.number);
      }
    }
  };

  const handleVerifyPartner = async () => {
    const newErrors: Record<string, string> = {};
    if (connectionScope === 'SAME_TENANT') {
      if (!targetBranchId) {
        newErrors.targetBranchId = t('partnerConnections.sameTenantBranchRequired');
      }
    } else {
      if (!websiteUrl.trim()) {
        newErrors.websiteUrl = t(`${ns}.createModal.websiteUrlRequired`);
      } else if (!isValidPartnerUrl(websiteUrl)) {
        newErrors.websiteUrl = t(`${ns}.createModal.websiteUrlInvalid`);
      }
      if (!partnerCode.trim()) {
        newErrors.partnerCode = t('partnerConnections.partnerCodeRequired');
      }
    }

    if (Object.keys(newErrors).length > 0) {
      setErrors((prev) => ({ ...prev, ...newErrors }));
      return;
    }

    setVerifying(true);
    setVerifyError(null);
    try {
      const verified = await onVerifyTarget({
        connectionScope,
        ...(connectionScope === 'SAME_TENANT'
          ? { targetBranchId }
          : {
              websiteUrl: websiteUrl.trim(),
              partnerCode: partnerCode.trim().toUpperCase(),
            }),
      });
      setVerifiedTarget(verified);
      if (!name.trim()) setName(verified.branchName);
      if (!address.trim() && verified.address) setAddress(verified.address);
      if (!phoneNumber.trim() && verified.phone) {
        const parts = splitPhoneNumber(verified.phone);
        setPhoneCountryCode(parts.countryCode);
        setPhoneNumber(parts.number);
      }
      setPartnerCode(verified.partnerCode);
      setWebsiteUrl(verified.websiteUrl);
    } catch (err) {
      setVerifiedTarget(null);
      setVerifyError(getApiErrorMessage(err, t('partnerConnections.alerts.verifyFailed')));
    } finally {
      setVerifying(false);
    }
  };

  const validate = (): boolean => {
    const nextErrors: Record<string, string> = {};
    const isConnectFlow = mode === 'CONNECT_EXISTING' || (mode === 'CREATE' && actionMode === 'CONNECT_NOW');

    if (isConnectFlow) {
      if (connectionScope === 'SAME_TENANT') {
        if (!targetBranchId) {
          nextErrors.targetBranchId = t('partnerConnections.sameTenantBranchRequired');
        }
      } else {
        if (!websiteUrl.trim()) {
          nextErrors.websiteUrl = t(`${ns}.createModal.websiteUrlRequired`);
        } else if (!isValidPartnerUrl(websiteUrl)) {
          nextErrors.websiteUrl = t(`${ns}.createModal.websiteUrlInvalid`);
        }
        if (!partnerCode.trim()) {
          nextErrors.partnerCode = t('partnerConnections.partnerCodeRequired');
        }
      }
      if (name.trim() && name.trim().length < 2) {
        nextErrors.name = t(`${ns}.createModal.nameRequired`);
      }
    } else {
      if (name.trim().length < 2) {
        nextErrors.name = t(`${ns}.createModal.nameRequired`);
      }
      if (!websiteUrl.trim()) {
        nextErrors.websiteUrl = t(`${ns}.createModal.websiteUrlRequired`);
      } else if (!isValidPartnerUrl(websiteUrl)) {
        nextErrors.websiteUrl = t(`${ns}.createModal.websiteUrlInvalid`);
      }
    }

    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate()) return;

    const fullPhone = phoneNumber.trim()
      ? `${phoneCountryCode} ${phoneNumber.trim()}`
      : undefined;

    const effectiveMode: ConnectionActionMode =
      mode === 'CONNECT_EXISTING'
        ? 'CONNECT_NOW'
        : mode === 'EDIT'
          ? 'SAVE_FOR_LATER'
          : actionMode;

    setSubmitting(true);
    try {
      await onSubmit({
        actionMode: effectiveMode,
        ...(effectiveMode === 'CONNECT_NOW'
          ? {
              connectionScope,
              ...(connectionScope === 'SAME_TENANT' ? { targetBranchId } : {}),
            }
          : {}),
        name: name.trim() || verifiedTarget?.branchName || selectedSameTenantBranch?.name || '',
        websiteUrl: websiteUrl.trim(),
        partnerCode: partnerCode.trim() ? partnerCode.trim().toUpperCase() : undefined,
        address: address.trim() || undefined,
        phone: fullPhone,
        notes: notes.trim() || undefined,
      });
    } finally {
      setSubmitting(false);
    }
  };

  const isConnectFlow =
    mode === 'CONNECT_EXISTING' || (mode === 'CREATE' && actionMode === 'CONNECT_NOW');

  const modalTitle =
    mode === 'CONNECT_EXISTING'
      ? t(`${ns}.createModal.connectTitle`)
      : mode === 'EDIT'
        ? t(`${ns}.createModal.editTitle`)
        : t(`${ns}.createModal.title`);

  const modalSubtitle =
    mode === 'CONNECT_EXISTING'
      ? t(`${ns}.createModal.connectSubtitle`)
      : mode === 'EDIT'
        ? t(`${ns}.createModal.editSubtitle`)
        : t(`${ns}.createModal.subtitle`);

  const submitLabel =
    mode === 'EDIT'
      ? t(`${ns}.createModal.submitEditBtn`)
      : isConnectFlow
        ? t(`${ns}.createModal.submitConnectNowBtn`)
        : t(`${ns}.createModal.submitSaveLaterBtn`);

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={() => !submitting && onClose()}
      title={modalTitle}
      subtitle={modalSubtitle}
      icon={isConnectFlow ? 'link' : 'apartment'}
      iconVariant="blue"
      size="lg"
      zIndex={1150}
      disableClose={submitting}
      footer={
        <div className="flex flex-col-reverse sm:flex-row w-full justify-end gap-2.5">
          <button
            type="button"
            className="ui-btn-secondary w-full sm:w-auto min-h-[42px]"
            onClick={onClose}
            disabled={submitting}
          >
            {t(`${ns}.createModal.cancelBtn`)}
          </button>
          <button
            type="submit"
            form="partner-connection-form"
            className="ui-btn-primary w-full sm:w-auto min-h-[42px]"
            disabled={
              submitting ||
              (isConnectFlow &&
                connectionScope === 'SAME_TENANT' &&
                Boolean(
                  selectedSameTenantBranch &&
                    (!selectedSameTenantBranch.hasActiveAdmin ||
                      selectedSameTenantBranch.existingConnectionStatus === 'CONNECTED' ||
                      selectedSameTenantBranch.existingConnectionStatus === 'PENDING'),
                ))
            }
          >
            {submitting ? (
              <Loader2 size={15} className="animate-spin" />
            ) : isConnectFlow ? (
              <Link2 size={15} />
            ) : (
              <Bookmark size={15} />
            )}
            <span>{submitLabel}</span>
          </button>
        </div>
      }
    >
      <form
        id="partner-connection-form"
        onSubmit={handleFormSubmit}
        noValidate
        className="flex flex-col gap-4"
      >
        {/* 1. Connection Option Selector (Create Mode Only) */}
        {mode === 'CREATE' && (
          <div className="flex flex-col gap-2">
            <label className="text-[12.5px] font-semibold text-light-on-surface">
              {t('partnerConnections.actionModeLabel')}
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setActionMode('CONNECT_NOW');
                  setErrors({});
                }}
                className={`p-3 rounded-xl border text-left transition-all cursor-pointer flex items-start gap-2.5 min-h-[44px] ${
                  actionMode === 'CONNECT_NOW'
                    ? 'border-light-primary bg-light-primary-container/60 ring-1 ring-light-primary/30'
                    : 'border-hairline-border bg-light-surface-container-low hover:bg-slate-well/60'
                }`}
              >
                <span
                  className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                    actionMode === 'CONNECT_NOW'
                      ? 'bg-light-primary text-white'
                      : 'bg-slate-well text-light-on-surface-variant'
                  }`}
                >
                  <Link2 size={15} />
                </span>
                <span className="min-w-0">
                  <span className="block text-[13px] font-bold text-light-on-surface">
                    {t('partnerConnections.connectNowTitle')}
                  </span>
                  <span className="block text-[11.5px] text-light-on-surface-variant mt-0.5 leading-snug">
                    {t('partnerConnections.connectNowDesc')}
                  </span>
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setActionMode('SAVE_FOR_LATER');
                  setVerifiedTarget(null);
                  setVerifyError(null);
                  setErrors({});
                }}
                className={`p-3 rounded-xl border text-left transition-all cursor-pointer flex items-start gap-2.5 min-h-[44px] ${
                  actionMode === 'SAVE_FOR_LATER'
                    ? 'border-light-primary bg-light-primary-container/60 ring-1 ring-light-primary/30'
                    : 'border-hairline-border bg-light-surface-container-low hover:bg-slate-well/60'
                }`}
              >
                <span
                  className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                    actionMode === 'SAVE_FOR_LATER'
                      ? 'bg-light-primary text-white'
                      : 'bg-slate-well text-light-on-surface-variant'
                  }`}
                >
                  <Bookmark size={15} />
                </span>
                <span className="min-w-0">
                  <span className="block text-[13px] font-bold text-light-on-surface">
                    {t('partnerConnections.saveLaterTitle')}
                  </span>
                  <span className="block text-[11.5px] text-light-on-surface-variant mt-0.5 leading-snug">
                    {t('partnerConnections.saveLaterDesc')}
                  </span>
                </span>
              </button>
            </div>
          </div>
        )}

        {/* 2. Scope Switcher (Connect Flow + Combined Tenant Only) */}
        {isConnectFlow && isCombinedTenant && (
          <div className="flex flex-col gap-1.5">
            <label className="text-[12.5px] font-semibold text-light-on-surface">
              {t('partnerConnections.scopeLabel')}
            </label>
            <div className="ui-segmented-track grid grid-cols-1 sm:grid-cols-2 rounded-xl">
              <button
                type="button"
                onClick={() => {
                  setConnectionScope('CROSS_TENANT');
                  setVerifiedTarget(null);
                  setVerifyError(null);
                  setErrors({});
                }}
                className={`ui-segmented-btn min-h-[40px] px-3 py-2 text-[12.5px] ${
                  connectionScope === 'CROSS_TENANT'
                    ? 'ui-segmented-btn-active'
                    : 'ui-segmented-btn-inactive'
                }`}
              >
                <Globe size={14} />
                <span>{t('partnerConnections.scopeCrossTenant')}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setConnectionScope('SAME_TENANT');
                  setVerifiedTarget(null);
                  setVerifyError(null);
                  setErrors({});
                }}
                className={`ui-segmented-btn min-h-[40px] px-3 py-2 text-[12.5px] ${
                  connectionScope === 'SAME_TENANT'
                    ? 'ui-segmented-btn-active'
                    : 'ui-segmented-btn-inactive'
                }`}
              >
                <Building2 size={14} />
                <span>{t('partnerConnections.scopeSameTenant')}</span>
              </button>
            </div>
          </div>
        )}

        {/* 3A. Same-Tenant Branch Picker */}
        {isConnectFlow && connectionScope === 'SAME_TENANT' && (
          <div className="flex flex-col gap-2">
            <label className="text-[12.5px] font-semibold text-light-on-surface">
              {t('partnerConnections.sameTenantBranchLabel')}{' '}
              <span className="text-stage-rose-text">*</span>
            </label>
            <SearchableSelect
              options={sameTenantBranchOptions}
              value={targetBranchId}
              onChange={handleSelectSameTenantBranch}
              placeholder={t('partnerConnections.sameTenantBranchPlaceholder')}
              icon={<Building2 size={14} />}
            />
            {errors.targetBranchId && (
              <span className="text-[12px] text-stage-rose-text">{errors.targetBranchId}</span>
            )}
            {selectedSameTenantBranch && !selectedSameTenantBranch.hasActiveAdmin && (
              <div className="p-2.5 rounded-xl bg-stage-amber-bg border border-stage-amber-border text-stage-amber-text text-[12px] flex items-start gap-2">
                <AlertTriangle size={15} className="shrink-0 mt-0.5" />
                <span>{t('partnerConnections.sameTenantNoAdminWarning')}</span>
              </div>
            )}
            {selectedSameTenantBranch?.opposingPending && (
              <div className="p-2.5 rounded-xl bg-stage-blue-bg border border-stage-blue-border text-stage-blue-text text-[12px] flex items-start gap-2">
                <AlertTriangle size={15} className="shrink-0 mt-0.5" />
                <span>{t('partnerConnections.opposingRequestNotice')}</span>
              </div>
            )}
          </div>
        )}

        {/* 3B. Cross-Tenant Verification Inputs (Website URL + Partner Branch Code) */}
        {(!isConnectFlow || connectionScope === 'CROSS_TENANT') && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* Website URL */}
            <div className="flex flex-col gap-1.5">
              <label className="text-[12.5px] font-semibold text-light-on-surface">
                {t(`${ns}.createModal.websiteUrlLabel`)}{' '}
                <span className="text-stage-rose-text">*</span>
              </label>
              <input
                type="url"
                className={`ui-input min-h-[42px] ${errors.websiteUrl ? '!border-stage-rose-text' : ''}`}
                placeholder={t(`${ns}.createModal.websiteUrlPlaceholder`)}
                value={websiteUrl}
                onChange={(e) => {
                  setWebsiteUrl(e.target.value);
                  setVerifiedTarget(null);
                  setVerifyError(null);
                  if (errors.websiteUrl) setErrors((p) => ({ ...p, websiteUrl: '' }));
                }}
              />
              {errors.websiteUrl && (
                <span className="text-[12px] text-stage-rose-text">{errors.websiteUrl}</span>
              )}
            </div>

            {/* Partner Branch Code */}
            <div className="flex flex-col gap-1.5">
              <label className="text-[12.5px] font-semibold text-light-on-surface">
                {t('partnerConnections.partnerCodeLabel')}{' '}
                {isConnectFlow && <span className="text-stage-rose-text">*</span>}
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  className={`ui-input min-h-[42px] font-mono uppercase tracking-wider flex-1 min-w-0 ${
                    errors.partnerCode ? '!border-stage-rose-text' : ''
                  }`}
                  placeholder={
                    isConnectFlow
                      ? t('partnerConnections.partnerCodePlaceholder')
                      : t('partnerConnections.optionalPartnerCodePlaceholder')
                  }
                  value={partnerCode}
                  onChange={(e) => {
                    setPartnerCode(e.target.value.toUpperCase());
                    setVerifiedTarget(null);
                    setVerifyError(null);
                    if (errors.partnerCode) setErrors((p) => ({ ...p, partnerCode: '' }));
                  }}
                />
                {isConnectFlow && (
                  <button
                    type="button"
                    onClick={handleVerifyPartner}
                    disabled={verifying}
                    className="min-h-[42px] px-3 rounded-xl border border-stage-blue-border bg-stage-blue-bg text-stage-blue-text text-[12px] font-bold inline-flex items-center gap-1.5 hover:brightness-95 transition-all cursor-pointer shrink-0 disabled:opacity-60"
                  >
                    {verifying ? (
                      <Loader2 size={14} className="animate-spin" />
                    ) : (
                      <SearchCheck size={14} />
                    )}
                    <span className="hidden sm:inline">
                      {verifying
                        ? t('partnerConnections.verifyingBtn')
                        : t('partnerConnections.verifyBtn')}
                    </span>
                  </button>
                )}
              </div>
              {errors.partnerCode && (
                <span className="text-[12px] text-stage-rose-text">{errors.partnerCode}</span>
              )}
            </div>
          </div>
        )}

        {/* Verification Feedback Banner */}
        {verifyError && (
          <div className="p-3 rounded-xl bg-stage-rose-bg border border-stage-rose-border text-stage-rose-text text-[12.5px] flex items-start gap-2">
            <AlertTriangle size={15} className="shrink-0 mt-0.5" />
            <span>{verifyError}</span>
          </div>
        )}

        {verifiedTarget && (
          <div className="p-3 rounded-xl bg-stage-emerald-bg border border-stage-emerald-border text-stage-emerald-text text-[12.5px] flex flex-col gap-1">
            <div className="flex items-center gap-2 font-bold">
              <CheckCircle2 size={15} className="shrink-0" />
              <span>
                {t('partnerConnections.verifiedTitle')}: {verifiedTarget.branchName} (
                {verifiedTarget.tenantName})
              </span>
            </div>
            <div className="text-[11.5px] opacity-90">
              {verifiedTarget.opposingPending
                ? t('partnerConnections.opposingRequestNotice')
                : t('partnerConnections.verifiedHint')}
            </div>
          </div>
        )}

        {/* 4. Local Display Name & Contact Details */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="flex flex-col gap-1.5">
            <label className="text-[12.5px] font-semibold text-light-on-surface">
              {t(`${ns}.createModal.nameLabel`)}{' '}
              {!isConnectFlow && <span className="text-stage-rose-text">*</span>}
            </label>
            <input
              type="text"
              className={`ui-input min-h-[42px] ${errors.name ? '!border-stage-rose-text' : ''}`}
              placeholder={t(`${ns}.createModal.namePlaceholder`)}
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (errors.name) setErrors((p) => ({ ...p, name: '' }));
              }}
            />
            {errors.name && (
              <span className="text-[12px] text-stage-rose-text">{errors.name}</span>
            )}
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-[12.5px] font-semibold text-light-on-surface">
              {t(`${ns}.createModal.contactNumberLabel`)}
            </label>
            <div className="flex gap-2 items-center">
              <div className="w-[90px] shrink-0">
                <SearchableSelect
                  options={COUNTRY_DIALING_CODES}
                  value={phoneCountryCode}
                  onChange={setPhoneCountryCode}
                />
              </div>
              <input
                type="tel"
                className="ui-input min-h-[42px] flex-1 min-w-0"
                placeholder={t(`${ns}.createModal.contactNumberPlaceholder`)}
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(e.target.value)}
              />
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <label className="text-[12.5px] font-semibold text-light-on-surface">
            {t(`${ns}.createModal.addressLabel`)}
          </label>
          <input
            type="text"
            className="ui-input min-h-[42px]"
            placeholder={t(`${ns}.createModal.addressPlaceholder`)}
            value={address}
            onChange={(e) => setAddress(e.target.value)}
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <label className="text-[12.5px] font-semibold text-light-on-surface">
            {t('partnerConnections.notesLabel')}
          </label>
          <input
            type="text"
            className="ui-input min-h-[42px]"
            placeholder={t('partnerConnections.notesPlaceholder')}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </div>
      </form>
    </ModalShell>
  );
};
