import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import { useAuth } from './AuthContext';

export type ModuleMode = 'PLATFORM' | 'CLINIC' | 'LAB';

export interface ClinicTypeInfo {
  id: string;
  code: string;
  name: string;
  features: string[];
}

interface ModuleContextType {
  activeModuleMode: ModuleMode;
  setActiveModuleMode: (mode: ModuleMode) => void;
  enabledModules: string[];
  allowedModules: string[];
  isClinicEnabled: boolean;
  isLabEnabled: boolean;
  isSingleModule: boolean;
  canSwitchModules: boolean;
  clinicType: ClinicTypeInfo | null;
  clinicFeatures: string[];
  hasClinicFeature: (featureKey: string) => boolean;
}

const EMPTY_MODULES: string[] = [];

const DEFAULT_CLINIC_FEATURES: string[] = [
  'finance',
  'reminders',
  'inventory',
  'expenses',
  'clinic_users',
  'patients',
  'appointments',
  'income',
  'medicines',
  'clinic_labs',
  'dental_configuration',
];

const ModuleContext = createContext<ModuleContextType | undefined>(undefined);

export const ModuleProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, isTenantAdmin } = useAuth();
  const tenant = user?.activeTenant;
  const enabledModules = tenant?.enabledModules || EMPTY_MODULES;
  const isClinicEnabled = enabledModules.includes('CLINIC');
  const isLabEnabled = enabledModules.includes('LAB');
  const isSingleModule = enabledModules.length === 1;

  // Clinic type and features
  const clinicType = (tenant?.clinicType as ClinicTypeInfo | undefined) || null;
  const clinicFeatures = clinicType?.features || DEFAULT_CLINIC_FEATURES;

  // Allowed modules for this specific user (from backend)
  const allowedModules = user?.allowedModules || enabledModules;

  // Only Tenant Admin (or Super Admin with tenant context) can switch between modules
  const canSwitchModules = !user?.isRoleScopedSession && isTenantAdmin && allowedModules.length > 1;

  const resolveInitialMode = useCallback((): ModuleMode => {
    if (user?.isSuperAdmin && !tenant) return 'PLATFORM';

    // Scoped Owner session forces exact module of the chosen role context
    if (user?.isRoleScopedSession && user?.activeModuleKey) {
      return user.activeModuleKey;
    }

    // Non-tenant admin: force their allowed module dynamically
    if (!isTenantAdmin && allowedModules.length > 0) {
      if (allowedModules.includes('LAB')) return 'LAB';
      if (allowedModules.includes('CLINIC')) return 'CLINIC';
      return (allowedModules[0] as ModuleMode) || 'LAB';
    }

    // Check localStorage preference
    const saved = localStorage.getItem('ud_active_module_mode') as ModuleMode | null;
    if (saved && (saved === 'CLINIC' || saved === 'LAB' || saved === 'PLATFORM')) {
      if (canSwitchModules) {
        if (saved === 'CLINIC' && isClinicEnabled) return 'CLINIC';
        if (saved === 'LAB' && isLabEnabled) return 'LAB';
        if (saved === 'PLATFORM' && user?.isSuperAdmin) return 'PLATFORM';
      } else if (!isTenantAdmin && allowedModules.length > 0 && allowedModules.includes(saved)) {
        return saved;
      }
    }

    // If tenant only has 1 module, force that module
    if (isSingleModule) {
      if (isClinicEnabled) return 'CLINIC';
      if (isLabEnabled) return 'LAB';
      return (enabledModules[0] as ModuleMode) || 'PLATFORM';
    }

    // If user has allowed modules, prioritize the first allowed module
    if (allowedModules.length > 0) {
      if (allowedModules.includes('LAB') && !allowedModules.includes('CLINIC')) return 'LAB';
      if (allowedModules.includes('CLINIC')) return 'CLINIC';
      return (allowedModules[0] as ModuleMode) || 'PLATFORM';
    }

    // Default fallbacks
    if (saved === 'LAB' || saved === 'CLINIC') return saved;
    if (isClinicEnabled) return 'CLINIC';
    if (isLabEnabled) return 'LAB';
    return 'PLATFORM';
  }, [
    user?.isSuperAdmin,
    user?.isRoleScopedSession,
    user?.activeModuleKey,
    tenant,
    isTenantAdmin,
    allowedModules,
    canSwitchModules,
    isClinicEnabled,
    isLabEnabled,
    isSingleModule,
    enabledModules,
  ]);

  const [activeModuleMode, setActiveModuleModeState] = useState<ModuleMode>(resolveInitialMode);
  const [prevUserKey, setPrevUserKey] = useState<string>('');

  // Synchronously adjust state during render when user auth or allowed modules settle
  const currentUserKey = `${user?.id || ''}_${user?.activeTenant?.id || ''}_${allowedModules.join(',')}_${isTenantAdmin}_${user?.isRoleScopedSession ? '1' : '0'}_${user?.activeModuleKey || ''}_${user?.activeBranchId || ''}`;
  if (currentUserKey !== prevUserKey) {
    setPrevUserKey(currentUserKey);
    const targetMode = resolveInitialMode();
    if (targetMode !== activeModuleMode) {
      setActiveModuleModeState(targetMode);
    }
  }

  useEffect(() => {
    const nextMode = resolveInitialMode();
    setActiveModuleModeState(nextMode);
  }, [resolveInitialMode]);

  const hasClinicFeature = useCallback(
    (featureKey: string): boolean => {
      // If not in CLINIC mode, do not restrict other modules (e.g. LAB has its own independent rules)
      if (activeModuleMode !== 'CLINIC') return true;
      // Dashboard and Branch Management are always enabled by default for every tenant owner
      if (featureKey === 'dashboard' || featureKey === 'branches') return true;
      if (!clinicType) return true; // Safe fallback if clinic type is not yet loaded
      return clinicFeatures.includes(featureKey);
    },
    [activeModuleMode, clinicType, clinicFeatures],
  );

  const setActiveModuleMode = useCallback(
    (mode: ModuleMode) => {
      // Only allow switching if user has permission
      if (!canSwitchModules && mode !== activeModuleMode) {
        return; // Silently prevent unauthorized module switching
      }
      setActiveModuleModeState(mode);
      localStorage.setItem('ud_active_module_mode', mode);
    },
    [canSwitchModules, activeModuleMode],
  );

  const contextValue = useMemo<ModuleContextType>(
    () => ({
      activeModuleMode,
      setActiveModuleMode,
      enabledModules,
      allowedModules,
      isClinicEnabled,
      isLabEnabled,
      isSingleModule,
      canSwitchModules,
      clinicType,
      clinicFeatures,
      hasClinicFeature,
    }),
    [
      activeModuleMode,
      setActiveModuleMode,
      enabledModules,
      allowedModules,
      isClinicEnabled,
      isLabEnabled,
      isSingleModule,
      canSwitchModules,
      clinicType,
      clinicFeatures,
      hasClinicFeature,
    ],
  );

  return (
    <ModuleContext.Provider value={contextValue}>
      {children}
    </ModuleContext.Provider>
  );
};

export const useModule = () => {
  const context = useContext(ModuleContext);
  if (!context) {
    throw new Error('useModule must be used within a ModuleProvider');
  }
  return context;
};
