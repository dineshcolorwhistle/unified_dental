import React, { useState, useEffect, useRef } from 'react';
import { Link, useSearchParams, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, Check, Eye, EyeOff, LogIn } from 'lucide-react';
import api from '../services/api';
import { getTenantSlug } from '../core/utils/tenantContext';
import { AuthLayout } from '../components/auth/AuthLayout';
import { AlertBanner } from '../components/ui/AlertBanner';
import { AppIcon } from '../components/ui/AppIcon';
import { IconWell, StageBadge } from '../components/ui/StageBadge';

export const ResetPasswordPage: React.FC = () => {
  const { t } = useTranslation();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const token = searchParams.get('token') || '';
  const tenantSlug = getTenantSlug();

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);
  const redirectTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (redirectTimerRef.current) {
        window.clearTimeout(redirectTimerRef.current);
      }
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (newPassword !== confirmPassword) {
      setError(t('auth.passwordsMismatchError'));
      return;
    }

    if (newPassword.length < 6) {
      setError(t('auth.passwordMinLengthError'));
      return;
    }

    setLoading(true);

    try {
      await api.post('/auth/reset-password', { token, newPassword });
      setSuccess(true);
      redirectTimerRef.current = window.setTimeout(() => navigate('/login'), 3000);
    } catch (err: any) {
      setError(
        err.response?.data?.error?.message ||
          err.response?.data?.message ||
          t('auth.resetPasswordFailedFallback'),
      );
    } finally {
      setLoading(false);
    }
  };

  const hasNoToken = !token;
  const passwordsMismatch = Boolean(confirmPassword && newPassword !== confirmPassword);

  return (
    <AuthLayout
      variant="recovery"
      portalBadge={tenantSlug ? `${tenantSlug}.portal` : t('auth.recoveryShowcaseEyebrow')}
    >
      {hasNoToken ? (
        <div className="flex flex-col items-center text-center py-2">
          <IconWell icon="link_off" variant="rose" size="lg" iconSize="xl" className="mb-4" />

          <h1 className="font-display text-[22px] leading-tight font-bold text-light-on-surface tracking-tight mb-2">
            {t('auth.invalidResetLinkTitle')}
          </h1>

          <p className="font-body text-body-sm text-light-on-surface-variant leading-relaxed mb-6">
            {t('auth.invalidResetLinkDesc')}
          </p>

          <div className="w-full space-y-2.5">
            <Link
              to="/forgot-password"
              className="ui-btn-primary w-full min-h-[44px] font-semibold no-underline"
            >
              <span>{t('auth.requestNewResetLink')}</span>
            </Link>

            <Link
              to="/login"
              className="ui-btn-secondary w-full min-h-[44px] no-underline"
            >
              <ArrowLeft size={16} />
              <span>{t('auth.backToLogin')}</span>
            </Link>
          </div>
        </div>
      ) : success ? (
        <div className="flex flex-col items-center text-center py-2">
          <IconWell
            icon="check_circle"
            variant="emerald"
            size="lg"
            iconSize="xl"
            className="mb-4"
          />

          <h1 className="font-display text-[22px] leading-tight font-bold text-light-on-surface tracking-tight mb-2">
            {t('auth.passwordResetSuccessTitle')}
          </h1>

          <p className="font-body text-body-sm text-light-on-surface-variant leading-relaxed mb-6">
            {t('auth.passwordResetSuccessDesc')}
          </p>

          <Link
            to="/login"
            className="ui-btn-primary w-full min-h-[44px] font-semibold no-underline"
          >
            <LogIn size={16} />
            <span>{t('auth.signInNowBtn')}</span>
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
              {t('auth.setNewPasswordTitle')}
            </h1>
            <p className="font-body text-body-sm text-light-on-surface-variant mt-1.5">
              {t('auth.setNewPasswordSubtitle')}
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
                htmlFor="reset-new-password"
                className="block font-label text-label-md font-semibold text-light-on-surface mb-1.5"
              >
                {t('auth.newPasswordLabel')}
              </label>
              <div className="relative">
                <input
                  id="reset-new-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder={t('auth.newPasswordPlaceholder')}
                  className="ui-input min-h-[44px] pl-3.5 pr-11 text-body-md"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={
                    showPassword ? t('auth.hidePassword') : t('auth.showPassword')
                  }
                  className="absolute inset-y-0 right-1 flex items-center justify-center w-10 text-light-on-surface-variant hover:text-light-on-surface rounded-md transition-colors"
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
              <p className="mt-1.5 font-body text-label-md text-light-on-surface-variant">
                {t('auth.passwordMinLengthHint')}
              </p>
            </div>

            <div>
              <label
                htmlFor="reset-confirm-password"
                className="block font-label text-label-md font-semibold text-light-on-surface mb-1.5"
              >
                {t('auth.confirmPasswordLabel')}
              </label>
              <div className="relative">
                <input
                  id="reset-confirm-password"
                  type={showConfirm ? 'text' : 'password'}
                  required
                  minLength={6}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder={t('auth.confirmPasswordPlaceholder')}
                  className={`ui-input min-h-[44px] pl-3.5 pr-11 text-body-md ${
                    passwordsMismatch
                      ? '!border-stage-rose-border focus:!ring-stage-rose-border'
                      : ''
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setShowConfirm((prev) => !prev)}
                  aria-label={
                    showConfirm ? t('auth.hidePassword') : t('auth.showPassword')
                  }
                  className="absolute inset-y-0 right-1 flex items-center justify-center w-10 text-light-on-surface-variant hover:text-light-on-surface rounded-md transition-colors"
                >
                  {showConfirm ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
              {passwordsMismatch && (
                <p className="mt-1.5 font-label text-label-md font-medium text-stage-rose-text flex items-center gap-1">
                  <AppIcon name="error" size="sm" />
                  <span>{t('auth.passwordsMismatchInline')}</span>
                </p>
              )}
            </div>

            <div className="pt-2">
              <button
                type="submit"
                disabled={loading || passwordsMismatch}
                className="w-full min-h-[44px] px-4 py-2.5 rounded-md font-label text-label-lg font-semibold text-white inline-flex items-center justify-center gap-2 shadow-bento transition-all duration-150 hover:opacity-95 hover:-translate-y-0.5 active:translate-y-0 disabled:opacity-55 disabled:cursor-not-allowed disabled:transform-none focus:outline-none focus-visible:ring-2 focus-visible:ring-light-primary/40"
                style={{
                  background: 'linear-gradient(135deg, #2563EB 0%, #1D4ED8 100%)',
                }}
              >
                {loading ? (
                  <>
                    <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    <span>{t('auth.resettingPassword')}</span>
                  </>
                ) : (
                  <>
                    <Check size={16} />
                    <span>{t('auth.resetPasswordBtn')}</span>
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
