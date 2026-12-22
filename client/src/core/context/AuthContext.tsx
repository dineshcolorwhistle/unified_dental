import React, { createContext, useContext, useState, useEffect, useRef, useCallback, useMemo } from 'react';
import api from '../../services/api';
import { getTenantSlug } from '../utils/tenantContext';
import { setActiveTimezone, DEFAULT_TIMEZONE } from '../utils/dateUtils';
import type { RoleContextOption } from '../../services/ownerRoleService';

export interface LoginOutcome {
  requiresRoleSelection: boolean;
  selectionToken?: string;
  contexts?: RoleContextOption[];
}

export interface UserProfile {
  id: string;
  email: string;
  name: string;
  phone?: string;
  avatarUrl?: string;
  isSuperAdmin: boolean;
  isTenantAdmin?: boolean;
  isActualOwner?: boolean;
  isRoleScopedSession?: boolean;
  activeUserRoleId?: string;
  activeRoleSlug?: string;
  activeModuleKey?: 'CLINIC' | 'LAB';
  canSwitchOwnerRole?: boolean;
  availableOwnerContexts?: RoleContextOption[];
  locale: string;
  activeTenant?: {
    id: string;
    name: string;
    slug: string;
    settings?: Record<string, any>;
    enabledModules: string[];
    clinicType?: {
      id: string;
      code: string;
      name: string;
      features: string[];
    } | null;
  } | null;
  activeBranchId?: string;
  allowedModules?: string[];
  availableBranches: {
    id: string;
    name: string;
    code?: string;
    moduleKey?: string;
    isDefault: boolean;
  }[];
  tenants: {
    id: string;
    name: string;
    slug: string;
    isOwner: boolean;
    modules: string[];
  }[];
  roles: string[];
  permissions: string[];
}

interface AuthContextType {
  user: UserProfile | null;
  loading: boolean;
  loggingOut: boolean;
  isTenantAdmin: boolean;
  isLabAdmin: boolean;
  isLabTechnician: boolean;
  isClinicAdmin: boolean;
  isClinicDoctor: boolean;
  login: (email: string, pass: string, tenantSlug?: string) => Promise<LoginOutcome>;
  selectRoleContext: (selectionToken: string, contextKey: string) => Promise<void>;
  switchRoleContext: (contextKey: string) => Promise<void>;
  logout: () => Promise<void>;
  switchBranch: (branchId: string) => Promise<void>;
  switchTenant: (tenantSlug: string) => Promise<void>;
  refreshProfile: () => Promise<void>;
  hasPermission: (permissionKey: string) => boolean;
  isModuleEnabled: (moduleKey: string) => boolean;
  activeTimezone: string;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [loggingOut, setLoggingOut] = useState(false);
  const loggingOutRef = useRef(false);
  const userRef = useRef<UserProfile | null>(null);
  userRef.current = user;

  const clearSessionStorage = useCallback(() => {
    localStorage.removeItem('access_token');
    localStorage.removeItem('refresh_token');
    localStorage.removeItem('ud_last_activity');
    localStorage.removeItem('active_branch_id');
    localStorage.removeItem('active_tenant_slug');
    localStorage.removeItem('ud_active_module_mode');
  }, []);

  // Synchronize global date/time utilities with the logged-in tenant's configured timezone
  useEffect(() => {
    const tz = user?.activeTenant?.settings?.timezone;
    setActiveTimezone(tz || DEFAULT_TIMEZONE);
  }, [user?.activeTenant?.settings?.timezone]);

  const syncProfileStorage = useCallback((profile: UserProfile) => {
    if (profile.activeTenant?.slug) {
      localStorage.setItem('active_tenant_slug', profile.activeTenant.slug);
    }
    if (profile.isRoleScopedSession) {
      if (profile.activeBranchId) {
        localStorage.setItem('active_branch_id', profile.activeBranchId);
      }
      if (profile.activeModuleKey) {
        localStorage.setItem('ud_active_module_mode', profile.activeModuleKey);
      }
    } else if (profile.isTenantAdmin) {
      localStorage.setItem('active_branch_id', 'all');
    } else if (profile.activeBranchId) {
      localStorage.setItem('active_branch_id', profile.activeBranchId);
    }
  }, []);

  const applyAuthenticatedSession = useCallback(
    (payload: { accessToken: string; refreshToken: string; user: UserProfile }) => {
      const { accessToken, refreshToken, user: profile } = payload;
      localStorage.setItem('access_token', accessToken);
      localStorage.setItem('refresh_token', refreshToken);
      syncProfileStorage(profile);
      localStorage.setItem('ud_last_activity', String(Date.now()));
      setUser(profile);
    },
    [syncProfileStorage],
  );

