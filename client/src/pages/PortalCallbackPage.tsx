import React, { useEffect, useState, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeft } from 'lucide-react';
import api from '../services/api';
import { useToast } from '../core/context/ToastContext';
import { getPlatformRootUrl, getTenantSlug } from '../core/utils/tenantContext';
import { AuthLayout } from '../components/auth/AuthLayout';
import { AlertBanner } from '../components/ui/AlertBanner';
import { IconWell, StageBadge } from '../components/ui/StageBadge';

export const PortalCallbackPage: React.FC = () => {
  const { t } = useTranslation();
  const [searchParams] = useSearchParams();
  const toast = useToast();
  const hasExchangedRef = useRef(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const token = searchParams.get('token');
  const tenantSlug = getTenantSlug();

  useEffect(() => {
    if (!token) {
      setErrorMessage(t('tenants.portalExchangeFailed'));
      return;
    }

    if (hasExchangedRef.current) return;
    hasExchangedRef.current = true;

    async function exchangeToken() {
      try {
        const res = await api.post('/auth/exchange-portal-token', { token });
        const { accessToken, refreshToken, tenant } = res.data;

        if (accessToken) {
          localStorage.setItem('access_token', accessToken);
        }
        if (refreshToken) {
          localStorage.setItem('refresh_token', refreshToken);
        }
        if (tenant?.slug) {
          localStorage.setItem('active_tenant_slug', tenant.slug);
        }
        localStorage.setItem('is_impersonating', 'true');
        localStorage.setItem('ud_last_activity', String(Date.now()));

        toast.success(
          t('tenants.portalLoginSuccess', { name: tenant?.name || tenant?.slug || '' }),
        );
        window.location.href = '/';
      } catch (err: any) {
        const backendMsg = err.response?.data?.message;
        setErrorMessage(backendMsg || t('tenants.portalExchangeFailed'));
      }
    }

    exchangeToken();
  }, [token, t, toast]);

  const handleReturnToPlatform = () => {
    window.location.href = getPlatformRootUrl('tenants');
  };

  return (
    <AuthLayout
      variant="portal"
      brandName={tenantSlug || undefined}
      portalBadge={tenantSlug ? `${tenantSlug}.portal` : t('auth.portalShowcaseEyebrow')}
    >
      <div className="flex flex-col items-center text-center py-3">
        {errorMessage ? (
          <>
            <IconWell
              icon="gpp_bad"
              variant="rose"
              size="lg"
              iconSize="xl"
              className="mb-4"
            />

            <h1 className="font-display text-[22px] leading-tight font-bold text-light-on-surface tracking-tight mb-2">
              {t('auth.portalAccessFailedTitle')}
            </h1>

            <p className="font-body text-body-sm text-light-on-surface-variant mb-4">
              {t('auth.portalAccessFailedSubtitle')}
            </p>

            <AlertBanner
              variant="rose"
              message={errorMessage}
              className="w-full text-left mb-5"
            />

            <button
              type="button"
              onClick={handleReturnToPlatform}
              className="ui-btn-primary w-full min-h-[44px] font-semibold"
            >
              <ArrowLeft size={16} />
              <span>{t('auth.returnToPlatformBtn')}</span>
            </button>
          </>
        ) : (
          <>
            <div className="relative mb-5">
              <IconWell
                icon="verified_user"
                variant="blue"
                size="lg"
                iconSize="xl"
                className="w-14 h-14 rounded-xl"
              />
              <span className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full bg-pure-surface border border-hairline-border flex items-center justify-center shadow-sm">
                <span className="w-3.5 h-3.5 border-2 border-light-primary/25 border-t-light-primary rounded-full animate-spin" />
              </span>
            </div>

            <h1 className="font-display text-[22px] leading-tight font-bold text-light-on-surface tracking-tight mb-2">
              {t('auth.portalAuthenticatingTitle')}
            </h1>

            <p className="font-body text-body-sm text-light-on-surface-variant leading-relaxed mb-4">
              {t('auth.portalAuthenticatingSubtitle')}
            </p>

            {tenantSlug && (
              <StageBadge variant="blue" showDot mono size="md">
                {tenantSlug}.portal
              </StageBadge>
            )}
          </>
        )}
      </div>
    </AuthLayout>
  );
};
