import React, { useState, useRef, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../core/context/AuthContext';
import { useToast } from '../../core/context/ToastContext';
import { useTranslation } from 'react-i18next';
import { LanguageSwitcher } from './LanguageSwitcher';
import { NotificationDropdown } from './NotificationDropdown';
import { ThemeSwitcher } from './ThemeSwitcher';
import { HeaderLiveClock } from './HeaderLiveClock';
import { RoleSelectionModal } from '../auth/RoleSelectionModal';
import { getPlatformRootUrl } from '../../core/utils/tenantContext';
import { getApiErrorMessage } from '../../core/utils/apiError';
import { AppIcon } from '../ui/AppIcon';

interface AppHeaderProps {
  activeModuleMode?: 'PLATFORM' | 'CLINIC' | 'LAB';
  onModuleModeChange?: (mode: 'PLATFORM' | 'CLINIC' | 'LAB') => void;
  onToggleSidebar?: () => void;
  onToggleMobileSidebar?: () => void;
  isSidebarCollapsed?: boolean;
}

function getUserInitials(name?: string): string {
  if (!name) return 'U';
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return `${words[0].charAt(0)}${words[1].charAt(0)}`.toUpperCase();
  }
  return words[0].slice(0, 2).toUpperCase();
}

export const AppHeader: React.FC<AppHeaderProps> = ({
  onToggleSidebar,
  onToggleMobileSidebar,
  isSidebarCollapsed = false,
}) => {
  const { user, logout, loggingOut, switchRoleContext } = useAuth();
  const { toast } = useToast();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const [profileOpen, setProfileOpen] = useState(false);
  const [switchRoleOpen, setSwitchRoleOpen] = useState(false);
  const [switchingRole, setSwitchingRole] = useState(false);
  const [switchRoleError, setSwitchRoleError] = useState('');
  const profileRef = useRef<HTMLDivElement>(null);

  const canSwitchOwnerRole = Boolean(
    user?.canSwitchOwnerRole && (user?.availableOwnerContexts?.length || 0) > 1,
  );
  const activeOwnerContextKey = user?.isRoleScopedSession
    ? user?.activeUserRoleId || null
    : user?.isActualOwner
    ? 'OWNER'
    : null;

  const handleSwitchOwnerRole = async (contextKey: string) => {
    setSwitchRoleError('');
    setSwitchingRole(true);
    try {
      await switchRoleContext(contextKey);
      const matched = user?.availableOwnerContexts?.find((c) => c.contextKey === contextKey);
      toast.success(
        t('header.switchRole.switchingToast', {
          role: matched?.displayLabel || contextKey,
          defaultValue: `Switched workspace to ${matched?.displayLabel || contextKey}`,
        }),
      );
      setSwitchRoleOpen(false);
      navigate('/');
    } catch (err: any) {
      setSwitchRoleError(
        getApiErrorMessage(
          err,
          t('header.switchRole.switchFailed', 'Failed to switch role workspace. Please try again.'),
        ),
      );
    } finally {
      setSwitchingRole(false);
    }
  };

  const handleToggle = onToggleSidebar || onToggleMobileSidebar;

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (profileRef.current && !profileRef.current.contains(event.target as Node)) {
        setProfileOpen(false);
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setProfileOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, []);

  const tenant = user?.activeTenant;
  const isSettingsActive = location.pathname === '/settings';
  const isOnboardingActive =
    location.pathname === '/onboarding' || location.pathname === '/lab/onboarding';
  const roleLabel =
    user?.roles?.[0] ||
    (user?.isTenantAdmin
      ? t('roles.tenantAdmin', 'Tenant Admin')
      : user?.isSuperAdmin
      ? t('header.platformAdmin', 'Platform Admin')
      : t('roles.user', 'User'));

  return (
    <header className="sticky lg:static top-2.5 sm:top-3 z-40 bg-light-surface rounded-xl border border-hairline-border shadow-bento px-3 sm:px-4 lg:px-6 h-16 flex items-center justify-between gap-2 sm:gap-4 shrink-0 transition-colors duration-state-change">
      {/* Header Left: Mobile Drawer Trigger, Live Status Clock, Super Admin Impersonation */}
      <div className="flex items-center gap-2.5 sm:gap-3 flex-1 min-w-0">
        {handleToggle && (
          <button
            type="button"
            onClick={handleToggle}
            title={
              isSidebarCollapsed
                ? t('nav.expandSidebar', 'Expand sidebar navigation')
                : t('nav.collapseSidebar', 'Toggle navigation menu')
            }
            aria-label="Toggle navigation menu"
            className="lg:hidden w-10 h-10 rounded-md border border-hairline-border bg-light-surface text-light-on-surface hover:bg-slate-well flex items-center justify-center shrink-0 transition-colors"
          >
            <AppIcon name="menu" size="xl" />
          </button>
        )}

        <HeaderLiveClock />

        {user?.isSuperAdmin && tenant && (
          <div className="flex items-center gap-2 min-w-0">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-stage-amber-bg border border-stage-amber-border text-stage-amber-text font-label text-label-md font-semibold min-w-0">
              <AppIcon name="shield" size="sm" />
              <span className="truncate max-w-[140px] sm:max-w-xs">
                {t('tenants.superAdminImpersonating', { tenant: tenant.name })}
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                window.location.href = getPlatformRootUrl('tenants');
              }}
              title={t('tenants.exitImpersonation')}
              className="inline-flex items-center gap-1.5 min-h-[34px] px-2.5 py-1 rounded-md border border-hairline-border bg-light-surface text-light-on-surface hover:bg-slate-well font-label text-label-md font-medium shrink-0 transition-colors"
            >
              <AppIcon name="arrow_back" size="sm" />
              <span className="hidden md:inline">{t('tenants.exitImpersonation')}</span>
            </button>
          </div>
        )}
      </div>

      {/* Header Right: Language, Theme, Notifications, Profile */}
      <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
        <LanguageSwitcher />

        <ThemeSwitcher />

        <NotificationDropdown />

        {/* User Profile Pill & Dropdown */}
        <div className="relative" ref={profileRef}>
          <button
            type="button"
            onClick={() => setProfileOpen((prev) => !prev)}
            aria-expanded={profileOpen}
            aria-haspopup="menu"
            className="inline-flex items-center gap-2.5 pl-1.5 sm:pl-3 pr-1.5 py-1 min-h-[40px] rounded-full border border-hairline-border bg-light-surface hover:bg-slate-well transition-colors duration-state-change"
          >
            <span className="hidden sm:flex flex-col items-end text-right min-w-0 max-w-[160px]">
              <span className="font-label text-label-md font-semibold text-light-on-surface leading-none truncate w-full">
                {user?.name}
              </span>
              <span className="font-label text-[11px] font-medium text-light-primary leading-tight mt-0.5 truncate w-full">
                {roleLabel}
              </span>
            </span>
            <span className="w-8 h-8 rounded-full bg-light-primary text-light-on-primary flex items-center justify-center font-headline text-label-md font-bold shrink-0">
              {getUserInitials(user?.name)}
            </span>
            <AppIcon
              name="expand_more"
              size="sm"
              className={`hidden sm:inline-block text-light-on-surface-variant transition-transform duration-state-change ${
                profileOpen ? 'rotate-180' : ''
              }`}
            />
          </button>

          {profileOpen && (
            <div
              role="menu"
              className="absolute top-[calc(100%+8px)] right-0 w-60 max-w-[calc(100vw-24px)] bg-bento-dropdown rounded-xl border border-hairline-border shadow-bento-lg p-1.5 z-[1100]"
            >
              <div className="px-3 py-2.5 border-b border-hairline-border">
                <div className="font-label text-body-sm font-semibold text-light-on-surface truncate">
                  {user?.name}
                </div>
                <div
                  className="font-body text-[11px] text-light-on-surface-variant truncate mt-0.5"
                  title={user?.email}
                >
                  {user?.email}
                </div>
              </div>

              <div className="py-1 border-b border-hairline-border space-y-0.5">
                {tenant && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      navigate('/settings');
                      setProfileOpen(false);
                    }}
                    className={`w-full flex items-center gap-2.5 min-h-[40px] px-3 py-2 rounded-md font-label text-body-sm text-left transition-colors ${
                      isSettingsActive
                        ? 'bg-light-primary-container text-light-on-primary-container font-semibold'
                        : 'text-light-on-surface hover:bg-slate-well font-medium'
                    }`}
                  >
                    <AppIcon
                      name="settings"
                      size="md"
                      className={
                        isSettingsActive ? 'text-light-primary' : 'text-light-on-surface-variant'
                      }
                    />
                    <span className="truncate">{t('nav.settings', 'Settings')}</span>
                  </button>
                )}

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    navigate('/onboarding');
                    setProfileOpen(false);
                  }}
                  className={`w-full flex items-center gap-2.5 min-h-[40px] px-3 py-2 rounded-md font-label text-body-sm text-left transition-colors ${
                    isOnboardingActive
                      ? 'bg-light-primary-container text-light-on-primary-container font-semibold'
                      : 'text-light-on-surface hover:bg-slate-well font-medium'
                  }`}
                >
                  <AppIcon
                    name="explore"
                    size="md"
                    className={
                      isOnboardingActive ? 'text-light-primary' : 'text-light-on-surface-variant'
                    }
                  />
                  <span className="truncate">
                    {t('nav.onboardingGuide', 'Onboarding Instructions')}
                  </span>
                </button>

                {canSwitchOwnerRole && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setProfileOpen(false);
                      setSwitchRoleError('');
                      setSwitchRoleOpen(true);
                    }}
                    className="w-full flex items-center gap-2.5 min-h-[40px] px-3 py-2 rounded-md font-label text-body-sm text-left text-light-primary hover:bg-light-primary-container/50 font-semibold transition-colors"
                  >
                    <AppIcon name="swap_horiz" size="md" className="text-light-primary" />
                    <span className="truncate">
                      {t('header.switchRole.menuLabel', 'Switch Role / Workspace')}
                    </span>
                  </button>
                )}
              </div>

              <div className="pt-1">
                <button
                  type="button"
                  role="menuitem"
                  onClick={logout}
                  disabled={loggingOut}
                  className="w-full flex items-center gap-2.5 min-h-[40px] px-3 py-2 rounded-md text-light-error hover:bg-light-error-container font-label text-body-sm font-semibold text-left transition-colors disabled:opacity-65 disabled:cursor-not-allowed"
                >
                  <AppIcon
                    name={loggingOut ? 'progress_activity' : 'logout'}
                    size="md"
                    className={loggingOut ? 'animate-spin' : ''}
                  />
                  <span>{loggingOut ? t('nav.loggingOut') : t('nav.logout')}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {canSwitchOwnerRole && (
        <RoleSelectionModal
          isOpen={switchRoleOpen}
          onClose={() => !switchingRole && setSwitchRoleOpen(false)}
          contexts={user?.availableOwnerContexts || []}
          activeContextKey={activeOwnerContextKey}
          mode="switch"
          submitting={switchingRole}
          error={switchRoleError}
          onConfirm={handleSwitchOwnerRole}
        />
      )}
    </header>
  );
};
