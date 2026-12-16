import React from 'react';
import { useTranslation } from 'react-i18next';
import { Activity, Building2, KeyRound, Lock, QrCode, ShieldCheck } from 'lucide-react';
import { ToothIcon } from '../common/ToothIcon';
import { ThemeSwitcher } from '../layout/ThemeSwitcher';

export type AuthShowcaseVariant = 'login' | 'recovery' | 'portal' | 'registration';

export interface AuthLayoutProps {
  children: React.ReactNode;
  brandName?: string;
  brandLogoUrl?: string | null;
  brandIcon?: React.ReactNode;
  portalBadge?: string;
  variant?: AuthShowcaseVariant;
  singleColumn?: boolean;
}

export const AuthLayout: React.FC<AuthLayoutProps> = ({
  children,
  brandName,
  brandLogoUrl,
  brandIcon,
  portalBadge,
  variant = 'login',
  singleColumn = false,
}) => {
  const { i18n, t } = useTranslation();
  const currentLang = i18n.language?.startsWith('es') ? 'es' : 'en';

  const handleLanguageChange = (code: 'en' | 'es') => {
    i18n.changeLanguage(code);
    localStorage.setItem('i18nextLng', code);
    sessionStorage.setItem('public_qr_lang', code);
  };

  const renderBrandSquare = (darkPanel = false) => {
    if (brandLogoUrl) {
      return (
        <div
          className={`w-11 h-11 rounded-xl p-1 flex items-center justify-center overflow-hidden shrink-0 ${
            darkPanel
              ? 'bg-white/95 border border-white/20 shadow-lg'
              : 'bg-pure-surface border border-hairline-border shadow-bento'
          }`}
        >
          <img
            src={brandLogoUrl}
            alt={brandName || 'Organization Logo'}
            className="w-full h-full object-contain rounded-lg"
          />
        </div>
      );
    }

    if (brandIcon) {
      return brandIcon;
    }

    return (
      <div
        className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
          darkPanel
            ? 'bg-gradient-to-br from-[#3B82F6] to-[#1D4ED8] text-white shadow-lg shadow-blue-500/25 border border-white/15'
            : 'bg-light-primary text-white shadow-bento'
        }`}
      >
        <ToothIcon size={22} color="#ffffff" />
      </div>
    );
  };

  return (
    <div className="relative min-h-screen w-full overflow-x-clip bg-ice-canvas text-light-on-surface flex flex-col px-4 py-5 sm:px-8 sm:py-6">
      {/* Subtle Precision Dot Matrix Canvas Overlay */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 opacity-45 dark:opacity-25"
        style={{
          backgroundImage:
            'radial-gradient(rgba(148, 163, 184, 0.35) 1px, transparent 1px)',
          backgroundSize: '24px 24px',
        }}
      />

      {/* Atmospheric Corner Bokeh Washes */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
        <div
          className="absolute -top-28 -right-24 w-[480px] h-[480px] rounded-full blur-3xl opacity-85 dark:opacity-45"
          style={{
            background:
              'radial-gradient(closest-side, rgba(var(--ui-primary-rgb), 0.18), transparent)',
          }}
        />
        <div
          className="absolute -bottom-32 -left-24 w-[480px] h-[480px] rounded-full blur-3xl opacity-80 dark:opacity-45"
          style={{
            background:
              'radial-gradient(closest-side, rgba(var(--ui-primary-rgb), 0.16), transparent)',
          }}
        />
      </div>

      {/* Top-Right Utility Controls Only (Zero DentalOS Pill) */}
      <header className="relative z-20 w-full max-w-6xl mx-auto flex items-center justify-end">
        <div className="inline-flex items-center gap-2.5 bg-pure-surface/85 backdrop-blur-md border border-hairline-border rounded-full pl-1.5 pr-3 py-1 shadow-bento">
          <ThemeSwitcher variant="icon" />

          <span className="w-px h-4 bg-hairline-border" aria-hidden="true" />

          <div role="group" aria-label="Language switcher" className="inline-flex items-center gap-0.5">
            <button
              type="button"
              onClick={() => handleLanguageChange('en')}
              className={`min-h-[32px] px-2 rounded-full font-label text-label-md transition-colors ${
                currentLang === 'en'
                  ? 'bg-slate-well font-bold text-light-on-surface'
                  : 'font-medium text-light-on-surface-variant hover:text-light-on-surface'
              }`}
            >
              EN
            </button>
            <button
              type="button"
              onClick={() => handleLanguageChange('es')}
              className={`min-h-[32px] px-2 rounded-full font-label text-label-md transition-colors ${
                currentLang === 'es'
                  ? 'bg-slate-well font-bold text-light-on-surface'
                  : 'font-medium text-light-on-surface-variant hover:text-light-on-surface'
              }`}
            >
              ES
            </button>
          </div>
        </div>
      </header>

      {/* Main Centered Architectural Showcase */}
      <main className="relative z-10 w-full flex-1 flex flex-col items-center justify-center py-5 sm:py-8">
        {singleColumn ? (
          <div className="w-full max-w-[420px] mx-auto">
            <div className="bg-pure-surface border border-hairline-border rounded-xl p-6 sm:p-7 shadow-bento-lg">
              {children}
            </div>
          </div>
        ) : (
          <div className="w-full max-w-[440px] lg:max-w-[940px] xl:max-w-[980px] mx-auto">
            {/* Mobile / Tablet Compact Identity Header (Visible < lg) */}
            <div className="flex flex-col items-center mb-5 lg:hidden">
              {renderBrandSquare(false)}
              {brandName && (
                <h2 className="mt-2.5 font-display text-[20px] font-bold tracking-tight text-light-on-surface text-center">
                  {brandName}
                </h2>
              )}
            </div>

            {/* Unified Split-Bento Floating Shell */}
            <div className="grid grid-cols-1 lg:grid-cols-12 rounded-xl overflow-hidden bg-pure-surface border border-hairline-border shadow-bento-lg">
              {/* LEFT PANEL: Deep Clinical Navy Architectural Showcase (Desktop lg+) */}
              <aside className="hidden lg:flex lg:col-span-6 relative flex-col justify-between p-7 xl:p-8 bg-[#0A1329] text-white overflow-hidden select-none">
                {/* Ambient Sapphire Gradient Mesh */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -top-24 -left-20 w-72 h-72 rounded-full blur-3xl opacity-70"
                  style={{
                    background:
                      'radial-gradient(closest-side, rgba(36, 100, 236, 0.48), transparent)',
                  }}
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -bottom-24 -right-16 w-80 h-80 rounded-full blur-3xl opacity-60"
                  style={{
                    background:
                      'radial-gradient(closest-side, rgba(14, 165, 233, 0.25), transparent)',
                  }}
                />

                {/* Precision Geometric Contour & CAD Dental Wireframe Art */}
                <svg
                  aria-hidden="true"
                  viewBox="0 0 360 360"
                  fill="none"
                  className="pointer-events-none absolute -bottom-14 -right-14 w-72 h-72 text-white/[0.06]"
                >
                  <circle cx="180" cy="180" r="158" stroke="currentColor" strokeWidth="1" strokeDasharray="4 6" />
                  <circle cx="180" cy="180" r="118" stroke="currentColor" strokeWidth="1" />
                  <circle cx="180" cy="180" r="76" stroke="currentColor" strokeWidth="0.9" strokeDasharray="3 4" />
                  <path
                    d="M140 128c-18 0-30 15-30 35 0 22 9 43 16 66 5 16 14 23 22 23 7 0 11-11 16-24 4-11 8-17 16-17s12 6 16 17c5 13 9 24 16 24 8 0 17-7 22-23 7-23 16-44 16-66 0-20-12-35-30-35-10 0-17 5-24 11-7 5-15 5-22 0-7-6-14-11-24-11Z"
                    stroke="currentColor"
                    strokeWidth="2"
                  />
                </svg>

                {/* Top Identity Row */}
                <div className="relative z-10 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    {renderBrandSquare(true)}
                    <div className="min-w-0">
                      <div className="font-display text-[17px] font-bold tracking-tight text-white truncate">
                        {brandName || t('auth.showcaseEyebrow')}
                      </div>
                      {portalBadge && (
                        <div className="inline-flex items-center gap-1.5 mt-0.5 text-[11px] font-mono text-sky-300/90">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                          <span className="truncate">{portalBadge}</span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Middle Editorial Hero */}
                <div className="relative z-10 my-6">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-blue-500/15 border border-blue-400/25 text-sky-300 font-label text-[11px] font-semibold uppercase tracking-wider mb-3.5">
                    {variant === 'recovery' ? (
                      <KeyRound size={12} />
                    ) : variant === 'portal' ? (
                      <ShieldCheck size={12} />
                    ) : variant === 'registration' ? (
                      <QrCode size={12} />
                    ) : (
                      <Activity size={12} />
                    )}
                    <span>
                      {variant === 'recovery'
                        ? t('auth.recoveryShowcaseEyebrow')
                        : variant === 'portal'
                        ? t('auth.portalShowcaseEyebrow')
                        : variant === 'registration'
                        ? t('auth.registrationShowcaseEyebrow')
                        : t('auth.showcaseEyebrow')}
                    </span>
                  </span>

                  <h2 className="font-display text-[26px] xl:text-[28px] leading-[1.2] font-bold tracking-tight text-white">
                    {variant === 'recovery' ? (
                      t('auth.recoveryShowcaseHeadline')
                    ) : variant === 'portal' ? (
                      t('auth.portalShowcaseHeadline')
                    ) : variant === 'registration' ? (
                      t('auth.registrationShowcaseHeadline')
                    ) : (
                      <>
                        {t('auth.showcaseHeadlinePrefix')}{' '}
                        <span className="bg-gradient-to-r from-sky-300 via-blue-300 to-indigo-300 bg-clip-text text-transparent">
                          {t('auth.showcaseHeadlineAccent')}
                        </span>
                      </>
                    )}
                  </h2>

                  <p className="mt-3 font-body text-[13px] leading-relaxed text-slate-300/85 max-w-md">
                    {variant === 'recovery'
                      ? t('auth.recoveryShowcaseDesc')
                      : variant === 'portal'
                      ? t('auth.portalShowcaseDesc')
                      : variant === 'registration'
                      ? t('auth.registrationShowcaseDesc')
                      : t('auth.showcaseDescription')}
                  </p>
                </div>

                {/* Bottom Frosted Bento Workflow Feature Cards */}
                <div className="relative z-10 space-y-2.5">
                  <div className="flex items-start gap-3 rounded-lg bg-white/[0.06] border border-white/10 px-3.5 py-2.5 backdrop-blur-sm">
                    <div className="w-8 h-8 rounded-md bg-blue-500/20 border border-blue-400/30 text-sky-300 flex items-center justify-center shrink-0 mt-0.5">
                      <QrCode size={15} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-label text-[12px] font-semibold text-white truncate">
                          {t('auth.showcaseFeature1Title')}
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-blue-500/20 text-sky-300 font-mono text-[10px] font-medium shrink-0">
                          {t('auth.showcaseFeature1Tag')}
                        </span>
                      </div>
                      <p className="font-body text-[11px] text-slate-300/80 mt-0.5 leading-snug">
                        {t('auth.showcaseFeature1Desc')}
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="rounded-lg bg-white/[0.05] border border-white/10 p-3 backdrop-blur-sm">
                      <div className="flex items-center justify-between gap-1 mb-1.5">
                        <div className="w-7 h-7 rounded-md bg-emerald-500/20 border border-emerald-400/30 text-emerald-300 flex items-center justify-center">
                          <Activity size={14} />
                        </div>
                        <span className="px-1.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 font-mono text-[10px] font-medium">
                          {t('auth.showcaseFeature2Tag')}
                        </span>
                      </div>
                      <div className="font-label text-[12px] font-semibold text-white leading-tight">
                        {t('auth.showcaseFeature2Title')}
                      </div>
                      <p className="font-body text-[11px] text-slate-300/75 mt-1 leading-snug">
                        {t('auth.showcaseFeature2Desc')}
                      </p>
                    </div>

                    <div className="rounded-lg bg-white/[0.05] border border-white/10 p-3 backdrop-blur-sm">
                      <div className="flex items-center justify-between gap-1 mb-1.5">
                        <div className="w-7 h-7 rounded-md bg-violet-500/20 border border-violet-400/30 text-violet-300 flex items-center justify-center">
                          <Building2 size={14} />
                        </div>
                        <span className="px-1.5 py-0.5 rounded-full bg-violet-500/15 text-violet-300 font-mono text-[10px] font-medium">
                          {t('auth.showcaseFeature3Tag')}
                        </span>
                      </div>
                      <div className="font-label text-[12px] font-semibold text-white leading-tight">
                        {t('auth.showcaseFeature3Title')}
                      </div>
                      <p className="font-body text-[11px] text-slate-300/75 mt-1 leading-snug">
                        {t('auth.showcaseFeature3Desc')}
                      </p>
                    </div>
                  </div>
                </div>
              </aside>

              {/* RIGHT PANEL: Crisp Elevated Clinical Form Card */}
              <section className="lg:col-span-6 p-6 sm:p-8 lg:p-9 flex flex-col justify-between bg-pure-surface">
                <div className="flex-1 flex flex-col justify-center">
                  {children}
                </div>

                {/* Subtle Bottom Security Bar inside Form Panel */}
                <div className="mt-7 pt-4 border-t border-hairline-border flex items-center justify-center gap-1.5 text-light-on-surface-variant">
                  <Lock size={12} className="shrink-0 opacity-75" />
                  <span className="font-body text-[11px]">
                    {t('auth.secureSessionNote')}
                  </span>
                </div>
              </section>
            </div>
          </div>
        )}

        <footer className="mt-5 text-center">
          <p className="font-body text-label-md text-light-on-surface-variant">
            © {new Date().getFullYear()} {t('auth.platformCopyright')}
          </p>
        </footer>
      </main>
    </div>
  );
};

export default AuthLayout;
