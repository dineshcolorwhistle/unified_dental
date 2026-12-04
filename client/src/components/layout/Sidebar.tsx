import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { ToothIcon } from '../common/ToothIcon';
import { NavLink, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../core/context/AuthContext';
import { useModule } from '../../core/context/ModuleContext';
import { useNotifications } from '../../core/context/NotificationContext';
import { reminderService } from '../../services/reminderService';
import {
  LayoutDashboard,
  Building2,
  CreditCard,
  Bell,
  Package,
  Receipt,
  PanelLeftClose,
  PanelLeftOpen,
  X,
  Shield,
  LogOut,
  ChevronDown,
  Sparkles,
  DollarSign,
  ClipboardList,
  Clock,
  QrCode,
  LifeBuoy,
  Compass,
  // Lab module icons
  FlaskConical,
  Users,
  Shapes,
  Workflow,
  Layers,
  MessageSquare,
  FileSpreadsheet,
  // Clinic module icons
  Stethoscope,
  CalendarCheck,
  UserRound,
  Sliders,
  Award,
  Wrench,
} from 'lucide-react';

interface SidebarProps {
  activeModuleMode: 'PLATFORM' | 'CLINIC' | 'LAB';
  isMobileOpen?: boolean;
  onCloseMobile?: () => void;
  isCollapsedProp?: boolean;
  onToggleCollapseProp?: () => void;
}

interface SidebarPortalTooltipProps {
  visible: boolean;
  targetRect: DOMRect | null;
  title: string;
  subtitle?: string;
  badge?: React.ReactNode;
}

export const SidebarPortalTooltip: React.FC<SidebarPortalTooltipProps> = ({
  visible,
  targetRect,
  title,
  subtitle,
  badge,
}) => {
  if (!visible || !targetRect || typeof document === 'undefined') return null;

  return createPortal(
    <div
      style={{
        position: 'fixed',
        top: `${targetRect.top + targetRect.height / 2}px`,
        left: `${targetRect.right + 12}px`,
        transform: 'translateY(-50%)',
        backgroundColor: '#0f172a',
        color: '#f8fafc',
        padding: '8px 14px',
        borderRadius: '8px',
        fontSize: '12px',
        fontWeight: 600,
        letterSpacing: '0.01em',
        whiteSpace: 'nowrap',
        pointerEvents: 'none',
        boxShadow: '0 10px 25px -3px rgba(0, 0, 0, 0.5), 0 4px 10px -2px rgba(0, 0, 0, 0.3)',
        border: '1px solid rgba(255, 255, 255, 0.16)',
        zIndex: 9999999,
        display: 'flex',
        flexDirection: 'column',
        gap: '2px',
        animation: 'fadeIn 0.12s ease-out',
      }}
    >
      {/* Left arrow pointer */}
      <div
        style={{
          position: 'absolute',
          left: '-5px',
          top: '50%',
          transform: 'translateY(-50%) rotate(45deg)',
          width: '8px',
          height: '8px',
          backgroundColor: '#0f172a',
          borderLeft: '1px solid rgba(255, 255, 255, 0.16)',
          borderBottom: '1px solid rgba(255, 255, 255, 0.16)',
        }}
      />
      <div style={{ fontWeight: 700, color: '#ffffff', whiteSpace: 'nowrap' }}>{title}</div>
      {subtitle && (
        <div style={{ fontSize: '11px', color: '#06b6d4', marginTop: '1px', fontWeight: 600, whiteSpace: 'nowrap' }}>
          {subtitle}
        </div>
      )}
      {badge}
    </div>,
    document.body,
  );
};

interface SidebarNavItemProps {
  to: string;
  end?: boolean;
  icon: React.ReactNode;
  label: string;
  category?: string;
  isCollapsed: boolean;
  badgeCount?: number;
  badgeUrgent?: boolean;
}

const SidebarNavItem: React.FC<SidebarNavItemProps> = ({
  to,
  end = false,
  icon,
  label,
  category,
  isCollapsed,
  badgeCount,
  badgeUrgent = false,
}) => {
  const { t } = useTranslation();
  const subtitle = category || t('nav.clinicModule', 'Clinic Module');
  const [isHovered, setIsHovered] = useState(false);
  const [targetRect, setTargetRect] = useState<DOMRect | null>(null);

  const handleMouseEnter = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!isCollapsed) return;
    setTargetRect(e.currentTarget.getBoundingClientRect());
    setIsHovered(true);
  };

  const handleMouseLeave = () => {
    setIsHovered(false);
  };

  const showBadge = typeof badgeCount === 'number' && badgeCount > 0;

  return (
    <div
      className="nav-item-wrapper"
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
    >
      <NavLink
        to={to}
        end={end}
        className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
        aria-label={label}
      >
        <span className="nav-link-icon" style={{ position: 'relative' }}>
          {icon}
          {isCollapsed && showBadge && (
            <span
              style={{
                position: 'absolute',
                top: '-3px',
                right: '-4px',
                width: '8px',
                height: '8px',
                borderRadius: '50%',
                backgroundColor: badgeUrgent ? '#ef4444' : '#0d9488',
                border: '1.5px solid var(--bg-sidebar, #0f172a)',
              }}
            />
          )}
        </span>
        {!isCollapsed && (
          <span
            className="nav-link-text"
            style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flex: 1, gap: '6px' }}
          >
            <span>{label}</span>
            {showBadge && (
              <span
                style={{
                  fontSize: '10px',
                  fontWeight: 800,
                  padding: '1px 6px',
                  borderRadius: '9999px',
                  backgroundColor: badgeUrgent ? '#ef4444' : 'rgba(20, 184, 166, 0.2)',
                  color: badgeUrgent ? '#ffffff' : '#2dd4bf',
                  lineHeight: 1.3,
                  minWidth: '18px',
                  textAlign: 'center',
                }}
              >
                {badgeCount > 99 ? '99+' : badgeCount}
              </span>
            )}
          </span>
        )}
      </NavLink>

      {/* Render Portal Tooltip when collapsed & hovered */}
      {isCollapsed && (
        <SidebarPortalTooltip
          visible={isHovered}
          targetRect={targetRect}
          title={showBadge ? `${label} (${badgeCount})` : label}
          subtitle={subtitle}
        />
      )}
    </div>
  );
};

