import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Plus,
  Trash2,
  Edit2,
  Eye,
  Building2,
  Loader2,
  Save,
  Check,
  Layers,
  Activity,
  Info,
  ShieldCheck,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import api from '../../services/api';
import { useAuth } from '../../core/context/AuthContext';
import { useToast } from '../../core/context/ToastContext';
import { ToothIcon } from '../../components/common/ToothIcon';
import { SearchableSelect, type SearchableSelectOption } from '../../components/common/SearchableSelect';
import { DeleteConfirmationModal } from '../../components/common/DeleteConfirmationModal';
import { Tooltip } from '../../components/common/Tooltip';
import { formatDate } from '../../core/utils/dateUtils';
import {
  ActionWellButton,
  AlertBanner,
  BentoCard,
  DataTableShell,
  IconWell,
  ModalShell,
  PageHeader,
  SegmentedTabs,
  StageBadge,
  TableFilterBar,
  type SegmentedTabItem,
} from '../../components/ui';
import {
  clinicOdontogramService,
  TeethModel,
  OdontogramTreatmentItem,
  OdontogramDiagnosticItem,
  CreateOdontogramTreatmentPayload,
  CreateOdontogramDiagnosticPayload,
} from '../../services/clinicOdontogramService';

type ActiveTab = 'DEFAULT' | 'TREATMENTS' | 'DIAGNOSTICS';
type CatalogKind = 'treatment' | 'diagnostic';

