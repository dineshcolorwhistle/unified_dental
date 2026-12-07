import React, { useState, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import api from '../../services/api';
import { useToast } from '../../core/context/ToastContext';
import { formatDate } from '../../core/utils/dateUtils';
import { Tooltip } from '../common/Tooltip';
import { Pagination } from '../common/Pagination';
import { DeleteConfirmationModal } from '../common/DeleteConfirmationModal';
import {
  ActionWellButton,
  AlertBanner,
  AppIcon,
  BentoCard,
  EmptyState,
  IconWell,
  KpiStatCard,
  ModalShell,
  SegmentedTabs,
  StageBadge,
  TableFilterBar,
} from '../ui';
import {
  Stethoscope,
  Eye,
  Activity,
  HeartPulse,
  Plus,
  CheckCircle2,
  Edit2,
  Trash2,
  Check,
  ShieldCheck,
  Building2,
  Sliders,
  DollarSign,
  Bell,
  Package,
  Receipt,
  Users as UsersIcon,
  User,
  Calendar,
  TrendingUp,
  ListChecks,
} from 'lucide-react';

export interface ClinicType {
  id: string;
  name: string;
  code: string;
  description: string | null;
  icon: string | null;
  features: string[];
  isDefault: boolean;
  isActive: boolean;
  tenantCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface FeatureDefinition {
  key: string;
  name: string;
  i18nKey?: string;
  description: string;
}

export interface ConfigurableClinicMenu {
  key: string;
  name: string;
  i18nKey?: string;
  description: string;
  iconName: string;
}

export const CONFIGURABLE_CLINIC_MENUS: ConfigurableClinicMenu[] = [
  {
    key: 'finance',
    name: 'Finance',
    i18nKey: 'nav.finance',
    description: 'Financial accounts, payment methods, and cash flow ledger',
    iconName: 'DollarSign',
  },
  {
    key: 'reminders',
    name: 'Reminder',
    i18nKey: 'nav.reminder',
    description: 'Automated appointment reminders, recalls, and notifications',
    iconName: 'Bell',
  },
  {
    key: 'inventory',
    name: 'Inventory',
    i18nKey: 'nav.inventory',
    description: 'Supplies, consumables, stock levels, and low-stock alerts',
    iconName: 'Package',
  },
  {
    key: 'expenses',
    name: 'Expense',
    i18nKey: 'nav.expenses',
    description: 'Operational practice expenses, vendor receipts, and category reports',
    iconName: 'Receipt',
  },
  {
    key: 'clinic_users',
    name: 'Users',
    i18nKey: 'nav.clinicUsers',
    description: 'Management of Clinic Admins, Staff/Assistants, and Attending Doctors',
    iconName: 'Users',
  },
  {
    key: 'patients',
    name: 'Patient',
    i18nKey: 'nav.patient',
    description: 'Patient demographics, medical history, clinical files, and emergency contacts',
    iconName: 'User',
  },
  {
    key: 'appointments',
    name: 'Appointment',
    i18nKey: 'nav.appointment',
    description: 'Doctor chair calendar, slot booking, statuses, and front-desk check-in',
    iconName: 'Calendar',
  },
  {
    key: 'income',
    name: 'Income',
    i18nKey: 'nav.income',
    description: 'Procedure fees, consultation invoices, and collection receipts',
    iconName: 'TrendingUp',
  },
  {
    key: 'dental_configuration',
    name: 'Dental Configuration',
    i18nKey: 'nav.dentalConfiguration',
    description: 'Specializations master, services procedure catalog, payment methods, WhatsApp templates, and Odontogram settings',
    iconName: 'Sliders',
  },
];

const DEFAULT_CONFIGURABLE_MENU_KEYS = CONFIGURABLE_CLINIC_MENUS.map((f) => f.key);

function nameToCode(name: string): string {
  return name
    .toUpperCase()
    .trim()
    .replace(/[^A-Z0-9\s_]/g, '')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_');
}

export const ClinicTypesTab: React.FC = () => {
  const { t } = useTranslation();
  const { toast } = useToast();

  const [clinicTypes, setClinicTypes] = useState<ClinicType[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [activeSubTab, setActiveSubTab] = useState<'profiles' | 'menus'>('profiles');
  const [menuSearch, setMenuSearch] = useState('');

  // Pagination (Rule 11)
  const [profilesPage, setProfilesPage] = useState(1);
  const [profilesPageSize, setProfilesPageSize] = useState(10);
  const [menusPage, setMenusPage] = useState(1);
  const [menusPageSize, setMenusPageSize] = useState(10);

  // Modals
  const [viewingType, setViewingType] = useState<ClinicType | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [editingType, setEditingType] = useState<ClinicType | null>(null);

  // Form state
  const [formData, setFormData] = useState({
    name: '',
    code: '',
    description: '',
    icon: 'Stethoscope',
    features: [...DEFAULT_CONFIGURABLE_MENU_KEYS],
    isDefault: false,
    isActive: true,
  });
  const [codeManuallyEdited, setCodeManuallyEdited] = useState(false);
  const [saving, setSaving] = useState(false);

  // Delete protection modal state
  const [deletingType, setDeletingType] = useState<ClinicType | null>(null);
  const [deleting, setDeleting] = useState(false);

  const fetchClinicTypes = async () => {
    try {
      setLoading(true);
      const res = await api.get('/clinic-types?all=true');
      setClinicTypes(res.data || []);
    } catch (e: any) {
      console.error('Failed to load clinic types:', e);
      if (e?.response?.status === 404) {
        setClinicTypes([]);
      } else {
        toast.error(e?.response?.data?.message || 'Failed to load clinic types from server');
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchClinicTypes();
  }, []);

  useEffect(() => {
    setProfilesPage(1);
  }, [search]);

  useEffect(() => {
    setMenusPage(1);
  }, [menuSearch]);

  const handleOpenCreate = () => {
    setEditingType(null);
    setFormData({
      name: '',
      code: '',
      description: '',
      icon: 'Stethoscope',
      features: [...DEFAULT_CONFIGURABLE_MENU_KEYS],
      isDefault: false,
      isActive: true,
    });
    setCodeManuallyEdited(false);
    setShowModal(true);
  };

  const handleOpenEdit = (ct: ClinicType) => {
    setEditingType(ct);
    const existingFeatures = (ct.features || []).filter((f) =>
      CONFIGURABLE_CLINIC_MENUS.some((opt) => opt.key === f),
    );
    setFormData({
      name: ct.name,
      code: ct.code,
      description: ct.description || '',
      icon: ct.icon || 'Stethoscope',
      features: existingFeatures.length > 0 ? existingFeatures : [...DEFAULT_CONFIGURABLE_MENU_KEYS],
      isDefault: ct.isDefault,
      isActive: ct.isActive,
    });
    setCodeManuallyEdited(true);
    setShowModal(true);
  };

  const handleNameChange = (name: string) => {
    const next = { ...formData, name };
    if (!editingType && !codeManuallyEdited) {
      next.code = nameToCode(name);
    }
    setFormData(next);
  };

  const handleToggleFeature = (featureKey: string) => {
    setFormData((prev) => {
      const exists = prev.features.includes(featureKey);
      if (exists) {
        return { ...prev, features: prev.features.filter((f) => f !== featureKey) };
      }
      return { ...prev, features: [...prev.features, featureKey] };
    });
  };

  const handleSelectAllFeatures = () => {
    setFormData((prev) => ({
      ...prev,
      features: [...DEFAULT_CONFIGURABLE_MENU_KEYS],
    }));
  };

  const handleDeselectAllFeatures = () => {
    setFormData((prev) => ({
      ...prev,
      features: [],
    }));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name.trim()) {
      toast.warning(t('clinicTypes.nameRequired', 'Clinic type name is required'));
      return;
    }

    try {
      setSaving(true);
      const featuresToSave = Array.from(new Set(['dashboard', ...formData.features]));

      if (editingType) {
        await api.patch(`/clinic-types/${editingType.id}`, {
          name: formData.name.trim(),
          description: formData.description.trim() || null,
          icon: formData.icon,
          features: featuresToSave,
          isDefault: formData.isDefault,
          isActive: formData.isActive,
        });
        toast.success(
          t('clinicTypes.savedSuccess', "Clinic type '{{name}}' updated successfully", {
            name: formData.name,
          }),
        );
      } else {
        await api.post('/clinic-types', {
          name: formData.name.trim(),
          code: formData.code.trim().toUpperCase(),
          description: formData.description.trim() || null,
          icon: formData.icon,
          features: featuresToSave,
          isDefault: formData.isDefault,
          isActive: formData.isActive,
        });
        toast.success(
          t('clinicTypes.createdSuccess', "Clinic type '{{name}}' created successfully", {
            name: formData.name,
          }),
        );
      }

      setShowModal(false);
      await fetchClinicTypes();
    } catch (err: any) {
      const msg =
        err.response?.data?.error?.message ||
        err.response?.data?.message ||
        err.message ||
        'Failed to save clinic type';
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deletingType) return;

    if (deletingType.isDefault) {
      toast.error(t('clinicTypes.cannotDeleteDefault', 'Cannot delete the default clinic type'));
      return;
    }
    if (deletingType.tenantCount && deletingType.tenantCount > 0) {
      toast.error(
        t(
          'clinicTypes.cannotDeleteAssigned',
          'Cannot delete clinic type because it is actively assigned to {{count}} organization(s).',
          { count: deletingType.tenantCount },
        ),
      );
      return;
    }

    try {
      setDeleting(true);
      await api.delete(`/clinic-types/${deletingType.id}`);
      toast.success(
        t('clinicTypes.deletedSuccess', "Clinic type '{{name}}' deleted successfully", {
          name: deletingType.name,
        }),
      );
      setDeletingType(null);
      await fetchClinicTypes();
    } catch (err: any) {
      const msg =
        err.response?.data?.error?.message ||
        err.response?.data?.message ||
        err.message ||
        t('clinicTypes.deleteFailed', 'Failed to delete clinic type');
      toast.error(msg);
    } finally {
      setDeleting(false);
    }
  };

  const filteredTypes = useMemo(() => {
    const q = search.toLowerCase().trim();
    if (!q) return clinicTypes;
    return clinicTypes.filter(
      (ct) =>
        ct.name.toLowerCase().includes(q) ||
        ct.code.toLowerCase().includes(q) ||
        (ct.description && ct.description.toLowerCase().includes(q)),
    );
  }, [clinicTypes, search]);

  const totalProfilePages = Math.max(1, Math.ceil(filteredTypes.length / profilesPageSize));
  const paginatedTypes = useMemo(() => {
    const start = (profilesPage - 1) * profilesPageSize;
    return filteredTypes.slice(start, start + profilesPageSize);
  }, [filteredTypes, profilesPage, profilesPageSize]);

  const activeCount = clinicTypes.filter((c) => c.isActive).length;
  const totalTenantsUsing = clinicTypes.reduce((acc, c) => acc + (c.tenantCount || 0), 0);

  const renderIcon = (iconName: string | null, size = 20) => {
    switch (iconName) {
      case 'Eye':
        return <Eye size={size} />;
      case 'Activity':
        return <Activity size={size} />;
      case 'HeartPulse':
        return <HeartPulse size={size} />;
      case 'Stethoscope':
      default:
        return <Stethoscope size={size} />;
    }
  };

  const filteredConfigurableMenus = useMemo(() => {
    const q = menuSearch.toLowerCase().trim();
    if (!q) return CONFIGURABLE_CLINIC_MENUS;
    return CONFIGURABLE_CLINIC_MENUS.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        m.key.toLowerCase().includes(q) ||
        m.description.toLowerCase().includes(q),
    );
  }, [menuSearch]);

  const totalMenuPages = Math.max(1, Math.ceil(filteredConfigurableMenus.length / menusPageSize));
  const paginatedMenus = useMemo(() => {
    const start = (menusPage - 1) * menusPageSize;
    return filteredConfigurableMenus.slice(start, start + menusPageSize);
  }, [filteredConfigurableMenus, menusPage, menusPageSize]);

  const renderMenuIcon = (iconName: string, size = 18) => {
    switch (iconName) {
      case 'DollarSign':
        return <DollarSign size={size} />;
      case 'Bell':
        return <Bell size={size} />;
      case 'Package':
        return <Package size={size} />;
      case 'Receipt':
        return <Receipt size={size} />;
      case 'Users':
        return <UsersIcon size={size} />;
      case 'User':
        return <User size={size} />;
      case 'Calendar':
        return <Calendar size={size} />;
      case 'TrendingUp':
        return <TrendingUp size={size} />;
      case 'Sliders':
        return <Sliders size={size} />;
      default:
        return <Check size={size} />;
    }
  };

  return (
    <div className="flex flex-col gap-5">
      {/* Top Action Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-headline text-headline-md text-light-on-surface">
            {t('clinicTypes.title', 'Clinic Specialization Types')}
          </h2>
          <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5">
            {t(
              'clinicTypes.subtitle',
              'Define clinic specialization profiles (e.g. Dental Clinic) and configure which menus are available in the sidebar.',
            )}
          </p>
        </div>

        <button
          type="button"
          onClick={handleOpenCreate}
          className="ui-btn-primary w-full sm:w-auto shrink-0"
        >
          <Plus size={16} />
          <span>{t('clinicTypes.createBtn', 'New Clinic Type')}</span>
        </button>
      </div>

      {/* Sub-Tab Switcher */}
      <div className="flex items-center">
        <SegmentedTabs<'profiles' | 'menus'>
          value={activeSubTab}
          onChange={setActiveSubTab}
          items={[
            {
              key: 'profiles',
              label: t('clinicTypes.subtabProfiles', 'Clinic Specialization Profiles'),
              icon: <Sliders size={15} />,
              count: clinicTypes.length,
              countVariant: 'blue',
            },
            {
              key: 'menus',
              label: t('clinicTypes.subtabMenus', 'Configurable Menus'),
              icon: <ListChecks size={15} />,
              count: CONFIGURABLE_CLINIC_MENUS.length,
              countVariant: 'emerald',
            },
          ]}
        />
      </div>

      {/* KPI Strip (4 Cards) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <KpiStatCard
          label={t('clinicTypes.totalTypes', 'Clinic Types')}
          value={clinicTypes.length}
          icon={<Sliders size={18} />}
          variant="blue"
          onClick={() => setActiveSubTab('profiles')}
        />
        <KpiStatCard
          label={t('clinicTypes.activeSpecializations', 'Active Profiles')}
          value={activeCount}
          icon={<CheckCircle2 size={18} />}
          variant="emerald"
        />
        <KpiStatCard
          label={t('clinicTypes.organizationsAssigned', 'Assigned Organizations')}
          value={totalTenantsUsing}
          icon={<Building2 size={18} />}
          variant="violet"
        />
        <KpiStatCard
          label={t('clinicTypes.configurableMenusStat', 'Configurable Menus')}
          value={t('clinicTypes.menusCount', '{{count}} Menus', {
            count: CONFIGURABLE_CLINIC_MENUS.length,
          })}
          icon={<ListChecks size={18} />}
          variant="amber"
          onClick={() => setActiveSubTab('menus')}
        />
      </div>

      {/* ───────────────── SUB-TAB 1: CLINIC PROFILES ───────────────── */}
      {activeSubTab === 'profiles' && (
        <div className="flex flex-col gap-4">
          <TableFilterBar
            searchValue={search}
            onSearchChange={setSearch}
            searchPlaceholder={t(
              'clinicTypes.searchPlaceholder',
              'Search clinic types by name or code...',
            )}
          />

          {loading ? (
            <BentoCard padding="lg" className="py-14 flex flex-col items-center justify-center gap-3">
              <AppIcon name="progress_activity" size="xl" className="animate-spin text-light-primary" />
              <span className="font-body text-body-sm text-light-on-surface-variant">
                {t('clinicTypes.loading', 'Loading clinic specialization types...')}
              </span>
            </BentoCard>
          ) : filteredTypes.length === 0 ? (
            <BentoCard padding="md">
              <EmptyState
                icon="tune"
                title={t('clinicTypes.noTypesFound', 'No clinic types found')}
                description={
                  search
                    ? t('clinicTypes.noTypesSearch', 'Try clearing your search query')
                    : t(
                        'clinicTypes.noTypesEmpty',
                        'Create your first clinic specialization type to get started.',
                      )
                }
                action={
                  <button type="button" onClick={handleOpenCreate} className="ui-btn-primary">
                    <Plus size={16} />
                    <span>{t('clinicTypes.createFirst', 'Create Clinic Type')}</span>
                  </button>
                }
              />
            </BentoCard>
          ) : (
            <>
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {paginatedTypes.map((ct) => {
                  const hasTenants = (ct.tenantCount || 0) > 0;
                  const canDelete = !ct.isDefault && !hasTenants;
                  const enabledMenuKeys = (ct.features || []).filter((f) =>
                    CONFIGURABLE_CLINIC_MENUS.some((o) => o.key === f),
                  );

                  return (
                    <BentoCard
                      key={ct.id}
                      padding="md"
                      className={`flex flex-col justify-between gap-4 transition-all duration-state-change ${
                        ct.isDefault ? 'border-light-primary ring-1 ring-light-primary/20' : ''
                      }`}
                    >
                      <div className="space-y-3">
                        {/* Card Header */}
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <IconWell
                              icon={renderIcon(ct.icon, 20)}
                              variant={ct.isDefault ? 'blue' : 'slate'}
                              size="lg"
                            />
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <h3 className="font-headline text-title-md text-light-on-surface truncate">
                                  {ct.name}
                                </h3>
                                {ct.isDefault && (
                                  <StageBadge variant="blue" size="sm">
                                    {t('clinicTypes.defaultBadge', 'Default')}
                                  </StageBadge>
                                )}
                              </div>
                              <span className="inline-block mt-1 px-2 py-0.5 rounded-sm bg-slate-well border border-hairline-border font-mono text-[11px] font-semibold text-light-on-surface-variant">
                                {ct.code}
                              </span>
                            </div>
                          </div>

                          <div className="flex flex-col items-end gap-1.5 shrink-0">
                            <StageBadge
                              variant={ct.isActive ? 'emerald' : 'slate'}
                              size="sm"
                              showDot
                            >
                              {ct.isActive
                                ? t('common.active', 'Active')
                                : t('common.inactive', 'Inactive')}
                            </StageBadge>
                            <span
                              className={`inline-flex items-center gap-1 font-label text-[11px] font-semibold ${
                                hasTenants ? 'text-light-primary' : 'text-light-on-surface-variant'
                              }`}
                              title={t(
                                'clinicTypes.cannotDeleteTenantsTooltip',
                                'Assigned to {{count}} organization(s)',
                                { count: ct.tenantCount || 0 },
                              )}
                            >
                              <Building2 size={12} />
                              <span>
                                {t('clinicTypes.orgCount', '{{count}} org(s)', {
                                  count: ct.tenantCount || 0,
                                })}
                              </span>
                            </span>
                          </div>
                        </div>

                        {/* Description */}
                        <p className="font-body text-body-sm text-light-on-surface-variant leading-relaxed min-h-[38px]">
                          {ct.description ||
                            t('clinicTypes.noDescription', 'No description provided.')}
                        </p>

                        {/* Enabled Menus Preview */}
                        <div className="space-y-2">
                          <div className="flex items-center justify-between font-label text-label-sm uppercase tracking-wider">
                            <span className="text-light-on-surface-variant">
                              {t('clinicTypes.activeFeatures', 'Enabled Menus')}
                            </span>
                            <span className="text-light-primary font-mono">
                              {t('clinicTypes.enabledCount', '{{count}} enabled', {
                                count: enabledMenuKeys.length,
                              })}
                            </span>
                          </div>

                          <div className="flex flex-wrap gap-1.5 max-h-[72px] overflow-hidden">
                            {enabledMenuKeys.map((fKey) => {
                              const def = CONFIGURABLE_CLINIC_MENUS.find((opt) => opt.key === fKey);
                              const label = def
                                ? def.i18nKey
                                  ? t(def.i18nKey, def.name)
                                  : def.name
                                : fKey;
                              return (
                                <span
                                  key={fKey}
                                  className="px-2 py-0.5 rounded-sm bg-slate-well border border-hairline-border font-label text-[11px] font-medium text-light-on-surface"
                                >
                                  {label}
                                </span>
                              );
                            })}
                          </div>
                        </div>
                      </div>

                      {/* Card Footer Actions */}
                      <div className="pt-3 border-t border-hairline-border flex items-center justify-between gap-2 flex-wrap">
                        <button
                          type="button"
                          onClick={() => setViewingType(ct)}
                          className="ui-btn-secondary !min-h-[36px] px-3 py-1.5 text-label-md"
                        >
                          {t('common.viewDetails', 'Details')}
                        </button>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleOpenEdit(ct)}
                            className="ui-btn-secondary !min-h-[36px] px-3 py-1.5 text-label-md"
                          >
                            <Edit2 size={13} />
                            <span>{t('common.edit', 'Edit')}</span>
                          </button>

                          <Tooltip
                            content={
                              ct.isDefault
                                ? t(
                                    'clinicTypes.cannotDeleteDefaultTooltip',
                                    'Default clinic type cannot be deleted',
                                  )
                                : hasTenants
                                ? t(
                                    'clinicTypes.cannotDeleteTenantsTooltip',
                                    'Cannot delete: Assigned to {{count}} organization(s)',
                                    { count: ct.tenantCount },
                                  )
                                : t('clinicTypes.deleteTooltip', 'Delete clinic type')
                            }
                          >
                            <span className="inline-flex">
                              <ActionWellButton
                                icon={<Trash2 size={14} />}
                                variant={canDelete ? 'rose' : 'slate'}
                                label={t('clinicTypes.deleteTooltip', 'Delete clinic type')}
                                disabled={!canDelete}
                                onClick={() => setDeletingType(ct)}
                                className={
                                  canDelete ? '!min-h-[36px] !min-w-[36px]' : '!min-h-[36px] !min-w-[36px] opacity-45 cursor-not-allowed'
                                }
                              />
                            </span>
                          </Tooltip>
                        </div>
                      </div>
                    </BentoCard>
                  );
                })}
              </div>

              <BentoCard padding="none" className="overflow-hidden">
                <Pagination
                  currentPage={profilesPage}
                  totalPages={totalProfilePages}
                  totalItems={filteredTypes.length}
                  pageSize={profilesPageSize}
                  pageSizeOptions={[10, 25, 50, 100]}
                  onPageChange={setProfilesPage}
                  onPageSizeChange={(sz) => {
                    setProfilesPageSize(sz);
                    setProfilesPage(1);
                  }}
                />
              </BentoCard>
            </>
          )}

          {/* Quick Banner Linking to Configurable Menus Catalog */}
          <BentoCard
            padding="md"
            className="border-dashed bg-light-surface-container-low flex flex-col sm:flex-row sm:items-center justify-between gap-4"
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <IconWell icon={<ListChecks size={20} />} variant="blue" size="lg" />
              <div className="min-w-0">
                <h4 className="font-headline text-title-md text-light-on-surface">
                  {t('clinicTypes.quickCatalogBannerTitle', 'Configurable Menus Catalog')}
                </h4>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  {t(
                    'clinicTypes.quickCatalogBannerDesc',
                    'Modular functional menus available for clinic specialization profiles.',
                  )}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setActiveSubTab('menus')}
              className="ui-btn-primary w-full sm:w-auto shrink-0"
            >
              <ListChecks size={16} />
              <span>{t('clinicTypes.viewCatalogBtn', 'View Configurable Menus')}</span>
            </button>
          </BentoCard>
        </div>
      )}

      {/* ───────────────── SUB-TAB 2: CONFIGURABLE MENUS ───────────────── */}
      {activeSubTab === 'menus' && (
        <div className="flex flex-col gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-headline text-headline-md text-light-on-surface">
                {t('clinicTypes.configurableMenusTitle', 'Default Configurable Menus for Clinic Types')}
              </h3>
              <StageBadge variant="blue" size="sm" mono>
                {t('clinicTypes.menusCount', '{{count}} Menus', {
                  count: CONFIGURABLE_CLINIC_MENUS.length,
                })}
              </StageBadge>
            </div>
            <p className="font-body text-body-sm text-light-on-surface-variant max-w-3xl">
              {t(
                'clinicTypes.configurableMenusDesc',
                'These 8 modular menus form the configurable menu catalog for clinic specialization profiles. When creating or editing any clinic type, Platform Admins select which of these menus appear in the sidebar.',
              )}
            </p>
          </div>

          <AlertBanner
            variant="blue"
            icon={<ShieldCheck size={18} />}
            title={t(
              'clinicTypes.baseMenusNoticeTitle',
              'Standard Base Menus (Included for every tenant owner)',
            )}
            message={t(
              'clinicTypes.baseMenusNoticeDesc',
              'Dashboard and Branch Management are standard core platform menus automatically enabled for all clinic tenants by default. They do not appear in clinic type menu configuration.',
            )}
            actions={
              <div className="flex flex-wrap gap-1.5">
                <StageBadge variant="slate" size="sm">
                  ✓ {t('clinicTypes.baseDashboard', 'Dashboard')}
                </StageBadge>
                <StageBadge variant="slate" size="sm">
                  ✓ {t('clinicTypes.baseBranches', 'Branch Management')}
                </StageBadge>
              </div>
            }
          />

          <TableFilterBar
            searchValue={menuSearch}
            onSearchChange={setMenuSearch}
            searchPlaceholder={t(
              'clinicTypes.menuSearchPlaceholder',
              'Filter configurable menus by name or description...',
            )}
          />

          {filteredConfigurableMenus.length === 0 ? (
            <BentoCard padding="md">
              <EmptyState
                icon="checklist"
                title={t('common.noMatches', 'No matching records found')}
              />
            </BentoCard>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
                {paginatedMenus.map((feat) => {
                  const enabledInTypes = clinicTypes.filter((ct) =>
                    (ct.features || []).includes(feat.key),
                  );

                  return (
                    <BentoCard key={feat.key} padding="sm" className="flex flex-col justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <IconWell icon={renderMenuIcon(feat.iconName, 17)} variant="blue" size="md" />
                        <div className="min-w-0 flex-1">
                          <h4 className="font-headline text-body-md font-semibold text-light-on-surface truncate">
                            {feat.i18nKey ? t(feat.i18nKey, feat.name) : feat.name}
                          </h4>
                          <span className="block font-mono text-[11px] text-light-on-surface-variant truncate">
                            {feat.key}
                          </span>
                        </div>
                      </div>

                      <div className="pt-2.5 border-t border-hairline-border flex items-center justify-between gap-2 text-[11px]">
                        <span
                          className={`inline-flex items-center gap-1 font-semibold truncate ${
                            enabledInTypes.length > 0
                              ? 'text-stage-emerald-text'
                              : 'text-light-on-surface-variant'
                          }`}
                          title={enabledInTypes.map((c) => c.name).join(', ')}
                        >
                          <CheckCircle2 size={12} className="shrink-0" />
                          <span className="truncate">
                            {enabledInTypes.length > 0
                              ? t('clinicTypes.enabledIn', 'Enabled in: {{types}}', {
                                  types:
                                    enabledInTypes.length <= 2
                                      ? enabledInTypes.map((c) => c.name).join(', ')
                                      : `${enabledInTypes.length} profiles`,
                                })
                              : t('clinicTypes.availableToAssign', 'Available to assign')}
                          </span>
                        </span>
                        <StageBadge variant="slate" size="sm">
                          {t('clinicTypes.keyLabel', 'Menu')}
                        </StageBadge>
                      </div>
                    </BentoCard>
                  );
                })}
              </div>

              <BentoCard padding="none" className="overflow-hidden">
                <Pagination
                  currentPage={menusPage}
                  totalPages={totalMenuPages}
                  totalItems={filteredConfigurableMenus.length}
                  pageSize={menusPageSize}
                  pageSizeOptions={[10, 25, 50, 100]}
                  onPageChange={setMenusPage}
                  onPageSizeChange={(sz) => {
                    setMenusPageSize(sz);
                    setMenusPage(1);
                  }}
                />
              </BentoCard>
            </>
          )}
        </div>
      )}

      {/* ───────────────── Create / Edit Modal ───────────────── */}
      <ModalShell
        isOpen={showModal}
        onClose={() => !saving && setShowModal(false)}
        disableClose={saving}
        size="lg"
        zIndex={1100}
        icon={<Sliders size={18} />}
        iconVariant="blue"
        title={
          editingType
            ? t('clinicTypes.modalEditTitle', 'Edit Clinic Type')
            : t('clinicTypes.modalCreateTitle', 'Create Clinic Type')
        }
        subtitle={t(
          'clinicTypes.modalSubtitle',
          'Configure clinic specialization profile and toggle available menus',
        )}
        footer={
          <>
            <button
              type="button"
              onClick={() => setShowModal(false)}
              className="ui-btn-secondary w-full sm:w-auto"
              disabled={saving}
            >
              {t('common.cancel', 'Cancel')}
            </button>
            <button
              type="submit"
              form="clinic-type-form"
              className="ui-btn-primary w-full sm:w-auto"
              disabled={saving}
            >
              {saving
                ? t('common.saving', 'Saving...')
                : editingType
                ? t('common.saveChanges', 'Save Changes')
                : t('clinicTypes.createBtn', 'New Clinic Type')}
            </button>
          </>
        }
      >
        <form id="clinic-type-form" onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="space-y-1.5">
              <label className="block font-label text-label-md font-semibold text-light-on-surface">
                {t('clinicTypes.formName', 'Clinic Type Name')}{' '}
                <span className="text-light-error">*</span>
              </label>
              <input
                type="text"
                className="ui-input"
                value={formData.name}
                onChange={(e) => handleNameChange(e.target.value)}
                placeholder={t('clinicTypes.namePlaceholder', 'e.g. Dental Clinic')}
                required
              />
            </div>

            <div className="space-y-1.5">
              <label className="block font-label text-label-md font-semibold text-light-on-surface">
                {t('clinicTypes.formCode', 'Code Identifier')}{' '}
                <span className="text-light-error">*</span>
              </label>
              <input
                type="text"
                className="ui-input font-mono uppercase"
                value={formData.code}
                onChange={(e) => {
                  setCodeManuallyEdited(true);
                  setFormData({ ...formData, code: nameToCode(e.target.value) });
                }}
                placeholder={t('clinicTypes.codePlaceholder', 'e.g. DENTAL')}
                disabled={Boolean(editingType)}
                required
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block font-label text-label-md font-semibold text-light-on-surface">
              {t('clinicTypes.formDesc', 'Description')}
            </label>
            <textarea
              className="ui-textarea resize-y"
              rows={2}
              value={formData.description}
              onChange={(e) => setFormData({ ...formData, description: e.target.value })}
              placeholder={t(
                'clinicTypes.descPlaceholder',
                'Brief description of clinical workflows, scope, and services...',
              )}
            />
          </div>

          {/* Active Status Toggle */}
          <div className="p-3.5 rounded-lg bg-light-surface-container-low border border-hairline-border flex items-center justify-between gap-3 flex-wrap">
            <div className="space-y-0.5">
              <label className="inline-flex items-center gap-2.5 cursor-pointer font-label text-label-lg font-semibold text-light-on-surface">
                <input
                  type="checkbox"
                  checked={formData.isActive}
                  onChange={(e) => setFormData({ ...formData, isActive: e.target.checked })}
                  className="ui-checkbox"
                />
                <span>{t('clinicTypes.isActiveLabel', 'Active Status')}</span>
              </label>
              <p className="font-body text-label-md text-light-on-surface-variant pl-6">
                {t('clinicTypes.availableForTenants', 'Available for tenant provisioning')}
              </p>
            </div>

            <StageBadge variant={formData.isActive ? 'emerald' : 'slate'} size="sm" showDot>
              {formData.isActive
                ? t('common.active', 'Active')
                : t('common.inactive', 'Inactive')}
            </StageBadge>
          </div>

          {/* Menu Configuration */}
          <div className="space-y-3 pt-1">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h4 className="font-headline text-title-md text-light-on-surface">
                  {t('clinicTypes.featureMatrixTitle', 'Menu Configuration')}
                </h4>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  {t(
                    'clinicTypes.featureMatrixSubtitle',
                    'Select which Clinic module menus should appear in the sidebar for organizations using this clinic type.',
                  )}
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <StageBadge variant="blue" size="sm" mono>
                  {t('clinicTypes.selectedCount', '{{count}} / {{total}} selected', {
                    count: formData.features.length,
                    total: CONFIGURABLE_CLINIC_MENUS.length,
                  })}
                </StageBadge>
                <button
                  type="button"
                  onClick={
                    formData.features.length === CONFIGURABLE_CLINIC_MENUS.length
                      ? handleDeselectAllFeatures
                      : handleSelectAllFeatures
                  }
                  className="ui-btn-secondary !min-h-[32px] px-2.5 py-1 text-label-sm"
                >
                  {formData.features.length === CONFIGURABLE_CLINIC_MENUS.length
                    ? t('common.clearAll', 'Deselect All')
                    : t('common.selectAll', 'Select All')}
                </button>
              </div>
            </div>

            <AlertBanner
              variant="slate"
              message={t(
                'clinicTypes.baseMenusNoticeDesc',
                'Dashboard and Branch Management are standard base menus automatically enabled for all clinic tenants by default. They do not appear in clinic type menu configuration.',
              )}
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
              {CONFIGURABLE_CLINIC_MENUS.map((feat) => {
                const isChecked = formData.features.includes(feat.key);
                return (
                  <button
                    key={feat.key}
                    type="button"
                    onClick={() => handleToggleFeature(feat.key)}
                    aria-pressed={isChecked}
                    className={`flex items-center gap-2.5 p-2.5 rounded-md border text-left transition-all duration-state-change min-h-[44px] ${
                      isChecked
                        ? 'border-light-primary bg-light-primary-container/50'
                        : 'border-hairline-border bg-light-surface hover:bg-slate-well'
                    }`}
                  >
                    <span
                      className={`w-4 h-4 rounded-sm flex items-center justify-center shrink-0 border transition-colors ${
                        isChecked
                          ? 'bg-light-primary border-light-primary text-white'
                          : 'border-hairline-border bg-bento-input'
                      }`}
                    >
                      {isChecked && <Check size={12} strokeWidth={3} />}
                    </span>

                    <span
                      className={`w-7 h-7 rounded-sm flex items-center justify-center shrink-0 ${
                        isChecked
                          ? 'bg-light-primary/15 text-light-primary'
                          : 'bg-slate-well text-light-on-surface-variant'
                      }`}
                    >
                      {renderMenuIcon(feat.iconName, 14)}
                    </span>

                    <span className="font-label text-body-sm font-semibold text-light-on-surface truncate">
                      {feat.i18nKey ? t(feat.i18nKey, feat.name) : feat.name}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </form>
      </ModalShell>

      {/* ───────────────── Details Modal ───────────────── */}
      <ModalShell
        isOpen={Boolean(viewingType)}
        onClose={() => setViewingType(null)}
        size="md"
        zIndex={1100}
        icon={viewingType ? renderIcon(viewingType.icon, 20) : undefined}
        iconVariant="blue"
        title={viewingType?.name || ''}
        subtitle={viewingType?.code}
        footer={
          viewingType ? (
            <>
              <button
                type="button"
                onClick={() => setViewingType(null)}
                className="ui-btn-secondary w-full sm:w-auto"
              >
                {t('common.close', 'Close')}
              </button>
              <button
                type="button"
                onClick={() => {
                  const ct = viewingType;
                  setViewingType(null);
                  handleOpenEdit(ct);
                }}
                className="ui-btn-primary w-full sm:w-auto"
              >
                <Edit2 size={14} />
                <span>{t('common.edit', 'Edit Profile')}</span>
              </button>
            </>
          ) : undefined
        }
      >
        {viewingType && (
          <div className="space-y-4">
            <p className="font-body text-body-sm text-light-on-surface-variant leading-relaxed">
              {viewingType.description ||
                t('clinicTypes.noDescription', 'No description provided.')}
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-lg bg-light-surface-container-low border border-hairline-border">
              <div>
                <span className="block font-label text-label-sm uppercase tracking-wider text-light-on-surface-variant">
                  {t('clinicTypes.statusLabel', 'Status:')}
                </span>
                <div className="mt-1">
                  <StageBadge variant={viewingType.isActive ? 'emerald' : 'rose'} size="sm" showDot>
                    {viewingType.isActive
                      ? t('common.active', 'Active')
                      : t('common.inactive', 'Inactive')}
                  </StageBadge>
                </div>
              </div>

              <div>
                <span className="block font-label text-label-sm uppercase tracking-wider text-light-on-surface-variant">
                  {t('clinicTypes.typeModeLabel', 'Type Mode:')}
                </span>
                <span className="block mt-1 font-body text-body-sm font-semibold text-light-on-surface">
                  {viewingType.isDefault
                    ? t('clinicTypes.defaultMode', 'Default Clinic Type')
                    : t('clinicTypes.customMode', 'Custom Specialization')}
                </span>
              </div>

              <div>
                <span className="block font-label text-label-sm uppercase tracking-wider text-light-on-surface-variant">
                  {t('clinicTypes.organizationsUsingLabel', 'Organizations Using:')}
                </span>
                <span className="block mt-1 font-body text-body-sm font-semibold text-light-primary">
                  {t('clinicTypes.organizationsCount', '{{count}} organizations', {
                    count: viewingType.tenantCount || 0,
                  })}
                </span>
              </div>

              <div>
                <span className="block font-label text-label-sm uppercase tracking-wider text-light-on-surface-variant">
                  {t('clinicTypes.createdLabel', 'Created:')}
                </span>
                <span className="block mt-1 font-mono text-body-sm font-semibold text-light-on-surface tabular-nums">
                  {formatDate(viewingType.createdAt)}
                </span>
              </div>
            </div>

            <div className="space-y-2">
              <h4 className="font-headline text-title-md text-light-on-surface">
                {t('clinicTypes.activeFeatures', 'Enabled Menus')} (
                {
                  (viewingType.features || []).filter((f) =>
                    CONFIGURABLE_CLINIC_MENUS.some((o) => o.key === f),
                  ).length
                }
                )
              </h4>
              <div className="flex flex-wrap gap-1.5">
                {(viewingType.features || [])
                  .filter((fKey) => CONFIGURABLE_CLINIC_MENUS.some((o) => o.key === fKey))
                  .map((fKey) => {
                    const def = CONFIGURABLE_CLINIC_MENUS.find((opt) => opt.key === fKey);
                    const label = def
                      ? def.i18nKey
                        ? t(def.i18nKey, def.name)
                        : def.name
                      : fKey;
                    return (
                      <StageBadge key={fKey} variant="blue" size="sm">
                        <Check size={12} className="shrink-0" />
                        <span>{label}</span>
                      </StageBadge>
                    );
                  })}
              </div>
            </div>
          </div>
        )}
      </ModalShell>

      {/* ───────────────── Delete Safety Modal ───────────────── */}
      <DeleteConfirmationModal
        isOpen={Boolean(deletingType)}
        onClose={() => !deleting && setDeletingType(null)}
        onConfirm={handleDelete}
        loading={deleting}
        zIndex={1100}
        entityName={deletingType ? `${deletingType.name} (${deletingType.code})` : undefined}
        isBlocked={Boolean(
          deletingType?.isDefault || (deletingType?.tenantCount || 0) > 0,
        )}
        blockedTitle={
          deletingType?.isDefault
            ? t('clinicTypes.deleteBlockedTitle', 'Cannot Delete Default Clinic Type')
            : t('clinicTypes.deleteBlockedTenantTitle', 'Deletion Blocked: Active Organizations')
        }
        blockedMessage={
          deletingType?.isDefault
            ? t(
                'clinicTypes.deleteBlockedDefaultDesc',
                '{{name}} is currently designated as the default clinic type for newly created organizations. Please designate another clinic type as default before attempting to delete this one.',
                { name: deletingType?.name || '' },
              )
            : t(
                'clinicTypes.deleteBlockedTenantDesc',
                'Cannot delete clinic type {{name}} because it is actively assigned to {{count}} organization(s).',
                {
                  name: deletingType?.name || '',
                  count: deletingType?.tenantCount || 0,
                },
              )
        }
        blockedHint={
          deletingType?.isDefault
            ? undefined
            : t(
                'clinicTypes.deleteBlockedTenantHelp',
                'To delete this clinic type, you must first reassign all associated organizations to a different clinic type in the Tenants management area.',
              )
        }
        title={t('clinicTypes.deleteConfirmTitle', 'Delete Clinic Type')}
        message={t(
          'clinicTypes.deleteConfirmDesc',
          'Are you sure you want to permanently delete the clinic specialization profile {{name}} ({{code}})? This action cannot be undone.',
          {
            name: deletingType?.name || '',
            code: deletingType?.code || '',
          },
        )}
        confirmText={t('common.delete', 'Yes, Delete')}
      />
    </div>
  );
};
