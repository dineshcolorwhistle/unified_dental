import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  LayoutGrid,
  ClipboardList,
  Bell,
  DollarSign,
  Package,
  Receipt,
  Building2,
  Users,
  Stethoscope,
  Sparkles,
  Workflow,
  Layers,
  GitBranch,
  Settings,
  CreditCard,
  MessageSquare,
  LifeBuoy,
  FileSpreadsheet,
  CalendarCheck,
  Clock,
  User,
  UserRound,
  Award,
  Wrench,
  List,
  QrCode,
  ShieldCheck,
  BadgeCheck,
  ChevronLeft,
  ChevronRight,
  LogOut,
  Loader2,
  X,
  FlaskConical,
  Pill,
} from 'lucide-react';
import { useAuth } from '../../core/context/AuthContext';
import { useModule } from '../../core/context/ModuleContext';
import { useNotifications } from '../../core/context/NotificationContext';
import {
  sidebarMetricsService,
  SidebarMetricsResponse,
} from '../../services/sidebarMetricsService';
import { formatCompactCurrency, formatCurrency } from '../../core/utils/dateUtils';
import { ToothIcon } from '../common/ToothIcon';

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
      className="fixed -translate-y-1/2 bg-slate-900 dark:bg-[#141C2F] text-white px-3.5 py-2 rounded-md text-label-md font-semibold whitespace-nowrap pointer-events-none shadow-bento-lg border border-slate-700/70 z-[9999999] flex flex-col gap-0.5"
      style={{
        top: `${targetRect.top + targetRect.height / 2}px`,
        left: `${targetRect.right + 12}px`,
      }}
    >
      <div className="absolute -left-1 top-1/2 -translate-y-1/2 rotate-45 w-2 h-2 bg-slate-900 dark:bg-[#141C2F] border-l border-b border-slate-700/70" />
      <div className="font-headline font-bold text-white whitespace-nowrap">{title}</div>
      {subtitle && (
        <div className="text-[11px] text-sky-400 font-semibold whitespace-nowrap">{subtitle}</div>
      )}
      {badge}
    </div>,
    document.body,
  );
};

type SidebarBadgeVariant = 'blue' | 'emerald' | 'rose';

interface SidebarNavItemProps {
  to: string;
  end?: boolean;
  icon: React.ReactNode;
  label: string;
  category?: string;
  isCollapsed: boolean;
  badgeLabel?: string | number | null;
  badgeVariant?: SidebarBadgeVariant;
  badgeTitle?: string;
}

const BADGE_VARIANT_CLASSES: Record<SidebarBadgeVariant, string> = {
  blue: 'bg-stage-blue-bg text-stage-blue-text',
  emerald: 'bg-stage-emerald-bg text-stage-emerald-text',
  rose: 'bg-stage-rose-bg text-stage-rose-text',
};

const COLLAPSED_DOT_CLASSES: Record<SidebarBadgeVariant, string> = {
  blue: 'bg-light-primary',
  emerald: 'bg-success',
  rose: 'bg-light-error',
};