export const ClinicOdontogramSettingsPage: React.FC = () => {
  const { t } = useTranslation();
  const { user, isTenantAdmin, isClinicAdmin } = useAuth();
  const { toast } = useToast();

  const isSuperAdmin = user?.isSuperAdmin;
  const canAddEdit = (isClinicAdmin || isSuperAdmin) && !isTenantAdmin;
  const canDelete = isTenantAdmin || isSuperAdmin;

  const [activeTab, setActiveTab] = useState<ActiveTab>('DEFAULT');
  const [loading, setLoading] = useState(true);

  // Clinic Branches for Tenant Admin filter
  const [branches, setBranches] = useState<any[]>([]);
  const [selectedBranch, setSelectedBranch] = useState<string>('ALL');

  // Tab 1: Default Teeth Model
  const [defaultTeethModel, setDefaultTeethModel] = useState<TeethModel>('ADULT');
  const [savingConfig, setSavingConfig] = useState(false);

  // Tab 2: Treatments
  const [treatments, setTreatments] = useState<OdontogramTreatmentItem[]>([]);
  const [treatmentSearch, setTreatmentSearch] = useState('');
  const [treatmentPage, setTreatmentPage] = useState(1);
  const [treatmentPageSize, setTreatmentPageSize] = useState(10);
  const [showCreateTreatmentModal, setShowCreateTreatmentModal] = useState(false);
  const [showEditTreatmentModal, setShowEditTreatmentModal] = useState(false);
  const [selectedTreatment, setSelectedTreatment] = useState<OdontogramTreatmentItem | null>(null);
  const [viewingTreatment, setViewingTreatment] = useState<OdontogramTreatmentItem | null>(null);
  const [treatmentForm, setTreatmentForm] = useState<CreateOdontogramTreatmentPayload>({
    name: '',
    description: '',
    color: '#3B82F6',
    appliesToWholeTooth: false,
    branchId: '',
  });
  const [savingTreatment, setSavingTreatment] = useState(false);
  const [showDeleteTreatmentModal, setShowDeleteTreatmentModal] = useState(false);
  const [treatmentToDelete, setTreatmentToDelete] = useState<OdontogramTreatmentItem | null>(null);
  const [deletingTreatment, setDeletingTreatment] = useState(false);

  // Tab 3: Diagnostics
  const [diagnostics, setDiagnostics] = useState<OdontogramDiagnosticItem[]>([]);
  const [diagnosticSearch, setDiagnosticSearch] = useState('');
  const [diagnosticPage, setDiagnosticPage] = useState(1);
  const [diagnosticPageSize, setDiagnosticPageSize] = useState(10);
  const [showCreateDiagnosticModal, setShowCreateDiagnosticModal] = useState(false);
  const [showEditDiagnosticModal, setShowEditDiagnosticModal] = useState(false);
  const [selectedDiagnostic, setSelectedDiagnostic] = useState<OdontogramDiagnosticItem | null>(null);
  const [viewingDiagnostic, setViewingDiagnostic] = useState<OdontogramDiagnosticItem | null>(null);
  const [diagnosticForm, setDiagnosticForm] = useState<CreateOdontogramDiagnosticPayload>({
    name: '',
    description: '',
    color: '#EF4444',
    appliesToWholeTooth: false,
    branchId: '',
  });
  const [savingDiagnostic, setSavingDiagnostic] = useState(false);
  const [showDeleteDiagnosticModal, setShowDeleteDiagnosticModal] = useState(false);
  const [diagnosticToDelete, setDiagnosticToDelete] = useState<OdontogramDiagnosticItem | null>(
    null,
  );
  const [deletingDiagnostic, setDeletingDiagnostic] = useState(false);

  // Active branch context
  const branchContext = useMemo(() => {
    if (!isTenantAdmin && !isSuperAdmin) {
      return user?.activeBranchId || undefined;
    }
    return selectedBranch !== 'ALL' ? selectedBranch : undefined;
  }, [isTenantAdmin, isSuperAdmin, user?.activeBranchId, selectedBranch]);

  useEffect(() => {
    const fetchClinicBranches = async () => {
      try {
        const res = await api.get('/branches', { params: { moduleKey: 'CLINIC' } });
        const list = Array.isArray(res.data) ? res.data : res.data?.data || [];
        const activeBranches = list.filter((b: any) => b.status === 'ACTIVE' || b.isActive);
        setBranches(activeBranches);
      } catch (err) {
        console.error('Failed to load clinic branches', err);
      }
    };

    if (isTenantAdmin || isSuperAdmin) {
      fetchClinicBranches();
    }
  }, [isTenantAdmin, isSuperAdmin]);

  const fetchData = useCallback(async (silent = false) => {
    try {
      if (!silent) setLoading(true);
      const [configData, treatmentsData, diagnosticsData] = await Promise.all([
        clinicOdontogramService.getConfig(branchContext),
        clinicOdontogramService.getTreatments(branchContext),
        clinicOdontogramService.getDiagnostics(branchContext),
      ]);

      setDefaultTeethModel(configData?.defaultTeethModel || 'ADULT');
      setTreatments(treatmentsData || []);
      setDiagnostics(diagnosticsData || []);
    } catch (err: any) {
      toast.error(
        err?.response?.data?.message ||
          t('odontogramSettings.failedLoad', 'Failed to load odontogram settings'),
      );
    } finally {
      if (!silent) setLoading(false);
    }
  }, [branchContext, t, toast]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  useEffect(() => {
    setTreatmentPage(1);
  }, [treatmentSearch, selectedBranch]);

  useEffect(() => {
    setDiagnosticPage(1);
  }, [diagnosticSearch, selectedBranch]);

  const branchFilterOptions: SearchableSelectOption[] = useMemo(
    () => [
      { value: 'ALL', label: t('odontogramSettings.allBranches', 'All Branches') },
      ...branches.map((b) => ({
        value: b.id,
        label: `${b.name}${b.code ? ` (${b.code})` : ''}`,
      })),
    ],
    [branches, t],
  );

  // Tab 1: Default Teeth Model
  const handleSaveDefaultModel = async () => {
    if (!canAddEdit) return;
    try {
      setSavingConfig(true);
      await clinicOdontogramService.updateConfig({
        defaultTeethModel,
        branchId: branchContext,
      });
      toast.success(
        t('odontogramSettings.defaultTab.saveSuccess', 'Default teeth model updated successfully'),
      );
    } catch (err: any) {
      toast.error(
        err?.response?.data?.message ||
          t('odontogramSettings.defaultTab.saveFailed', 'Failed to update default teeth model'),
      );
    } finally {
      setSavingConfig(false);
    }
  };

  // Tab 2: Treatments Actions
  const openCreateTreatment = () => {
    setTreatmentForm({
      name: '',
      description: '',
      color: '#3B82F6',
      appliesToWholeTooth: false,
      branchId:
        !isTenantAdmin && !isSuperAdmin
          ? user?.activeBranchId || ''
          : selectedBranch !== 'ALL'
          ? selectedBranch
          : branches[0]?.id || '',
    });
    setShowCreateTreatmentModal(true);
  };

  const openEditTreatment = (item: OdontogramTreatmentItem) => {
    setSelectedTreatment(item);
    setTreatmentForm({
      name: item.name,
      description: item.description || '',
      color: item.color,
      appliesToWholeTooth: item.appliesToWholeTooth,
      branchId: item.branchId || '',
    });
    setShowEditTreatmentModal(true);
  };

  const handleCreateTreatment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!treatmentForm.name.trim()) {
      toast.error(t('common.requiredField', 'Please fill in all required fields'));
      return;
    }
    try {
      setSavingTreatment(true);
      await clinicOdontogramService.createTreatment(treatmentForm);
      toast.success(
        t('odontogramSettings.treatmentsTab.createSuccess', 'Treatment created successfully'),
      );
      setShowCreateTreatmentModal(false);
      await fetchData(true);
    } catch (err: any) {
      const msg =
        err?.response?.data?.message ||
        t('odontogramSettings.treatmentsTab.createFailed', 'Failed to create treatment');
      toast.error(Array.isArray(msg) ? msg[0] : msg);
    } finally {
      setSavingTreatment(false);
    }
  };

  const handleUpdateTreatment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTreatment || !treatmentForm.name.trim()) {
      toast.error(t('common.requiredField', 'Please fill in all required fields'));
      return;
    }
    try {
      setSavingTreatment(true);
      await clinicOdontogramService.updateTreatment(selectedTreatment.id, {
        name: treatmentForm.name,
        description: treatmentForm.description,
        color: treatmentForm.color,
        appliesToWholeTooth: treatmentForm.appliesToWholeTooth,
      });
      toast.success(
        t('odontogramSettings.treatmentsTab.updateSuccess', 'Treatment updated successfully'),
      );
      setShowEditTreatmentModal(false);
      await fetchData(true);
    } catch (err: any) {
      const msg =
        err?.response?.data?.message ||
        t('odontogramSettings.treatmentsTab.updateFailed', 'Failed to update treatment');
      toast.error(Array.isArray(msg) ? msg[0] : msg);
    } finally {
      setSavingTreatment(false);
    }
  };

  const handleDeleteTreatment = async () => {
    if (!treatmentToDelete) return;
    try {
      setDeletingTreatment(true);
      await clinicOdontogramService.deleteTreatment(treatmentToDelete.id);
      toast.success(
        t('odontogramSettings.treatmentsTab.deleteSuccess', 'Treatment deleted successfully'),
      );
      setShowDeleteTreatmentModal(false);
      setTreatmentToDelete(null);
      await fetchData(true);
    } finally {
      setDeletingTreatment(false);
    }
  };

  // Tab 3: Diagnostics Actions
  const openCreateDiagnostic = () => {
    setDiagnosticForm({
      name: '',
      description: '',
      color: '#EF4444',
      appliesToWholeTooth: false,
      branchId:
        !isTenantAdmin && !isSuperAdmin
          ? user?.activeBranchId || ''
          : selectedBranch !== 'ALL'
          ? selectedBranch
          : branches[0]?.id || '',
    });
    setShowCreateDiagnosticModal(true);
  };

  const openEditDiagnostic = (item: OdontogramDiagnosticItem) => {
    setSelectedDiagnostic(item);
    setDiagnosticForm({
      name: item.name,
      description: item.description || '',
      color: item.color,
      appliesToWholeTooth: item.appliesToWholeTooth,
      branchId: item.branchId || '',
    });
    setShowEditDiagnosticModal(true);
  };

  const handleCreateDiagnostic = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!diagnosticForm.name.trim()) {
      toast.error(t('common.requiredField', 'Please fill in all required fields'));
      return;
    }
    try {
      setSavingDiagnostic(true);
      await clinicOdontogramService.createDiagnostic(diagnosticForm);
      toast.success(
        t('odontogramSettings.diagnosticsTab.createSuccess', 'Diagnostic created successfully'),
      );
      setShowCreateDiagnosticModal(false);
      await fetchData(true);
    } catch (err: any) {
      const msg =
        err?.response?.data?.message ||
        t('odontogramSettings.diagnosticsTab.createFailed', 'Failed to create diagnostic');
      toast.error(Array.isArray(msg) ? msg[0] : msg);
    } finally {
      setSavingDiagnostic(false);
    }
  };

  const handleUpdateDiagnostic = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDiagnostic || !diagnosticForm.name.trim()) {
      toast.error(t('common.requiredField', 'Please fill in all required fields'));
      return;
    }
    try {
      setSavingDiagnostic(true);
      await clinicOdontogramService.updateDiagnostic(selectedDiagnostic.id, {
        name: diagnosticForm.name,
        description: diagnosticForm.description,
        color: diagnosticForm.color,
        appliesToWholeTooth: diagnosticForm.appliesToWholeTooth,
      });
      toast.success(
        t('odontogramSettings.diagnosticsTab.updateSuccess', 'Diagnostic updated successfully'),
      );
      setShowEditDiagnosticModal(false);
      await fetchData(true);
    } catch (err: any) {
      const msg =
        err?.response?.data?.message ||
        t('odontogramSettings.diagnosticsTab.updateFailed', 'Failed to update diagnostic');
      toast.error(Array.isArray(msg) ? msg[0] : msg);
    } finally {
      setSavingDiagnostic(false);
    }
  };

  const handleDeleteDiagnostic = async () => {
    if (!diagnosticToDelete) return;
    try {
      setDeletingDiagnostic(true);
      await clinicOdontogramService.deleteDiagnostic(diagnosticToDelete.id);
      toast.success(
        t('odontogramSettings.diagnosticsTab.deleteSuccess', 'Diagnostic deleted successfully'),
      );
      setShowDeleteDiagnosticModal(false);
      setDiagnosticToDelete(null);
      await fetchData(true);
    } finally {
      setDeletingDiagnostic(false);
    }
  };

  // Filtered & Paginated Data
  const filteredTreatments = useMemo(() => {
    return treatments.filter((tItem) => {
      if (treatmentSearch.trim()) {
        const q = treatmentSearch.toLowerCase();
        return (
          tItem.name.toLowerCase().includes(q) ||
          (tItem.description && tItem.description.toLowerCase().includes(q))
        );
      }
      return true;
    });
  }, [treatments, treatmentSearch]);

  const totalTreatmentPages = Math.max(1, Math.ceil(filteredTreatments.length / treatmentPageSize));
  const paginatedTreatments = useMemo(() => {
    const start = (treatmentPage - 1) * treatmentPageSize;
    return filteredTreatments.slice(start, start + treatmentPageSize);
  }, [filteredTreatments, treatmentPage, treatmentPageSize]);

  const filteredDiagnostics = useMemo(() => {
    return diagnostics.filter((dItem) => {
      if (diagnosticSearch.trim()) {
        const q = diagnosticSearch.toLowerCase();
        return (
          dItem.name.toLowerCase().includes(q) ||
          (dItem.description && dItem.description.toLowerCase().includes(q))
        );
      }
      return true;
    });
  }, [diagnostics, diagnosticSearch]);

  const totalDiagnosticPages = Math.max(
    1,
    Math.ceil(filteredDiagnostics.length / diagnosticPageSize),
  );
  const paginatedDiagnostics = useMemo(() => {
    const start = (diagnosticPage - 1) * diagnosticPageSize;
    return filteredDiagnostics.slice(start, start + diagnosticPageSize);
  }, [filteredDiagnostics, diagnosticPage, diagnosticPageSize]);

  const activeBranchName =
    user?.availableBranches?.find((b) => b.id === user?.activeBranchId)?.name ||
    branches.find((b) => b.id === user?.activeBranchId)?.name ||
    t('common.defaultBranch', 'Default Branch');

  const tabItems: SegmentedTabItem<ActiveTab>[] = [
    {
      key: 'DEFAULT',
      label: t('odontogramSettings.tabs.default', 'Default'),
      icon: <ToothIcon size={15} />,
    },
    {
      key: 'TREATMENTS',
      label: t('odontogramSettings.tabs.treatments', 'Odontogram Treatment'),
      icon: <Layers size={15} />,
      count: treatments.length,
      countVariant: 'blue',
    },
    {
      key: 'DIAGNOSTICS',
      label: t('odontogramSettings.tabs.diagnostics', 'Odontogram Diagnostics'),
      icon: <Activity size={15} />,
      count: diagnostics.length,
      countVariant: 'violet',
    },
  ];

  const renderScopeBadge = (kind: CatalogKind, appliesToWholeTooth: boolean) => {
    const ns = kind === 'treatment' ? 'treatmentsTab' : 'diagnosticsTab';
    return appliesToWholeTooth ? (
      <StageBadge variant="emerald" size="sm">
        <ShieldCheck size={12} className="shrink-0" />
        <span>{t(`odontogramSettings.${ns}.wholeToothBadge`, 'Whole Tooth')}</span>
      </StageBadge>
    ) : (
      <StageBadge variant="slate" size="sm">
        {t(`odontogramSettings.${ns}.surfaceBadge`, 'Surfaces')}
      </StageBadge>
    );
  };

  const renderCatalogSection = (kind: CatalogKind) => {
    const isTreatment = kind === 'treatment';
    const ns = isTreatment ? 'treatmentsTab' : 'diagnosticsTab';
    const searchVal = isTreatment ? treatmentSearch : diagnosticSearch;
    const setSearchVal = isTreatment ? setTreatmentSearch : setDiagnosticSearch;
    const filteredList = isTreatment ? filteredTreatments : filteredDiagnostics;
    const paginatedList = isTreatment ? paginatedTreatments : paginatedDiagnostics;
    const currentPage = isTreatment ? treatmentPage : diagnosticPage;
    const totalPagesCount = isTreatment ? totalTreatmentPages : totalDiagnosticPages;
    const pageSize = isTreatment ? treatmentPageSize : diagnosticPageSize;
    const setPage = isTreatment ? setTreatmentPage : setDiagnosticPage;
    const setPageSize = isTreatment ? setTreatmentPageSize : setDiagnosticPageSize;

    const addLabel = isTreatment
      ? t('odontogramSettings.treatmentsTab.addTreatment', 'Add Treatment')
      : t('odontogramSettings.diagnosticsTab.addDiagnostic', 'Add Diagnostic');

    return (
      <div className="flex flex-col gap-4">
        <TableFilterBar
          searchValue={searchVal}
          onSearchChange={setSearchVal}
          searchPlaceholder={
            isTreatment
              ? t(
                  'odontogramSettings.treatmentsTab.searchPlaceholder',
                  'Search treatments by name or description...',
                )
              : t(
                  'odontogramSettings.diagnosticsTab.searchPlaceholder',
                  'Search diagnostics by name or description...',
                )
          }
          topRightActions={
            canAddEdit ? (
              <button
                type="button"
                className="ui-btn-primary whitespace-nowrap w-full sm:w-auto"
                onClick={isTreatment ? openCreateTreatment : openCreateDiagnostic}
              >
                <Plus size={16} />
                <span>{addLabel}</span>
              </button>
            ) : undefined
          }
        />

        <DataTableShell
          loading={loading}
          isEmpty={filteredList.length === 0}
          emptyState={{
            icon: isTreatment ? 'layers' : 'monitor_heart',
            title: isTreatment
              ? t('odontogramSettings.treatmentsTab.emptyTitle', 'No treatments configured')
              : t('odontogramSettings.diagnosticsTab.emptyTitle', 'No diagnostics configured'),
            description: isTreatment
              ? t(
                  'odontogramSettings.treatmentsTab.emptySubtitle',
                  'Add treatment entries such as Fillings, Crowns, Inlays, or Extractions to begin.',
                )
              : t(
                  'odontogramSettings.diagnosticsTab.emptySubtitle',
                  'Add diagnostic entries such as Caries, Fracture, Missing Tooth, or Plaque to begin.',
                ),
            action: canAddEdit ? (
              <button
                type="button"
                className="ui-btn-primary"
                onClick={isTreatment ? openCreateTreatment : openCreateDiagnostic}
              >
                <Plus size={16} />
                <span>{addLabel}</span>
              </button>
            ) : undefined,
          }}
          pagination={
            filteredList.length > 0
              ? {
                  currentPage,
                  totalPages: totalPagesCount,
                  totalItems: filteredList.length,
                  pageSize,
                  pageSizeOptions: [10, 25, 50, 100],
                  onPageChange: setPage,
                  onPageSizeChange: (sz) => {
                    setPageSize(sz);
                    setPage(1);
                  },
                }
              : undefined
          }
          mobileCards={paginatedList.map((item) => (
            <div key={item.id} className="p-4 space-y-3 bg-light-surface">
              <div className="flex items-start justify-between gap-2.5">
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className="w-6 h-6 rounded-sm border border-black/15 shrink-0"
                    style={{ backgroundColor: item.color }}
                  />
                  <div className="min-w-0">
                    <div className="font-body text-body-md font-semibold text-light-on-surface break-words">
                      {item.name}
                    </div>
                    <code className="font-mono text-xs font-bold text-light-on-surface-variant">
                      {item.color.toUpperCase()}
                    </code>
                  </div>
                </div>
                {renderScopeBadge(kind, item.appliesToWholeTooth)}
              </div>

              {item.description && (
                <p className="font-body text-body-sm text-light-on-surface-variant leading-relaxed">
                  {item.description}
                </p>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-hairline-border">
                {(isTenantAdmin || isSuperAdmin) ? (
                  <span className="font-body text-body-sm text-light-on-surface-variant">
                    <strong className="text-light-on-surface">
                      {t(`odontogramSettings.${ns}.branch`, 'Branch')}:
                    </strong>{' '}
                    {item.branch?.name || t('odontogramSettings.allBranches', 'All Branches')}
                  </span>
                ) : (
                  <span />
                )}

                <div className="flex items-center gap-2">
                  <ActionWellButton
                    icon={<Eye size={14} />}
                    variant="blue"
                    label={t('common.view', 'View Details')}
                    onClick={() =>
                      isTreatment
                        ? setViewingTreatment(item as OdontogramTreatmentItem)
                        : setViewingDiagnostic(item as OdontogramDiagnosticItem)
                    }
                    className="!min-h-[40px] !min-w-[40px]"
                  />
                  {canAddEdit && (
                    <ActionWellButton
                      icon={<Edit2 size={14} />}
                      variant="amber"
                      label={t('common.edit', 'Edit')}
                      onClick={() =>
                        isTreatment
                          ? openEditTreatment(item as OdontogramTreatmentItem)
                          : openEditDiagnostic(item as OdontogramDiagnosticItem)
                      }
                      className="!min-h-[40px] !min-w-[40px]"
                    />
                  )}
                  {canDelete && (
                    <ActionWellButton
                      icon={<Trash2 size={14} />}
                      variant="rose"
                      label={t('common.delete', 'Delete')}
                      onClick={() => {
                        if (isTreatment) {
                          setTreatmentToDelete(item as OdontogramTreatmentItem);
                          setShowDeleteTreatmentModal(true);
                        } else {
                          setDiagnosticToDelete(item as OdontogramDiagnosticItem);
                          setShowDeleteDiagnosticModal(true);
                        }
                      }}
                      className="!min-h-[40px] !min-w-[40px]"
                    />
                  )}
                </div>
              </div>
            </div>
          ))}
        >
          <table className="w-full min-w-[760px] border-collapse text-left">
            <thead>
              <tr className="bg-slate-well border-b border-hairline-border">
                <th className="px-4 py-3 w-[140px] font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider font-semibold">
                  {t(`odontogramSettings.${ns}.color`, 'Color')}
                </th>
                <th className="px-4 py-3 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider font-semibold">
                  {isTreatment
                    ? t('odontogramSettings.treatmentsTab.name', 'Treatment Name')
                    : t('odontogramSettings.diagnosticsTab.name', 'Diagnostic Name')}
                </th>
                <th className="px-4 py-3 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider font-semibold">
                  {t(`odontogramSettings.${ns}.description`, 'Description')}
                </th>
                <th className="px-4 py-3 w-[180px] font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider font-semibold">
                  {t(`odontogramSettings.${ns}.appliesTo`, 'Scope')}
                </th>
                {(isTenantAdmin || isSuperAdmin) && (
                  <th className="px-4 py-3 w-[170px] font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider font-semibold">
                    {t(`odontogramSettings.${ns}.branch`, 'Branch')}
                  </th>
                )}
                <th className="px-4 py-3 w-[140px] font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider font-semibold text-right">
                  {t(`odontogramSettings.${ns}.actions`, 'Actions')}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-hairline-border">
              {paginatedList.map((item) => (
                <tr key={item.id} className="hover:bg-slate-well/60 transition-colors">
                  <td className="px-4 py-3">
                    <div className="inline-flex items-center gap-2">
                      <span
                        className="w-5 h-5 rounded-full border border-black/15 shrink-0"
                        style={{ backgroundColor: item.color }}
                      />
                      <code className="font-mono text-xs font-bold text-light-on-surface-variant">
                        {item.color.toUpperCase()}
                      </code>
                    </div>
                  </td>
                  <td className="px-4 py-3 font-body text-body-md font-semibold text-light-on-surface">
                    {item.name}
                  </td>
                  <td className="px-4 py-3 font-body text-body-sm text-light-on-surface-variant max-w-[280px] truncate">
                    {item.description || '—'}
                  </td>
                  <td className="px-4 py-3">{renderScopeBadge(kind, item.appliesToWholeTooth)}</td>
                  {(isTenantAdmin || isSuperAdmin) && (
                    <td className="px-4 py-3 font-body text-body-sm text-light-on-surface-variant font-medium">
                      {item.branch?.name || t('odontogramSettings.allBranches', 'All Branches')}
                    </td>
                  )}
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center justify-end gap-1.5">
                      <Tooltip content={t('common.view', 'View Details')}>
                        <ActionWellButton
                          icon={<Eye size={14} />}
                          variant="blue"
                          label={t('common.view', 'View Details')}
                          onClick={() =>
                            isTreatment
                              ? setViewingTreatment(item as OdontogramTreatmentItem)
                              : setViewingDiagnostic(item as OdontogramDiagnosticItem)
                          }
                        />
                      </Tooltip>
                      {canAddEdit && (
                        <Tooltip content={t('common.edit', 'Edit')}>
                          <ActionWellButton
                            icon={<Edit2 size={14} />}
                            variant="amber"
                            label={t('common.edit', 'Edit')}
                            onClick={() =>
                              isTreatment
                                ? openEditTreatment(item as OdontogramTreatmentItem)
                                : openEditDiagnostic(item as OdontogramDiagnosticItem)
                            }
                          />
                        </Tooltip>
                      )}
                      {canDelete && (
                        <Tooltip content={t('common.delete', 'Delete')}>
                          <ActionWellButton
                            icon={<Trash2 size={14} />}
                            variant="rose"
                            label={t('common.delete', 'Delete')}
                            onClick={() => {
                              if (isTreatment) {
                                setTreatmentToDelete(item as OdontogramTreatmentItem);
                                setShowDeleteTreatmentModal(true);
                              } else {
                                setDiagnosticToDelete(item as OdontogramDiagnosticItem);
                                setShowDeleteDiagnosticModal(true);
                              }
                            }}
                          />
                        </Tooltip>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </DataTableShell>
      </div>
    );
  };

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title={t('odontogramSettings.title', 'Odontogram Settings')}
        subtitle={t(
          'odontogramSettings.subtitle',
          'Configure default teeth models, treatment options, and diagnostic entries per branch',
        )}
        leadingIcon={<IconWell icon={<ToothIcon size={22} />} variant="blue" size="lg" />}
        onRefresh={fetchData}
        refreshing={loading}
        elevated
        actions={
          isTenantAdmin || isSuperAdmin ? (
            <div className="w-full sm:w-64">
              <SearchableSelect
                options={branchFilterOptions}
                value={selectedBranch}
                onChange={setSelectedBranch}
                placeholder={t('odontogramSettings.allBranches', 'All Branches')}
                icon={<Building2 size={14} />}
              />
            </div>
          ) : (
            <StageBadge variant="slate" size="md">
              <Building2 size={13} className="shrink-0" />
              <span>{activeBranchName}</span>
            </StageBadge>
          )
        }
      />

      {(isTenantAdmin || isSuperAdmin) && (
        <AlertBanner
          variant="blue"
          icon={<Info size={18} />}
          message={t(
            'odontogramSettings.treatmentsTab.ownerOnlyDelete',
            'As a Tenant Admin, you can review, configure, and delete treatments and diagnostics across clinic branches.',
          )}
        />
      )}

      <div className="flex items-center justify-between gap-3 flex-wrap">
        <SegmentedTabs<ActiveTab> items={tabItems} value={activeTab} onChange={setActiveTab} />
      </div>

      {loading && activeTab === 'DEFAULT' ? (
        <BentoCard padding="lg" className="py-12 flex items-center justify-center">
          <Loader2 size={28} className="animate-spin text-light-primary" />
        </BentoCard>
      ) : (
        <>
          {activeTab === 'DEFAULT' && (
            <BentoCard padding="lg" className="space-y-5">
              <div>
                <h3 className="font-headline text-headline-md text-light-on-surface">
                  {t('odontogramSettings.defaultTab.title', 'Default Teeth Model')}
                </h3>
                <p className="font-body text-body-sm text-light-on-surface-variant mt-1">
                  {t(
                    'odontogramSettings.defaultTab.subtitle',
                    'Choose whether the odontogram defaults to the Adult (permanent) or Child (pediatric) teeth model',
                  )}
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div
                  onClick={() => canAddEdit && setDefaultTeethModel('ADULT')}
                  role={canAddEdit ? 'button' : undefined}
                  tabIndex={canAddEdit ? 0 : undefined}
                  onKeyDown={(e) => {
                    if (canAddEdit && (e.key === 'Enter' || e.key === ' ')) {
                      e.preventDefault();
                      setDefaultTeethModel('ADULT');
                    }
                  }}
                  className={`p-5 rounded-lg border-2 transition-all flex flex-col justify-between gap-4 ${
                    canAddEdit ? 'cursor-pointer' : 'cursor-default'
                  } ${
                    defaultTeethModel === 'ADULT'
                      ? 'border-light-primary bg-stage-blue-bg/50 shadow-bento'
                      : 'border-hairline-border bg-light-surface hover:border-light-primary/40'
                  }`}
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <IconWell icon={<ToothIcon size={22} />} variant="blue" size="lg" />
                      {defaultTeethModel === 'ADULT' && (
                        <StageBadge variant="blue" size="sm">
                          <Check size={12} className="shrink-0" />
                          <span>
                            {t('odontogramSettings.defaultTab.currentlySelected', 'Currently Active')}
                          </span>
                        </StageBadge>
                      )}
                    </div>
                    <div>
                      <h4 className="font-headline text-title-md text-light-on-surface">
                        {t('odontogramSettings.defaultTab.adultTitle', 'Adult Model (32 Teeth)')}
                      </h4>
                      <p className="font-body text-body-sm text-light-on-surface-variant mt-1 leading-relaxed">
                        {t(
                          'odontogramSettings.defaultTab.adultDescription',
                          'Standard permanent dentition with quadrants 1 to 4 and 32 teeth (11-48)',
                        )}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2 pt-3 border-t border-hairline-border">
                    <StageBadge variant="slate" size="sm">
                      {t('odontogramSettings.defaultTab.quadrantsAdult', 'Quadrants 1 - 4')}
                    </StageBadge>
                    <StageBadge variant="slate" size="sm">
                      {t('odontogramSettings.defaultTab.teethCountAdult', 'Teeth 11 - 48 (32 Teeth)')}
                    </StageBadge>
                  </div>
                </div>

                <div
                  onClick={() => canAddEdit && setDefaultTeethModel('CHILD')}
                  role={canAddEdit ? 'button' : undefined}
                  tabIndex={canAddEdit ? 0 : undefined}
                  onKeyDown={(e) => {
                    if (canAddEdit && (e.key === 'Enter' || e.key === ' ')) {
                      e.preventDefault();
                      setDefaultTeethModel('CHILD');
                    }
                  }}
                  className={`p-5 rounded-lg border-2 transition-all flex flex-col justify-between gap-4 ${
                    canAddEdit ? 'cursor-pointer' : 'cursor-default'
                  } ${
                    defaultTeethModel === 'CHILD'
                      ? 'border-stage-emerald-text bg-stage-emerald-bg/40 shadow-bento'
                      : 'border-hairline-border bg-light-surface hover:border-stage-emerald-text/40'
                  }`}
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <IconWell icon={<ToothIcon size={22} />} variant="emerald" size="lg" />
                      {defaultTeethModel === 'CHILD' && (
                        <StageBadge variant="emerald" size="sm">
                          <Check size={12} className="shrink-0" />
                          <span>
                            {t('odontogramSettings.defaultTab.currentlySelected', 'Currently Active')}
                          </span>
                        </StageBadge>
                      )}
                    </div>
                    <div>
                      <h4 className="font-headline text-title-md text-light-on-surface">
                        {t('odontogramSettings.defaultTab.childTitle', 'Child Model (20 Teeth)')}
                      </h4>
                      <p className="font-body text-body-sm text-light-on-surface-variant mt-1 leading-relaxed">
                        {t(
                          'odontogramSettings.defaultTab.childDescription',
                          'Pediatric primary/deciduous dentition with quadrants 5 to 8 and 20 teeth (51-85)',
                        )}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2 pt-3 border-t border-hairline-border">
                    <StageBadge variant="slate" size="sm">
                      {t('odontogramSettings.defaultTab.quadrantsChild', 'Quadrants 5 - 8')}
                    </StageBadge>
                    <StageBadge variant="slate" size="sm">
                      {t('odontogramSettings.defaultTab.teethCountChild', 'Teeth 51 - 85 (20 Teeth)')}
                    </StageBadge>
                  </div>
                </div>
              </div>

              {canAddEdit && (
                <div className="flex justify-end pt-4 border-t border-hairline-border">
                  <button
                    type="button"
                    className="ui-btn-primary w-full sm:w-auto"
                    onClick={handleSaveDefaultModel}
                    disabled={savingConfig}
                  >
                    {savingConfig ? (
                      <>
                        <Loader2 size={16} className="animate-spin" />
                        <span>{t('odontogramSettings.defaultTab.saving', 'Saving...')}</span>
                      </>
                    ) : (
                      <>
                        <Save size={16} />
                        <span>
                          {t('odontogramSettings.defaultTab.saveButton', 'Save Default Model')}
                        </span>
                      </>
                    )}
                  </button>
                </div>
              )}
            </BentoCard>
          )}

          {activeTab === 'TREATMENTS' && renderCatalogSection('treatment')}
          {activeTab === 'DIAGNOSTICS' && renderCatalogSection('diagnostic')}
        </>
      )}

      {/* MODAL: VIEW TREATMENT OR DIAGNOSTIC DETAILS */}
      <ModalShell
        isOpen={Boolean(viewingTreatment || viewingDiagnostic)}
        onClose={() => {
          setViewingTreatment(null);
          setViewingDiagnostic(null);
        }}
        size="md"
        zIndex={1050}
        icon={
          (viewingTreatment || viewingDiagnostic) ? (
            <span
              className="w-5 h-5 rounded-sm border border-black/15"
              style={{
                backgroundColor: (viewingTreatment || viewingDiagnostic)!.color,
              }}
            />
          ) : undefined
        }
        iconVariant="slate"
        title={(viewingTreatment || viewingDiagnostic)?.name || ''}
        subtitle={
          viewingTreatment
            ? t('odontogramSettings.viewTreatmentModal.subtitle', 'Odontogram Treatment Details')
            : t(
                'odontogramSettings.viewDiagnosticModal.subtitle',
                'Odontogram Diagnostic Condition Details',
              )
        }
        footer={
          (viewingTreatment || viewingDiagnostic) ? (
            <>
              <button
                type="button"
                className="ui-btn-secondary w-full sm:w-auto"
                onClick={() => {
                  setViewingTreatment(null);
                  setViewingDiagnostic(null);
                }}
              >
                {t('common.close', 'Close')}
              </button>
              {canAddEdit && (
                <button
                  type="button"
                  className="ui-btn-primary w-full sm:w-auto"
                  onClick={() => {
                    if (viewingTreatment) {
                      const item = viewingTreatment;
                      setViewingTreatment(null);
                      openEditTreatment(item);
                    } else if (viewingDiagnostic) {
                      const item = viewingDiagnostic;
                      setViewingDiagnostic(null);
                      openEditDiagnostic(item);
                    }
                  }}
                >
                  <Edit2 size={14} />
                  <span>{t('common.edit', 'Edit')}</span>
                </button>
              )}
            </>
          ) : undefined
        }
      >
        {(viewingTreatment || viewingDiagnostic) && (() => {
          const item = (viewingTreatment || viewingDiagnostic)!;
          const kind: CatalogKind = viewingTreatment ? 'treatment' : 'diagnostic';
          return (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <span className="block font-label text-label-sm uppercase tracking-wider text-light-on-surface-variant mb-1">
                    {t('odontogramSettings.fields.color', 'Visual Color')}
                  </span>
                  <div className="flex items-center gap-2">
                    <span
                      className="w-5 h-5 rounded-sm border border-black/15"
                      style={{ backgroundColor: item.color }}
                    />
                    <span className="font-mono text-body-sm font-bold text-light-on-surface">
                      {item.color.toUpperCase()}
                    </span>
                  </div>
                </div>
                <div>
                  <span className="block font-label text-label-sm uppercase tracking-wider text-light-on-surface-variant mb-1">
                    {t('odontogramSettings.fields.scope', 'Scope')}
                  </span>
                  {renderScopeBadge(kind, item.appliesToWholeTooth)}
                </div>
              </div>

              <div>
                <span className="block font-label text-label-sm uppercase tracking-wider text-light-on-surface-variant mb-1">
                  {t('odontogramSettings.fields.branch', 'Clinic Branch')}
                </span>
                <div className="inline-flex items-center gap-1.5 font-body text-body-sm font-semibold text-light-on-surface">
                  <Building2 size={14} className="text-light-primary shrink-0" />
                  <span>{item.branch?.name || t('odontogramSettings.allBranches', 'All Branches')}</span>
                </div>
              </div>

              <div>
                <span className="block font-label text-label-sm uppercase tracking-wider text-light-on-surface-variant mb-1">
                  {t('odontogramSettings.fields.description', 'Description')}
                </span>
                <div
                  className={`p-3 rounded-lg bg-light-surface-container-low border border-hairline-border font-body text-body-sm ${
                    item.description
                      ? 'text-light-on-surface'
                      : 'text-light-on-surface-variant italic'
                  }`}
                >
                  {item.description || t('common.noDescription', 'No description provided.')}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 pt-2 border-t border-hairline-border">
                <div>
                  <span className="block font-label text-label-sm uppercase tracking-wider text-light-on-surface-variant mb-0.5">
                    {t('common.created', 'Created')}
                  </span>
                  <span className="font-mono text-body-sm text-light-on-surface tabular-nums">
                    {formatDate(item.createdAt, { format: 'medium' })}
                  </span>
                </div>
                <div>
                  <span className="block font-label text-label-sm uppercase tracking-wider text-light-on-surface-variant mb-0.5">
                    {t('common.updated', 'Updated')}
                  </span>
                  <span className="font-mono text-body-sm text-light-on-surface tabular-nums">
                    {formatDate(item.updatedAt, { format: 'medium' })}
                  </span>
                </div>
              </div>
            </div>
          );
        })()}
      </ModalShell>

      {/* MODAL: ADD / EDIT TREATMENT */}
      <ModalShell
        isOpen={showCreateTreatmentModal || showEditTreatmentModal}
        onClose={() => {
          if (!savingTreatment) {
            setShowCreateTreatmentModal(false);
            setShowEditTreatmentModal(false);
          }
        }}
        disableClose={savingTreatment}
        size="md"
        zIndex={1050}
        icon={<ToothIcon size={18} />}
        iconVariant="blue"
        title={
          showCreateTreatmentModal
            ? t('odontogramSettings.treatmentsTab.addModalTitle', 'Add Odontogram Treatment')
            : t('odontogramSettings.treatmentsTab.editModalTitle', 'Edit Odontogram Treatment')
        }
        subtitle={
          showCreateTreatmentModal
            ? t(
                'odontogramSettings.treatmentsTab.subtitle',
                'Configure clinical and restorative treatment option',
              )
            : selectedTreatment?.name
        }
        footer={
          <>
            <button
              type="button"
              className="ui-btn-secondary w-full sm:w-auto"
              onClick={() => {
                setShowCreateTreatmentModal(false);
                setShowEditTreatmentModal(false);
              }}
              disabled={savingTreatment}
            >
              {t('common.cancel', 'Cancel')}
            </button>
            <button
              type="submit"
              form="clinic-odonto-treatment-form"
              className="ui-btn-primary w-full sm:w-auto"
              disabled={savingTreatment}
            >
              {savingTreatment ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
              <span>
                {showCreateTreatmentModal
                  ? t('common.create', 'Create')
                  : t('common.saveChanges', 'Save Changes')}
              </span>
            </button>
          </>
        }
      >
        <form
          id="clinic-odonto-treatment-form"
          onSubmit={showCreateTreatmentModal ? handleCreateTreatment : handleUpdateTreatment}
          className="space-y-4"
        >
          {showCreateTreatmentModal && (isTenantAdmin || isSuperAdmin) && branches.length > 0 && (
            <div className="space-y-1.5">
              <label className="block font-label text-label-md font-semibold text-light-on-surface">
                {t('odontogramSettings.treatmentsTab.branch', 'Clinic Branch')}{' '}
                <span className="text-light-error">*</span>
              </label>
              <select
                className="ui-select w-full"
                value={treatmentForm.branchId}
                onChange={(e) => setTreatmentForm({ ...treatmentForm, branchId: e.target.value })}
                required
              >
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} {b.code ? `(${b.code})` : ''}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="space-y-1.5">
            <label className="block font-label text-label-md font-semibold text-light-on-surface">
              {t('odontogramSettings.treatmentsTab.name', 'Treatment Name')}{' '}
              <span className="text-light-error">*</span>
            </label>
            <input
              type="text"
              className="ui-input"
              placeholder={t(
                'odontogramSettings.treatmentsTab.namePlaceholder',
                'e.g. Composite Restoration, Crown, Root Canal',
              )}
              value={treatmentForm.name}
              onChange={(e) => setTreatmentForm({ ...treatmentForm, name: e.target.value })}
              required
            />
          </div>

          <div className="space-y-1.5">
            <label className="block font-label text-label-md font-semibold text-light-on-surface">
              {t('odontogramSettings.treatmentsTab.description', 'Description')}
            </label>
            <textarea
              className="ui-textarea resize-y min-h-[76px]"
              rows={3}
              placeholder={t(
                'odontogramSettings.treatmentsTab.descPlaceholder',
                'Optional clinical notes or instructions',
              )}
              value={treatmentForm.description || ''}
              onChange={(e) => setTreatmentForm({ ...treatmentForm, description: e.target.value })}
            />
          </div>

          <div className="space-y-1.5">
            <label className="block font-label text-label-md font-semibold text-light-on-surface">
              {t('odontogramSettings.treatmentsTab.color', 'Color')}{' '}
              <span className="text-light-error">*</span>
            </label>
            <div className="flex items-center gap-3 p-2 bg-slate-well border border-hairline-border rounded-md">
              <div className="relative w-9 h-9 shrink-0">
                <input
                  type="color"
                  value={treatmentForm.color}
                  onChange={(e) =>
                    setTreatmentForm({ ...treatmentForm, color: e.target.value.toUpperCase() })
                  }
                  className="absolute inset-0 opacity-0 w-full h-full cursor-pointer"
                />
                <div
                  className="w-full h-full rounded-sm border border-black/15 pointer-events-none"
                  style={{ backgroundColor: treatmentForm.color }}
                />
              </div>
              <input
                type="text"
                className="ui-input flex-1 font-mono font-bold tracking-wider"
                value={treatmentForm.color}
                onChange={(e) => {
                  let val = e.target.value;
                  if (!val.startsWith('#') && val.length > 0) val = '#' + val;
                  setTreatmentForm({ ...treatmentForm, color: val.toUpperCase() });
                }}
                placeholder="#3B82F6"
                pattern="^#([A-Fa-f0-9]{6}|[A-Fa-f0-9]{3})$"
                maxLength={7}
                required
              />
            </div>
          </div>

          <div
            onClick={() =>
              setTreatmentForm({
                ...treatmentForm,
                appliesToWholeTooth: !treatmentForm.appliesToWholeTooth,
              })
            }
            className={`flex items-start gap-3 p-3.5 rounded-md border cursor-pointer transition-colors ${
              treatmentForm.appliesToWholeTooth
                ? 'border-light-primary bg-stage-blue-bg/60'
                : 'border-hairline-border bg-slate-well'
            }`}
          >
            <input
              type="checkbox"
              id="treatmentAppliesWhole"
              checked={treatmentForm.appliesToWholeTooth}
              onChange={(e) =>
                setTreatmentForm({ ...treatmentForm, appliesToWholeTooth: e.target.checked })
              }
              onClick={(e) => e.stopPropagation()}
              className="ui-checkbox mt-0.5 cursor-pointer shrink-0"
            />
            <div className="flex-1 min-w-0">
              <span className="block font-label text-label-md font-semibold text-light-on-surface">
                {t('odontogramSettings.treatmentsTab.appliesToWholeTooth', 'Applies to Whole Tooth')}
              </span>
              <span className="block font-body text-body-sm text-light-on-surface-variant mt-0.5 leading-relaxed">
                {t(
                  'odontogramSettings.treatmentsTab.appliesHelp',
                  'When checked, applying this treatment covers the entire tooth structure rather than individual surfaces.',
                )}
              </span>
            </div>
          </div>
        </form>
      </ModalShell>

      {/* MODAL: ADD / EDIT DIAGNOSTIC */}
      <ModalShell
        isOpen={showCreateDiagnosticModal || showEditDiagnosticModal}
        onClose={() => {
          if (!savingDiagnostic) {
            setShowCreateDiagnosticModal(false);
            setShowEditDiagnosticModal(false);
          }
        }}
        disableClose={savingDiagnostic}
        size="md"
        zIndex={1050}
        icon={<Activity size={18} />}
        iconVariant="violet"
        title={
          showCreateDiagnosticModal
            ? t('odontogramSettings.diagnosticsTab.addModalTitle', 'Add Odontogram Diagnostic')
            : t('odontogramSettings.diagnosticsTab.editModalTitle', 'Edit Odontogram Diagnostic')
        }
        subtitle={
          showCreateDiagnosticModal
            ? t(
                'odontogramSettings.diagnosticsTab.subtitle',
                'Configure clinical findings and tooth diagnostic markers',
              )
            : selectedDiagnostic?.name
        }
        footer={
          <>
            <button
              type="button"
              className="ui-btn-secondary w-full sm:w-auto"
              onClick={() => {
                setShowCreateDiagnosticModal(false);
                setShowEditDiagnosticModal(false);
              }}
              disabled={savingDiagnostic}
            >
              {t('common.cancel', 'Cancel')}
            </button>
            <button
              type="submit"
              form="clinic-odonto-diagnostic-form"
              className="ui-btn-primary w-full sm:w-auto"
              disabled={savingDiagnostic}
            >
              {savingDiagnostic ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
              <span>
                {showCreateDiagnosticModal
                  ? t('common.create', 'Create')
                  : t('common.saveChanges', 'Save Changes')}
              </span>
            </button>
          </>
        }
      >
        <form
          id="clinic-odonto-diagnostic-form"
          onSubmit={showCreateDiagnosticModal ? handleCreateDiagnostic : handleUpdateDiagnostic}
          className="space-y-4"
        >
          {showCreateDiagnosticModal && (isTenantAdmin || isSuperAdmin) && branches.length > 0 && (
            <div className="space-y-1.5">
              <label className="block font-label text-label-md font-semibold text-light-on-surface">
                {t('odontogramSettings.diagnosticsTab.branch', 'Clinic Branch')}{' '}
                <span className="text-light-error">*</span>
              </label>
              <select
                className="ui-select w-full"
                value={diagnosticForm.branchId}
                onChange={(e) => setDiagnosticForm({ ...diagnosticForm, branchId: e.target.value })}
                required
              >
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} {b.code ? `(${b.code})` : ''}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="space-y-1.5">
            <label className="block font-label text-label-md font-semibold text-light-on-surface">
              {t('odontogramSettings.diagnosticsTab.name', 'Diagnostic Name')}{' '}
              <span className="text-light-error">*</span>
            </label>
            <input
              type="text"
              className="ui-input"
              placeholder={t(
                'odontogramSettings.diagnosticsTab.namePlaceholder',
                'e.g. Dental Caries, Tooth Fracture, Missing Tooth',
              )}
              value={diagnosticForm.name}
              onChange={(e) => setDiagnosticForm({ ...diagnosticForm, name: e.target.value })}
              required
            />
          </div>

          <div className="space-y-1.5">
            <label className="block font-label text-label-md font-semibold text-light-on-surface">
              {t('odontogramSettings.diagnosticsTab.description', 'Description')}
            </label>
            <textarea
              className="ui-textarea resize-y min-h-[76px]"
              rows={3}
              placeholder={t(
                'odontogramSettings.diagnosticsTab.descPlaceholder',
                'Optional diagnostic description or symptoms',
              )}
              value={diagnosticForm.description || ''}
              onChange={(e) =>
                setDiagnosticForm({ ...diagnosticForm, description: e.target.value })
              }
            />
          </div>

          <div className="space-y-1.5">
            <label className="block font-label text-label-md font-semibold text-light-on-surface">
              {t('odontogramSettings.diagnosticsTab.color', 'Color')}{' '}
              <span className="text-light-error">*</span>
            </label>
            <div className="flex items-center gap-3 p-2 bg-slate-well border border-hairline-border rounded-md">
              <div className="relative w-9 h-9 shrink-0">
                <input
                  type="color"
                  value={diagnosticForm.color}
                  onChange={(e) =>
                    setDiagnosticForm({ ...diagnosticForm, color: e.target.value.toUpperCase() })
                  }
                  className="absolute inset-0 opacity-0 w-full h-full cursor-pointer"
                />
                <div
                  className="w-full h-full rounded-sm border border-black/15 pointer-events-none"
                  style={{ backgroundColor: diagnosticForm.color }}
                />
              </div>
              <input
                type="text"
                className="ui-input flex-1 font-mono font-bold tracking-wider"
                value={diagnosticForm.color}
                onChange={(e) => {
                  let val = e.target.value;
                  if (!val.startsWith('#') && val.length > 0) val = '#' + val;
                  setDiagnosticForm({ ...diagnosticForm, color: val.toUpperCase() });
                }}
                placeholder="#EF4444"
                pattern="^#([A-Fa-f0-9]{6}|[A-Fa-f0-9]{3})$"
                maxLength={7}
                required
              />
            </div>
          </div>

          <div
            onClick={() =>
              setDiagnosticForm({
                ...diagnosticForm,
                appliesToWholeTooth: !diagnosticForm.appliesToWholeTooth,
              })
            }
            className={`flex items-start gap-3 p-3.5 rounded-md border cursor-pointer transition-colors ${
              diagnosticForm.appliesToWholeTooth
                ? 'border-light-primary bg-stage-blue-bg/60'
                : 'border-hairline-border bg-slate-well'
            }`}
          >
            <input
              type="checkbox"
              id="diagnosticAppliesWhole"
              checked={diagnosticForm.appliesToWholeTooth}
              onChange={(e) =>
                setDiagnosticForm({ ...diagnosticForm, appliesToWholeTooth: e.target.checked })
              }
              onClick={(e) => e.stopPropagation()}
              className="ui-checkbox mt-0.5 cursor-pointer shrink-0"
            />
            <div className="flex-1 min-w-0">
              <span className="block font-label text-label-md font-semibold text-light-on-surface">
                {t('odontogramSettings.diagnosticsTab.appliesToWholeTooth', 'Applies to Whole Tooth')}
              </span>
              <span className="block font-body text-body-sm text-light-on-surface-variant mt-0.5 leading-relaxed">
                {t(
                  'odontogramSettings.diagnosticsTab.appliesHelp',
                  'When checked, this diagnostic applies to the entire tooth structure instead of individual tooth faces.',
                )}
              </span>
            </div>
          </div>
        </form>
      </ModalShell>

      {/* DELETE CONFIRMATION MODALS */}
      <DeleteConfirmationModal
        isOpen={Boolean(showDeleteTreatmentModal && treatmentToDelete)}
        onClose={() => !deletingTreatment && setShowDeleteTreatmentModal(false)}
        onConfirm={handleDeleteTreatment}
        title={t('odontogramSettings.treatmentsTab.deleteModalTitle', 'Delete Treatment')}
        entityName={treatmentToDelete?.name}
        message={t(
          'odontogramSettings.treatmentsTab.deleteConfirm',
          'Are you sure you want to delete the treatment "{{name}}"? This action cannot be undone.',
          { name: treatmentToDelete?.name || '' },
        )}
        confirmText={t('common.delete', 'Delete')}
        loading={deletingTreatment}
      />

      <DeleteConfirmationModal
        isOpen={Boolean(showDeleteDiagnosticModal && diagnosticToDelete)}
        onClose={() => !deletingDiagnostic && setShowDeleteDiagnosticModal(false)}
        onConfirm={handleDeleteDiagnostic}
        title={t('odontogramSettings.diagnosticsTab.deleteModalTitle', 'Delete Diagnostic')}
        entityName={diagnosticToDelete?.name}
        message={t(
          'odontogramSettings.diagnosticsTab.deleteConfirm',
          'Are you sure you want to delete the diagnostic "{{name}}"? This action cannot be undone.',
          { name: diagnosticToDelete?.name || '' },
        )}
        confirmText={t('common.delete', 'Delete')}
        loading={deletingDiagnostic}
      />
    </div>
  );
};

export default ClinicOdontogramSettingsPage;
