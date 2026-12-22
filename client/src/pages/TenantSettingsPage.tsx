import React, { useState, useRef, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../core/context/AuthContext';
import { useToast } from '../core/context/ToastContext';
import api from '../services/api';
import {
  SUPPORTED_TIMEZONES,
  SUPPORTED_CURRENCIES,
  SUPPORTED_DATE_FORMATS,
  formatDate,
  formatTime,
  formatCurrency,
  DEFAULT_TIMEZONE,
  DEFAULT_CURRENCY,
  setActiveTimezone,
} from '../core/utils/dateUtils';
import { SearchableSelect } from '../components/common/SearchableSelect';
import { Tooltip } from '../components/common/Tooltip';
import { OwnerRoleAssignmentsCard } from '../components/settings/OwnerRoleAssignmentsCard';
import {
  AppIcon,
  PageHeader,
  BentoCard,
  StageBadge,
  AlertBanner,
  ModalShell,
} from '../components/ui';

export const TenantSettingsPage: React.FC = () => {
  const { t, i18n } = useTranslation();
  const { user, refreshProfile } = useAuth();
  const { toast } = useToast();

  const [copied, setCopied] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [showRemoveModal, setShowRemoveModal] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const tenant = user?.activeTenant;
  const tenantName = tenant?.name || 'Dental Organization';
  const tenantSlug = tenant?.slug || '';

  // Regional & Localization State
  const currentSettings = (tenant?.settings as any) || {};
  const [selectedTimezone, setSelectedTimezone] = useState<string>(
    currentSettings.timezone || DEFAULT_TIMEZONE,
  );
  const [selectedCurrency, setSelectedCurrency] = useState<string>(
    currentSettings.currency || DEFAULT_CURRENCY,
  );
  const [selectedDateFormat, setSelectedDateFormat] = useState<string>(
    currentSettings.dateFormat || 'DD/MM/YYYY',
  );
  const [savingRegional, setSavingRegional] = useState(false);
  const [currentTime, setCurrentTime] = useState(new Date());

  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 10000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (tenant?.settings) {
      const s = tenant.settings as any;
      if (s.timezone) setSelectedTimezone(s.timezone);
      if (s.currency) setSelectedCurrency(s.currency);
      if (s.dateFormat) setSelectedDateFormat(s.dateFormat);
    }
  }, [tenant?.settings]);

  const timezoneOptions = useMemo(
    () =>
      SUPPORTED_TIMEZONES.map((tz) => ({
        value: tz.value,
        label: tz.label,
        badge: tz.offset,
        group:
          tz.region === 'Mexico'
            ? '🇲🇽 Mexico (Standard & Regional)'
            : tz.region === 'Latin America'
              ? '🌎 Latin America'
              : tz.region === 'North America'
                ? '🇺🇸 North America / US'
                : '🌐 Global Standard',
      })),
    [],
  );

  const currencyOptions = useMemo(
    () =>
      SUPPORTED_CURRENCIES.map((c) => ({
        value: c.code,
        label: c.label,
        badge: c.symbol,
      })),
    [],
  );

  const dateFormatOptions = useMemo(
    () =>
      SUPPORTED_DATE_FORMATS.map((f) => ({
        value: f.value,
        label: f.label,
      })),
    [],
  );

  const handleSaveRegional = async () => {
    if (!tenant?.id) return;
    setSavingRegional(true);
    try {
      await api.patch(`/tenants/${tenant.id}/settings`, {
        settings: {
          timezone: selectedTimezone,
          currency: selectedCurrency,
          dateFormat: selectedDateFormat,
        },
      });
      setActiveTimezone(selectedTimezone);
      await refreshProfile();
      toast.success(t('tenantSettings.regionalSaveSuccess'));
    } catch (err: any) {
      console.error('Failed to update regional settings:', err);
      toast.error(err.response?.data?.message || t('tenantSettings.regionalSaveError'));
    } finally {
      setSavingRegional(false);
    }
  };

  // Get current host information for access URL
  const hostname = window.location.hostname;
  const protocol = window.location.protocol;
  const port = window.location.port ? `:${window.location.port}` : '';
  const accessUrl = tenantSlug
    ? `${protocol}//${tenantSlug}.${hostname.replace(/^[a-zA-Z0-9-]+\./, '')}${port}`
    : window.location.origin;

  const currentLogoUrl = (tenant?.settings as any)?.logoUrl || null;

  useEffect(() => {
    return () => {
      if (previewUrl && previewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(accessUrl);
      setCopied(true);
      toast.success(t('tenantSettings.urlCopied'));
      setTimeout(() => setCopied(false), 2500);
    } catch {
      toast.error(t('tenantSettings.copyError', 'Failed to copy to clipboard'));
    }
  };

  const validateAndSelectFile = (file: File) => {
    const validTypes = ['image/png', 'image/jpeg', 'image/jpg', 'image/svg+xml', 'image/webp'];
    if (!validTypes.includes(file.type)) {
      toast.error(t('tenantSettings.supportedFormats', { maxSize: 10 }));
      return;
    }

    const maxSizeMb = 10;
    if (file.size > maxSizeMb * 1024 * 1024) {
      toast.error(t('tenantSettings.supportedFormats', { maxSize: maxSizeMb }));
      return;
    }

    setSelectedFile(file);
    const objectUrl = URL.createObjectURL(file);
    setPreviewUrl(objectUrl);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      validateAndSelectFile(e.target.files[0]);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOver(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOver(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOver(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      validateAndSelectFile(e.dataTransfer.files[0]);
    }
  };

  const handleUploadLogo = async () => {
    if (!selectedFile || !tenant?.id) return;

    setUploading(true);
    try {
      const formData = new FormData();
      formData.append('file', selectedFile);
      formData.append('resourceType', 'TENANT_LOGO');
      formData.append('resourceId', tenant.id);

      const uploadRes = await api.post('/files/upload', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });

      const fileRecord = uploadRes.data;
      const logoUrl = `/api/files/${fileRecord.id}/download`;

      await api.patch(`/tenants/${tenant.id}/settings`, {
        settings: {
          logoUrl,
          logoFileId: fileRecord.id,
        },
      });

      await refreshProfile();

      setSelectedFile(null);
      setPreviewUrl(null);
      toast.success(t('tenantSettings.uploadSuccess'));
    } catch (err: any) {
      console.error('Failed to upload logo:', err);
      toast.error(err.response?.data?.message || t('tenantSettings.uploadError'));
    } finally {
      setUploading(false);
    }
  };

  const handleRemoveLogo = async () => {
    if (!tenant?.id) return;

    setRemoving(true);
    try {
      await api.patch(`/tenants/${tenant.id}/settings`, {
        settings: {
          logoUrl: null,
          logoFileId: null,
        },
      });

      await refreshProfile();
      setShowRemoveModal(false);
      setSelectedFile(null);
      setPreviewUrl(null);
      toast.success(t('tenantSettings.removeSuccess'));
    } catch (err: any) {
      console.error('Failed to remove logo:', err);
      toast.error(
        err.response?.data?.message || t('tenantSettings.removeError', 'Failed to remove logo'),
      );
    } finally {
      setRemoving(false);
    }
  };

  const displayLogo = previewUrl || currentLogoUrl;

  return (
    <div className="flex flex-col gap-5 pb-6">
      <PageHeader
        title={t('tenantSettings.title')}
        subtitle={t('tenantSettings.subtitle')}
        leadingIcon={<AppIcon name="domain" size="lg" />}
        badge={{
          label: tenantSlug || tenantName,
          variant: 'blue',
        }}
      />

      {/* 1. Organization Branding & Logo Management Card */}
      <BentoCard padding="none">
        <div className="px-5 py-4 border-b border-hairline-border flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-headline text-title-md font-bold text-light-on-surface m-0">
              {t('tenantSettings.brandingCardTitle')}
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant m-0 mt-0.5">
              {t('tenantSettings.brandingCardDesc')}
            </p>
          </div>
          <Tooltip content={t('tenantSettings.brandingTooltip', 'Organization Branding & Logo Controls')} position="bottom">
            <span>
              <StageBadge variant="blue" size="md">
                <AppIcon name="auto_awesome" size="xs" />
                <span>{t('tenantSettings.brandingBadge', 'Branding')}</span>
              </StageBadge>
            </span>
          </Tooltip>
        </div>

        <div className="p-5 sm:p-6 flex flex-col gap-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Current / Preview Logo Box */}
            <div className="flex flex-col gap-2.5">
              <label className="font-label text-label-sm font-semibold text-light-on-surface-variant uppercase tracking-wider">
                {t('tenantSettings.currentLogo')}
              </label>

              <div className="w-full h-[188px] rounded-xl border border-hairline-border bg-light-surface-container-low flex flex-col items-center justify-center p-4 relative overflow-hidden">
                {displayLogo ? (
                  <div className="flex flex-col items-center justify-center gap-3 w-full h-full">
                    <img
                      src={displayLogo}
                      alt={tenantName}
                      className="max-w-[160px] max-h-[104px] object-contain rounded-lg drop-shadow-sm"
                    />
                    {previewUrl && (
                      <StageBadge variant="blue" size="sm">
                        {t('tenantSettings.newPreviewBadge', 'New Preview (Unsaved)')}
                      </StageBadge>
                    )}
                  </div>
                ) : (
                  <div className="flex flex-col items-center gap-2.5 text-center">
                    <div className="w-14 h-14 rounded-xl bg-light-primary text-light-on-primary shadow-bento flex items-center justify-center font-headline text-headline-md font-bold">
                      {tenantName.charAt(0).toUpperCase()}
                    </div>
                    <span className="font-body text-body-sm text-light-on-surface-variant max-w-[220px]">
                      {t('tenantSettings.noLogo')}
                    </span>
                  </div>
                )}
              </div>

              {currentLogoUrl && !previewUrl && (
                <div className="flex flex-col sm:flex-row gap-2.5 mt-0.5">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="ui-btn-secondary flex-1 justify-center min-h-[40px]"
                  >
                    <AppIcon name="cloud_upload" size="sm" />
                    <span>{t('tenantSettings.changeBtn')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowRemoveModal(true)}
                    className="ui-btn-secondary justify-center min-h-[40px] border-stage-rose-border bg-stage-rose-bg text-stage-rose-text hover:bg-stage-rose-bg/80"
                  >
                    <AppIcon name="delete" size="sm" />
                    <span>{t('tenantSettings.removeBtn')}</span>
                  </button>
                </div>
              )}
            </div>

            {/* Upload Drag and Drop Zone */}
            <div className="flex flex-col gap-2.5">
              <label className="font-label text-label-sm font-semibold text-light-on-surface-variant uppercase tracking-wider">
                {t('tenantSettings.uploadLogoTitle')}
              </label>

              <input
                type="file"
                ref={fileInputRef}
                onChange={handleFileChange}
                accept="image/png,image/jpeg,image/jpg,image/svg+xml,image/webp"
                className="hidden"
              />

              <button
                type="button"
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                className={`w-full h-[188px] rounded-xl border-2 border-dashed flex flex-col items-center justify-center p-5 text-center gap-2.5 transition-all duration-state-change ease-state-change cursor-pointer ${
                  dragOver
                    ? 'border-light-primary bg-stage-blue-bg/60'
                    : 'border-hairline-border bg-light-surface-container-low hover:border-light-primary/50 hover:bg-slate-well'
                }`}
              >
                <div className="ui-action-well-blue w-11 h-11 rounded-full flex items-center justify-center shrink-0">
                  <AppIcon name="cloud_upload" size="lg" />
                </div>
                <div className="min-w-0 max-w-full">
                  <div className="font-body text-body-md font-semibold text-light-on-surface truncate px-2">
                    {selectedFile ? selectedFile.name : t('tenantSettings.dropzoneText')}
                  </div>
                  <div className="font-label text-label-sm text-light-on-surface-variant mt-1">
                    {t('tenantSettings.supportedFormats', { maxSize: 10 })}
                  </div>
                </div>
              </button>

              {selectedFile && (
                <div className="flex flex-col sm:flex-row gap-2.5 mt-0.5">
                  <button
                    type="button"
                    onClick={handleUploadLogo}
                    disabled={uploading}
                    className="ui-btn-primary flex-1 justify-center min-h-[42px]"
                  >
                    <AppIcon name="check" size="sm" />
                    <span>{uploading ? t('tenantSettings.saving') : t('tenantSettings.uploadBtn')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedFile(null);
                      setPreviewUrl(null);
                    }}
                    disabled={uploading}
                    className="ui-btn-secondary justify-center min-h-[42px]"
                  >
                    {t('common.cancel')}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </BentoCard>

      {/* 2. Regional & Localization Preferences Card */}
      <BentoCard padding="none">
        <div className="px-5 py-4 border-b border-hairline-border flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-headline text-title-md font-bold text-light-on-surface m-0">
              {t('tenantSettings.regionalCardTitle')}
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant m-0 mt-0.5">
              {t('tenantSettings.regionalCardDesc')}
            </p>
          </div>
          <Tooltip content={t('tenantSettings.regionalTooltip', 'Operational Timezone & Billing Currency')} position="bottom">
            <span>
              <StageBadge variant="blue" size="md">
                <AppIcon name="schedule" size="xs" />
                <span>{t('tenantSettings.regionalBadge', 'Timezone & Currency')}</span>
              </StageBadge>
            </span>
          </Tooltip>
        </div>

        <div className="p-5 sm:p-6 flex flex-col gap-5">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* Organization Timezone */}
            <div className="flex flex-col gap-1.5">
              <label className="font-label text-label-sm font-semibold text-light-on-surface-variant uppercase tracking-wider">
                {t('tenantSettings.timezoneLabel')}
              </label>
              <SearchableSelect
                value={selectedTimezone}
                onChange={setSelectedTimezone}
                options={timezoneOptions}
                placeholder={t('tenantSettings.timezoneLabel')}
                searchPlaceholder={t('common.search')}
              />
              <p className="font-body text-label-sm text-light-on-surface-variant m-0">
                {t('tenantSettings.timezoneHelp')}
              </p>
            </div>

            {/* Default Currency */}
            <div className="flex flex-col gap-1.5">
              <label className="font-label text-label-sm font-semibold text-light-on-surface-variant uppercase tracking-wider">
                {t('tenantSettings.currencyLabel')}
              </label>
              <SearchableSelect
                value={selectedCurrency}
                onChange={setSelectedCurrency}
                options={currencyOptions}
                placeholder={t('tenantSettings.currencyLabel')}
                searchPlaceholder={t('common.search')}
              />
              <p className="font-body text-label-sm text-light-on-surface-variant m-0">
                {t('tenantSettings.currencyHelp')}
              </p>
            </div>

            {/* Calendar Date Format */}
            <div className="flex flex-col gap-1.5">
              <label className="font-label text-label-sm font-semibold text-light-on-surface-variant uppercase tracking-wider">
                {t('tenantSettings.dateFormatLabel')}
              </label>
              <SearchableSelect
                value={selectedDateFormat}
                onChange={setSelectedDateFormat}
                options={dateFormatOptions}
                placeholder={t('tenantSettings.dateFormatLabel')}
                searchPlaceholder={t('common.search')}
              />
              <p className="font-body text-label-sm text-light-on-surface-variant m-0">
                {t('tenantSettings.dateFormatHelp')}
              </p>
            </div>
          </div>

          {/* Live Localization Preview Box */}
          <div className="rounded-xl border border-hairline-border bg-light-surface-container-low p-4 flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <AppIcon name="auto_awesome" size="sm" className="text-light-primary" />
                <span className="font-label text-label-md font-bold text-light-on-surface">
                  {t('tenantSettings.previewBadge')}
                </span>
              </div>
              <span className="font-mono text-label-sm text-light-on-surface-variant">
                {selectedTimezone}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="p-3 rounded-lg bg-light-surface border border-hairline-border">
                <div className="font-label text-label-sm text-light-on-surface-variant mb-0.5">
                  {t('tenantSettings.previewTime')}
                </div>
                <div className="font-mono text-title-md font-bold text-light-primary tabular-nums">
                  {formatTime(currentTime, { timeZone: selectedTimezone, locale: i18n.language })}
                </div>
              </div>

              <div className="p-3 rounded-lg bg-light-surface border border-hairline-border">
                <div className="font-label text-label-sm text-light-on-surface-variant mb-0.5">
                  {t('tenantSettings.previewDate')}
                </div>
                <div className="font-mono text-title-md font-bold text-light-on-surface tabular-nums">
                  {formatDate(currentTime, {
                    timeZone: selectedTimezone,
                    locale: i18n.language,
                    format: 'medium',
                  })}
                </div>
              </div>

              <div className="p-3 rounded-lg bg-light-surface border border-hairline-border">
                <div className="font-label text-label-sm text-light-on-surface-variant mb-0.5">
                  {t('tenantSettings.previewCurrency')}
                </div>
                <div className="font-mono text-title-md font-bold text-stage-emerald-text tabular-nums">
                  {formatCurrency(1250.5, selectedCurrency, i18n.language)}
                </div>
              </div>
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={handleSaveRegional}
              disabled={savingRegional}
              className="ui-btn-primary w-full sm:w-auto justify-center min-h-[42px]"
            >
              <AppIcon name="save" size="md" />
              <span>{savingRegional ? t('common.loading') : t('tenantSettings.saveRegionalBtn')}</span>
            </button>
          </div>
        </div>
      </BentoCard>

      {/* 3. Owner Multi-Role & Branch Access (Organization Owner Only) */}
      {Boolean(user?.isActualOwner && !user?.isRoleScopedSession) && (
        <OwnerRoleAssignmentsCard />
      )}

      {/* 4. Organization Identity Card (Read-Only) */}
      <BentoCard padding="none">
        <div className="px-5 py-4 border-b border-hairline-border flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-headline text-title-md font-bold text-light-on-surface m-0">
              {t('tenantSettings.identityCardTitle')}
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant m-0 mt-0.5">
              {t('tenantSettings.identityCardDesc')}
            </p>
          </div>
          <Tooltip content={t('tenantSettings.readOnlyNotice')} position="left">
            <span>
              <StageBadge variant="slate" size="md">
                <AppIcon name="lock" size="xs" />
                <span>{t('tenantSettings.readOnlyBadge', 'Read-Only')}</span>
              </StageBadge>
            </span>
          </Tooltip>
        </div>

        <div className="p-5 sm:p-6 flex flex-col gap-5">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Organization Name (Read-Only) */}
            <div className="flex flex-col gap-1.5">
              <label className="font-label text-label-sm font-semibold text-light-on-surface-variant uppercase tracking-wider">
                {t('tenantSettings.tenantName')}
              </label>
              <div className="flex items-center gap-2.5 bg-light-surface-container-low rounded-lg border border-hairline-border px-3.5 py-2.5 min-h-[44px]">
                <AppIcon name="apartment" size="md" className="text-light-on-surface-variant shrink-0" />
                <span className="font-body text-body-md font-semibold text-light-on-surface flex-1 truncate">
                  {tenantName}
                </span>
                <AppIcon name="lock" size="sm" className="text-light-on-surface-variant shrink-0" />
              </div>
              <p className="font-body text-label-sm text-light-on-surface-variant m-0">
                {t('tenantSettings.tenantNameHelp')}
              </p>
            </div>

            {/* Subdomain Slug (Read-Only) */}
            <div className="flex flex-col gap-1.5">
              <label className="font-label text-label-sm font-semibold text-light-on-surface-variant uppercase tracking-wider">
                {t('tenantSettings.subdomain')}
              </label>
              <div className="flex items-center gap-2.5 bg-light-surface-container-low rounded-lg border border-hairline-border px-3.5 py-2.5 min-h-[44px]">
                <AppIcon name="language" size="md" className="text-light-primary shrink-0" />
                <span className="font-mono text-body-md font-bold text-light-primary flex-1 truncate">
                  {tenantSlug}
                </span>
                <AppIcon name="lock" size="sm" className="text-light-on-surface-variant shrink-0" />
              </div>
              <p className="font-body text-label-sm text-light-on-surface-variant m-0">
                {t('tenantSettings.subdomainHelp')}
              </p>
            </div>
          </div>

          {/* Access URL */}
          <div className="flex flex-col gap-1.5">
            <label className="font-label text-label-sm font-semibold text-light-on-surface-variant uppercase tracking-wider">
              {t('tenantSettings.accessUrl')}
            </label>
            <div className="flex items-center gap-2.5 bg-light-surface-container-low rounded-lg border border-hairline-border pl-3.5 pr-2 py-1.5 min-h-[46px]">
              <span className="font-mono text-body-sm text-light-on-surface flex-1 truncate">
                {accessUrl}
              </span>
              <Tooltip content={copied ? t('tenantSettings.urlCopied') : t('tenantSettings.copyUrl')} position="top">
                <button
                  type="button"
                  onClick={handleCopyUrl}
                  className={`ui-btn-secondary !min-h-[36px] !px-3 !py-1.5 shrink-0 ${
                    copied
                      ? '!bg-stage-emerald-bg !border-stage-emerald-border !text-stage-emerald-text'
                      : ''
                  }`}
                >
                  <AppIcon name={copied ? 'check' : 'content_copy'} size="sm" />
                  <span>{copied ? t('common.copied', 'Copied') : t('tenantSettings.copyUrl')}</span>
                </button>
              </Tooltip>
            </div>
          </div>

          <AlertBanner variant="info" message={t('tenantSettings.readOnlyNotice')} />
        </div>
      </BentoCard>

      {/* Remove Logo Confirmation Modal */}
      <ModalShell
        isOpen={showRemoveModal}
        onClose={() => !removing && setShowRemoveModal(false)}
        title={t('tenantSettings.removeConfirmTitle')}
        icon={<AppIcon name="warning" size="md" />}
        iconVariant="danger"
        size="sm"
        disableClose={removing}
        footer={
          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 w-full">
            <button
              type="button"
              onClick={() => setShowRemoveModal(false)}
              disabled={removing}
              className="ui-btn-secondary w-full sm:w-auto justify-center min-h-[42px]"
            >
              {t('common.cancel')}
            </button>
            <button
              type="button"
              onClick={handleRemoveLogo}
              disabled={removing}
              className="ui-btn-danger w-full sm:w-auto justify-center min-h-[42px]"
            >
              {removing ? t('common.loading') : t('tenantSettings.removeConfirmBtn')}
            </button>
          </div>
        }
      >
        <p className="font-body text-body-md text-light-on-surface-variant m-0 leading-relaxed">
          {t('tenantSettings.removeConfirmMsg')}
        </p>
      </ModalShell>
    </div>
  );
};