const SidebarNavItem: React.FC<SidebarNavItemProps> = ({
  to,
  end = false,
  icon,
  label,
  category,
  isCollapsed,
  badgeLabel,
  badgeVariant = 'blue',
  badgeTitle,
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

  const showBadge =
    badgeLabel !== null && badgeLabel !== undefined && String(badgeLabel).length > 0;

  return (
    <div onMouseEnter={handleMouseEnter} onMouseLeave={handleMouseLeave}>
      <NavLink
        to={to}
        end={end}
        aria-label={label}
        className={({ isActive }) =>
          isCollapsed
            ? `relative flex items-center justify-center w-10 h-10 mx-auto rounded-[10px] transition-all duration-state-change ease-state-change ${
                isActive
                  ? 'bg-light-primary text-white hover:text-white shadow-[0_4px_12px_-2px_rgba(37,99,235,0.4)]'
                  : 'text-[#64748B] dark:text-[#94A3B8] hover:bg-slate-well hover:text-light-on-surface'
              }`
            : `group flex items-center justify-between gap-2 min-h-[38px] px-3 py-2 rounded-[10px] font-body text-[13.5px] leading-5 tracking-[-0.005em] transition-all duration-state-change ease-state-change ${
                isActive
                  ? 'bg-light-primary text-white hover:text-white font-semibold shadow-[0_4px_12px_-2px_rgba(37,99,235,0.35)]'
                  : 'text-[#475569] dark:text-[#94A3B8] hover:bg-slate-well hover:text-light-on-surface font-medium'
              }`
        }
      >
        {({ isActive }) => (
          <>
            <span className="flex items-center gap-3 min-w-0">
              <span
                className={`relative flex items-center justify-center shrink-0 transition-colors ${
                  isActive
                    ? 'text-white group-hover:text-white'
                    : 'text-[#64748B] dark:text-[#64748B] group-hover:text-light-on-surface'
                }`}
              >
                {icon}
                {isCollapsed && showBadge && (
                  <span
                    className={`absolute -top-0.5 -right-1 w-2 h-2 rounded-full border border-bento-sidebar ${COLLAPSED_DOT_CLASSES[badgeVariant]}`}
                  />
                )}
              </span>
              {!isCollapsed && <span className="truncate">{label}</span>}
            </span>

            {!isCollapsed && showBadge && (
              <span
                title={badgeTitle}
                className={`px-2 py-0.5 min-w-[22px] text-center rounded-full font-mono text-[11px] font-semibold leading-4 tabular-nums shrink-0 ${
                  isActive ? 'bg-white/20 text-white' : BADGE_VARIANT_CLASSES[badgeVariant]
                }`}
              >
                {badgeLabel}
              </span>
            )}

            {!isCollapsed && !showBadge && isActive && (
              <span className="w-1.5 h-1.5 rounded-full bg-white shrink-0" />
            )}
          </>
        )}
      </NavLink>

      {isCollapsed && (
        <SidebarPortalTooltip
          visible={isHovered}
          targetRect={targetRect}
          title={showBadge ? `${label} (${badgeLabel})` : label}
          subtitle={subtitle}
          badge={
            showBadge && badgeTitle ? (
              <div className="text-[11px] text-slate-300 font-mono tabular-nums mt-0.5">
                {badgeTitle}
              </div>
            ) : undefined
          }
        />
      )}
    </div>
  );
};

interface SidebarSubLinkProps {
  to: string;
  end?: boolean;
  icon: React.ReactNode;
  label: string;
  forceActive?: boolean;
}

const SidebarSubLink: React.FC<SidebarSubLinkProps> = ({
  to,
  end = false,
  icon,
  label,
  forceActive = false,
}) => (
  <NavLink
    to={to}
    end={end}
    className={({ isActive }) => {
      const active = isActive || forceActive;
      return `group flex items-center gap-2.5 min-h-[34px] px-3 py-1.5 rounded-[8px] font-body text-[13px] transition-colors duration-state-change ${
        active
          ? 'bg-light-primary-container text-light-on-primary-container hover:text-light-on-primary-container font-semibold'
          : 'text-[#475569] dark:text-[#94A3B8] hover:bg-slate-well hover:text-light-on-surface font-medium'
      }`;
    }}
  >
    {({ isActive }) => {
      const active = isActive || forceActive;
      return (
        <>
          <span
            className={`flex items-center justify-center shrink-0 transition-colors ${
              active
                ? 'text-light-primary group-hover:text-light-primary'
                : 'text-[#64748B] dark:text-[#64748B] group-hover:text-light-on-surface'
            }`}
          >
            {icon}
          </span>
          <span className="truncate">{label}</span>
        </>
      );
    }}
  </NavLink>
);

const SidebarSectionLabel: React.FC<{ label: string; isCollapsed: boolean; bordered?: boolean }> = ({
  label,
  isCollapsed,
  bordered = false,
}) => {
  if (isCollapsed) {
    return <div className="my-2 border-t border-hairline-border" />;
  }
  return (
    <div
      className={`px-3 pb-1.5 font-label text-[11px] font-semibold uppercase tracking-[0.07em] text-[#94A3B8] dark:text-[#64748B] select-none ${
        bordered ? 'pt-3 mt-2 border-t border-hairline-border/70' : 'pt-1.5'
      }`}
    >
      {label}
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

export const Sidebar: React.FC<SidebarProps> = ({
  activeModuleMode,
  isMobileOpen = false,
  onCloseMobile,
  isCollapsedProp,
  onToggleCollapseProp,
}) => {
  const { t, i18n } = useTranslation();
  const location = useLocation();
  const navigate = useNavigate();
  const { user, isTenantAdmin, isLabAdmin, isClinicAdmin, isClinicDoctor, logout, loggingOut } = useAuth();
  const {
    isClinicEnabled,
    isLabEnabled,
    canSwitchModules,
    setActiveModuleMode,
    clinicType,
    hasClinicFeature,
  } = useModule();
  const { socket, reminderSyncTick } = useNotifications();
  const [sidebarMetrics, setSidebarMetrics] = useState<SidebarMetricsResponse | null>(null);
  const refreshTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const activeCurrency =
    sidebarMetrics?.currency || (user?.activeTenant?.settings as any)?.currency || 'MXN';
  const currencyLocale = i18n.language?.startsWith('en') ? 'en' : 'es-MX';

  const fetchSidebarMetrics = useCallback(async () => {
    if (!user?.activeTenant || (activeModuleMode !== 'LAB' && activeModuleMode !== 'CLINIC')) {
      setSidebarMetrics(null);
      return;
    }

    try {
      const res = await sidebarMetricsService.getMetrics(activeModuleMode);
      setSidebarMetrics(res);
    } catch {
      // Keep previous metrics intact on transient network failure
    }
  }, [user?.activeTenant, activeModuleMode]);

  const scheduleMetricsRefresh = useCallback(() => {
    if (refreshTimerRef.current) {
      clearTimeout(refreshTimerRef.current);
    }
    refreshTimerRef.current = setTimeout(() => {
      refreshTimerRef.current = null;
      fetchSidebarMetrics();
    }, 250);
  }, [fetchSidebarMetrics]);

  useEffect(() => {
    fetchSidebarMetrics();
  }, [fetchSidebarMetrics, user?.id, user?.activeBranchId, reminderSyncTick]);

  useEffect(() => {
    if (!user?.activeTenant || (activeModuleMode !== 'LAB' && activeModuleMode !== 'CLINIC')) {
      return;
    }

    const handleFocusOrVisibility = () => {
      if (document.visibilityState === 'visible') {
        scheduleMetricsRefresh();
      }
    };

    window.addEventListener('focus', scheduleMetricsRefresh);
    document.addEventListener('visibilitychange', handleFocusOrVisibility);
    const intervalId = setInterval(fetchSidebarMetrics, 60_000);

    return () => {
      window.removeEventListener('focus', scheduleMetricsRefresh);
      document.removeEventListener('visibilitychange', handleFocusOrVisibility);
      clearInterval(intervalId);
      if (refreshTimerRef.current) {
        clearTimeout(refreshTimerRef.current);
        refreshTimerRef.current = null;
      }
    };
  }, [user?.activeTenant, activeModuleMode, fetchSidebarMetrics, scheduleMetricsRefresh]);

  useEffect(() => {
    if (!socket || !user?.activeTenant) return;

    const handleRealtimeMetrics = () => {
      scheduleMetricsRefresh();
    };

    const handleNotification = (notification: { type?: string }) => {
      if (notification?.type?.startsWith('REMINDER')) {
        scheduleMetricsRefresh();
      }
    };

    socket.on('work_order:created', handleRealtimeMetrics);
    socket.on('work_order:updated', handleRealtimeMetrics);
    socket.on('clinic:dashboard_updated', handleRealtimeMetrics);
    socket.on('sidebar:metrics_updated', handleRealtimeMetrics);
    socket.on('notification:new', handleNotification);

    return () => {
      socket.off('work_order:created', handleRealtimeMetrics);
      socket.off('work_order:updated', handleRealtimeMetrics);
      socket.off('clinic:dashboard_updated', handleRealtimeMetrics);
      socket.off('sidebar:metrics_updated', handleRealtimeMetrics);
      socket.off('notification:new', handleNotification);
    };
  }, [socket, user?.activeTenant, scheduleMetricsRefresh]);

  const financeBadgeLabel = useMemo(() => {
    if (!sidebarMetrics || sidebarMetrics.financeCollected === null) return null;
    return formatCompactCurrency(sidebarMetrics.financeCollected, activeCurrency);
  }, [sidebarMetrics, activeCurrency]);

  const financeBadgeTitle = useMemo(() => {
    if (!sidebarMetrics || sidebarMetrics.financeCollected === null) return undefined;
    return t('nav.totalCollectedTooltip', {
      amount: formatCurrency(sidebarMetrics.financeCollected, activeCurrency, currencyLocale),
    });
  }, [sidebarMetrics, activeCurrency, currencyLocale, t]);

  const expensesBadgeLabel = useMemo(() => {
    if (!sidebarMetrics || sidebarMetrics.expensesAmount === null) return null;
    return formatCompactCurrency(sidebarMetrics.expensesAmount, activeCurrency);
  }, [sidebarMetrics, activeCurrency]);

  const expensesBadgeTitle = useMemo(() => {
    if (!sidebarMetrics || sidebarMetrics.expensesAmount === null) return undefined;
    return t('nav.totalExpensesTooltip', {
      amount: formatCurrency(sidebarMetrics.expensesAmount, activeCurrency, currencyLocale),
    });
  }, [sidebarMetrics, activeCurrency, currencyLocale, t]);

  const remindersBadgeCount = sidebarMetrics?.remindersCount ?? null;
  const remindersBadgeVariant: SidebarBadgeVariant = sidebarMetrics?.remindersOverdue
    ? 'rose'
    : 'blue';

  const [internalCollapsed, setInternalCollapsed] = useState<boolean>(() => {
    return localStorage.getItem('ud_sidebar_collapsed') === 'true';
  });

  const isUserCollapsed = isCollapsedProp !== undefined ? isCollapsedProp : internalCollapsed;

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

  const isCollapsed = isMobileScreen || isMobileOpen ? false : isUserCollapsed;

  const [brandHover, setBrandHover] = useState<{ isHovered: boolean; rect: DOMRect | null }>({
    isHovered: false,
    rect: null,
  });
  const [moduleHover, setModuleHover] = useState<{ isHovered: boolean; rect: DOMRect | null }>({
    isHovered: false,
    rect: null,
  });
  const [scopeHover, setScopeHover] = useState<{ isHovered: boolean; rect: DOMRect | null }>({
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

  // Submenu states (Users, Clinic Users, Appointments, Dental Config)
  const [isLabUsersOpen, setIsLabUsersOpen] = useState<boolean>(() => {
    return location.pathname.startsWith('/lab/users') || location.pathname.startsWith('/lab/staff');
  });
  const [isClinicUsersOpen, setIsClinicUsersOpen] = useState<boolean>(() => {
    return (
      location.pathname.startsWith('/clinic/users') || location.pathname.startsWith('/clinic/staff')
    );
  });
  const [isClinicAppointmentsOpen, setIsClinicAppointmentsOpen] = useState<boolean>(() => {
    return location.pathname.startsWith('/clinic/appointments');
  });
  const [isClinicLabsOpen, setIsClinicLabsOpen] = useState<boolean>(() => {
    return location.pathname.startsWith('/clinic/labs');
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

  const prevPathRef = React.useRef(location.pathname);
  useEffect(() => {
    const p = location.pathname;
    if (p.startsWith('/lab/users') || p.startsWith('/lab/staff')) {
      setIsLabUsersOpen(true);
    }
    if (p.startsWith('/clinic/users') || p.startsWith('/clinic/staff')) {
      setIsClinicUsersOpen(true);
    }
    if (p.startsWith('/clinic/appointments')) {
      setIsClinicAppointmentsOpen(true);
    }
    if (p.startsWith('/clinic/labs')) {
      setIsClinicLabsOpen(true);
    }
    if (p.startsWith('/clinic/configurations') || p.startsWith('/clinic/payment-methods')) {
      setIsDentalConfigOpen(true);
    }

    if (prevPathRef.current !== p) {
      prevPathRef.current = p;
      onCloseMobileRef.current?.();
    }
  }, [location.pathname]);

  const toggleCollapse =
    onToggleCollapseProp ||
    (() => {
      setInternalCollapsed((prev) => {
        const next = !prev;
        localStorage.setItem('ud_sidebar_collapsed', String(next));
        return next;
      });
    });

  const handleModuleSwitch = (mode: 'CLINIC' | 'LAB') => {
    setActiveModuleMode(mode);
    navigate('/');
  };

  const rawBrandName = isTenantContext ? user!.activeTenant!.name : 'Unified Dental';
  const brandName = formatTitleCase(rawBrandName);
  const tenantLogoUrl = isTenantContext ? (user?.activeTenant?.settings as any)?.logoUrl : null;

  const brandSubtitle = useMemo(() => {
    if (!isTenantContext) return t('nav.platformAdmin', 'PLATFORM ADMIN');
    if (isTenantAdmin) return t('nav.tenantAdminRole', 'TENANT ADMIN');
    if (activeModuleMode === 'LAB') return t('header.labModule', 'DENTAL LAB CORE');
    return t('header.clinicModule', 'DENTAL CLINIC');
  }, [isTenantContext, isTenantAdmin, activeModuleMode, t]);

  const activeBranchMeta = useMemo(() => {
    if (!isTenantContext) {
      return {
        label: t('nav.globalScope', 'Global Scope'),
        badge: t('nav.platformScopeBadge', 'Platform'),
      };
    }
    const allBranches = user?.availableBranches || [];
    const scopedBranches = allBranches.filter((b) => {
      if (activeModuleMode === 'PLATFORM') return true;
      return (b.moduleKey || 'CLINIC').toUpperCase() === activeModuleMode;
    });
    const isAll = !user?.activeBranchId || user.activeBranchId === 'all';
    const currentBranch = isAll
      ? null
      : scopedBranches.find((b) => b.id === user?.activeBranchId) ||
        allBranches.find((b) => b.id === user?.activeBranchId);

    if (currentBranch) {
      return {
        label: currentBranch.name,
        badge: currentBranch.code || 'BR',
      };
    }
    return {
      label: t('header.allBranches', 'All Branches'),
      badge:
        scopedBranches.length > 0
          ? `${scopedBranches.length} ${t('common.active', 'Active')}`
          : t('header.allBranchesBadge', 'ALL'),
    };
  }, [isTenantContext, user?.availableBranches, user?.activeBranchId, activeModuleMode, t]);

  const showSidebarModuleSwitcher =
    isTenantContext && canSwitchModules && !isClinicDoctor && isClinicEnabled && isLabEnabled;

  const isLabUsersActive =
    location.pathname.startsWith('/lab/users') || location.pathname.startsWith('/lab/staff');
  const isClinicUsersActive =
    location.pathname.startsWith('/clinic/users') || location.pathname.startsWith('/clinic/staff');
  const isClinicAppointmentsActive = location.pathname.startsWith('/clinic/appointments');
  const isClinicLabsActive = location.pathname.startsWith('/clinic/labs');
  const isDentalConfigActive =
    location.pathname.startsWith('/clinic/configurations') ||
    location.pathname.startsWith('/clinic/payment-methods');

  const iconProps = { size: 18, strokeWidth: 1.75 };

  return (
    <>
      {/* Mobile Slide-Over Backdrop */}
      {isMobileOpen && (
        <div
          className="fixed inset-0 bg-slate-950/60 backdrop-blur-[2px] z-[999] lg:hidden"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}

      {/* Fixed Floating Bento Sidebar */}
      <aside
        className={`bg-bento-sidebar rounded-xl border border-hairline-border shadow-bento flex flex-col justify-between transition-all duration-surface-enter ease-surface-enter shrink-0 overflow-hidden ${
          isMobileOpen
            ? 'fixed inset-y-3 left-3 z-[1000] w-[272px] max-w-[calc(100vw-24px)] flex p-4'
            : `hidden lg:flex lg:h-full ${isCollapsed ? 'lg:w-[76px] p-3' : 'lg:w-[256px] p-4'}`
        }`}
      >
        {/* Top Fixed Brand + Module Switcher + Internally Scrollable Nav */}
        <div className="flex flex-col gap-3 min-h-0 flex-1">
          {/* Brand Header */}
          {!isCollapsed ? (
            <div className="flex items-center justify-between gap-2 px-1 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <div
                  className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 overflow-hidden ${
                    tenantLogoUrl
                      ? 'bg-light-surface border border-stage-blue-border shadow-bento'
                      : 'bg-light-primary text-white shadow-[0_2px_8px_rgba(37,99,235,0.28)]'
                  }`}
                >
                  {tenantLogoUrl ? (
                    <img
                      src={tenantLogoUrl}
                      alt={brandName}
                      className="w-full h-full object-contain p-1"
                    />
                  ) : (
                    <ToothIcon size={18} strokeWidth={1.9} />
                  )}
                </div>
                <div className="min-w-0">
                  <div
                    className="font-headline text-[15px] font-bold tracking-[-0.015em] text-light-on-surface leading-tight truncate"
                    title={brandName}
                  >
                    {brandName}
                  </div>
                  <div className="font-label text-[10.5px] font-semibold text-[#64748B] dark:text-[#94A3B8] uppercase tracking-[0.07em] leading-tight mt-0.5 truncate">
                    {brandSubtitle}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {isMobileOpen && onCloseMobile && (
                  <button
                    type="button"
                    onClick={onCloseMobile}
                    aria-label={t('common.close', 'Close')}
                    className="lg:hidden w-8 h-8 rounded-md bg-transparent text-[#64748B] dark:text-[#94A3B8] hover:bg-slate-well hover:text-light-on-surface flex items-center justify-center transition-colors"
                  >
                    <X size={18} strokeWidth={1.8} />
                  </button>
                )}
                <button
                  type="button"
                  onClick={toggleCollapse}
                  title={t('nav.collapseSidebar', 'Collapse Sidebar')}
                  aria-label={t('nav.collapseSidebar', 'Collapse Sidebar')}
                  className="hidden lg:flex w-7 h-7 rounded-md bg-transparent text-[#64748B] dark:text-[#94A3B8] hover:bg-slate-well hover:text-light-on-surface items-center justify-center transition-colors"
                >
                  <ChevronLeft size={16} strokeWidth={1.8} />
                </button>
              </div>
            </div>
          ) : (
            <div
              className="flex justify-center shrink-0"
              onMouseEnter={(e) =>
                setBrandHover({ isHovered: true, rect: e.currentTarget.getBoundingClientRect() })
              }
              onMouseLeave={() => setBrandHover({ isHovered: false, rect: null })}
            >
              <button
                type="button"
                onClick={toggleCollapse}
                aria-label={t('nav.expandSidebar', 'Expand Sidebar')}
                className="group relative w-10 h-10 rounded-full bg-light-primary text-white shadow-bento flex items-center justify-center overflow-hidden"
              >
                {tenantLogoUrl ? (
                  <img
                    src={tenantLogoUrl}
                    alt={brandName}
                    className="w-full h-full object-contain p-1 bg-light-surface group-hover:opacity-20 transition-opacity"
                  />
                ) : (
                  <span className="group-hover:opacity-0 transition-opacity flex items-center justify-center">
                    <ToothIcon size={18} strokeWidth={1.9} />
                  </span>
                )}
                <span className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity bg-light-primary text-white">
                  <ChevronRight size={18} strokeWidth={2} />
                </span>
              </button>
              <SidebarPortalTooltip
                visible={brandHover.isHovered}
                targetRect={brandHover.rect}
                title={brandName}
                subtitle={brandSubtitle}
              />
            </div>
          )}

          {/* Tenant Admin Exclusive Sidebar Module Switcher */}
          {showSidebarModuleSwitcher &&
            (!isCollapsed ? (
              <div className="ui-segmented-track rounded-lg grid grid-cols-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleModuleSwitch('CLINIC')}
                  className={`ui-segmented-btn min-h-[36px] sm:min-h-[34px] px-2 py-1.5 rounded-md text-label-md ${
                    activeModuleMode === 'CLINIC'
                      ? 'ui-segmented-btn-active'
                      : 'ui-segmented-btn-inactive'
                  }`}
                >
                  <Stethoscope size={14} strokeWidth={1.85} />
                  <span className="truncate">{t('nav.clinicShort', 'Clinic')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleModuleSwitch('LAB')}
                  className={`ui-segmented-btn min-h-[36px] sm:min-h-[34px] px-2 py-1.5 rounded-md text-label-md ${
                    activeModuleMode === 'LAB'
                      ? 'ui-segmented-btn-active'
                      : 'ui-segmented-btn-inactive'
                  }`}
                >
                  <FlaskConical size={14} strokeWidth={1.85} />
                  <span className="truncate">{t('nav.dentalLabShort', 'Dental Lab')}</span>
                </button>
              </div>
            ) : (
              <div
                className="flex justify-center shrink-0"
                onMouseEnter={(e) =>
                  setModuleHover({ isHovered: true, rect: e.currentTarget.getBoundingClientRect() })
                }
                onMouseLeave={() => setModuleHover({ isHovered: false, rect: null })}
              >
                <button
                  type="button"
                  onClick={() => handleModuleSwitch(activeModuleMode === 'CLINIC' ? 'LAB' : 'CLINIC')}
                  aria-label={t('header.switchModule', 'Switch Module')}
                  className="w-10 h-10 rounded-[10px] bg-light-primary-container border border-stage-blue-border text-light-on-primary-container flex items-center justify-center hover:opacity-90 transition-opacity"
                >
                  {activeModuleMode === 'CLINIC' ? (
                    <Stethoscope size={18} strokeWidth={1.8} />
                  ) : (
                    <FlaskConical size={18} strokeWidth={1.8} />
                  )}
                </button>
                <SidebarPortalTooltip
                  visible={moduleHover.isHovered}
                  targetRect={moduleHover.rect}
                  title={
                    activeModuleMode === 'CLINIC'
                      ? t('header.clinicModule', 'Dental Clinic')
                      : t('header.labModule', 'Dental Laboratory')
                  }
                  subtitle={t('header.switchModule', 'Click to switch module')}
                />
              </div>
            ))}

          {/* Vertically Scrollable Navigation List */}
          <nav
            aria-label={brandSubtitle}
            className="flex-1 min-h-0 overflow-y-auto bento-thin-scroll space-y-1 pr-1"
            onClick={(e) => {
              if ((e.target as HTMLElement).closest('a')) {
                onCloseMobileRef.current?.();
              }
            }}
          >
            {/* 1. Platform Super Admin */}
            {isPlatformAdmin ? (
              <div className="space-y-0.5">
                <SidebarSectionLabel
                  label={t('nav.platformGroup', 'PLATFORM')}
                  isCollapsed={isCollapsed}
                />
                <SidebarNavItem
                  to="/"
                  end
                  icon={<LayoutGrid {...iconProps} />}
                  label={t('nav.dashboard')}
                  category={t('nav.platformAdmin', 'Platform Admin')}
                  isCollapsed={isCollapsed}
                />
                <SidebarNavItem
                  to="/tenants"
                  icon={<Building2 {...iconProps} />}
                  label={t('nav.tenants')}
                  category={t('nav.platformAdmin', 'Platform Admin')}
                  isCollapsed={isCollapsed}
                />
                <SidebarNavItem
                  to="/modules"
                  icon={<Layers {...iconProps} />}
                  label={t('nav.modules')}
                  category={t('nav.platformAdmin', 'Platform Admin')}
                  isCollapsed={isCollapsed}
                />
                <SidebarNavItem
                  to="/plans"
                  icon={<CreditCard {...iconProps} />}
                  label={t('nav.subscriptionPlans')}
                  category={t('nav.platformAdmin', 'Platform Admin')}
                  isCollapsed={isCollapsed}
                />
                <SidebarNavItem
                  to="/qr-inquiries"
                  icon={<QrCode {...iconProps} />}
                  label={t('nav.qrInquiries', 'QR Inquiries')}
                  category={t('nav.platformAdmin', 'Platform Admin')}
                  isCollapsed={isCollapsed}
                />
                <SidebarNavItem
                  to="/support-portal"
                  icon={<LifeBuoy {...iconProps} />}
                  label={t('nav.supportPortal', 'Support Portal')}
                  category={t('nav.platformAdmin', 'Platform Admin')}
                  isCollapsed={isCollapsed}
                />
              </div>
            ) : isLabTechnician ? (
              /* 2. Lab Technician */
              <div className="space-y-0.5">
                <SidebarSectionLabel
                  label={t('nav.operationsGroup', 'OPERATIONS')}
                  isCollapsed={isCollapsed}
                />
                <SidebarNavItem
                  to="/"
                  end
                  icon={<LayoutGrid {...iconProps} />}
                  label={t('nav.dashboard')}
                  category={t('header.labModule')}
                  isCollapsed={isCollapsed}
                />
                <SidebarNavItem
                  to="/lab/work-orders/my"
                  icon={<ClipboardList {...iconProps} />}
                  label={t('nav.myWorkorder')}
                  category={t('header.labModule')}
                  isCollapsed={isCollapsed}
                />
                <SidebarNavItem
                  to="/lab/work-orders/requested"
                  icon={<Clock {...iconProps} />}
                  label={t('nav.requestedOrder')}
                  category={t('header.labModule')}
                  isCollapsed={isCollapsed}
                />
                <SidebarNavItem
                  to="/reminders"
                  icon={<Bell {...iconProps} />}
                  label={t('nav.reminder')}
                  category={t('header.labModule')}
                  badgeLabel={remindersBadgeCount}
                  badgeVariant={remindersBadgeVariant}
                  isCollapsed={isCollapsed}
                />
              </div>
            ) : (isTenantAdmin || isLabAdmin) && activeModuleMode === 'LAB' && isLabEnabled ? (
              /* 3. Tenant Admin & Lab Admin (LAB Module — All Sections Always Visible) */
              <>
                <div className="space-y-0.5">
                  <SidebarSectionLabel
                    label={t('nav.coreOperations')}
                    isCollapsed={isCollapsed}
                  />
                  <SidebarNavItem
                    to="/"
                    end
                    icon={<LayoutGrid {...iconProps} />}
                    label={t('nav.dashboard')}
                    category={t('nav.coreOperations')}
                    isCollapsed={isCollapsed}
                  />
                  {isTenantAdmin && (
                    <SidebarNavItem
                      to="/branches"
                      icon={<GitBranch {...iconProps} />}
                      label={t('nav.branches')}
                      category={t('nav.coreOperations')}
                      isCollapsed={isCollapsed}
                    />
                  )}
                  <SidebarNavItem
                    to="/finance"
                    icon={<DollarSign {...iconProps} />}
                    label={t('nav.finance')}
                    category={t('nav.coreOperations')}
                    badgeLabel={financeBadgeLabel}
                    badgeVariant="emerald"
                    badgeTitle={financeBadgeTitle}
                    isCollapsed={isCollapsed}
                  />
                  <SidebarNavItem
                    to="/reminders"
                    icon={<Bell {...iconProps} />}
                    label={t('nav.reminder')}
                    category={t('nav.coreOperations')}
                    badgeLabel={remindersBadgeCount}
                    badgeVariant={remindersBadgeVariant}
                    isCollapsed={isCollapsed}
                  />
                  <SidebarNavItem
                    to="/inventory"
                    icon={<Package {...iconProps} />}
                    label={t('nav.inventory')}
                    category={t('nav.coreOperations')}
                    badgeLabel={sidebarMetrics?.inventoryCount}
                    badgeVariant="blue"
                    isCollapsed={isCollapsed}
                  />
                  <SidebarNavItem
                    to="/expenses"
                    icon={<Receipt {...iconProps} />}
                    label={t('nav.expenses')}
                    category={t('nav.coreOperations')}
                    badgeLabel={expensesBadgeLabel}
                    badgeVariant="rose"
                    badgeTitle={expensesBadgeTitle}
                    isCollapsed={isCollapsed}
                  />
                </div>

                <div className="space-y-0.5">
                  <SidebarSectionLabel
                    label={t('nav.dentalLab')}
                    isCollapsed={isCollapsed}
                    bordered
                  />
                  {!isCollapsed ? (
                    <div className="space-y-0.5">
                      <button
                        type="button"
                        onClick={() => setIsLabUsersOpen((prev) => !prev)}
                        aria-expanded={isLabUsersOpen}
                        className={`w-full flex items-center justify-between gap-2.5 min-h-[38px] px-3 py-2 rounded-[10px] font-body text-[13.5px] leading-5 bg-transparent transition-colors ${
                          isLabUsersActive
                            ? 'text-light-on-surface font-semibold bg-slate-well/60'
                            : 'text-[#475569] dark:text-[#94A3B8] hover:bg-slate-well hover:text-light-on-surface font-medium'
                        }`}
                      >
                        <span className="flex items-center gap-3 min-w-0">
                          <Users
                            {...iconProps}
                            className="text-[#64748B] dark:text-[#64748B] shrink-0"
                          />
                          <span className="truncate">{t('nav.labUsers')}</span>
                        </span>
                        <ChevronRight
                          size={14}
                          strokeWidth={1.8}
                          className={`text-[#94A3B8] shrink-0 transition-transform duration-state-change ${
                            isLabUsersOpen ? 'rotate-90' : ''
                          }`}
                        />
                      </button>

                      {isLabUsersOpen && (
                        <div className="ml-[21px] pl-3.5 border-l border-hairline-border space-y-0.5 mt-0.5">
                          {isTenantAdmin && (
                            <SidebarSubLink
                              to="/lab/users/admin"
                              icon={<ShieldCheck size={15} strokeWidth={1.75} />}
                              label={t('nav.labAdmin')}
                            />
                          )}
                          <SidebarSubLink
                            to="/lab/users/technicians"
                            icon={<User size={15} strokeWidth={1.75} />}
                            label={t('nav.technician')}
                          />
                          <SidebarSubLink
                            to="/lab/users/doctors"
                            icon={<Stethoscope size={15} strokeWidth={1.75} />}
                            label={t('nav.doctors')}
                          />
                        </div>
                      )}
                    </div>
                  ) : (
                    <>
                      {isTenantAdmin && (
                        <SidebarNavItem
                          to="/lab/users/admin"
                          icon={<ShieldCheck {...iconProps} />}
                          label={t('nav.labAdmin')}
                          category={t('header.labModule')}
                          isCollapsed={isCollapsed}
                        />
                      )}
                      <SidebarNavItem
                        to="/lab/users/technicians"
                        icon={<Wrench {...iconProps} />}
                        label={t('nav.technician')}
                        category={t('header.labModule')}
                        isCollapsed={isCollapsed}
                      />
                      <SidebarNavItem
                        to="/lab/users/doctors"
                        icon={<Stethoscope {...iconProps} />}
                        label={t('nav.doctors')}
                        category={t('header.labModule')}
                        isCollapsed={isCollapsed}
                      />
                    </>
                  )}

                  {isLabAdmin && !isTenantAdmin && (
                    <SidebarNavItem
                      to="/lab/clinics"
                      icon={<Building2 {...iconProps} />}
                      label={t('nav.clinics')}
                      category={t('header.labModule')}
                      isCollapsed={isCollapsed}
                    />
                  )}
                  <SidebarNavItem
                    to="/lab/odontogram"
                    icon={<ToothIcon size={18} strokeWidth={1.75} />}
                    label={t('nav.odontogram')}
                    category={t('header.labModule')}
                    isCollapsed={isCollapsed}
                  />
                  <SidebarNavItem
                    to="/lab/work-orders"
                    icon={<ClipboardList {...iconProps} />}
                    label={t('nav.labWorkOrdersMenu')}
                    category={t('header.labModule')}
                    badgeLabel={sidebarMetrics?.workOrdersCount}
                    badgeVariant="blue"
                    isCollapsed={isCollapsed}
                  />
                  <SidebarNavItem
                    to="/lab/prosthesis-types"
                    icon={<Sparkles {...iconProps} />}
                    label={t('nav.prosthesisType')}
                    category={t('header.labModule')}
                    isCollapsed={isCollapsed}
                  />
                  <SidebarNavItem
                    to="/lab/processes"
                    icon={<Workflow {...iconProps} />}
                    label={t('nav.process')}
                    category={t('header.labModule')}
                    isCollapsed={isCollapsed}
                  />
                  <SidebarNavItem
                    to="/lab/process-areas"
                    icon={<Layers {...iconProps} />}
                    label={t('nav.processAreas')}
                    category={t('header.labModule')}
                    isCollapsed={isCollapsed}
                  />
                  {isLabAdmin && (
                    <SidebarNavItem
                      to="/lab/bulk-upload"
                      icon={<FileSpreadsheet {...iconProps} />}
                      label={t('nav.bulkUpload', 'Bulk Upload')}
                      category={t('header.labModule')}
                      isCollapsed={isCollapsed}
                    />
                  )}
                  <SidebarNavItem
                    to="/lab/payment-methods"
                    icon={<CreditCard {...iconProps} />}
                    label={t('nav.paymentMethods', 'Payment Methods')}
                    category={t('header.labModule')}
                    isCollapsed={isCollapsed}
                  />
                  <SidebarNavItem
                    to="/lab/whatsapp-templates"
                    icon={<MessageSquare {...iconProps} />}
                    label={t('nav.whatsappTemplate')}
                    category={t('header.labModule')}
                    isCollapsed={isCollapsed}
                  />
                  <SidebarNavItem
                    to="/lab/support"
                    icon={<LifeBuoy {...iconProps} />}
                    label={t('nav.supportPortal', 'Support Portal')}
                    category={t('header.labModule')}
                    isCollapsed={isCollapsed}
                  />
                </div>
              </>
            ) : activeModuleMode === 'CLINIC' && isClinicEnabled ? (
              /* 4. Dental Clinic Module (All Sections Always Visible + Configurable Menu Gating) */
              <>
                <div className="space-y-0.5">
                  <SidebarSectionLabel
                    label={t('nav.coreOperations')}
                    isCollapsed={isCollapsed}
                  />
                  <SidebarNavItem
                    to="/"
                    end
                    icon={<LayoutGrid {...iconProps} />}
                    label={t('nav.dashboard')}
                    category={t('nav.coreOperations')}
                    isCollapsed={isCollapsed}
                  />
                  {isTenantAdmin && (
                    <SidebarNavItem
                      to="/branches"
                      icon={<GitBranch {...iconProps} />}
                      label={t('nav.branches')}
                      category={t('nav.coreOperations')}
                      isCollapsed={isCollapsed}
                    />
                  )}
                  {(isTenantAdmin || isClinicAdmin) && hasClinicFeature('finance') && (
                    <SidebarNavItem
                      to="/finance"
                      icon={<DollarSign {...iconProps} />}
                      label={t('nav.finance')}
                      category={t('nav.coreOperations')}
                      badgeLabel={financeBadgeLabel}
                      badgeVariant="emerald"
                      badgeTitle={financeBadgeTitle}
                      isCollapsed={isCollapsed}
                    />
                  )}
                  {hasClinicFeature('reminders') && (
                    <SidebarNavItem
                      to="/reminders"
                      icon={<Bell {...iconProps} />}
                      label={t('nav.reminder')}
                      category={t('nav.coreOperations')}
                      badgeLabel={remindersBadgeCount}
                      badgeVariant={remindersBadgeVariant}
                      isCollapsed={isCollapsed}
                    />
                  )}
                  {!isClinicDoctor && hasClinicFeature('inventory') && (
                    <SidebarNavItem
                      to="/inventory"
                      icon={<Package {...iconProps} />}
                      label={t('nav.inventory')}
                      category={t('nav.coreOperations')}
                      badgeLabel={sidebarMetrics?.inventoryCount}
                      badgeVariant="blue"
                      isCollapsed={isCollapsed}
                    />
                  )}
                  {!isClinicDoctor && hasClinicFeature('expenses') && (
                    <SidebarNavItem
                      to="/expenses"
                      icon={<Receipt {...iconProps} />}
                      label={t('nav.expenses')}
                      category={t('nav.coreOperations')}
                      badgeLabel={expensesBadgeLabel}
                      badgeVariant="rose"
                      badgeTitle={expensesBadgeTitle}
                      isCollapsed={isCollapsed}
                    />
                  )}
                </div>

                {(isClinicDoctor
                  ? hasClinicFeature('appointments') || hasClinicFeature('clinic_labs')
                  : hasClinicFeature('clinic_users') ||
                    hasClinicFeature('patients') ||
                    hasClinicFeature('appointments') ||
                    hasClinicFeature('income') ||
                    ((isTenantAdmin || isClinicAdmin) && hasClinicFeature('medicines')) ||
                    hasClinicFeature('clinic_labs') ||
                    hasClinicFeature('dental_configuration')) && (
                  <div className="space-y-0.5">
                    <SidebarSectionLabel
                      label={clinicType?.name || t('nav.dentalClinic')}
                      isCollapsed={isCollapsed}
                      bordered
                    />

                    {!isClinicDoctor &&
                      hasClinicFeature('clinic_users') &&
                      (!isCollapsed ? (
                        <div className="space-y-0.5">
                          <button
                            type="button"
                            onClick={() => setIsClinicUsersOpen((prev) => !prev)}
                            aria-expanded={isClinicUsersOpen}
                            className={`w-full flex items-center justify-between gap-2.5 min-h-[38px] px-3 py-2 rounded-[10px] font-body text-[13.5px] leading-5 bg-transparent transition-colors ${
                              isClinicUsersActive
                                ? 'text-light-on-surface font-semibold bg-slate-well/60'
                                : 'text-[#475569] dark:text-[#94A3B8] hover:bg-slate-well hover:text-light-on-surface font-medium'
                            }`}
                          >
                            <span className="flex items-center gap-3 min-w-0">
                              <Users
                                {...iconProps}
                                className="text-[#64748B] dark:text-[#64748B] shrink-0"
                              />
                              <span className="truncate">{t('nav.clinicUsers')}</span>
                            </span>
                            <ChevronRight
                              size={14}
                              strokeWidth={1.8}
                              className={`text-[#94A3B8] shrink-0 transition-transform duration-state-change ${
                                isClinicUsersOpen ? 'rotate-90' : ''
                              }`}
                            />
                          </button>

                          {isClinicUsersOpen && (
                            <div className="ml-[21px] pl-3.5 border-l border-hairline-border space-y-0.5 mt-0.5">
                              {isTenantAdmin && (
                                <SidebarSubLink
                                  to="/clinic/users/admin"
                                  icon={<ShieldCheck size={15} strokeWidth={1.75} />}
                                  label={t('nav.clinicAdmin')}
                                />
                              )}
                              <SidebarSubLink
                                to="/clinic/users/staff"
                                icon={<User size={15} strokeWidth={1.75} />}
                                label={t('nav.clinicStaff')}
                              />
                              <SidebarSubLink
                                to="/clinic/users/doctors"
                                icon={<Stethoscope size={15} strokeWidth={1.75} />}
                                label={t('nav.clinicDoctors')}
                              />
                            </div>
                          )}
                        </div>
                      ) : (
                        <>
                          {isTenantAdmin && (
                            <SidebarNavItem
                              to="/clinic/users/admin"
                              icon={<ShieldCheck {...iconProps} />}
                              label={t('nav.clinicAdmin')}
                              isCollapsed={isCollapsed}
                            />
                          )}
                          <SidebarNavItem
                            to="/clinic/users/staff"
                            icon={<BadgeCheck {...iconProps} />}
                            label={t('nav.clinicStaff')}
                            isCollapsed={isCollapsed}
                          />
                          <SidebarNavItem
                            to="/clinic/users/doctors"
                            icon={<Stethoscope {...iconProps} />}
                            label={t('nav.clinicDoctors')}
                            isCollapsed={isCollapsed}
                          />
                        </>
                      ))}

                    {!isClinicDoctor && hasClinicFeature('patients') && (
                      <SidebarNavItem
                        to="/clinic/patients"
                        icon={<UserRound {...iconProps} />}
                        label={t('nav.patient')}
                        badgeLabel={sidebarMetrics?.patientsCount}
                        badgeVariant="blue"
                        isCollapsed={isCollapsed}
                      />
                    )}

                    {hasClinicFeature('appointments') &&
                      (!isCollapsed ? (
                        <div className="space-y-0.5">
                          <button
                            type="button"
                            onClick={() => setIsClinicAppointmentsOpen((prev) => !prev)}
                            aria-expanded={isClinicAppointmentsOpen}
                            className={`w-full flex items-center justify-between gap-2 min-h-[38px] px-3 py-2 rounded-[10px] font-body text-[13.5px] leading-5 bg-transparent transition-colors ${
                              isClinicAppointmentsActive
                                ? 'text-light-on-surface font-semibold bg-slate-well/60'
                                : 'text-[#475569] dark:text-[#94A3B8] hover:bg-slate-well hover:text-light-on-surface font-medium'
                            }`}
                          >
                            <span className="flex items-center gap-3 min-w-0">
                              <CalendarCheck
                                {...iconProps}
                                className="text-[#64748B] dark:text-[#64748B] shrink-0"
                              />
                              <span className="truncate">
                                {t('nav.appointment', 'Appointments')}
                              </span>
                            </span>
                            <span className="flex items-center gap-1.5 shrink-0">
                              {sidebarMetrics?.appointmentsCount !== null &&
                                sidebarMetrics?.appointmentsCount !== undefined && (
                                  <span className="px-2 py-0.5 min-w-[22px] text-center rounded-full font-mono text-[11px] font-semibold leading-4 tabular-nums bg-stage-blue-bg text-stage-blue-text">
                                    {sidebarMetrics.appointmentsCount}
                                  </span>
                                )}
                              <ChevronRight
                                size={14}
                                strokeWidth={1.8}
                                className={`text-[#94A3B8] shrink-0 transition-transform duration-state-change ${
                                  isClinicAppointmentsOpen ? 'rotate-90' : ''
                                }`}
                              />
                            </span>
                          </button>

                          {isClinicAppointmentsOpen && (
                            <div className="ml-[21px] pl-3.5 border-l border-hairline-border space-y-0.5 mt-0.5">
                              <SidebarSubLink
                                to="/clinic/appointments"
                                end
                                icon={<List size={15} strokeWidth={1.75} />}
                                label={t('nav.appointmentList', 'List')}
                              />
                              <SidebarSubLink
                                to="/clinic/appointments/working-hours"
                                icon={<Clock size={15} strokeWidth={1.75} />}
                                label={
                                  isClinicDoctor
                                    ? t('nav.myWorkingHours', 'My Working Hours')
                                    : t('nav.workingHours', 'Working Hours')
                                }
                              />
                            </div>
                          )}
                        </div>
                      ) : (
                        <>
                          <SidebarNavItem
                            to="/clinic/appointments"
                            end
                            icon={<CalendarCheck {...iconProps} />}
                            label={t('nav.appointmentList', 'Appointments List')}
                            badgeLabel={sidebarMetrics?.appointmentsCount}
                            badgeVariant="blue"
                            isCollapsed={isCollapsed}
                          />
                          <SidebarNavItem
                            to="/clinic/appointments/working-hours"
                            icon={<Clock {...iconProps} />}
                            label={
                              isClinicDoctor
                                ? t('nav.myWorkingHours', 'My Working Hours')
                                : t('nav.workingHours', 'Working Hours')
                            }
                            isCollapsed={isCollapsed}
                          />
                        </>
                      ))}

                    {hasClinicFeature('income') && (
                      <SidebarNavItem
                        to="/clinic/income"
                        icon={<DollarSign {...iconProps} />}
                        label={t('nav.income')}
                        isCollapsed={isCollapsed}
                      />
                    )}

                    {(isTenantAdmin || isClinicAdmin) && hasClinicFeature('medicines') && (
                      <SidebarNavItem
                        to="/clinic/medicines"
                        icon={<Pill {...iconProps} />}
                        label={t('nav.medicines', 'Medicine')}
                        category={clinicType?.name || t('nav.dentalClinic')}
                        isCollapsed={isCollapsed}
                      />
                    )}

                    {((isClinicAdmin && !isTenantAdmin) || isClinicDoctor) &&
                      hasClinicFeature('clinic_labs') &&
                      (!isCollapsed ? (
                        <div className="space-y-0.5">
                          <button
                            type="button"
                            onClick={() => setIsClinicLabsOpen((prev) => !prev)}
                            aria-expanded={isClinicLabsOpen}
                            className={`w-full flex items-center justify-between gap-2.5 min-h-[38px] px-3 py-2 rounded-[10px] font-body text-[13.5px] leading-5 bg-transparent transition-colors ${
                              isClinicLabsActive
                                ? 'text-light-on-surface font-semibold bg-slate-well/60'
                                : 'text-[#475569] dark:text-[#94A3B8] hover:bg-slate-well hover:text-light-on-surface font-medium'
                            }`}
                          >
                            <span className="flex items-center gap-3 min-w-0">
                              <FlaskConical
                                {...iconProps}
                                className="text-[#64748B] dark:text-[#64748B] shrink-0"
                              />
                              <span className="truncate">
                                {t('nav.clinicLabs', 'Labs')}
                              </span>
                            </span>
                            <ChevronRight
                              size={14}
                              strokeWidth={1.8}
                              className={`text-[#94A3B8] shrink-0 transition-transform duration-state-change ${
                                isClinicLabsOpen ? 'rotate-90' : ''
                              }`}
                            />
                          </button>

                          {isClinicLabsOpen && (
                            <div className="ml-[21px] pl-3.5 border-l border-hairline-border space-y-0.5 mt-0.5">
                              {isClinicAdmin && !isTenantAdmin && (
                                <SidebarSubLink
                                  to="/clinic/labs"
                                  end
                                  icon={<List size={15} strokeWidth={1.75} />}
                                  label={t('nav.clinicLabsList', 'List')}
                                />
                              )}
                              <SidebarSubLink
                                to="/clinic/labs/work-orders"
                                icon={<ClipboardList size={15} strokeWidth={1.75} />}
                                label={t('nav.clinicLabsWorkOrders', 'Work Orders')}
                              />
                            </div>
                          )}
                        </div>
                      ) : (
                        <>
                          {isClinicAdmin && !isTenantAdmin && (
                            <SidebarNavItem
                              to="/clinic/labs"
                              end
                              icon={<FlaskConical {...iconProps} />}
                              label={t('nav.clinicLabsList', 'List')}
                              isCollapsed={isCollapsed}
                            />
                          )}
                          <SidebarNavItem
                            to="/clinic/labs/work-orders"
                            icon={<ClipboardList {...iconProps} />}
                            label={t('nav.clinicLabsWorkOrders', 'Work Orders')}
                            isCollapsed={isCollapsed}
                          />
                        </>
                      ))}

                    {!isClinicDoctor &&
                      hasClinicFeature('dental_configuration') &&
                      (!isCollapsed ? (
                        <div className="space-y-0.5">
                          <button
                            type="button"
                            onClick={() => setIsDentalConfigOpen((prev) => !prev)}
                            aria-expanded={isDentalConfigOpen}
                            className={`w-full flex items-center justify-between gap-2.5 min-h-[38px] px-3 py-2 rounded-[10px] font-body text-[13.5px] leading-5 bg-transparent transition-colors ${
                              isDentalConfigActive
                                ? 'text-light-on-surface font-semibold bg-slate-well/60'
                                : 'text-[#475569] dark:text-[#94A3B8] hover:bg-slate-well hover:text-light-on-surface font-medium'
                            }`}
                          >
                            <span className="flex items-center gap-3 min-w-0">
                              <Settings
                                {...iconProps}
                                className="text-[#64748B] dark:text-[#64748B] shrink-0"
                              />
                              <span className="truncate">
                                {t('nav.dentalConfiguration', 'Dental Configuration')}
                              </span>
                            </span>
                            <ChevronRight
                              size={14}
                              strokeWidth={1.8}
                              className={`text-[#94A3B8] shrink-0 transition-transform duration-state-change ${
                                isDentalConfigOpen ? 'rotate-90' : ''
                              }`}
                            />
                          </button>

                          {isDentalConfigOpen && (
                            <div className="ml-[21px] pl-3.5 border-l border-hairline-border space-y-0.5 mt-0.5">
                              <SidebarSubLink
                                to="/clinic/configurations/specializations"
                                icon={<Award size={15} strokeWidth={1.75} />}
                                label={t('nav.specialization', 'Specialization')}
                              />
                              <SidebarSubLink
                                to="/clinic/configurations/services"
                                icon={<Wrench size={15} strokeWidth={1.75} />}
                                label={t('nav.services', 'Services')}
                              />
                              <SidebarSubLink
                                to="/clinic/configurations/payment-methods"
                                forceActive={location.pathname === '/clinic/payment-methods'}
                                icon={<CreditCard size={15} strokeWidth={1.75} />}
                                label={t('nav.paymentMethods', 'Payment Methods')}
                              />
                              <SidebarSubLink
                                to="/clinic/configurations/whatsapp-templates"
                                icon={<MessageSquare size={15} strokeWidth={1.75} />}
                                label={t('nav.whatsappTemplate', 'WhatsApp Template')}
                              />
                              <SidebarSubLink
                                to="/clinic/configurations/odontogram-settings"
                                icon={<ToothIcon size={15} strokeWidth={1.75} />}
                                label={t('nav.odontogramSettings', 'Odontogram Settings')}
                              />
                            </div>
                          )}
                        </div>
                      ) : (
                        <>
                          <SidebarNavItem
                            to="/clinic/configurations/specializations"
                            icon={<Award {...iconProps} />}
                            label={t('nav.specialization', 'Specialization')}
                            isCollapsed={isCollapsed}
                          />
                          <SidebarNavItem
                            to="/clinic/configurations/services"
                            icon={<Wrench {...iconProps} />}
                            label={t('nav.services', 'Services')}
                            isCollapsed={isCollapsed}
                          />
                          <SidebarNavItem
                            to="/clinic/configurations/payment-methods"
                            icon={<CreditCard {...iconProps} />}
                            label={t('nav.paymentMethods', 'Payment Methods')}
                            isCollapsed={isCollapsed}
                          />
                          <SidebarNavItem
                            to="/clinic/configurations/whatsapp-templates"
                            icon={<MessageSquare {...iconProps} />}
                            label={t('nav.whatsappTemplate', 'WhatsApp Template')}
                            isCollapsed={isCollapsed}
                          />
                          <SidebarNavItem
                            to="/clinic/configurations/odontogram-settings"
                            icon={<ToothIcon size={18} strokeWidth={1.75} />}
                            label={t('nav.odontogramSettings', 'Odontogram Settings')}
                            isCollapsed={isCollapsed}
                          />
                        </>
                      ))}
                  </div>
                )}
              </>
            ) : (
              /* 5. Fallback Standard Menus */
              <div className="space-y-0.5">
                <SidebarNavItem
                  to="/"
                  end
                  icon={<LayoutGrid {...iconProps} />}
                  label={t('nav.dashboard')}
                  isCollapsed={isCollapsed}
                />
                {isTenantContext &&
                  (activeModuleMode !== 'CLINIC' || hasClinicFeature('reminders')) && (
                    <SidebarNavItem
                      to="/reminders"
                      icon={<Bell {...iconProps} />}
                      label={t('nav.reminder')}
                      badgeLabel={remindersBadgeCount}
                      badgeVariant={remindersBadgeVariant}
                      isCollapsed={isCollapsed}
                    />
                  )}
              </div>
            )}
          </nav>
        </div>

        {/* Bottom Footer: Active Scope/Branch Pill & Clean Transparent Logout */}
        <div className="pt-3 border-t border-hairline-border space-y-2 shrink-0">
          {!isCollapsed ? (
            <>
              <div className="inline-flex w-full items-center justify-between gap-2 px-3 py-2 rounded-full bg-light-primary-container border border-stage-blue-border">
                <span className="flex items-center gap-2 min-w-0">
                  <span className="w-2 h-2 rounded-full bg-light-primary shrink-0" />
                  <span
                    className="font-label text-label-md font-semibold text-light-on-primary-container truncate"
                    title={activeBranchMeta.label}
                  >
                    {activeBranchMeta.label}
                  </span>
                </span>
                <span className="px-2 py-0.5 rounded-full bg-light-surface text-light-primary font-mono text-[11px] font-semibold tabular-nums shrink-0">
                  {activeBranchMeta.badge}
                </span>
              </div>

              <button
                type="button"
                onClick={logout}
                disabled={loggingOut}
                className="w-full flex items-center justify-center gap-2 min-h-[40px] px-3 py-2 rounded-[10px] bg-transparent text-light-error hover:bg-light-error-container font-label text-label-md font-semibold transition-colors duration-state-change disabled:opacity-65 disabled:cursor-not-allowed"
              >
                {loggingOut ? (
                  <Loader2 size={16} strokeWidth={1.85} className="animate-spin" />
                ) : (
                  <LogOut size={16} strokeWidth={1.85} />
                )}
                <span>{loggingOut ? t('nav.loggingOut') : t('nav.logout')}</span>
              </button>
            </>
          ) : (
            <div className="flex flex-col items-center gap-2">
              <div
                onMouseEnter={(e) =>
                  setScopeHover({ isHovered: true, rect: e.currentTarget.getBoundingClientRect() })
                }
                onMouseLeave={() => setScopeHover({ isHovered: false, rect: null })}
                className="w-10 h-10 rounded-full bg-light-primary-container border border-stage-blue-border text-light-on-primary-container flex items-center justify-center"
              >
                <span className="w-2.5 h-2.5 rounded-full bg-light-primary" />
                <SidebarPortalTooltip
                  visible={scopeHover.isHovered}
                  targetRect={scopeHover.rect}
                  title={activeBranchMeta.label}
                  subtitle={activeBranchMeta.badge}
                />
              </div>

              <button
                type="button"
                onClick={logout}
                disabled={loggingOut}
                aria-label={loggingOut ? t('nav.loggingOut') : t('nav.logout')}
                onMouseEnter={(e) =>
                  setLogoutHover({ isHovered: true, rect: e.currentTarget.getBoundingClientRect() })
                }
                onMouseLeave={() => setLogoutHover({ isHovered: false, rect: null })}
                className="w-10 h-10 rounded-[10px] bg-transparent text-light-error hover:bg-light-error-container flex items-center justify-center transition-colors disabled:opacity-65 disabled:cursor-not-allowed"
              >
                {loggingOut ? (
                  <Loader2 size={18} strokeWidth={1.85} className="animate-spin" />
                ) : (
                  <LogOut size={18} strokeWidth={1.85} />
                )}
                <SidebarPortalTooltip
                  visible={logoutHover.isHovered}
                  targetRect={logoutHover.rect}
                  title={loggingOut ? t('nav.loggingOut') : t('nav.logout')}
                  subtitle={t('nav.exitApp', 'Sign Out')}
                />
              </button>
            </div>
          )}
        </div>
      </aside>
    </>
  );
};
