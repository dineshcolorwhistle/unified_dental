import React from 'react';
import { useTheme } from '../../core/context/ThemeContext';
import { useTranslation } from 'react-i18next';
import { AppIcon } from '../ui/AppIcon';

interface ThemeSwitcherProps {
  variant?: 'icon' | 'pill';
}

export const ThemeSwitcher: React.FC<ThemeSwitcherProps> = ({ variant = 'icon' }) => {
  const { toggleTheme, isDark } = useTheme();
  const { t } = useTranslation();

  const tooltipText = isDark ? t('header.switchToLight') : t('header.switchToDark');

  if (variant === 'pill') {
    return (
      <button
        type="button"
        onClick={toggleTheme}
        title={tooltipText}
        aria-label={tooltipText}
        className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-full border border-hairline-border bg-light-surface text-light-on-surface hover:bg-slate-well font-label text-label-md font-medium transition-colors duration-state-change"
      >
        <AppIcon
          name={isDark ? 'light_mode' : 'dark_mode'}
          size="sm"
          className={isDark ? 'text-amber-400' : 'text-light-on-surface-variant'}
        />
        <span>{isDark ? t('header.themeDark') : t('header.themeLight')}</span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={toggleTheme}
      title={tooltipText}
      aria-label={tooltipText}
      className="w-9 h-9 rounded-full border border-hairline-border bg-light-surface text-light-on-surface-variant hover:bg-slate-well hover:text-light-on-surface flex items-center justify-center transition-colors duration-state-change shrink-0"
    >
      <AppIcon
        name={isDark ? 'light_mode' : 'dark_mode'}
        size="lg"
        className={isDark ? 'text-amber-400' : ''}
      />
    </button>
  );
};
