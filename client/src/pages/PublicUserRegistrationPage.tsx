import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  AlertCircle,
  AlertTriangle,
  Building2,
  CheckCircle2,
  Clock,
  Info,
  Loader2,
  Lock,
  Mail,
  Phone,
  Send,
  UserPlus,
} from 'lucide-react';
import { AuthLayout } from '../components/auth/AuthLayout';
import { SearchableSelect } from '../components/common/SearchableSelect';
import { StageBadge } from '../components/ui';
import {
  COUNTRY_DIALING_CODES,
  DEFAULT_COUNTRY_DIALING_CODE,
} from '../core/constants/phoneCodes';
import { getApiErrorMessage } from '../core/utils/apiError';
import {
  getPublicRegistrationContext,
  submitPublicRegistration,
  type PublicRegistrationContext,
  type SubmitPublicRegistrationResult,
} from '../services/userRegistrationService';

export const PublicUserRegistrationPage: React.FC = () => {
  const { qrToken } = useParams<{ qrToken: string }>();
  const { t, i18n } = useTranslation();

  const [loading, setLoading] = useState(true);
  const [context, setContext] = useState<PublicRegistrationContext | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [phoneCountryCode, setPhoneCountryCode] = useState(DEFAULT_COUNTRY_DIALING_CODE);
  const [phoneNumber, setPhoneNumber] = useState('');
  const [branchId, setBranchId] = useState('');
  const [roleTitle, setRoleTitle] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submittedResult, setSubmittedResult] =
    useState<SubmitPublicRegistrationResult | null>(null);

  useEffect(() => {
    let active = true;
    const loadContext = async () => {
      if (!qrToken) {
        setLoadError(t('userRegistration.publicForm.invalidDesc'));
        setLoading(false);
        return;
      }

      setLoading(true);
      setLoadError(null);
      try {
        const data = await getPublicRegistrationContext(qrToken);
        if (!active) return;
        setContext(data);

        if (data.scopeType === 'BRANCH' && data.branch) {
          setBranchId(data.branch.id);
        } else if (data.branches?.length > 0) {
          const defaultBranch = data.branches.find((b) => b.isDefault) || data.branches[0];
          setBranchId(defaultBranch.id);
        }
      } catch (err) {
        if (!active) return;
        setLoadError(getApiErrorMessage(err, t('userRegistration.publicForm.invalidDesc')));
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    };

    loadContext();
    return () => {
      active = false;
    };
  }, [qrToken, t]);

  const requiresLastName =
    context?.targetRole === 'LAB_TECHNICIAN' || context?.targetRole === 'CLINIC_STAFF';
  const showRoleTitleField = context?.targetRole === 'CLINIC_STAFF';

  const roleLabel = context ? t(`userRegistration.roles.${context.targetRole}`) : '';

  const resetFormForAnother = () => {
    setSubmittedResult(null);
    setFirstName('');
    setLastName('');
    setEmail('');
    setPhoneCountryCode(DEFAULT_COUNTRY_DIALING_CODE);
    setPhoneNumber('');
    setRoleTitle('');
    setSubmitError(null);
    if (context?.scopeType === 'BRANCH' && context.branch) {
      setBranchId(context.branch.id);
    } else if (context?.branches?.length) {
      const defaultBranch = context.branches.find((b) => b.isDefault) || context.branches[0];
      setBranchId(defaultBranch.id);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!qrToken || !context) return;

    const cleanFirst = firstName.trim();
    const cleanLast = lastName.trim();
    const cleanEmail = email.trim().toLowerCase();
    const cleanPhone = phoneNumber.trim();
    const cleanRoleTitle = roleTitle.trim();

    if (!cleanFirst) {
      setSubmitError(t('userRegistration.publicForm.validation.firstNameRequired'));
      return;
    }

    if (requiresLastName && !cleanLast) {
      setSubmitError(t('userRegistration.publicForm.validation.lastNameRequired'));
      return;
    }

    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setSubmitError(t('userRegistration.publicForm.validation.emailInvalid'));
      return;
    }

    if (context.scopeType === 'TENANT' && !branchId) {
      setSubmitError(t('userRegistration.publicForm.validation.branchRequired'));
      return;
    }

    if (cleanPhone && cleanPhone.replace(/\D/g, '').length < 6) {
      setSubmitError(t('userRegistration.publicForm.validation.phoneInvalid'));
      return;
    }

    setSubmitError(null);
    setSubmitting(true);
    try {
      const preferredLocale = i18n.language?.startsWith('es') ? 'es' : 'en';
      const result = await submitPublicRegistration(qrToken, {
        firstName: cleanFirst,
        ...(cleanLast ? { lastName: cleanLast } : {}),
        email: cleanEmail,
        ...(cleanPhone
          ? { phoneCountryCode: phoneCountryCode || DEFAULT_COUNTRY_DIALING_CODE, phoneNumber: cleanPhone }
          : {}),
        ...(context.scopeType === 'TENANT' ? { branchId } : {}),
        ...(showRoleTitleField && cleanRoleTitle ? { roleTitle: cleanRoleTitle } : {}),
        preferredLocale,
      });
      setSubmittedResult(result);
    } catch (err) {
      setSubmitError(getApiErrorMessage(err, t('auth.forgotPasswordErrorFallback')));
    } finally {
      setSubmitting(false);
    }
  };

  const branchOptions =
    context?.branches?.map((b) => ({
      value: b.id,
      label: b.code ? `${b.name} (${b.code})` : b.name,
    })) || [];

  return (
    <AuthLayout
      variant="registration"
      brandName={context?.tenant.name}
      brandLogoUrl={context?.tenant.logoUrl}
      portalBadge={t('userRegistration.publicForm.portalBadge')}
    >
      {loading ? (
        <div className="rounded-2xl border border-hairline-border bg-light-surface p-6 sm:p-8 shadow-bento flex flex-col items-center justify-center text-center gap-3 min-h-[280px]">
          <Loader2 size={28} className="animate-spin text-light-primary" />
          <div className="font-headline text-title-md font-bold text-light-on-surface">
            {t('userRegistration.publicForm.loadingTitle')}
          </div>
          <p className="font-body text-body-sm text-light-on-surface-variant">
            {t('userRegistration.publicForm.loadingDesc')}
          </p>
        </div>
      ) : loadError || !context ? (
        <div className="rounded-2xl border border-stage-rose-border bg-light-surface p-6 sm:p-8 shadow-bento flex flex-col items-center text-center gap-4">
          <div className="w-14 h-14 rounded-2xl bg-stage-rose-bg border border-stage-rose-border text-stage-rose-text flex items-center justify-center">
            <AlertTriangle size={26} />
          </div>
          <div className="space-y-1.5">
            <h1 className="font-headline text-headline-md font-bold text-light-on-surface">
              {t('userRegistration.publicForm.invalidTitle')}
            </h1>
            <p className="font-body text-body-md text-light-on-surface-variant leading-relaxed">
              {loadError || t('userRegistration.publicForm.invalidDesc')}
            </p>
          </div>
          <Link to="/login" className="ui-btn-primary w-full sm:w-auto min-h-[44px] no-underline">
            <span>{t('userRegistration.publicForm.backToLogin')}</span>
          </Link>
        </div>
      ) : submittedResult ? (
        <div className="rounded-2xl border border-hairline-border bg-light-surface p-5 sm:p-7 shadow-bento flex flex-col gap-5">
          <div className="flex flex-col items-center text-center gap-2.5">
            <div className="w-14 h-14 rounded-2xl bg-stage-emerald-bg border border-stage-emerald-border text-stage-emerald-text flex items-center justify-center">
              <CheckCircle2 size={28} />
            </div>
            <h1 className="font-headline text-xl sm:text-2xl font-bold text-light-on-surface">
              {t('userRegistration.publicForm.success.title')}
            </h1>
            <p className="font-body text-body-sm sm:text-body-md text-light-on-surface-variant">
              {t('userRegistration.publicForm.success.subtitle', {
                tenant: submittedResult.tenant.name,
              })}
            </p>
          </div>

          <div className="rounded-xl border border-hairline-border bg-light-surface-container-low p-4 space-y-2.5 text-[13px]">
            <div className="flex items-center justify-between gap-3">
              <span className="text-light-on-surface-variant">
                {t('userRegistration.publicForm.success.summaryApplicant')}
              </span>
              <span className="font-semibold text-light-on-surface text-right">
                {submittedResult.fullName}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-light-on-surface-variant">
                {t('userRegistration.publicForm.success.summaryEmail')}
              </span>
              <span className="font-medium text-light-on-surface text-right break-all">
                {submittedResult.email}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-light-on-surface-variant">
                {t('userRegistration.publicForm.success.summaryRole')}
              </span>
              <StageBadge variant="blue" size="sm">
                {t(`userRegistration.roles.${submittedResult.targetRole}`)}
              </StageBadge>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-light-on-surface-variant">
                {t('userRegistration.publicForm.success.summaryBranch')}
              </span>
              <span className="font-medium text-light-on-surface text-right">
                {submittedResult.branch?.name || '—'}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3 pt-1 border-t border-hairline-border">
              <span className="text-light-on-surface-variant">
                {t('userRegistration.publicForm.success.summaryStatus')}
              </span>
              <StageBadge variant="amber" showDot size="sm">
                <span className="inline-flex items-center gap-1">
                  <Clock size={12} />
                  {t('userRegistration.publicForm.success.pendingStatusValue')}
                </span>
              </StageBadge>
            </div>
          </div>

          <div className="rounded-xl border border-stage-blue-border bg-stage-blue-bg p-3.5 text-[12.5px] text-stage-blue-text space-y-1">
            <div className="font-label font-bold">
              {t('userRegistration.publicForm.success.nextStepsTitle')}
            </div>
            <p className="leading-relaxed">
              {t('userRegistration.publicForm.success.nextStepsDesc', {
                email: submittedResult.email,
              })}
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
            <button
              type="button"
              onClick={resetFormForAnother}
              className="ui-btn-secondary min-h-[42px]"
            >
              {t('userRegistration.publicForm.success.submitAnotherBtn')}
            </button>
            <Link to="/login" className="ui-btn-primary min-h-[42px] no-underline">
              <span>{t('userRegistration.publicForm.backToLogin')}</span>
            </Link>
          </div>
        </div>
      ) : (
        <div className="rounded-2xl border border-hairline-border bg-light-surface p-5 sm:p-7 shadow-bento flex flex-col gap-5">
          {/* Header & Scope Pills */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <StageBadge variant="blue" showDot size="sm">
                {roleLabel}
              </StageBadge>
              <StageBadge variant="slate" size="sm">
                {context.scopeType === 'BRANCH' && context.branch
                  ? t('userRegistration.publicForm.scopeBadgeBranch', {
                      branch: context.branch.name,
                    })
                  : t('userRegistration.publicForm.scopeBadgeTenant', {
                      tenant: context.tenant.name,
                    })}
              </StageBadge>
            </div>

            <div className="flex items-center gap-2.5 pt-1">
              <div className="w-10 h-10 rounded-xl bg-light-primary-container text-light-on-primary-container flex items-center justify-center shrink-0">
                <UserPlus size={20} />
              </div>
              <div className="min-w-0">
                <h1 className="font-headline text-lg sm:text-xl font-bold text-light-on-surface leading-tight">
                  {t('userRegistration.publicForm.pageTitle', { role: roleLabel })}
                </h1>
                <p className="font-body text-[12.5px] sm:text-[13px] text-light-on-surface-variant mt-0.5">
                  {t('userRegistration.publicForm.pageSubtitle', {
                    tenant: context.tenant.name,
                  })}
                </p>
              </div>
            </div>
          </div>

          {/* Approval Required Notice */}
          <div className="rounded-xl border border-stage-blue-border bg-stage-blue-bg px-3.5 py-2.5 flex items-start gap-2.5 text-[12px] text-stage-blue-text leading-snug">
            <Info size={16} className="shrink-0 mt-0.5" />
            <span>{t('userRegistration.publicForm.approvalNotice')}</span>
          </div>

          {submitError && (
            <div className="rounded-xl border border-stage-rose-border bg-stage-rose-bg px-3.5 py-2.5 flex items-start gap-2 text-[12.5px] text-stage-rose-text">
              <AlertCircle size={16} className="shrink-0 mt-0.5" />
              <span>{submitError}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="flex flex-col gap-3.5">
            {/* Name Row */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="flex flex-col gap-1.5">
                <label className="font-label text-[12.5px] font-semibold text-light-on-surface">
                  {t('userRegistration.publicForm.firstNameLabel')}{' '}
                  <span className="text-light-error">*</span>
                </label>
                <input
                  type="text"
                  required
                  maxLength={80}
                  className="ui-input min-h-[42px]"
                  placeholder={t('userRegistration.publicForm.firstNamePlaceholder')}
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="font-label text-[12.5px] font-semibold text-light-on-surface">
                  {requiresLastName ? (
                    <>
                      {t('userRegistration.publicForm.lastNameRequiredLabel')}{' '}
                      <span className="text-light-error">*</span>
                    </>
                  ) : (
                    t('userRegistration.publicForm.lastNameLabel')
                  )}
                </label>
                <input
                  type="text"
                  required={requiresLastName}
                  maxLength={80}
                  className="ui-input min-h-[42px]"
                  placeholder={t('userRegistration.publicForm.lastNamePlaceholder')}
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                />
              </div>
            </div>

            {/* Email */}
            <div className="flex flex-col gap-1.5">
              <label className="font-label text-[12.5px] font-semibold text-light-on-surface flex items-center gap-1.5">
                <Mail size={13} className="text-light-on-surface-variant" />
                <span>
                  {t('userRegistration.publicForm.emailLabel')}{' '}
                  <span className="text-light-error">*</span>
                </span>
              </label>
              <input
                type="email"
                required
                maxLength={160}
                className="ui-input min-h-[42px]"
                placeholder={t('userRegistration.publicForm.emailPlaceholder')}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>

            {/* Phone with Rule-6 SearchableSelect (+52 default, 90px compact width, codes only) */}
            <div className="flex flex-col gap-1.5">
              <label className="font-label text-[12.5px] font-semibold text-light-on-surface flex items-center gap-1.5">
                <Phone size={13} className="text-light-on-surface-variant" />
                <span>{t('userRegistration.publicForm.phoneLabel')}</span>
              </label>
              <div className="flex items-stretch gap-2">
                <div className="w-[90px] shrink-0">
                  <SearchableSelect
                    options={COUNTRY_DIALING_CODES}
                    value={phoneCountryCode}
                    onChange={setPhoneCountryCode}
                    compact
                    className="w-[90px]"
                    triggerStyle={{ minHeight: '42px', height: '42px' }}
                  />
                </div>
                <input
                  type="tel"
                  maxLength={30}
                  className="ui-input flex-1 min-h-[42px]"
                  placeholder={t('userRegistration.publicForm.phonePlaceholder')}
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value)}
                />
              </div>
            </div>

            {/* Branch Selection / Locked Scope Display */}
            <div className="flex flex-col gap-1.5">
              <label className="font-label text-[12.5px] font-semibold text-light-on-surface flex items-center gap-1.5">
                <Building2 size={13} className="text-light-on-surface-variant" />
                <span>
                  {t('userRegistration.publicForm.branchLabel')}
                  {context.scopeType === 'TENANT' && <span className="text-light-error"> *</span>}
                </span>
              </label>

              {context.scopeType === 'BRANCH' && context.branch ? (
                <div className="min-h-[42px] px-3.5 py-2 rounded-lg border border-hairline-border bg-light-surface-container-low flex items-center justify-between gap-2 text-[13.5px] font-medium text-light-on-surface">
                  <span>
                    {context.branch.code
                      ? `${context.branch.name} (${context.branch.code})`
                      : context.branch.name}
                  </span>
                  <Lock size={14} className="text-light-on-surface-variant shrink-0" />
                </div>
              ) : (
                <SearchableSelect
                  options={branchOptions}
                  value={branchId}
                  onChange={setBranchId}
                  placeholder={t('userRegistration.publicForm.branchPlaceholder')}
                  triggerStyle={{ minHeight: '42px' }}
                />
              )}

              <span className="text-[11.5px] text-light-on-surface-variant">
                {context.scopeType === 'BRANCH'
                  ? t('userRegistration.publicForm.branchLockedHint')
                  : t('userRegistration.publicForm.branchSelectHint')}
              </span>
            </div>

            {/* Role Title (Clinic Staff) */}
            {showRoleTitleField && (
              <div className="flex flex-col gap-1.5">
                <label className="font-label text-[12.5px] font-semibold text-light-on-surface">
                  {t('userRegistration.publicForm.roleTitleLabel')}
                </label>
                <input
                  type="text"
                  maxLength={100}
                  className="ui-input min-h-[42px]"
                  placeholder={t('userRegistration.publicForm.roleTitlePlaceholder')}
                  value={roleTitle}
                  onChange={(e) => setRoleTitle(e.target.value)}
                />
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="ui-btn-primary w-full min-h-[44px] mt-1 font-bold text-[13.5px]"
            >
              {submitting ? <Loader2 size={16} className="animate-spin" /> : <Send size={15} />}
              <span>
                {submitting
                  ? t('userRegistration.publicForm.submitting')
                  : t('userRegistration.publicForm.submitBtn')}
              </span>
            </button>
          </form>

          <div className="text-center pt-1 border-t border-hairline-border">
            <Link
              to="/login"
              className="text-[12.5px] font-medium text-light-primary hover:underline no-underline"
            >
              {t('userRegistration.publicForm.backToLogin')}
            </Link>
          </div>
        </div>
      )}
    </AuthLayout>
  );
};
