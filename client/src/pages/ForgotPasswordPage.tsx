import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, Send } from 'lucide-react';
import api from '../services/api';
import { getTenantSlug } from '../core/utils/tenantContext';
import { AuthLayout } from '../components/auth/AuthLayout';
import { AlertBanner } from '../components/ui/AlertBanner';
import { IconWell, StageBadge } from '../components/ui/StageBadge';

export const ForgotPasswordPage: React.FC = () => {
  const { i18n, t } = useTranslation();
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState('');
  const tenantSlug = getTenantSlug();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      await api.post('/auth/forgot-password', { email, locale: i18n.language });
      setSubmitted(true);
    } catch (err: any) {
      setError(
        err.response?.data?.error?.message ||
          err.response?.data?.message ||
          t('auth.forgotPasswordErrorFallback'),
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout
      variant="recovery"
      portalBadge={tenantSlug ? `${tenantSlug}.portal` : t('auth.recoveryShowcaseEyebrow')}
    >
      {submitted ? (
        <div className="flex flex-col items-center text-center py-2">
          <IconWell
            icon="mark_email_read"
            variant="emerald"
            size="lg"
            iconSize="xl"
            className="mb-4"
          />

          <h1 className="font-display text-[22px] leading-tight font-bold text-light-on-surface tracking-tight mb-2">
            {t('auth.checkEmailTitle')}
          </h1>

          <p className="font-body text-body-sm text-light-on-surface-variant leading-relaxed mb-5">
            {t('auth.resetLinkSentPrefix')}{' '}
            <span className="font-semibold text-light-on-surface break-all">{email}</span>
            {t('auth.resetLinkSentSuffix')}
          </p>

          <AlertBanner
            variant="blue"
            icon="schedule"
            message={t('auth.resetLinkExpiryNote')}
            className="w-full text-left mb-5"
          />

          <Link to="/login" className="ui-btn-secondary w-full min-h-[44px] no-underline">
            <ArrowLeft size={16} />
            <span>{t('auth.backToLogin')}</span>
          </Link>
        </div>
      ) : (
        <div>
          <div className="mb-6">
            <div className="mb-3">
              <StageBadge variant="blue" showDot size="sm">
                {t('auth.recoveryShowcaseEyebrow')}
              </StageBadge>
            </div>
            <h1 className="font-display text-[24px] leading-tight font-bold text-light-on-surface tracking-tight">
              {t('auth.forgotPasswordTitle')}
            </h1>
            <p className="font-body text-body-sm text-light-on-surface-variant mt-1.5 leading-relaxed">
              {t('auth.forgotPasswordSubtitle')}
            </p>
          </div>

          {error && (
            <AlertBanner
              variant="rose"
              message={error}
              onDismiss={() => setError('')}
              className="mb-5"
            />
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="forgot-email"
                className="block font-label text-label-md font-semibold text-light-on-surface mb-1.5"
              >
                {t('auth.emailAddressLabel')}
              </label>
              <input
                id="forgot-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={t('auth.emailPlaceholder')}
                className="ui-input min-h-[44px] px-3.5 text-body-md"
              />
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
                    <span>{t('auth.sendingResetLink')}</span>
                  </>
                ) : (
                  <>
                    <Send size={15} />
                    <span>{t('auth.sendResetLinkBtn')}</span>
                  </>
                )}
              </button>
            </div>
          </form>

          <div className="mt-5 pt-4 border-t border-hairline-border text-center">
            <Link
              to="/login"
              className="inline-flex items-center justify-center gap-1.5 min-h-[36px] px-3 font-label text-label-md font-medium text-light-on-surface-variant hover:text-light-primary transition-colors no-underline"
            >
              <ArrowLeft size={14} />
              <span>{t('auth.backToLogin')}</span>
            </Link>
          </div>
        </div>
      )}
    </AuthLayout>
  );
};