  const refreshProfile = useCallback(async () => {
    try {
      const token = localStorage.getItem('access_token');
      if (!token) {
        setUser(null);
        setLoading(false);
        return;
      }

      const res = await api.get('/auth/me');
      const profile: UserProfile = res.data;
      setUser(profile);
      syncProfileStorage(profile);
    } catch (e) {
      console.error('Failed to load user profile:', e);
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, [syncProfileStorage]);

  useEffect(() => {
    refreshProfile();
  }, [refreshProfile]);

  const login = useCallback(
    async (email: string, pass: string, tenantSlug?: string): Promise<LoginOutcome> => {
      // Subdomain is the primary source of truth for tenant context
      const effectiveSlug = tenantSlug || getTenantSlug() || undefined;

      const res = await api.post('/auth/login', {
        email,
        password: pass,
        tenantSlug: effectiveSlug,
      });

      const data = res.data;
      if (data?.requiresRoleSelection) {
        return {
          requiresRoleSelection: true,
          selectionToken: data.selectionToken,
          contexts: data.contexts || [],
        };
      }

      applyAuthenticatedSession(data);
      return { requiresRoleSelection: false };
    },
    [applyAuthenticatedSession],
  );

  const selectRoleContext = useCallback(
    async (selectionToken: string, contextKey: string) => {
      const res = await api.post('/auth/select-role', {
        selectionToken,
        contextKey,
      });
      applyAuthenticatedSession(res.data);
    },
    [applyAuthenticatedSession],
  );

  const switchRoleContext = useCallback(
    async (contextKey: string) => {
      const res = await api.post('/auth/switch-role', {
        contextKey,
      });
      applyAuthenticatedSession(res.data);
    },
    [applyAuthenticatedSession],
  );

  const logout = useCallback(async () => {
    if (loggingOutRef.current) return;
    loggingOutRef.current = true;
    setLoggingOut(true);

    try {
      const refreshToken = localStorage.getItem('refresh_token');
      await api.post(
        '/auth/logout',
        refreshToken ? { refreshToken } : {},
        { timeout: 2500 },
      );
    } catch {
      // Ignore network/timeout errors so user is always logged out cleanly
    } finally {
      clearSessionStorage();
      setUser(null);
      window.location.href = '/login';
    }
  }, [clearSessionStorage]);

  // Inactivity / Idle Session Tracker (Configurable via VITE_IDLE_TIMEOUT_MINUTES env, default 30 mins)
  const userId = user?.id;
  useEffect(() => {
    if (!userId) return;

    const envMinutes = Number(import.meta.env.VITE_IDLE_TIMEOUT_MINUTES);
    const idleTimeoutMinutes = !isNaN(envMinutes) && envMinutes > 0 ? envMinutes : 30;
    const IDLE_TIMEOUT_MS = idleTimeoutMinutes * 60 * 1000;
    const ACTIVITY_STORAGE_KEY = 'ud_last_activity';
    let lastRecorded = Date.now();
    localStorage.setItem(ACTIVITY_STORAGE_KEY, String(lastRecorded));

    const recordActivity = () => {
      const now = Date.now();
      // Throttle localStorage updates to once every 5 seconds
      if (now - lastRecorded > 5000) {
        lastRecorded = now;
        localStorage.setItem(ACTIVITY_STORAGE_KEY, String(now));
      }
    };

    const events = ['mousedown', 'mousemove', 'keydown', 'touchstart', 'scroll', 'click'];
    events.forEach((evt) => window.addEventListener(evt, recordActivity, { passive: true }));

    const idleInterval = setInterval(() => {
      const storedLastActivity = Number(localStorage.getItem(ACTIVITY_STORAGE_KEY) || lastRecorded);
      const idleTime = Date.now() - storedLastActivity;

      if (idleTime >= IDLE_TIMEOUT_MS) {
        console.warn('User session timed out after 30 minutes of inactivity.');
        clearSessionStorage();
        setUser(null);
        window.location.href = '/login';
      }
    }, 15000); // Heartbeat check every 15 seconds

    return () => {
      events.forEach((evt) => window.removeEventListener(evt, recordActivity));
      clearInterval(idleInterval);
    };
  }, [userId, clearSessionStorage]);

  const switchBranch = useCallback(async (branchId: string) => {
    const currentUser = userRef.current;
    if (!currentUser || !currentUser.activeTenant) return;
    try {
      const res = await api.post('/auth/switch-branch', {
        tenantId: currentUser.activeTenant.id,
        branchId,
      });

      const { accessToken, refreshToken, user: updatedUser } = res.data;
      localStorage.setItem('access_token', accessToken);
      localStorage.setItem('refresh_token', refreshToken);
      localStorage.setItem('active_branch_id', branchId);
      setUser(updatedUser);
    } catch (e) {
      console.error('Failed to switch branch:', e);
    }
  }, []);

  const switchTenant = useCallback(async (tenantSlug: string) => {
    localStorage.setItem('active_tenant_slug', tenantSlug);
    localStorage.removeItem('active_branch_id');
    await refreshProfile();
  }, [refreshProfile]);

  const hasPermission = useCallback(
    (permissionKey: string): boolean => {
      if (!user) return false;
      if (user.isSuperAdmin || user.permissions.includes('*')) return true;
      return user.permissions.includes(permissionKey);
    },
    [user],
  );

  const isModuleEnabled = useCallback(
    (moduleKey: string): boolean => {
      if (!user || !user.activeTenant) return false;
      return user.activeTenant.enabledModules.includes(moduleKey);
    },
    [user],
  );

  const isTenantAdmin = Boolean(
    !user?.isRoleScopedSession &&
    (
      user?.isTenantAdmin ||
      (
        user?.activeTenant &&
        (
          user.tenants?.find((t) => t.id === user.activeTenant?.id)?.isOwner ||
          user.roles?.some((r) => {
            const lower = r.toLowerCase().replace(/_/g, '-');
            return (
              lower === 'tenant-admin' ||
              lower === 'admin' ||
              lower === 'administrator' ||
              lower.includes('tenant-admin') ||
              lower.includes('tenant administrator') ||
              lower.includes('tenant admin')
            );
          }) ||
          (user.isSuperAdmin && Boolean(user.activeTenant))
        )
      )
    )
  );

  const isLabAdmin = Boolean(
    !user?.isSuperAdmin &&
    user?.roles?.some((r) => {
      const lower = r.toLowerCase().replace(/_/g, '-');
      return (
        lower === 'lab admin' ||
        lower === 'lab-admin' ||
        lower.includes('lab administrator') ||
        lower.includes('lab admin') ||
        lower.includes('lab-admin')
      );
    })
  );

  const isLabTechnician = Boolean(
    !isTenantAdmin &&
    !isLabAdmin &&
    user?.roles?.some((r) => {
      const lower = r.toLowerCase();
      return (
        lower === 'lab technician' ||
        lower === 'technician' ||
        lower === 'lab-technician' ||
        lower.includes('technician')
      );
    })
  );

  const isClinicAdmin = Boolean(
    !user?.isSuperAdmin &&
    user?.roles?.some((r) => {
      const lower = r.toLowerCase().replace(/_/g, '-');
      return (
        lower === 'clinic admin' ||
        lower === 'clinic-admin' ||
        lower.includes('clinic administrator') ||
        lower.includes('clinic admin') ||
        lower.includes('clinic-admin')
      );
    })
  );

  const isClinicDoctor = Boolean(
    !user?.isSuperAdmin &&
    !isTenantAdmin &&
    user?.roles?.some((r) => {
      const lower = r.toLowerCase().replace(/_/g, '-');
      return (
        lower === 'clinic-doctor' ||
        lower === 'clinic doctor' ||
        lower === 'doctor' ||
        lower.includes('clinic-doctor') ||
        lower.includes('clinic doctor')
      );
    })
  );

  const activeTimezone = user?.activeTenant?.settings?.timezone || DEFAULT_TIMEZONE;

  const contextValue = useMemo<AuthContextType>(
    () => ({
      user,
      loading,
      loggingOut,
      isTenantAdmin,
      isLabAdmin,
      isLabTechnician,
      isClinicAdmin,
      isClinicDoctor,
      login,
      selectRoleContext,
      switchRoleContext,
      logout,
      switchBranch,
      switchTenant,
      refreshProfile,
      hasPermission,
      isModuleEnabled,
      activeTimezone,
    }),
    [
      user,
      loading,
      loggingOut,
      isTenantAdmin,
      isLabAdmin,
      isLabTechnician,
      isClinicAdmin,
      isClinicDoctor,
      login,
      selectRoleContext,
      switchRoleContext,
      logout,
      switchBranch,
      switchTenant,
      refreshProfile,
      hasPermission,
      isModuleEnabled,
      activeTimezone,
    ],
  );

  return (
    <AuthContext.Provider value={contextValue}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
