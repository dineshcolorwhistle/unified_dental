import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Activity,
  Building2,
  Check,
  Edit2,
  Eye,
  Layers,
  Loader2,
  Plus,
  Save,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import api from '../../services/api';
import { useAuth } from '../../core/context/AuthContext';
import { useToast } from '../../core/context/ToastContext';
import { ToothIcon } from '../../components/common/ToothIcon';
import { SearchableSelect, type SearchableSelectOption } from '../../components/common/SearchableSelect';
import { DeleteConfirmationModal } from '../../components/common/DeleteConfirmationModal';
import {
  ActionWellButton,
  BentoCard,
  DataTableShell,
  EmptyState,
  IconWell,
  ModalShell,
  PageHeader,
  SegmentedTabs,
  StageBadge,
  TableFilterBar,
  type SegmentedTabItem,
} from '../../components/ui';
import { formatDate } from '../../core/utils/dateUtils';
import { getApiErrorMessage } from '../../core/utils/apiError';
import {
  labOdontogramService,
  type LabTeethModel,
  type LabOdontogramCatalogItem,
} from '../../services/labOdontogramService';

type ActiveTab = 'DEFAULT' | 'TREATMENTS' | 'DIAGNOSTICS';
type CatalogKind = 'treatment' | 'diagnostic';

interface LabBranchOption {
  id: string;
  name: string;
  code?: string | null;
  isDefault?: boolean;
}

const HEX_COLOR_PATTERN = /^#([A-Fa-f0-9]{6}|[A-Fa-f0-9]{3})$/;

