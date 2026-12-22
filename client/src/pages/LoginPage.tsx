import React, { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Eye, EyeOff, LogIn, ShieldCheck } from 'lucide-react';
import { useAuth } from '../core/context/AuthContext';
import api from '../services/api';
import { getTenantSlug, isPlatformDomain } from '../core/utils/tenantContext';
import { AuthLayout } from '../components/auth/AuthLayout';
import { RoleSelectionModal } from '../components/auth/RoleSelectionModal';
import type { RoleContextOption } from '../services/ownerRoleService';
import { AlertBanner } from '../components/ui/AlertBanner';
import { AppIcon } from '../components/ui/AppIcon';
import { IconWell, StageBadge } from '../components/ui/StageBadge';

export const LoginPage: React.FC = () => {
  const { login, selectRoleContext } = useAuth();
  const navigate = useNavigate();
  const { t } = useTranslation();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [roleModalOpen, setRoleModalOpen] = useState(false);
  const [selectionToken, setSelectionToken] = useState('');
  const [roleContexts, setRoleContexts] = useState<RoleContextOption[]>([]);
  const [roleSelectLoading, setRoleSelectLoading] = useState(false);
  const [roleSelectError, setRoleSelectError] = useState('');

  // Dynamic Subdomain Detection
  const tenantSlug = getTenantSlug();
  const isPlatform = isPlatformDomain();

  // Tenant info fetched from subdomain
  const [tenantInfo, setTenantInfo] = useState<{
    name: string;
    slug: string;
    logoUrl?: string | null;
  } | null>(null);
  const [tenantNotFound, setTenantNotFound] = useState(false);

  useEffect(() => {
    if (tenantSlug) {
      api
        .get(`/tenants/by-slug/${tenantSlug}`)
        .then((res) => {
          const data = res.data;
          setTenantInfo({
            name: data.name,
            slug: data.slug,
            logoUrl: data?.settings?.logoUrl || data?.logoUrl || null,
          });
          setTenantNotFound(false);
        })
        .catch(() => {
          setTenantNotFound(true);
          setTenantInfo(null);
        });
    }
  }, [tenantSlug]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setRoleSelectError('');
    setLoading(true);

    try {
      const outcome = await login(email, password, tenantSlug || undefined);
      if (outcome.requiresRoleSelection && outcome.selectionToken) {
        setSelectionToken(outcome.selectionToken);
        setRoleContexts(outcome.contexts || []);
        setRoleModalOpen(true);
        return;
      }
      navigate('/');
    } catch (err: any) {
      setError(
        err.response?.data?.error?.message ||
          err.response?.data?.message ||
          t('auth.authFailedFallback'),
      );
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmRoleContext = async (contextKey: string) => {
    if (!selectionToken) return;
    setRoleSelectError('');
    setRoleSelectLoading(true);
    try {
      await selectRoleContext(selectionToken, contextKey);
      setRoleModalOpen(false);
      navigate('/');
    } catch (err: any) {
      setRoleSelectError(
        err.response?.data?.error?.message ||
          err.response?.data?.message ||
          t('auth.roleSelect.sessionExpiredError', 'Your role selection session expired. Please sign in again.'),
      );
    } finally {
      setRoleSelectLoading(false);
    }
  };

  // Unknown organization portal screen
  if (tenantNotFound && tenantSlug) {
    return (
      <AuthLayout singleColumn>
        <div className="flex flex-col items-center text-center py-2">
          <IconWell
            icon="domain_disabled"
            variant="rose"
            size="lg"
            iconSize="xl"
            className="mb-4"
          />

          <h1 className="font-display text-headline-lg text-light-on-surface tracking-tight mb-2">
            {t('auth.orgNotFoundTitle')}
          </h1>

          <p className="font-body text-body-md text-light-on-surface-variant leading-relaxed mb-5">
            {t('auth.orgNotFoundPrefix')}{' '}
            <code className="px-2 py-0.5 rounded-sm bg-stage-rose-bg border border-stage-rose-border text-stage-rose-text font-mono text-mono-md font-semibold">
              {tenantSlug}
            </code>{' '}
            {t('auth.orgNotFoundSuffix')}
          </p>

          <a
            href={window.location.origin.replace(`${tenantSlug}.`, '') + '/login'}
            className="ui-btn-primary w-full min-h-[44px] no-underline"
          >
            <AppIcon name="arrow_back" size="md" />
            <span>{t('auth.goToPlatformLogin')}</span>
          </a>
        </div>
      </AuthLayout>
    );
  }

  const brandDisplayName = tenantInfo?.name
    ? tenantInfo.name
    : isPlatform
    ? t('auth.platformAdminBrand')
    : undefined;

  const platformBrandIcon = isPlatform ? (
    <div className="w-11 h-11 rounded-xl bg-stage-amber-bg border border-stage-amber-border text-stage-amber-text flex items-center justify-center shadow-bento shrink-0">
      <ShieldCheck size={22} />
    </div>
  ) : undefined;

  const activeScopeBadge = tenantSlug
    ? `${tenantSlug}.portal`
    : isPlatform
    ? t('auth.platformScopeLabel')
    : t('auth.tenantPortalBadge');

  return (
    <AuthLayout
      variant="login"
      brandName={brandDisplayName}
      brandLogoUrl={tenantInfo?.logoUrl}
      brandIcon={platformBrandIcon}
      portalBadge={activeScopeBadge}
    >
      {/* Top Form Header */}
      <div className="mb-6">
        <div className="flex items-center justify-between gap-2 mb-3">
          <StageBadge
            variant={isPlatform ? 'amber' : 'blue'}
            showDot
            mono={Boolean(tenantSlug)}
            size="sm"
          >
            {activeScopeBadge}
          </StageBadge>
        </div>

        <h1 className="font-display text-[24px] leading-tight font-bold text-light-on-surface tracking-tight">
          {isPlatform ? t('auth.platformLoginTitle') : t('auth.welcomeBack')}
        </h1>
        <p className="font-body text-body-sm text-light-on-surface-variant mt-1.5">
          {isPlatform ? t('auth.platformLoginSubtitle') : t('auth.signInToContinue')}
        </p>
      </div>

      {/* Inline Authentication Error */}
      {error && (
        <AlertBanner
          variant="rose"
          message={error}
          onDismiss={() => setError('')}
          className="mb-5"
        />
      )}

      {/* Clean Interactive Credentials Form */}
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label
            htmlFor="login-email"
            className="block font-label text-label-md font-semibold text-light-on-surface mb-1.5"
          >
            {t('auth.emailAddressLabel')}
          </label>
          <input
            id="login-email"
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder={t('auth.emailPlaceholder')}
            className="ui-input min-h-[44px] px-3.5 text-body-md"
          />
        </div>

        <div>
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <label
              htmlFor="login-password"
              className="font-label text-label-md font-semibold text-light-on-surface"
            >
              {t('auth.passwordLabel')}
            </label>
            <Link
              to="/forgot-password"
              className="font-label text-label-md font-medium text-light-primary hover:underline inline-flex items-center"
            >
              {t('auth.forgotPassword')}
            </Link>
          </div>

          <div className="relative">
            <input
              id="login-password"
              type={showPassword ? 'text' : 'password'}
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="ui-input min-h-[44px] pl-3.5 pr-11 text-body-md"
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={
                showPassword ? t('auth.hidePassword') : t('auth.showPassword')
              }
              title={showPassword ? t('auth.hidePassword') : t('auth.showPassword')}
              className="absolute inset-y-0 right-1 flex items-center justify-center w-10 text-light-on-surface-variant hover:text-light-on-surface rounded-md transition-colors"
            >
              {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>
        </div>

        <div className="pt-2">
          <button
            type="submit"
            disabled={loading}
            className="w-full min-h-[44px] px-4 py-2.5 rounded-md font-label text-label-lg font-semibold text-white inline-flex items-center justify-center gap-2 shadow-bento transition-all duration-150 hover:opacity-95 hover:-translate-y-0.5 active:translate-y-0 disabled:opacity-55 disabled:cursor-not-allowed disabled:transform-none focus:outline-none focus-visible:ring-2 focus-visible:ring-light-primary/40"
            style={{
              background: 'linear-gradient(135deg, #2563EB 0%, #1D4ED8 100%)',
            }}
          >
            {loading ? (
              <>
                <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                <span>{t('auth.signingIn')}</span>
              </>
            ) : (
              <>
                <LogIn size={16} />
                <span>{t('auth.signInBtn')}</span>
              </>
            )}
          </button>
        </div>
      </form>

      <RoleSelectionModal
        isOpen={roleModalOpen}
        onClose={() => {
          setRoleModalOpen(false);
          setSelectionToken('');
          setRoleContexts([]);
          setRoleSelectError('');
        }}
        contexts={roleContexts}
        mode="login"
        submitting={roleSelectLoading}
        error={roleSelectError}
        onConfirm={handleConfirmRoleContext}
      />
    </AuthLayout>
  );
};
