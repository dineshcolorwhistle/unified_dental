import React, { useState, useRef, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { AppIcon } from '../ui/AppIcon';

interface LanguageSwitcherProps {
  variant?: 'app' | 'dark';
  compact?: boolean;
}

const LANGUAGES = [
  { code: 'en', label: 'English', short: 'EN' },
  { code: 'es', label: 'Español', short: 'ES' },
];

export const LanguageSwitcher: React.FC<LanguageSwitcherProps> = ({
  variant = 'app',
  compact = false,
}) => {
  const { i18n } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const currentLang = i18n.language?.startsWith('es') ? 'es' : 'en';
  const activeLangObj = LANGUAGES.find((l) => l.code === currentLang) || LANGUAGES[0];

  const handleSelectLanguage = (code: string) => {
    i18n.changeLanguage(code);
    localStorage.setItem('i18nextLng', code);
    sessionStorage.setItem('public_qr_lang', code);
    setIsOpen(false);
  };

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    };

    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      document.addEventListener('keydown', handleKeyDown);
    }

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const isForcedDark = variant === 'dark';

  return (
    <div ref={containerRef} className="relative inline-block">
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        title="Select Language / Seleccionar Idioma"
        aria-expanded={isOpen}
        aria-haspopup="listbox"
        className={`inline-flex items-center gap-1.5 min-h-[36px] ${
          compact ? 'px-2.5 py-1' : 'px-3 py-1.5'
        } rounded-full border font-label text-label-md font-medium whitespace-nowrap transition-colors duration-state-change ${
          isForcedDark
            ? 'bg-slate-800/80 border-slate-700 text-slate-100 hover:bg-slate-700/80'
            : 'border-hairline-border bg-light-surface text-light-on-surface-variant hover:text-light-on-surface hover:bg-slate-well'
        }`}
      >
        <AppIcon
          name="language"
          size="sm"
          className={isForcedDark ? 'text-sky-400' : 'text-light-primary'}
        />
        <span className="font-semibold tracking-wide">
          {compact ? activeLangObj.short : `${activeLangObj.short}`}
        </span>
        <AppIcon
          name="expand_more"
          size="xs"
          className={`transition-transform duration-state-change ${isOpen ? 'rotate-180' : ''}`}
        />
      </button>

      {isOpen && (
        <div
          role="listbox"
          className={`absolute top-[calc(100%+6px)] right-0 z-[1100] min-w-[160px] rounded-xl border p-1.5 shadow-bento-lg ${
            isForcedDark
              ? 'bg-[#141C2F] border-[#1E2A42] text-slate-100'
              : 'bg-bento-dropdown border-hairline-border text-light-on-surface'
          }`}
        >
          <div className="px-2.5 py-1.5 font-label text-[10px] font-semibold uppercase tracking-wider text-light-on-surface-variant border-b border-hairline-border mb-1">
            {currentLang === 'es' ? 'Idioma' : 'Language'}
          </div>

          {LANGUAGES.map((lang) => {
            const isSelected = lang.code === currentLang;
            return (
              <button
                key={lang.code}
                type="button"
                role="option"
                aria-selected={isSelected}
                onClick={() => handleSelectLanguage(lang.code)}
                className={`w-full flex items-center justify-between gap-2 min-h-[36px] px-2.5 py-1.5 rounded-md font-label text-body-sm transition-colors text-left ${
                  isSelected
                    ? 'bg-light-primary-container text-light-on-primary-container font-semibold'
                    : isForcedDark
                    ? 'text-slate-200 hover:bg-slate-800/70'
                    : 'text-light-on-surface hover:bg-slate-well font-medium'
                }`}
              >
                <span className="flex items-center gap-2">
                  <span className="inline-flex items-center justify-center w-6 h-[18px] rounded-sm font-mono text-[10px] font-bold bg-stage-slate-bg border border-hairline-border text-light-on-surface-variant">
                    {lang.short}
                  </span>
                  <span>{lang.label}</span>
                </span>

                {isSelected && <AppIcon name="check" size="sm" className="text-light-primary" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