export const LabOdontogramSettingsPage: React.FC = () => {
  const { t } = useTranslation();
  const { user, isTenantAdmin } = useAuth();
  const { toast } = useToast();
  const toastRef = useRef(toast);
  toastRef.current = toast;

  const [activeTab, setActiveTab] = useState<ActiveTab>('DEFAULT');
  const [loading, setLoading] = useState(true);
  const [branchesLoading, setBranchesLoading] = useState(true);

  // Selected Lab Branch Scope (all operations scoped strictly to an active LAB branch)
  const [labBranches, setLabBranches] = useState<LabBranchOption[]>([]);
  const [selectedBranchId, setSelectedBranchId] = useState<string>('');

  // Tab 1: Default Teeth Model
  const [defaultTeethModel, setDefaultTeethModel] = useState<LabTeethModel>('ADULT');
  const [savingConfig, setSavingConfig] = useState(false);

  // Tab 2 & 3: Catalog Data (Treatments & Diagnostics)
  const [treatments, setTreatments] = useState<LabOdontogramCatalogItem[]>([]);
  const [diagnostics, setDiagnostics] = useState<LabOdontogramCatalogItem[]>([]);
  const [treatmentSearch, setTreatmentSearch] = useState('');
  const [diagnosticSearch, setDiagnosticSearch] = useState('');
  const [treatmentPage, setTreatmentPage] = useState(1);
  const [treatmentPageSize, setTreatmentPageSize] = useState(10);
  const [diagnosticPage, setDiagnosticPage] = useState(1);
  const [diagnosticPageSize, setDiagnosticPageSize] = useState(10);

  // Shared Modals State (parameterized by CatalogKind)
  const [formModalState, setFormModalState] = useState<{
    kind: CatalogKind;
    mode: 'create' | 'edit';
    item: LabOdontogramCatalogItem | null;
  } | null>(null);
  const [itemForm, setItemForm] = useState({
    name: '',
    description: '',
    color: '#3B82F6',
    appliesToWholeTooth: false,
    branchId: '',
  });
  const [savingItem, setSavingItem] = useState(false);
  const [viewingModalState, setViewingModalState] = useState<{
    kind: CatalogKind;
    item: LabOdontogramCatalogItem;
  } | null>(null);
  const [deleteModalState, setDeleteModalState] = useState<{
    kind: CatalogKind;
    item: LabOdontogramCatalogItem;
  } | null>(null);
  const [deletingItem, setDeletingItem] = useState(false);

  // Load active LAB branches and sync selectedBranchId with active Lab branch context
  useEffect(() => {
    let cancelled = false;
    const loadLabBranches = async () => {
      setBranchesLoading(true);
      try {
        if (isTenantAdmin) {
          const res = await api.get('/branches', { params: { moduleKey: 'LAB' } });
          const rawList = Array.isArray(res.data) ? res.data : res.data?.data || [];
          const activeLabList: LabBranchOption[] = rawList.filter(
            (b: any) => b.moduleKey === 'LAB' && b.status === 'ACTIVE',
          );
          if (cancelled) return;
          setLabBranches(activeLabList);

          const headerLabBranch =
            user?.activeBranchId &&
            user.activeBranchId !== 'all' &&
            activeLabList.some((b) => b.id === user.activeBranchId)
              ? user.activeBranchId
              : null;

          const fallbackBranch =
            activeLabList.find((b) => b.isDefault)?.id || activeLabList[0]?.id || '';

          setSelectedBranchId((prev) => {
            if (headerLabBranch) return headerLabBranch;
            if (prev && activeLabList.some((b) => b.id === prev)) return prev;
            return fallbackBranch;
          });
        } else {
          const availableLabBranches: LabBranchOption[] = (user?.availableBranches || []).filter(
            (b: any) => (b.moduleKey || '').toUpperCase() === 'LAB',
          );
          if (cancelled) return;
          setLabBranches(availableLabBranches);

          const activeAssigned =
            (user?.activeBranchId &&
            availableLabBranches.some((b) => b.id === user.activeBranchId)
              ? user.activeBranchId
              : null) ||
            availableLabBranches.find((b) => b.isDefault)?.id ||
            availableLabBranches[0]?.id ||
            '';

          setSelectedBranchId(activeAssigned);
        }
      } catch {
        if (!cancelled) {
          setLabBranches([]);
        }
      } finally {
        if (!cancelled) {
          setBranchesLoading(false);
        }
      }
    };

    loadLabBranches();
    return () => {
      cancelled = true;
    };
  }, [isTenantAdmin, user?.activeBranchId, user?.availableBranches]);

  // Fetch config, treatments, and diagnostics strictly for selectedBranchId
  const fetchBranchOdontogramData = useCallback(async () => {
    if (branchesLoading) return;
    if (!selectedBranchId && isTenantAdmin && labBranches.length === 0) {
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const targetBranch = selectedBranchId || undefined;
      const [configData, treatmentsData, diagnosticsData] = await Promise.all([
        labOdontogramService.getConfig(targetBranch),
        labOdontogramService.getTreatments(targetBranch),
        labOdontogramService.getDiagnostics(targetBranch),
      ]);

      setDefaultTeethModel(configData?.defaultTeethModel || 'ADULT');
      if (!selectedBranchId && configData?.branchId) {
        setSelectedBranchId(configData.branchId);
      }
      setTreatments(treatmentsData || []);
      setDiagnostics(diagnosticsData || []);
    } catch (err) {
      toastRef.current.error(getApiErrorMessage(err, t('labOdontogramSettings.failedLoad')));
    } finally {
      setLoading(false);
    }
  }, [branchesLoading, selectedBranchId, isTenantAdmin, labBranches.length, t]);

  useEffect(() => {
    fetchBranchOdontogramData();
  }, [fetchBranchOdontogramData]);

  // Reset pagination when search or selected branch changes
  useEffect(() => {
    setTreatmentPage(1);
  }, [treatmentSearch, selectedBranchId]);

  useEffect(() => {
    setDiagnosticPage(1);
  }, [diagnosticSearch, selectedBranchId]);

  const branchOptions: SearchableSelectOption[] = useMemo(
    () =>
      labBranches.map((b) => ({
        value: b.id,
        label: `${b.name}${b.code ? ` (${b.code})` : ''}`,
      })),
    [labBranches],
  );

  const activeBranchName =
    labBranches.find((b) => b.id === selectedBranchId)?.name ||
    t('labOdontogramSettings.defaultBranchFallback');

  // Tab 1: Save Default Teeth Model
  const handleSaveDefaultModel = async () => {
    if (!selectedBranchId) return;
    setSavingConfig(true);
    try {
      await labOdontogramService.updateConfig({
        defaultTeethModel,
        branchId: selectedBranchId,
      });
      toast.success(t('labOdontogramSettings.defaultTab.saveSuccess'));
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('labOdontogramSettings.defaultTab.saveFailed')));
    } finally {
      setSavingConfig(false);
    }
  };

  // Tab 2 & 3: Catalog Helpers
  const openCreateModal = (kind: CatalogKind) => {
    setItemForm({
      name: '',
      description: '',
      color: kind === 'treatment' ? '#3B82F6' : '#EF4444',
      appliesToWholeTooth: false,
      branchId: selectedBranchId,
    });
    setFormModalState({ kind, mode: 'create', item: null });
  };

  const openEditModal = (kind: CatalogKind, item: LabOdontogramCatalogItem) => {
    setItemForm({
      name: item.name,
      description: item.description || '',
      color: item.color.toUpperCase(),
      appliesToWholeTooth: item.appliesToWholeTooth,
      branchId: item.branchId,
    });
    setFormModalState({ kind, mode: 'edit', item });
  };

  const handleSaveCatalogItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formModalState) return;

    const { kind, mode, item } = formModalState;
    const ns = kind === 'treatment' ? 'treatmentsTab' : 'diagnosticsTab';

    if (!itemForm.name.trim()) {
      toast.error(t('common.requiredField', 'Please fill in all required fields'));
      return;
    }

    const normalizedColor = itemForm.color.trim().toUpperCase();
    if (!HEX_COLOR_PATTERN.test(normalizedColor)) {
      toast.error(t('labOdontogramSettings.invalidHexColor'));
      return;
    }

    setSavingItem(true);
    try {
      if (mode === 'create') {
        const payload = {
          name: itemForm.name.trim(),
          description: itemForm.description.trim() || undefined,
          color: normalizedColor,
          appliesToWholeTooth: itemForm.appliesToWholeTooth,
          branchId: itemForm.branchId || selectedBranchId,
        };
        if (kind === 'treatment') {
          await labOdontogramService.createTreatment(payload);
        } else {
          await labOdontogramService.createDiagnostic(payload);
        }
        toast.success(t(`labOdontogramSettings.${ns}.createSuccess`));
      } else if (item) {
        const payload = {
          name: itemForm.name.trim(),
          description: itemForm.description.trim(),
          color: normalizedColor,
          appliesToWholeTooth: itemForm.appliesToWholeTooth,
        };
        if (kind === 'treatment') {
          await labOdontogramService.updateTreatment(item.id, payload);
        } else {
          await labOdontogramService.updateDiagnostic(item.id, payload);
        }
        toast.success(t(`labOdontogramSettings.${ns}.updateSuccess`));
      }

      setFormModalState(null);
      await fetchBranchOdontogramData();
    } catch (err) {
      const fallbackKey =
        mode === 'create'
          ? `labOdontogramSettings.${ns}.createFailed`
          : `labOdontogramSettings.${ns}.updateFailed`;
      toast.error(getApiErrorMessage(err, t(fallbackKey)));
    } finally {
      setSavingItem(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteModalState || !isTenantAdmin) return;
    const { kind, item } = deleteModalState;
    const ns = kind === 'treatment' ? 'treatmentsTab' : 'diagnosticsTab';

    setDeletingItem(true);
    try {
      if (kind === 'treatment') {
        await labOdontogramService.deleteTreatment(item.id);
      } else {
        await labOdontogramService.deleteDiagnostic(item.id);
      }
      toast.success(t(`labOdontogramSettings.${ns}.deleteSuccess`));
      setDeleteModalState(null);
      await fetchBranchOdontogramData();
    } finally {
      setDeletingItem(false);
    }
  };

  // Filtered & paginated catalogs
  const filteredTreatments = useMemo(() => {
    const q = treatmentSearch.trim().toLowerCase();
    if (!q) return treatments;
    return treatments.filter(
      (item) =>
        item.name.toLowerCase().includes(q) ||
        (item.description && item.description.toLowerCase().includes(q)),
    );
  }, [treatments, treatmentSearch]);

  const totalTreatmentPages = Math.max(1, Math.ceil(filteredTreatments.length / treatmentPageSize));
  const paginatedTreatments = useMemo(() => {
    const start = (treatmentPage - 1) * treatmentPageSize;
    return filteredTreatments.slice(start, start + treatmentPageSize);
  }, [filteredTreatments, treatmentPage, treatmentPageSize]);

  const filteredDiagnostics = useMemo(() => {
    const q = diagnosticSearch.trim().toLowerCase();
    if (!q) return diagnostics;
    return diagnostics.filter(
      (item) =>
        item.name.toLowerCase().includes(q) ||
        (item.description && item.description.toLowerCase().includes(q)),
    );
  }, [diagnostics, diagnosticSearch]);

  const totalDiagnosticPages = Math.max(
    1,
    Math.ceil(filteredDiagnostics.length / diagnosticPageSize),
  );
  const paginatedDiagnostics = useMemo(() => {
    const start = (diagnosticPage - 1) * diagnosticPageSize;
    return filteredDiagnostics.slice(start, start + diagnosticPageSize);
  }, [filteredDiagnostics, diagnosticPage, diagnosticPageSize]);

  const renderScopeBadge = (kind: CatalogKind, appliesToWholeTooth: boolean) => {
    const ns = kind === 'treatment' ? 'treatmentsTab' : 'diagnosticsTab';
    return appliesToWholeTooth ? (
      <StageBadge variant="emerald" size="sm">
        <ShieldCheck size={12} className="inline mr-1" />
        {t(`labOdontogramSettings.${ns}.wholeToothBadge`)}
      </StageBadge>
    ) : (
      <StageBadge variant="slate" size="sm">
        {t(`labOdontogramSettings.${ns}.surfaceBadge`)}
      </StageBadge>
    );
  };

  const tabItems: SegmentedTabItem<ActiveTab>[] = [
    {
      key: 'DEFAULT',
      label: t('labOdontogramSettings.tabs.default'),
      icon: <ToothIcon size={15} />,
    },
    {
      key: 'TREATMENTS',
      label: t('labOdontogramSettings.tabs.treatments'),
      icon: <Layers size={15} />,
      count: treatments.length,
      countVariant: 'blue',
    },
    {
      key: 'DIAGNOSTICS',
      label: t('labOdontogramSettings.tabs.diagnostics'),
      icon: <Activity size={15} />,
      count: diagnostics.length,
      countVariant: 'violet',
    },
  ];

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
      ? t('labOdontogramSettings.treatmentsTab.addTreatment')
      : t('labOdontogramSettings.diagnosticsTab.addDiagnostic');

    return (
      <div className="flex flex-col gap-4">
        {/* Filter & Add Toolbar */}
        <TableFilterBar
          searchValue={searchVal}
          onSearchChange={(val) => setSearchVal(val)}
          searchPlaceholder={t(`labOdontogramSettings.${ns}.searchPlaceholder`)}
          topRightActions={
            <button
              type="button"
              className="ui-btn-primary whitespace-nowrap"
              onClick={() => openCreateModal(kind)}
            >
              <Plus size={16} />
              <span>{addLabel}</span>
            </button>
          }
        />

        {/* Responsive Table + Mobile Cards + Mandatory Rule-11 Pagination */}
        <DataTableShell
          loading={loading}
          isEmpty={filteredList.length === 0}
          emptyState={{
            icon: isTreatment ? 'layers' : 'monitor_heart',
            title: t(`labOdontogramSettings.${ns}.emptyTitle`),
            description: t(`labOdontogramSettings.${ns}.emptySubtitle`),
            action: (
              <button
                type="button"
                className="ui-btn-primary"
                onClick={() => openCreateModal(kind)}
              >
                <Plus size={16} />
                <span>{addLabel}</span>
              </button>
            ),
          }}
          pagination={{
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
          }}
          mobileCards={
            <div className="divide-y divide-hairline-border">
              {paginatedList.map((item) => (
                <div key={item.id} className="p-4 space-y-3">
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
                    <div className="font-body text-body-sm text-light-on-surface-variant leading-relaxed">
                      {item.description}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-hairline-border">
                    <span className="font-body text-body-sm text-light-on-surface-variant">
                      <strong className="text-light-on-surface">
                        {t(`labOdontogramSettings.${ns}.branch`)}:
                      </strong>{' '}
                      {item.branch?.name || activeBranchName}
                    </span>

                    <div className="flex items-center gap-2">
                      <ActionWellButton
                        icon={<Eye size={15} />}
                        variant="slate"
                        label={t('common.view', 'View Details')}
                        onClick={() => setViewingModalState({ kind, item })}
                      />
                      <ActionWellButton
                        icon={<Edit2 size={15} />}
                        variant="blue"
                        label={t('common.edit', 'Edit')}
                        onClick={() => openEditModal(kind, item)}
                      />
                      {isTenantAdmin && (
                        <ActionWellButton
                          icon={<Trash2 size={15} />}
                          variant="rose"
                          label={t('common.delete', 'Delete')}
                          onClick={() => setDeleteModalState({ kind, item })}
                        />
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          }
        >
          <table className="w-full min-w-[760px] border-collapse text-left">
            <thead>
              <tr className="bg-slate-well border-b border-hairline-border">
                <th className="px-4 py-3 w-[140px] font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                  {t(`labOdontogramSettings.${ns}.color`)}
                </th>
                <th className="px-4 py-3 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                  {t(`labOdontogramSettings.${ns}.name`)}
                </th>
                <th className="px-4 py-3 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                  {t(`labOdontogramSettings.${ns}.description`)}
                </th>
                <th className="px-4 py-3 w-[180px] font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                  {t(`labOdontogramSettings.${ns}.appliesTo`)}
                </th>
                <th className="px-4 py-3 w-[170px] font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                  {t(`labOdontogramSettings.${ns}.branch`)}
                </th>
                <th className="px-4 py-3 w-[140px] font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider text-right">
                  {t(`labOdontogramSettings.${ns}.actions`)}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-hairline-border">
              {paginatedList.map((item) => (
                <tr key={item.id} className="hover:bg-slate-well/40 transition-colors">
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
                  <td className="px-4 py-3 font-body text-body-sm text-light-on-surface-variant font-medium">
                    {item.branch?.name || activeBranchName}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center justify-end gap-1.5">
                      <ActionWellButton
                        icon={<Eye size={14} />}
                        variant="slate"
                        label={t('common.view', 'View Details')}
                        onClick={() => setViewingModalState({ kind, item })}
                      />
                      <ActionWellButton
                        icon={<Edit2 size={14} />}
                        variant="blue"
                        label={t('common.edit', 'Edit')}
                        onClick={() => openEditModal(kind, item)}
                      />
                      {isTenantAdmin && (
                        <ActionWellButton
                          icon={<Trash2 size={14} />}
                          variant="rose"
                          label={t('common.delete', 'Delete')}
                          onClick={() => setDeleteModalState({ kind, item })}
                        />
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
        title={t('labOdontogramSettings.title')}
        subtitle={t('labOdontogramSettings.subtitle')}
        leadingIcon={
          <IconWell icon={<ToothIcon size={22} />} variant="blue" size="lg" />
        }
        onRefresh={fetchBranchOdontogramData}
        refreshing={loading}
        actions={
          isTenantAdmin ? (
            labBranches.length > 0 ? (
              <div className="w-full sm:w-64">
                <SearchableSelect
                  options={branchOptions}
                  value={selectedBranchId}
                  onChange={setSelectedBranchId}
                  placeholder={t('labOdontogramSettings.selectBranch')}
                  icon={<Building2 size={14} />}
                  triggerStyle={{ minHeight: '40px' }}
                />
              </div>
            ) : undefined
          ) : (
            <StageBadge variant="slate" size="md">
              <Building2 size={13} className="inline mr-1" />
              {activeBranchName}
            </StageBadge>
          )
        }
      />

      {/* No Active Lab Branch Fallback */}
      {!branchesLoading && labBranches.length === 0 && isTenantAdmin ? (
        <BentoCard padding="lg">
          <EmptyState
            icon="domain"
            title={activeBranchName}
            description={t('labOdontogramSettings.noActiveLabBranch')}
          />
        </BentoCard>
      ) : (
        <>
          {/* 3-Tab Navigation */}
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <SegmentedTabs<ActiveTab>
              items={tabItems}
              value={activeTab}
              onChange={setActiveTab}
            />
          </div>

          {loading && activeTab === 'DEFAULT' ? (
            <BentoCard padding="lg">
              <div className="flex items-center justify-center py-12">
                <Loader2 size={28} className="animate-spin text-light-primary" />
              </div>
            </BentoCard>
          ) : (
            <>
              {/* Tab 1: Default Teeth Model */}
              {activeTab === 'DEFAULT' && (
                <BentoCard padding="lg" className="space-y-5">
                  <div>
                    <h3 className="font-headline text-headline-sm sm:text-headline-md text-light-on-surface">
                      {t('labOdontogramSettings.defaultTab.title')}
                    </h3>
                    <p className="font-body text-body-sm text-light-on-surface-variant mt-1">
                      {t('labOdontogramSettings.defaultTab.subtitle')}
                    </p>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {/* Adult Model Card */}
                    <div
                      onClick={() => setDefaultTeethModel('ADULT')}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setDefaultTeethModel('ADULT');
                        }
                      }}
                      className={`p-5 rounded-lg border-2 cursor-pointer transition-all flex flex-col justify-between gap-4 ${
                        defaultTeethModel === 'ADULT'
                          ? 'border-light-primary bg-stage-blue-bg/50 shadow-bento'
                          : 'border-hairline-border bg-light-surface hover:border-light-primary/40'
                      }`}
                    >
                      <div className="space-y-3">
                        <div className="flex items-start justify-between gap-2">
                          <IconWell
                            icon={<ToothIcon size={22} />}
                            variant="blue"
                            size="lg"
                          />
                          {defaultTeethModel === 'ADULT' && (
                            <StageBadge variant="blue" size="sm">
                              <Check size={12} className="inline mr-1" />
                              {t('labOdontogramSettings.defaultTab.currentlySelected')}
                            </StageBadge>
                          )}
                        </div>
                        <div>
                          <h4 className="font-headline text-headline-sm text-light-on-surface">
                            {t('labOdontogramSettings.defaultTab.adultTitle')}
                          </h4>
                          <p className="font-body text-body-sm text-light-on-surface-variant mt-1 leading-relaxed">
                            {t('labOdontogramSettings.defaultTab.adultDescription')}
                          </p>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-2 pt-3 border-t border-hairline-border">
                        <StageBadge variant="slate" size="sm">
                          {t('labOdontogramSettings.defaultTab.quadrantsAdult')}
                        </StageBadge>
                        <StageBadge variant="slate" size="sm">
                          {t('labOdontogramSettings.defaultTab.teethCountAdult')}
                        </StageBadge>
                      </div>
                    </div>

                    {/* Child Model Card */}
                    <div
                      onClick={() => setDefaultTeethModel('CHILD')}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setDefaultTeethModel('CHILD');
                        }
                      }}
                      className={`p-5 rounded-lg border-2 cursor-pointer transition-all flex flex-col justify-between gap-4 ${
                        defaultTeethModel === 'CHILD'
                          ? 'border-stage-emerald-text bg-stage-emerald-bg/40 shadow-bento'
                          : 'border-hairline-border bg-light-surface hover:border-stage-emerald-text/40'
                      }`}
                    >
                      <div className="space-y-3">
                        <div className="flex items-start justify-between gap-2">
                          <IconWell
                            icon={<ToothIcon size={22} />}
                            variant="emerald"
                            size="lg"
                          />
                          {defaultTeethModel === 'CHILD' && (
                            <StageBadge variant="emerald" size="sm">
                              <Check size={12} className="inline mr-1" />
                              {t('labOdontogramSettings.defaultTab.currentlySelected')}
                            </StageBadge>
                          )}
                        </div>
                        <div>
                          <h4 className="font-headline text-headline-sm text-light-on-surface">
                            {t('labOdontogramSettings.defaultTab.childTitle')}
                          </h4>
                          <p className="font-body text-body-sm text-light-on-surface-variant mt-1 leading-relaxed">
                            {t('labOdontogramSettings.defaultTab.childDescription')}
                          </p>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-2 pt-3 border-t border-hairline-border">
                        <StageBadge variant="slate" size="sm">
                          {t('labOdontogramSettings.defaultTab.quadrantsChild')}
                        </StageBadge>
                        <StageBadge variant="slate" size="sm">
                          {t('labOdontogramSettings.defaultTab.teethCountChild')}
                        </StageBadge>
                      </div>
                    </div>
                  </div>

                  <div className="flex justify-end pt-4 border-t border-hairline-border">
                    <button
                      type="button"
                      className="ui-btn-primary"
                      onClick={handleSaveDefaultModel}
                      disabled={savingConfig || !selectedBranchId}
                    >
                      {savingConfig ? (
                        <>
                          <Loader2 size={16} className="animate-spin" />
                          <span>{t('labOdontogramSettings.defaultTab.saving')}</span>
                        </>
                      ) : (
                        <>
                          <Save size={16} />
                          <span>{t('labOdontogramSettings.defaultTab.saveButton')}</span>
                        </>
                      )}
                    </button>
                  </div>
                </BentoCard>
              )}

              {/* Tab 2: Odontogram Treatment */}
              {activeTab === 'TREATMENTS' && renderCatalogSection('treatment')}

              {/* Tab 3: Odontogram Diagnostics */}
              {activeTab === 'DIAGNOSTICS' && renderCatalogSection('diagnostic')}
            </>
          )}
        </>
      )}

      {/* Modal: Add / Edit Treatment or Diagnostic */}
      <ModalShell
        isOpen={Boolean(formModalState)}
        onClose={() => !savingItem && setFormModalState(null)}
        disableClose={savingItem}
        size="md"
        zIndex={1100}
        icon={
          formModalState?.kind === 'treatment' ? (
            <ToothIcon size={18} />
          ) : (
            <Activity size={18} />
          )
        }
        iconVariant={formModalState?.kind === 'treatment' ? 'blue' : 'violet'}
        title={
          formModalState
            ? formModalState.mode === 'create'
              ? t(
                  `labOdontogramSettings.${
                    formModalState.kind === 'treatment' ? 'treatmentsTab' : 'diagnosticsTab'
                  }.addModalTitle`,
                )
              : t(
                  `labOdontogramSettings.${
                    formModalState.kind === 'treatment' ? 'treatmentsTab' : 'diagnosticsTab'
                  }.editModalTitle`,
                )
            : ''
        }
        subtitle={
          formModalState
            ? formModalState.mode === 'create'
              ? t(
                  `labOdontogramSettings.${
                    formModalState.kind === 'treatment' ? 'treatmentsTab' : 'diagnosticsTab'
                  }.subtitle`,
                )
              : formModalState.item?.name
            : undefined
        }
        footer={
          <>
            <button
              type="button"
              className="ui-btn-secondary"
              onClick={() => setFormModalState(null)}
              disabled={savingItem}
            >
              {t('common.cancel', 'Cancel')}
            </button>
            <button
              type="submit"
              form="odontogram-catalog-form"
              className="ui-btn-primary"
              disabled={savingItem}
            >
              {savingItem ? (
                <Loader2 size={16} className="animate-spin" />
              ) : (
                <Save size={16} />
              )}
              <span>
                {formModalState?.mode === 'create'
                  ? t('common.create', 'Create')
                  : t('common.saveChanges', 'Save Changes')}
              </span>
            </button>
          </>
        }
      >
        {formModalState && (
          <form
            id="odontogram-catalog-form"
            onSubmit={handleSaveCatalogItem}
            className="space-y-4"
          >
            {/* Lab Branch Context (Create Mode for Tenant Admin with multiple Lab branches) */}
            {formModalState.mode === 'create' && isTenantAdmin && labBranches.length > 1 && (
              <div>
                <label className="block font-label text-label-md font-semibold text-light-on-surface mb-1.5">
                  {t('labOdontogramSettings.fields.branch')}{' '}
                  <span className="text-stage-rose-text">*</span>
                </label>
                <SearchableSelect
                  options={branchOptions}
                  value={itemForm.branchId || selectedBranchId}
                  onChange={(val) => setItemForm({ ...itemForm, branchId: val })}
                  icon={<Building2 size={14} />}
                  triggerStyle={{ minHeight: '42px' }}
                />
              </div>
            )}

            {/* Name */}
            <div>
              <label className="block font-label text-label-md font-semibold text-light-on-surface mb-1.5">
                {t(
                  `labOdontogramSettings.${
                    formModalState.kind === 'treatment' ? 'treatmentsTab' : 'diagnosticsTab'
                  }.name`,
                )}{' '}
                <span className="text-stage-rose-text">*</span>
              </label>
              <input
                type="text"
                required
                autoFocus
                className="ui-input"
                placeholder={t(
                  `labOdontogramSettings.${
                    formModalState.kind === 'treatment' ? 'treatmentsTab' : 'diagnosticsTab'
                  }.namePlaceholder`,
                )}
                value={itemForm.name}
                onChange={(e) => setItemForm({ ...itemForm, name: e.target.value })}
              />
            </div>

            {/* Description */}
            <div>
              <label className="block font-label text-label-md font-semibold text-light-on-surface mb-1.5">
                {t(
                  `labOdontogramSettings.${
                    formModalState.kind === 'treatment' ? 'treatmentsTab' : 'diagnosticsTab'
                  }.description`,
                )}
              </label>
              <textarea
                className="ui-textarea resize-y min-h-[80px]"
                rows={3}
                placeholder={t(
                  `labOdontogramSettings.${
                    formModalState.kind === 'treatment' ? 'treatmentsTab' : 'diagnosticsTab'
                  }.descPlaceholder`,
                )}
                value={itemForm.description}
                onChange={(e) => setItemForm({ ...itemForm, description: e.target.value })}
              />
            </div>

            {/* Color Picker (native swatch + hex input) */}
            <div>
              <label className="block font-label text-label-md font-semibold text-light-on-surface mb-1.5">
                {t(
                  `labOdontogramSettings.${
                    formModalState.kind === 'treatment' ? 'treatmentsTab' : 'diagnosticsTab'
                  }.color`,
                )}{' '}
                <span className="text-stage-rose-text">*</span>
              </label>
              <div className="flex items-center gap-3 p-2 bg-slate-well border border-hairline-border rounded-md">
                <div className="relative w-9 h-9 shrink-0">
                  <input
                    type="color"
                    value={HEX_COLOR_PATTERN.test(itemForm.color) ? itemForm.color : '#3B82F6'}
                    onChange={(e) =>
                      setItemForm({ ...itemForm, color: e.target.value.toUpperCase() })
                    }
                    aria-label={t('labOdontogramSettings.fields.color')}
                    className="absolute inset-0 opacity-0 w-full h-full cursor-pointer"
                  />
                  <div
                    className="w-full h-full rounded-sm border border-black/15 pointer-events-none"
                    style={{
                      backgroundColor: HEX_COLOR_PATTERN.test(itemForm.color)
                        ? itemForm.color
                        : '#3B82F6',
                    }}
                  />
                </div>

                <input
                  type="text"
                  required
                  maxLength={7}
                  pattern="^#([A-Fa-f0-9]{6}|[A-Fa-f0-9]{3})$"
                  className="ui-input flex-1 font-mono font-bold tracking-wider"
                  placeholder={formModalState.kind === 'treatment' ? '#3B82F6' : '#EF4444'}
                  value={itemForm.color}
                  onChange={(e) => {
                    let val = e.target.value.toUpperCase();
                    if (val.length > 0 && !val.startsWith('#')) {
                      val = `#${val}`;
                    }
                    setItemForm({ ...itemForm, color: val });
                  }}
                />
              </div>
            </div>

            {/* Applies to Whole Tooth */}
            <div
              onClick={() =>
                setItemForm({
                  ...itemForm,
                  appliesToWholeTooth: !itemForm.appliesToWholeTooth,
                })
              }
              className={`flex items-start gap-3 p-3.5 rounded-md border cursor-pointer transition-colors ${
                itemForm.appliesToWholeTooth
                  ? 'border-light-primary bg-stage-blue-bg/60'
                  : 'border-hairline-border bg-slate-well'
              }`}
            >
              <input
                type="checkbox"
                checked={itemForm.appliesToWholeTooth}
                onChange={(e) =>
                  setItemForm({ ...itemForm, appliesToWholeTooth: e.target.checked })
                }
                onClick={(e) => e.stopPropagation()}
                className="ui-checkbox mt-0.5 cursor-pointer shrink-0"
              />
              <div className="flex-1 min-w-0">
                <span className="block font-label text-label-md font-semibold text-light-on-surface">
                  {t(
                    `labOdontogramSettings.${
                      formModalState.kind === 'treatment' ? 'treatmentsTab' : 'diagnosticsTab'
                    }.appliesToWholeTooth`,
                  )}
                </span>
                <span className="block font-body text-body-sm text-light-on-surface-variant mt-0.5 leading-relaxed">
                  {t(
                    `labOdontogramSettings.${
                      formModalState.kind === 'treatment' ? 'treatmentsTab' : 'diagnosticsTab'
                    }.appliesHelp`,
                  )}
                </span>
              </div>
            </div>
          </form>
        )}
      </ModalShell>

      {/* Modal: View Treatment or Diagnostic Details */}
      <ModalShell
        isOpen={Boolean(viewingModalState)}
        onClose={() => setViewingModalState(null)}
        size="md"
        zIndex={1100}
        icon={
          viewingModalState ? (
            <span
              className="w-6 h-6 rounded-sm border border-black/15"
              style={{ backgroundColor: viewingModalState.item.color }}
            />
          ) : undefined
        }
        iconVariant="slate"
        title={viewingModalState?.item.name || ''}
        subtitle={
          viewingModalState
            ? viewingModalState.kind === 'treatment'
              ? t('labOdontogramSettings.viewTreatmentModal.subtitle')
              : t('labOdontogramSettings.viewDiagnosticModal.subtitle')
            : undefined
        }
        footer={
          viewingModalState && (
            <>
              <button
                type="button"
                className="ui-btn-secondary"
                onClick={() => setViewingModalState(null)}
              >
                {t('common.close', 'Close')}
              </button>
              <button
                type="button"
                className="ui-btn-primary"
                onClick={() => {
                  const { kind, item } = viewingModalState;
                  setViewingModalState(null);
                  openEditModal(kind, item);
                }}
              >
                <Edit2 size={14} />
                <span>{t('common.edit', 'Edit')}</span>
              </button>
            </>
          )
        }
      >
        {viewingModalState && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <span className="block font-label text-label-sm text-light-on-surface-variant uppercase mb-1">
                  {t('labOdontogramSettings.fields.color')}
                </span>
                <div className="flex items-center gap-2">
                  <span
                    className="w-5 h-5 rounded-sm border border-black/15"
                    style={{ backgroundColor: viewingModalState.item.color }}
                  />
                  <span className="font-mono text-body-sm font-bold text-light-on-surface">
                    {viewingModalState.item.color.toUpperCase()}
                  </span>
                </div>
              </div>

              <div>
                <span className="block font-label text-label-sm text-light-on-surface-variant uppercase mb-1">
                  {t('labOdontogramSettings.fields.scope')}
                </span>
                {renderScopeBadge(
                  viewingModalState.kind,
                  viewingModalState.item.appliesToWholeTooth,
                )}
              </div>
            </div>

            <div>
              <span className="block font-label text-label-sm text-light-on-surface-variant uppercase mb-1">
                {t('labOdontogramSettings.fields.branch')}
              </span>
              <div className="inline-flex items-center gap-2 font-body text-body-sm font-semibold text-light-on-surface">
                <Building2 size={15} className="text-light-primary" />
                <span>{viewingModalState.item.branch?.name || activeBranchName}</span>
              </div>
            </div>

            <div>
              <span className="block font-label text-label-sm text-light-on-surface-variant uppercase mb-1">
                {t('labOdontogramSettings.fields.description')}
              </span>
              <div
                className={`p-3 rounded-md bg-slate-well border border-hairline-border font-body text-body-sm ${
                  viewingModalState.item.description
                    ? 'text-light-on-surface'
                    : 'text-light-on-surface-variant italic'
                }`}
              >
                {viewingModalState.item.description ||
                  t('common.noDescription', 'No description provided.')}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 pt-3 border-t border-hairline-border font-body text-xs text-light-on-surface-variant">
              <div>
                <span className="block font-semibold text-light-on-surface">
                  {t('common.created', 'Created')}
                </span>
                <span className="tabular-nums">
                  {formatDate(viewingModalState.item.createdAt, { format: 'medium' })}
                </span>
              </div>
              <div>
                <span className="block font-semibold text-light-on-surface">
                  {t('common.updated', 'Updated')}
                </span>
                <span className="tabular-nums">
                  {formatDate(viewingModalState.item.updatedAt, { format: 'medium' })}
                </span>
              </div>
            </div>
          </div>
        )}
      </ModalShell>

      {/* Modal: Delete Treatment or Diagnostic (Tenant Admin Only) */}
      {isTenantAdmin && (
        <DeleteConfirmationModal
          isOpen={Boolean(deleteModalState)}
          onClose={() => !deletingItem && setDeleteModalState(null)}
          onConfirm={handleConfirmDelete}
          title={
            deleteModalState?.kind === 'treatment'
              ? t('labOdontogramSettings.treatmentsTab.deleteModalTitle')
              : t('labOdontogramSettings.diagnosticsTab.deleteModalTitle')
          }
          entityName={deleteModalState?.item.name}
          message={
            deleteModalState
              ? t(
                  `labOdontogramSettings.${
                    deleteModalState.kind === 'treatment' ? 'treatmentsTab' : 'diagnosticsTab'
                  }.deleteConfirm`,
                  { name: deleteModalState.item.name },
                )
              : undefined
          }
          warning={
            deleteModalState
              ? t(
                  `labOdontogramSettings.${
                    deleteModalState.kind === 'treatment' ? 'treatmentsTab' : 'diagnosticsTab'
                  }.deleteWarning`,
                )
              : undefined
          }
          loading={deletingItem}
        />
      )}
    </div>
  );
};