function formatTitleCase(str: string): string {
  if (!str) return '';
  return str
    .replace(/[-_]+/g, ' ')
    .split(' ')
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(' ');
}

function getBrandInitials(name: string): string {
  if (!name) return 'UD';
  const words = name.replace(/[-_]+/g, ' ').trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return (words[0].charAt(0) + words[1].charAt(0)).toUpperCase();
  }
  if (words.length === 1 && words[0].length >= 2) {
    return words[0].substring(0, 2).toUpperCase();
  }
  return (words[0]?.charAt(0) || 'U').toUpperCase();
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeModuleMode,
  isMobileOpen = false,
  onCloseMobile,
  isCollapsedProp,
  onToggleCollapseProp,
}) => {
  const { t } = useTranslation();
  const location = useLocation();
  const { user, isTenantAdmin, isLabAdmin, isClinicAdmin, isClinicDoctor, logout } = useAuth();
  const { isClinicEnabled, isLabEnabled, clinicType, hasClinicFeature } = useModule();
  const { reminderSyncTick } = useNotifications();
  const [reminderBadgeCount, setReminderBadgeCount] = useState(0);
  const [hasOverdueReminders, setHasOverdueReminders] = useState(false);

  useEffect(() => {
    if (!user?.activeTenant || activeModuleMode === 'PLATFORM') {
      setReminderBadgeCount(0);
      setHasOverdueReminders(false);
      return;
    }

    let cancelled = false;
    const modParam =
      activeModuleMode === 'LAB' || activeModuleMode === 'CLINIC' ? activeModuleMode : undefined;

    reminderService
      .getMySummary(modParam)
      .then((res) => {
        if (cancelled) return;
        const count = (res?.totalActionable || 0) + (res?.proxyPendingCount || 0);
        const urgent = (res?.overdueCount || 0) + (res?.proxyOverdueCount || 0) > 0;
        setReminderBadgeCount(count);
        setHasOverdueReminders(urgent);
      })
      .catch(() => {
        if (!cancelled) {
          setReminderBadgeCount(0);
          setHasOverdueReminders(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [user?.id, user?.activeTenant?.id, activeModuleMode, reminderSyncTick]);

  const [internalCollapsed, setInternalCollapsed] = useState<boolean>(() => {
    return localStorage.getItem('ud_sidebar_collapsed') === 'true';
  });

  const isUserCollapsed = isCollapsedProp !== undefined ? isCollapsedProp : internalCollapsed;

  // Responsive mobile screen detection
  const [isMobileScreen, setIsMobileScreen] = useState<boolean>(() => {
    return typeof window !== 'undefined' ? window.innerWidth <= 1024 : false;
  });

  useEffect(() => {
    const handleResize = () => {
      setIsMobileScreen(window.innerWidth <= 1024);
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // When on mobile screen or mobile drawer is open, sidebar should NEVER be rendered in collapsed state
  const isCollapsed = isMobileScreen || isMobileOpen ? false : isUserCollapsed;

  // Floating portal tooltip state for collapsed buttons
  const [brandHover, setBrandHover] = useState<{ isHovered: boolean; rect: DOMRect | null }>({
    isHovered: false,
    rect: null,
  });
  const [userHover, setUserHover] = useState<{ isHovered: boolean; rect: DOMRect | null }>({
    isHovered: false,
    rect: null,
  });
  const [logoutHover, setLogoutHover] = useState<{ isHovered: boolean; rect: DOMRect | null }>({
    isHovered: false,
    rect: null,
  });

  const isTenantContext = Boolean(user?.activeTenant);
  const isPlatformAdmin = Boolean(user?.isSuperAdmin && !isTenantContext);

  const isLabTechnician = Boolean(
    !isTenantAdmin &&
      !isLabAdmin &&
      user?.roles?.some((r) => {
        const lower = r.toLowerCase();
        return lower === 'lab technician' || lower === 'technician' || lower === 'lab-technician';
      }),
  );

  // Determine active section from initial route, default to 'core' on page load
  const getInitialActiveGroup = (): 'core' | 'lab' | 'clinic' | null => {
    const p = location.pathname;
    if (p.startsWith('/lab')) return 'lab';
    if (p.startsWith('/clinic')) return 'clinic';
    return 'core';
  };

  // Single-expand accordion state: only ONE menu group can be expanded at a time
  const [expandedGroup, setExpandedGroup] = useState<'core' | 'lab' | 'clinic' | null>(getInitialActiveGroup);

  // Submenu states for Users inside Dental Lab & Dental Clinic
  const [isLabUsersOpen, setIsLabUsersOpen] = useState<boolean>(() => {
    return location.pathname.startsWith('/lab/users') || location.pathname.startsWith('/lab/staff');
  });

  const [isClinicUsersOpen, setIsClinicUsersOpen] = useState<boolean>(() => {
    return location.pathname.startsWith('/clinic/users') || location.pathname.startsWith('/clinic/staff');
  });

  const [isClinicAppointmentsOpen, setIsClinicAppointmentsOpen] = useState<boolean>(() => {
    return location.pathname.startsWith('/clinic/appointments');
  });

  const [isDentalConfigOpen, setIsDentalConfigOpen] = useState<boolean>(() => {
    return (
      location.pathname.startsWith('/clinic/configurations') ||
      location.pathname.startsWith('/clinic/payment-methods')
    );
  });

  const onCloseMobileRef = React.useRef(onCloseMobile);
  useEffect(() => {
    onCloseMobileRef.current = onCloseMobile;
  }, [onCloseMobile]);

  // Automatically keep accordion in sync with the currently active / selected menu route
  const prevPathRef = React.useRef(location.pathname);
  useEffect(() => {
    const p = location.pathname;
    if (p.startsWith('/lab')) {
      setExpandedGroup('lab');
      if (p.startsWith('/lab/users') || p.startsWith('/lab/staff')) {
        setIsLabUsersOpen(true);
      }
    } else if (p.startsWith('/clinic')) {
      setExpandedGroup('clinic');
      if (p.startsWith('/clinic/users') || p.startsWith('/clinic/staff')) {
        setIsClinicUsersOpen(true);
      }
      if (p.startsWith('/clinic/appointments')) {
        setIsClinicAppointmentsOpen(true);
      }
      if (p.startsWith('/clinic/configurations') || p.startsWith('/clinic/payment-methods')) {
        setIsDentalConfigOpen(true);
      }
    } else {
      // Core Operations: '/', '/branches', '/finance', '/reminders', '/inventory', '/expenses'
      setExpandedGroup('core');
    }

    // Automatically close mobile drawer only upon actual route change
    if (prevPathRef.current !== p) {
      prevPathRef.current = p;
      onCloseMobileRef.current?.();
    }
  }, [location.pathname]);

  const toggleCollapse = onToggleCollapseProp || (() => {
    setInternalCollapsed((prev) => {
      const next = !prev;
      localStorage.setItem('ud_sidebar_collapsed', String(next));
      return next;
    });
  });

  const handleGroupToggle = (groupKey: 'core' | 'lab' | 'clinic') => {
    setExpandedGroup((prev) => (prev === groupKey ? null : groupKey));
  };

  const userInitial = user?.name ? user.name.charAt(0).toUpperCase() : 'U';
  const roleName = user?.roles?.[0] || (user?.isTenantAdmin ? t('roles.tenantAdmin', 'Tenant Admin') : user?.isSuperAdmin ? 'Super Admin' : 'User');

  const rawBrandName = isTenantContext ? user!.activeTenant!.name : 'Unified Dental';
  const brandName = formatTitleCase(rawBrandName);
  const tenantLogoUrl = isTenantContext ? (user?.activeTenant?.settings as any)?.logoUrl : null;
  const brandInitials = isTenantContext ? getBrandInitials(rawBrandName) : '🦷';

  const isCoreActive = ['/', '/branches', '/finance', '/reminders', '/inventory', '/expenses'].includes(
    location.pathname,
  );
  const isLabActive = location.pathname.startsWith('/lab');
  const isClinicActive = location.pathname.startsWith('/clinic');

  const isLabUsersActive =
    location.pathname.startsWith('/lab/users') || location.pathname.startsWith('/lab/staff');
  const isClinicUsersActive =
    location.pathname.startsWith('/clinic/users') || location.pathname.startsWith('/clinic/staff');
  const isClinicAppointmentsActive = location.pathname.startsWith('/clinic/appointments');
  const isDentalConfigActive =
    location.pathname.startsWith('/clinic/configurations') ||
    location.pathname.startsWith('/clinic/payment-methods');

  return (
    <>
      {isMobileOpen && (
        <div
          className="sidebar-mobile-overlay"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}
      <aside className={`app-sidebar ${isCollapsed ? 'collapsed' : ''} ${isMobileOpen ? 'mobile-open' : ''}`}>
        {/* Brand & Collapse Header */}
        <div className="sidebar-brand">
        {!isCollapsed ? (
          <>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0, overflow: 'hidden' }}>
              <div
                style={{
                  width: '36px',
                  height: '36px',
                  borderRadius: '9px',
                  background: tenantLogoUrl ? 'var(--bg-surface)' : 'linear-gradient(135deg, #0f766e, #0d9488)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: isTenantContext ? '13px' : '18px',
                  flexShrink: 0,
                  color: '#ffffff',
                  fontWeight: 800,
                  letterSpacing: '0.04em',
                  boxShadow: '0 2px 6px rgba(15, 118, 110, 0.35)',
                  border: tenantLogoUrl ? '1px solid var(--border-color)' : 'none',
                  overflow: 'hidden',
                }}
              >
                {tenantLogoUrl ? (
                  <img
                    src={tenantLogoUrl}
                    alt={brandName}
                    style={{ width: '100%', height: '100%', objectFit: 'contain', padding: '2px' }}
                  />
                ) : (
                  brandInitials
                )}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
                <span
                  style={{
                    fontSize: '15px',
                    fontWeight: 800,
                    letterSpacing: '-0.02em',
                    color: '#ffffff',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                  title={brandName}
                >
                  {brandName}
                </span>
                {!isTenantContext && (
                  <span
                    style={{
                      fontSize: '10px',
                      color: '#06b6d4',
                      fontWeight: 700,
                      letterSpacing: '0.05em',
                      textTransform: 'uppercase',
                    }}
                  >
                    {t('nav.platformAdmin')}
                  </span>
                )}
                {isTenantContext && activeModuleMode === 'CLINIC' && (
                  <div
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                      fontSize: '10.5px',
                      fontWeight: 700,
                      color: '#2dd4bf',
                      backgroundColor: 'rgba(45, 212, 191, 0.12)',
                      border: '1px solid rgba(45, 212, 191, 0.25)',
                      borderRadius: '5px',
                      padding: '1px 6px',
                      marginTop: '3px',
                      width: 'fit-content',
                      letterSpacing: '0.02em',
                      lineHeight: '1.3',
                    }}
                    title={t('header.clinicModule')}
                  >
                    <Stethoscope size={11} style={{ flexShrink: 0 }} />
                    <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {t('header.clinicModule')}
                    </span>
                  </div>
                )}
                {isTenantContext && activeModuleMode === 'LAB' && (
                  <div
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                      fontSize: '10.5px',
                      fontWeight: 700,
                      color: '#38bdf8',
                      backgroundColor: 'rgba(56, 189, 248, 0.12)',
                      border: '1px solid rgba(56, 189, 248, 0.25)',
                      borderRadius: '5px',
                      padding: '1px 6px',
                      marginTop: '3px',
                      width: 'fit-content',
                      letterSpacing: '0.02em',
                      lineHeight: '1.3',
                    }}
                    title={t('header.labModule')}
                  >
                    <FlaskConical size={11} style={{ flexShrink: 0 }} />
                    <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {t('header.labModule')}
                    </span>
                  </div>
                )}
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              {onCloseMobile && (
                <button
                  type="button"
                  onClick={onCloseMobile}
                  className="sidebar-mobile-close-btn"
                  title="Close navigation"
                  aria-label="Close navigation"
                >
                  <X size={18} />
                </button>
              )}
              <button
                onClick={toggleCollapse}
                className="sidebar-collapse-btn"
                title={t('nav.collapseSidebar')}
                aria-label={t('nav.collapseSidebar')}
              >
                <PanelLeftClose size={16} />
              </button>
            </div>
          </>
        ) : (
          <div
            className="sidebar-collapsed-brand"
            onMouseEnter={(e) => {
              setBrandHover({ isHovered: true, rect: e.currentTarget.getBoundingClientRect() });
            }}
            onMouseLeave={() => {
              setBrandHover({ isHovered: false, rect: null });
            }}
          >
            <button
              onClick={toggleCollapse}
              className="sidebar-expand-btn-top"
              aria-label={t('nav.expandSidebar')}
            >
              {tenantLogoUrl ? (
                <img
                  src={tenantLogoUrl}
                  alt={brandName}
                  style={{ width: '24px', height: '24px', objectFit: 'contain' }}
                />
              ) : (
                <span className="brand-logo-icon">{brandInitials}</span>
              )}
              <span className="expand-overlay-icon">
                <PanelLeftOpen size={16} />
              </span>
            </button>
            {isCollapsed && (
              <SidebarPortalTooltip
                visible={brandHover.isHovered}
                targetRect={brandHover.rect}
                title={brandName}
                subtitle={
                  isTenantContext
                    ? activeModuleMode === 'CLINIC'
                      ? t('header.clinicModule')
                      : t('header.labModule')
                    : t('nav.platformAdmin')
                }
              />
            )}
          </div>
        )}
      </div>

      {/* Navigation Links */}
      <nav
        className="sidebar-nav"
        onClick={(e) => {
          if ((e.target as HTMLElement).closest('a')) {
            onCloseMobileRef.current?.();
          }
        }}
      >
        {/* ───── 1. Flat Menu for Platform Super Admin ───── */}
        {isPlatformAdmin ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', padding: '4px 0' }}>
            <SidebarNavItem
              to="/"
              end
              icon={<LayoutDashboard size={17} />}
              label={t('nav.dashboard')}
              category={t('nav.platformAdmin', 'Platform Admin')}
              isCollapsed={isCollapsed}
            />
            <SidebarNavItem
              to="/tenants"
              icon={<Building2 size={17} />}
              label={t('nav.tenants')}
              category={t('nav.platformAdmin', 'Platform Admin')}
              isCollapsed={isCollapsed}
            />
            <SidebarNavItem
              to="/modules"
              icon={<Layers size={17} />}
              label={t('nav.modules')}
              category={t('nav.platformAdmin', 'Platform Admin')}
              isCollapsed={isCollapsed}
            />
            <SidebarNavItem
              to="/plans"
              icon={<CreditCard size={17} />}
              label={t('nav.subscriptionPlans')}
              category={t('nav.platformAdmin', 'Platform Admin')}
              isCollapsed={isCollapsed}
            />
            <SidebarNavItem
              to="/qr-inquiries"
              icon={<QrCode size={17} />}
              label={t('nav.qrInquiries', 'QR Inquiries')}
              category={t('nav.platformAdmin', 'Platform Admin')}
              isCollapsed={isCollapsed}
            />
            <SidebarNavItem
              to="/support-portal"
              icon={<LifeBuoy size={17} />}
              label={t('nav.supportPortal', 'Support Portal')}
              category={t('nav.platformAdmin', 'Platform Admin')}
              isCollapsed={isCollapsed}
            />
            <SidebarNavItem
              to="/onboarding"
              icon={<Compass size={17} />}
              label={t('nav.onboardingGuide', 'Onboarding Instructions')}
              category={t('nav.platformAdmin', 'Platform Admin')}
              isCollapsed={isCollapsed}
            />
          </div>
        ) : isLabTechnician ? (
          /* ───── 2. Flat Menu for Lab Technician (Finalized) ───── */
          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', padding: '4px 0' }}>
            <SidebarNavItem
              to="/"
              end
              icon={<LayoutDashboard size={17} />}
              label={t('nav.dashboard')}
              isCollapsed={isCollapsed}
            />

            <SidebarNavItem
              to="/lab/work-orders/my"
              icon={<ClipboardList size={17} />}
              label={t('nav.myWorkorder')}
              isCollapsed={isCollapsed}
            />

            <SidebarNavItem
              to="/lab/work-orders/requested"
              icon={<Clock size={17} />}
              label={t('nav.requestedOrder')}
              isCollapsed={isCollapsed}
            />

            <SidebarNavItem
              to="/reminders"
              icon={<Bell size={17} />}
              label={t('nav.reminder')}
              badgeCount={reminderBadgeCount}
              badgeUrgent={hasOverdueReminders}
              isCollapsed={isCollapsed}
            />

            <SidebarNavItem
              to="/lab/onboarding"
              icon={<Compass size={17} />}
              label={t('nav.onboardingGuide', 'Onboarding Instructions')}
              isCollapsed={isCollapsed}
            />
          </div>
        ) : (isTenantAdmin || isLabAdmin) && activeModuleMode === 'LAB' && isLabEnabled ? (
          /* ───── 3. Collapsible Accordion Menu for Tenant Admin & Lab Admin (Lab Module) ───── */
          <>
            {/* Group 1: Core Operations */}
            <div className="nav-accordion-group">
              {!isCollapsed ? (
                <button
                  type="button"
                  className={`nav-accordion-header ${expandedGroup === 'core' ? 'is-open' : ''} ${
                    isCoreActive ? 'has-active-child' : ''
                  }`}
                  onClick={() => handleGroupToggle('core')}
                  aria-expanded={expandedGroup === 'core'}
                >
                  <div className="nav-accordion-header-left">
                    <Sparkles size={14} style={{ opacity: 0.85, color: '#38bdf8' }} />
                    <span>{t('nav.coreOperations')}</span>
                  </div>
                  <div className="nav-accordion-header-right">
                    <span className={`accordion-chevron ${expandedGroup === 'core' ? 'is-open' : ''}`}>
                      <ChevronDown size={14} />
                    </span>
                  </div>
                </button>
              ) : (
                <div className="nav-section-divider" />
              )}

              <div
                className={`nav-accordion-content has-tree-line ${
                  isCollapsed || expandedGroup === 'core' ? 'is-expanded' : 'is-collapsed'
                }`}
              >
                <SidebarNavItem
                  to="/"
                  end
                  icon={<LayoutDashboard size={17} />}
                  label={t('nav.dashboard')}
                  isCollapsed={isCollapsed}
                />

                {isTenantAdmin && (
                  <SidebarNavItem
                    to="/branches"
                    icon={<Building2 size={17} />}
                    label={t('nav.branches')}
                    isCollapsed={isCollapsed}
                  />
                )}

                <SidebarNavItem
                  to="/finance"
                  icon={<CreditCard size={17} />}
                  label={t('nav.finance')}
                  isCollapsed={isCollapsed}
                />

                <SidebarNavItem
                  to="/reminders"
                  icon={<Bell size={17} />}
                  label={t('nav.reminder')}
                  badgeCount={reminderBadgeCount}
                  badgeUrgent={hasOverdueReminders}
                  isCollapsed={isCollapsed}
                />

                <SidebarNavItem
                  to="/inventory"
                  icon={<Package size={17} />}
                  label={t('nav.inventory')}
                  isCollapsed={isCollapsed}
                />

                <SidebarNavItem
                  to="/expenses"
                  icon={<Receipt size={17} />}
                  label={t('nav.expenses')}
                  isCollapsed={isCollapsed}
                />
              </div>
            </div>

            {/* Group 2: Dental Lab */}
            <div className="nav-accordion-group">
              {!isCollapsed ? (
                <button
                  type="button"
                  className={`nav-accordion-header ${expandedGroup === 'lab' ? 'is-open' : ''} ${
                    isLabActive ? 'has-active-child' : ''
                  }`}
                  onClick={() => handleGroupToggle('lab')}
                  aria-expanded={expandedGroup === 'lab'}
                >
                  <div className="nav-accordion-header-left">
                    <FlaskConical size={14} style={{ opacity: 0.85, color: '#2dd4bf' }} />
                    <span>{t('nav.dentalLab')}</span>
                  </div>
                  <div className="nav-accordion-header-right">
                    <span className={`accordion-chevron ${expandedGroup === 'lab' ? 'is-open' : ''}`}>
                      <ChevronDown size={14} />
                    </span>
                  </div>
                </button>
              ) : (
                <div className="nav-section-divider" />
              )}

              <div
                className={`nav-accordion-content has-tree-line ${
                  isCollapsed || expandedGroup === 'lab' ? 'is-expanded' : 'is-collapsed'
                }`}
              >
                {/* Nested Users Sub-menu (Tree-Line Indented) */}
                {!isCollapsed ? (
                  <div className="nav-sub-group">
                    <button
                      type="button"
                      className={`nav-sub-header ${isLabUsersActive ? 'has-active' : ''}`}
                      onClick={() => setIsLabUsersOpen((prev) => !prev)}
                      aria-expanded={isLabUsersOpen}
                    >
                      <div className="nav-sub-header-title">
                        <span className="nav-link-icon">
                          <Users size={17} />
                        </span>
                        <span className="nav-link-text">{t('nav.labUsers')}</span>
                      </div>
                      <span className={`accordion-chevron ${isLabUsersOpen ? 'is-open' : ''}`}>
                        <ChevronDown size={13} />
                      </span>
                    </button>

                    <div className={`nav-sub-list ${isLabUsersOpen ? 'is-expanded' : 'is-collapsed'}`}>
                      {isTenantAdmin && (
                        <NavLink
                          to="/lab/users/admin"
                          className={({ isActive }) => `nav-sub-link ${isActive ? 'active' : ''}`}
                        >
                          <span>{t('nav.labAdmin')}</span>
                        </NavLink>
                      )}
                      <NavLink
                        to="/lab/users/technicians"
                        className={({ isActive }) => `nav-sub-link ${isActive ? 'active' : ''}`}
                      >
                        <span>{t('nav.technician')}</span>
                      </NavLink>
                      <NavLink
                        to="/lab/users/doctors"
                        className={({ isActive }) => `nav-sub-link ${isActive ? 'active' : ''}`}
                      >
                        <span>{t('nav.doctors')}</span>
                      </NavLink>
                    </div>
                  </div>
                ) : (
                  <>
                    {isTenantAdmin && (
                      <SidebarNavItem
                        to="/lab/users/admin"
                        icon={<Users size={17} />}
                        label={t('nav.labAdmin')}
                        isCollapsed={isCollapsed}
                      />
                    )}
                    <SidebarNavItem
                      to="/lab/users/technicians"
                      icon={<Users size={17} />}
                      label={t('nav.technician')}
                      isCollapsed={isCollapsed}
                    />
                    <SidebarNavItem
                      to="/lab/users/doctors"
                      icon={<Users size={17} />}
                      label={t('nav.doctors')}
                      isCollapsed={isCollapsed}
                    />
                  </>
                )}

                <SidebarNavItem
                  to="/lab/clinics"
                  icon={<Building2 size={17} />}
                  label={t('nav.clinics')}
                  category={t('header.labModule')}
                  isCollapsed={isCollapsed}
                />

                <SidebarNavItem
                  to="/lab/odontogram"
                  icon={<ToothIcon size={17} />}
                  label={t('nav.odontogram')}
                  category={t('header.labModule')}
                  isCollapsed={isCollapsed}
                />

                <SidebarNavItem
                  to="/lab/work-orders"
                  icon={<ClipboardList size={17} />}
                  label={t('nav.labWorkOrdersMenu')}
                  isCollapsed={isCollapsed}
                />

                <SidebarNavItem
                  to="/lab/prosthesis-types"
                  icon={<Shapes size={17} />}
                  label={t('nav.prosthesisType')}
                  isCollapsed={isCollapsed}
                />

                <SidebarNavItem
                  to="/lab/processes"
                  icon={<Workflow size={17} />}
                  label={t('nav.process')}
                  isCollapsed={isCollapsed}
                />

                <SidebarNavItem
                  to="/lab/process-areas"
                  icon={<Layers size={17} />}
                  label={t('nav.processAreas')}
                  isCollapsed={isCollapsed}
                />

                {isLabAdmin && (
                  <SidebarNavItem
                    to="/lab/bulk-upload"
                    icon={<FileSpreadsheet size={17} />}
                    label={t('nav.bulkUpload', 'Bulk Upload')}
                    isCollapsed={isCollapsed}
                  />
                )}

                <SidebarNavItem
                  to="/lab/payment-methods"
                  icon={<CreditCard size={17} />}
                  label={t('nav.paymentMethods', 'Payment Methods')}
                  isCollapsed={isCollapsed}
                />

                <SidebarNavItem
                  to="/lab/whatsapp-templates"
                  icon={<MessageSquare size={17} />}
                  label={t('nav.whatsappTemplate')}
                  isCollapsed={isCollapsed}
                />

                <SidebarNavItem
                  to="/lab/support"
                  icon={<LifeBuoy size={17} />}
                  label={t('nav.supportPortal', 'Support Portal')}
                  isCollapsed={isCollapsed}
                />

                <SidebarNavItem
                  to="/lab/onboarding"
                  icon={<Compass size={17} />}
                  label={t('nav.onboardingGuide', 'Onboarding Instructions')}
                  isCollapsed={isCollapsed}
                />
              </div>
            </div>
          </>
        ) : activeModuleMode === 'CLINIC' && isClinicEnabled ? (
          /* ───── 4. Clinic Mode (Preserved until finalized later) ───── */
          <>
            <div className="nav-accordion-group">
              {!isCollapsed ? (
                <button
                  type="button"
                  className={`nav-accordion-header ${expandedGroup === 'core' ? 'is-open' : ''} ${
                    isCoreActive ? 'has-active-child' : ''
                  }`}
                  onClick={() => handleGroupToggle('core')}
                  aria-expanded={expandedGroup === 'core'}
                >
                  <div className="nav-accordion-header-left">
                    <Sparkles size={14} style={{ opacity: 0.85, color: '#38bdf8' }} />
                    <span>{t('nav.coreOperations')}</span>
                  </div>
                  <div className="nav-accordion-header-right">
                    <span className={`accordion-chevron ${expandedGroup === 'core' ? 'is-open' : ''}`}>
                      <ChevronDown size={14} />
                    </span>
                  </div>
                </button>
              ) : (
                <div className="nav-section-divider" />
              )}

              <div
                className={`nav-accordion-content has-tree-line ${
                  isCollapsed || expandedGroup === 'core' ? 'is-expanded' : 'is-collapsed'
                }`}
              >
                <SidebarNavItem
                  to="/"
                  end
                  icon={<LayoutDashboard size={17} />}
                  label={t('nav.dashboard')}
                  isCollapsed={isCollapsed}
                />

                {isTenantAdmin && (
                  <SidebarNavItem
                    to="/branches"
                    icon={<Building2 size={17} />}
                    label={t('nav.branches')}
                    isCollapsed={isCollapsed}
                  />
                )}

                {(isTenantAdmin || isClinicAdmin) && hasClinicFeature('finance') && (
                  <SidebarNavItem
                    to="/finance"
                    icon={<CreditCard size={17} />}
                    label={t('nav.finance')}
                    isCollapsed={isCollapsed}
                  />
                )}

                {hasClinicFeature('reminders') && (
                  <SidebarNavItem
                    to="/reminders"
                    icon={<Bell size={17} />}
                    label={t('nav.reminder')}
                    badgeCount={reminderBadgeCount}
                    badgeUrgent={hasOverdueReminders}
                    isCollapsed={isCollapsed}
                  />
                )}

                {!isClinicDoctor && hasClinicFeature('inventory') && (
                  <SidebarNavItem
                    to="/inventory"
                    icon={<Package size={17} />}
                    label={t('nav.inventory')}
                    isCollapsed={isCollapsed}
                  />
                )}

                {!isClinicDoctor && hasClinicFeature('expenses') && (
                  <SidebarNavItem
                    to="/expenses"
                    icon={<Receipt size={17} />}
                    label={t('nav.expenses')}
                    isCollapsed={isCollapsed}
                  />
                )}
              </div>
            </div>

            {(isClinicDoctor
              ? hasClinicFeature('appointments')
              : (hasClinicFeature('clinic_users') ||
                hasClinicFeature('patients') ||
                hasClinicFeature('appointments') ||
                hasClinicFeature('income') ||
                hasClinicFeature('dental_configuration'))) && (
              <div className="nav-accordion-group">
                {!isCollapsed ? (
                  <button
                    type="button"
                    className={`nav-accordion-header ${expandedGroup === 'clinic' ? 'is-open' : ''} ${
                      isClinicActive ? 'has-active-child' : ''
                    }`}
                    onClick={() => handleGroupToggle('clinic')}
                    aria-expanded={expandedGroup === 'clinic'}
                  >
                    <div className="nav-accordion-header-left">
                      <Stethoscope size={14} style={{ opacity: 0.85, color: '#38bdf8' }} />
                      <span>{clinicType?.name || t('nav.dentalClinic')}</span>
                    </div>
                    <div className="nav-accordion-header-right">
                      <span className={`accordion-chevron ${expandedGroup === 'clinic' ? 'is-open' : ''}`}>
                        <ChevronDown size={14} />
                      </span>
                    </div>
                  </button>
                ) : (
                  <div className="nav-section-divider" />
                )}

                <div
                  className={`nav-accordion-content has-tree-line ${
                    isCollapsed || expandedGroup === 'clinic' ? 'is-expanded' : 'is-collapsed'
                  }`}
                >
                  {!isClinicDoctor && hasClinicFeature('clinic_users') && (!isCollapsed ? (
                    <div className="nav-sub-group">
                      <button
                        type="button"
                        className={`nav-sub-header ${isClinicUsersActive ? 'has-active' : ''}`}
                        onClick={() => setIsClinicUsersOpen((prev) => !prev)}
                        aria-expanded={isClinicUsersOpen}
                      >
                        <div className="nav-sub-header-title">
                          <span className="nav-link-icon">
                            <Users size={17} />
                          </span>
                          <span className="nav-link-text">{t('nav.clinicUsers')}</span>
                        </div>
                        <span className={`accordion-chevron ${isClinicUsersOpen ? 'is-open' : ''}`}>
                          <ChevronDown size={13} />
                        </span>
                      </button>

                      <div className={`nav-sub-list ${isClinicUsersOpen ? 'is-expanded' : 'is-collapsed'}`}>
                        {isTenantAdmin && (
                          <NavLink
                            to="/clinic/users/admin"
                            className={({ isActive }) => `nav-sub-link ${isActive ? 'active' : ''}`}
                          >
                            <span>{t('nav.clinicAdmin')}</span>
                          </NavLink>
                        )}
                        <NavLink
                          to="/clinic/users/staff"
                          className={({ isActive }) => `nav-sub-link ${isActive ? 'active' : ''}`}
                        >
                          <span>{t('nav.clinicStaff')}</span>
                        </NavLink>
                        <NavLink
                          to="/clinic/users/doctors"
                          className={({ isActive }) => `nav-sub-link ${isActive ? 'active' : ''}`}
                        >
                          <span>{t('nav.clinicDoctors')}</span>
                        </NavLink>
                      </div>
                    </div>
                  ) : (
                    <>
                      {isTenantAdmin && (
                        <SidebarNavItem
                          to="/clinic/users/admin"
                          icon={<Users size={17} />}
                          label={t('nav.clinicAdmin')}
                          isCollapsed={isCollapsed}
                        />
                      )}
                      <SidebarNavItem
                        to="/clinic/users/staff"
                        icon={<Users size={17} />}
                        label={t('nav.clinicStaff')}
                        isCollapsed={isCollapsed}
                      />
                      <SidebarNavItem
                        to="/clinic/users/doctors"
                        icon={<Users size={17} />}
                        label={t('nav.clinicDoctors')}
                        isCollapsed={isCollapsed}
                      />
                    </>
                  ))}

                  {!isClinicDoctor && hasClinicFeature('patients') && (
                    <SidebarNavItem
                      to="/clinic/patients"
                      icon={<UserRound size={17} />}
                      label={t('nav.patient')}
                      isCollapsed={isCollapsed}
                    />
                  )}

                  {hasClinicFeature('appointments') && (!isCollapsed ? (
                    <div className="nav-sub-group">
                      <button
                        type="button"
                        className={`nav-sub-header ${isClinicAppointmentsActive ? 'has-active' : ''}`}
                        onClick={() => setIsClinicAppointmentsOpen((prev) => !prev)}
                        aria-expanded={isClinicAppointmentsOpen}
                      >
                        <div className="nav-sub-header-title">
                          <span className="nav-link-icon">
                            <CalendarCheck size={17} />
                          </span>
                          <span className="nav-link-text">{t('nav.appointment', 'Appointments')}</span>
                        </div>
                        <span className={`accordion-chevron ${isClinicAppointmentsOpen ? 'is-open' : ''}`}>
                          <ChevronDown size={13} />
                        </span>
                      </button>

                      <div className={`nav-sub-list ${isClinicAppointmentsOpen ? 'is-expanded' : 'is-collapsed'}`}>
                        <NavLink
                          to="/clinic/appointments"
                          end
                          className={({ isActive }) => `nav-sub-link ${isActive ? 'active' : ''}`}
                        >
                          <span>{t('nav.appointmentList', 'List')}</span>
                        </NavLink>
                        <NavLink
                          to="/clinic/appointments/working-hours"
                          className={({ isActive }) => `nav-sub-link ${isActive ? 'active' : ''}`}
                        >
                          <span>{t('nav.workingHours', 'Working Hours')}</span>
                        </NavLink>
                      </div>
                    </div>
                  ) : (
                    <>
                      <SidebarNavItem
                        to="/clinic/appointments"
                        end
                        icon={<CalendarCheck size={17} />}
                        label={t('nav.appointmentList', 'Appointments List')}
                        isCollapsed={isCollapsed}
                      />
                      <SidebarNavItem
                        to="/clinic/appointments/working-hours"
                        icon={<Clock size={17} />}
                        label={t('nav.workingHours', 'Working Hours')}
                        isCollapsed={isCollapsed}
                      />
                    </>
                  ))}

                  {!isClinicDoctor && hasClinicFeature('income') && (
                    <SidebarNavItem
                      to="/clinic/income"
                      icon={<DollarSign size={17} />}
                      label={t('nav.income')}
                      isCollapsed={isCollapsed}
                    />
                  )}

                  {/* Dental Configuration Submenu */}
                  {!isClinicDoctor && hasClinicFeature('dental_configuration') && (!isCollapsed ? (
                    <div className="nav-sub-group">
                      <button
                        type="button"
                        className={`nav-sub-header ${isDentalConfigActive ? 'has-active' : ''}`}
                        onClick={() => setIsDentalConfigOpen((prev) => !prev)}
                        aria-expanded={isDentalConfigOpen}
                      >
                        <div className="nav-sub-header-title">
                          <span className="nav-link-icon">
                            <Sliders size={17} />
                          </span>
                          <span className="nav-link-text">{t('nav.dentalConfiguration', 'Dental Configuration')}</span>
                        </div>
                        <span className={`accordion-chevron ${isDentalConfigOpen ? 'is-open' : ''}`}>
                          <ChevronDown size={13} />
                        </span>
                      </button>

                      <div className={`nav-sub-list ${isDentalConfigOpen ? 'is-expanded' : 'is-collapsed'}`}>
                        <NavLink
                          to="/clinic/configurations/specializations"
                          className={({ isActive }) => `nav-sub-link ${isActive ? 'active' : ''}`}
                        >
                          <span>{t('nav.specialization', 'Specialization')}</span>
                        </NavLink>
                        <NavLink
                          to="/clinic/configurations/services"
                          className={({ isActive }) => `nav-sub-link ${isActive ? 'active' : ''}`}
                        >
                          <span>{t('nav.services', 'Services')}</span>
                        </NavLink>
                        <NavLink
                          to="/clinic/configurations/payment-methods"
                          className={({ isActive }) =>
                            `nav-sub-link ${isActive || location.pathname === '/clinic/payment-methods' ? 'active' : ''}`
                          }
                        >
                          <span>{t('nav.paymentMethods', 'Payment Methods')}</span>
                        </NavLink>
                        <NavLink
                          to="/clinic/configurations/whatsapp-templates"
                          className={({ isActive }) => `nav-sub-link ${isActive ? 'active' : ''}`}
                        >
                          <span>{t('nav.whatsappTemplate', 'WhatsApp Template')}</span>
                        </NavLink>
                        <NavLink
                          to="/clinic/configurations/odontogram-settings"
                          className={({ isActive }) => `nav-sub-link ${isActive ? 'active' : ''}`}
                        >
                          <span>{t('nav.odontogramSettings', 'Odontogram Settings')}</span>
                        </NavLink>
                      </div>
                    </div>
                  ) : (
                    <>
                      <SidebarNavItem
                        to="/clinic/configurations/specializations"
                        icon={<Award size={17} />}
                        label={t('nav.specialization', 'Specialization')}
                        isCollapsed={isCollapsed}
                      />
                      <SidebarNavItem
                        to="/clinic/configurations/services"
                        icon={<Wrench size={17} />}
                        label={t('nav.services', 'Services')}
                        isCollapsed={isCollapsed}
                      />
                      <SidebarNavItem
                        to="/clinic/configurations/payment-methods"
                        icon={<CreditCard size={17} />}
                        label={t('nav.paymentMethods', 'Payment Methods')}
                        isCollapsed={isCollapsed}
                      />
                      <SidebarNavItem
                        to="/clinic/configurations/whatsapp-templates"
                        icon={<MessageSquare size={17} />}
                        label={t('nav.whatsappTemplate', 'WhatsApp Template')}
                        isCollapsed={isCollapsed}
                      />
                      <SidebarNavItem
                        to="/clinic/configurations/odontogram-settings"
                        icon={<ToothIcon size={17} />}
                        label={t('nav.odontogramSettings', 'Odontogram Settings')}
                        isCollapsed={isCollapsed}
                      />
                    </>
                  ))}
                </div>
              </div>
            )}
          </>
        ) : (
          /* ───── 5. Fallback Standard Menus for other authenticated users ───── */
          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', padding: '4px 0' }}>
            <SidebarNavItem
              to="/"
              end
              icon={<LayoutDashboard size={17} />}
              label={t('nav.dashboard')}
              isCollapsed={isCollapsed}
            />
            {isTenantContext && (activeModuleMode !== 'CLINIC' || hasClinicFeature('reminders')) && (
              <SidebarNavItem
                to="/reminders"
                icon={<Bell size={17} />}
                label={t('nav.reminder')}
                badgeCount={reminderBadgeCount}
                badgeUrgent={hasOverdueReminders}
                isCollapsed={isCollapsed}
              />
            )}
            <SidebarNavItem
              to="/onboarding"
              icon={<Compass size={17} />}
              label={t('nav.onboardingGuide', 'Onboarding Instructions')}
              isCollapsed={isCollapsed}
            />
          </div>
        )}
      </nav>

      {/* Sidebar Footer: User Login Profile & Logout Action */}
      <div className="sidebar-footer">
        {!isCollapsed ? (
          <div className="sidebar-user-card">
            <div className="sidebar-user-avatar">
              {userInitial}
            </div>
            <div className="sidebar-user-info">
              <div className="sidebar-user-name" title={user?.name}>
                {user?.name || 'Administrator'}
              </div>
              <div className="sidebar-user-email" title={user?.email}>
                {user?.email || 'admin@example.com'}
              </div>
              <div className="sidebar-user-role-badge">
                <Shield size={10} style={{ color: '#2dd4bf' }} />
                <span>{roleName}</span>
              </div>
            </div>
            <button
              onClick={logout}
              className="sidebar-logout-btn"
              title={t('nav.logout')}
              aria-label={t('nav.logout')}
            >
              <LogOut size={16} />
            </button>
          </div>
        ) : (
          <div className="sidebar-collapsed-footer-container">
            <div
              className="sidebar-collapsed-user-wrapper"
              onMouseEnter={(e) => {
                setUserHover({ isHovered: true, rect: e.currentTarget.getBoundingClientRect() });
              }}
              onMouseLeave={() => {
                setUserHover({ isHovered: false, rect: null });
              }}
            >
              <div className="sidebar-user-avatar-collapsed" onClick={toggleCollapse}>
                {userInitial}
              </div>
              {isCollapsed && (
                <SidebarPortalTooltip
                  visible={userHover.isHovered}
                  targetRect={userHover.rect}
                  title={user?.name || 'Administrator'}
                  subtitle={user?.email}
                  badge={
                    <div
                      style={{
                        fontSize: '10px',
                        color: '#2dd4bf',
                        fontWeight: 600,
                        marginTop: '4px',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '4px',
                        textTransform: 'uppercase',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      <Shield size={10} /> {roleName}
                    </div>
                  }
                />
              )}
            </div>

            <button
              onClick={logout}
              className="sidebar-collapsed-logout-btn"
              aria-label={t('nav.logout')}
              onMouseEnter={(e) => {
                setLogoutHover({ isHovered: true, rect: e.currentTarget.getBoundingClientRect() });
              }}
              onMouseLeave={() => {
                setLogoutHover({ isHovered: false, rect: null });
              }}
            >
              <LogOut size={16} />
              {isCollapsed && (
                <SidebarPortalTooltip
                  visible={logoutHover.isHovered}
                  targetRect={logoutHover.rect}
                  title={t('nav.logout')}
                  subtitle={t('nav.exitApp', 'Sign Out')}
                />
              )}
            </button>
          </div>
        )}
      </div>
    </aside>
    </>
  );
};
