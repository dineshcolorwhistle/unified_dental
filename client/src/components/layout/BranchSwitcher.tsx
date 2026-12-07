import React, { useState, useRef, useEffect } from 'react';
import { useAuth } from '../../core/context/AuthContext';
import { useModule } from '../../core/context/ModuleContext';
import { useTranslation } from 'react-i18next';
import { AppIcon } from '../ui/AppIcon';

export const BranchSwitcher: React.FC = () => {
  const { user, switchBranch, isTenantAdmin } = useAuth();
  const { activeModuleMode } = useModule();
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, []);

  if (!isTenantAdmin || !user || !user.activeTenant) {
    return null;
  }

  const allBranches = user.availableBranches || [];
  const branches = allBranches.filter((b) => {
    if (activeModuleMode === 'PLATFORM') return true;
    return (b.moduleKey || 'CLINIC').toUpperCase() === activeModuleMode;
  });

  const isAllSelected = !user.activeBranchId || user.activeBranchId === 'all';
  const activeBranch = isAllSelected ? null : branches.find((b) => b.id === user.activeBranchId);

  return (
    <div className="relative" ref={dropdownRef}>
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={t('header.activeBranch')}
        aria-expanded={open}
        aria-haspopup="listbox"
        className="inline-flex items-center gap-2 min-h-[36px] px-3 py-1.5 rounded-full border border-hairline-border bg-light-surface text-light-on-surface hover:bg-slate-well font-label text-label-md font-semibold transition-colors duration-state-change"
      >
        <AppIcon
          name={isAllSelected ? 'layers' : 'apartment'}
          size="sm"
          className="text-light-primary"
        />
        <span className="hidden md:inline max-w-[140px] truncate">
          {isAllSelected
            ? t('header.allBranches')
            : activeBranch?.name || t('header.selectBranch')}
        </span>
        <span className="px-1.5 py-0.5 rounded-full bg-light-primary-container text-light-on-primary-container font-mono text-[10px] font-semibold">
          {isAllSelected ? t('header.allBranchesBadge') : activeBranch?.code || 'BR'}
        </span>
        <AppIcon
          name="expand_more"
          size="xs"
          className={`text-light-on-surface-variant transition-transform duration-state-change ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {open && (
        <div
          role="listbox"
          className="absolute top-[calc(100%+8px)] right-0 w-64 max-w-[calc(100vw-24px)] bg-bento-dropdown rounded-xl border border-hairline-border shadow-bento-lg p-1.5 z-[1100]"
        >
          <div className="px-2.5 py-1.5 font-label text-[10px] font-semibold uppercase tracking-wider text-light-on-surface-variant">
            {t('header.activeBranch')}
          </div>

          <button
            type="button"
            role="option"
            aria-selected={isAllSelected}
            onClick={() => {
              switchBranch('all');
              setOpen(false);
            }}
            className={`w-full flex items-center justify-between gap-2 min-h-[40px] px-2.5 py-2 rounded-md text-left transition-colors mb-1 ${
              isAllSelected
                ? 'bg-light-primary-container text-light-on-primary-container font-semibold'
                : 'text-light-on-surface hover:bg-slate-well font-medium'
            }`}
          >
            <span className="flex items-center gap-2 min-w-0">
              <AppIcon
                name="layers"
                size="md"
                className={isAllSelected ? 'text-light-primary' : 'text-light-on-surface-variant'}
              />
              <span className="min-w-0">
                <span className="block text-body-sm truncate">{t('header.allBranches')}</span>
                <span className="block text-[11px] text-light-on-surface-variant truncate">
                  {t('dashboard.allBranchesSelected')}
                </span>
              </span>
            </span>
            {isAllSelected && <AppIcon name="check" size="sm" className="text-light-primary" />}
          </button>

          {branches.length > 0 && <div className="my-1 border-t border-hairline-border" />}

          <div className="max-h-60 overflow-y-auto space-y-0.5">
            {branches.map((b) => {
              const isActive = !isAllSelected && b.id === activeBranch?.id;
              return (
                <button
                  key={b.id}
                  type="button"
                  role="option"
                  aria-selected={isActive}
                  onClick={() => {
                    switchBranch(b.id);
                    setOpen(false);
                  }}
                  className={`w-full flex items-center justify-between gap-2 min-h-[38px] px-2.5 py-1.5 rounded-md text-left transition-colors ${
                    isActive
                      ? 'bg-light-primary-container text-light-on-primary-container font-semibold'
                      : 'text-light-on-surface hover:bg-slate-well'
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <AppIcon
                      name="apartment"
                      size="md"
                      className={isActive ? 'text-light-primary' : 'text-light-on-surface-variant'}
                    />
                    <span className="min-w-0">
                      <span className="block text-body-sm truncate">{b.name}</span>
                      {b.code && (
                        <span className="block font-mono text-[10px] text-light-on-surface-variant">
                          {b.code}
                        </span>
                      )}
                    </span>
                  </span>
                  {isActive && <AppIcon name="check" size="sm" className="text-light-primary" />}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
