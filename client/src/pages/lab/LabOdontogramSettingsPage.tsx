import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Search,
  Plus,
  Trash2,
  Edit2,
  Eye,
  Building2,
  Loader2,
  Save,
  Check,
  X,
  Layers,
  Activity,
  ShieldCheck,
} from 'lucide-react';
import api from '../../services/api';
import { useAuth } from '../../core/context/AuthContext';
import { useToast } from '../../core/context/ToastContext';
import { ToothIcon } from '../../components/common/ToothIcon';
import { SearchableSelect, type SearchableSelectOption } from '../../components/common/SearchableSelect';
import { Pagination } from '../../components/common/Pagination';
import { DeleteConfirmationModal } from '../../components/common/DeleteConfirmationModal';
import { Tooltip } from '../../components/common/Tooltip';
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

  // ─── Tab 1: Save Default Teeth Model ─────────────────────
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

  // ─── Tab 2 & 3: Catalog Helpers ──────────────────────────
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

  const totalDiagnosticPages = Math.max(1, Math.ceil(filteredDiagnostics.length / diagnosticPageSize));
  const paginatedDiagnostics = useMemo(() => {
    const start = (diagnosticPage - 1) * diagnosticPageSize;
    return filteredDiagnostics.slice(start, start + diagnosticPageSize);
  }, [filteredDiagnostics, diagnosticPage, diagnosticPageSize]);

  const renderScopeBadge = (kind: CatalogKind, appliesToWholeTooth: boolean) => {
    const ns = kind === 'treatment' ? 'treatmentsTab' : 'diagnosticsTab';
    return appliesToWholeTooth ? (
      <span
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '5px',
          padding: '4px 10px',
          borderRadius: '9999px',
          fontSize: '11.5px',
          fontWeight: 700,
          backgroundColor: 'var(--badge-success-bg)',
          color: 'var(--badge-success-text)',
          whiteSpace: 'nowrap',
        }}
      >
        <ShieldCheck size={13} />
        <span>{t(`labOdontogramSettings.${ns}.wholeToothBadge`)}</span>
      </span>
    ) : (
      <span
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '5px',
          padding: '4px 10px',
          borderRadius: '9999px',
          fontSize: '11.5px',
          fontWeight: 600,
          backgroundColor: 'var(--bg-surface-muted)',
          border: '1px solid var(--border-color)',
          color: 'var(--text-muted)',
          whiteSpace: 'nowrap',
        }}
      >
        {t(`labOdontogramSettings.${ns}.surfaceBadge`)}
      </span>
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

    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
        {/* Filter & Add Toolbar */}
        <div className="card lab-odontogram-toolbar">
          <div style={{ position: 'relative', flex: '1 1 260px', maxWidth: '380px', minWidth: 0 }}>
            <Search
              size={16}
              style={{
                position: 'absolute',
                left: '12px',
                top: '50%',
                transform: 'translateY(-50%)',
                color: 'var(--text-muted)',
                pointerEvents: 'none',
              }}
            />
            <input
              type="text"
              className="form-input"
              placeholder={t(`labOdontogramSettings.${ns}.searchPlaceholder`)}
              value={searchVal}
              onChange={(e) => setSearchVal(e.target.value)}
              style={{
                paddingLeft: '36px',
                paddingRight: searchVal ? '34px' : '12px',
                minHeight: '40px',
                width: '100%',
              }}
            />
            {searchVal && (
              <button
                type="button"
                onClick={() => setSearchVal('')}
                aria-label={t('common.close')}
                style={{
                  position: 'absolute',
                  right: '8px',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  background: 'none',
                  border: 'none',
                  cursor: 'pointer',
                  color: 'var(--text-muted)',
                  padding: '4px',
                  display: 'flex',
                }}
              >
                <X size={14} />
              </button>
            )}
          </div>

          <button
            type="button"
            className="btn btn-primary lab-odontogram-toolbar-add"
            onClick={() => openCreateModal(kind)}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '8px',
              minHeight: '40px',
              padding: '8px 16px',
              fontWeight: 700,
            }}
          >
            <Plus size={16} />
            <span>
              {isTreatment
                ? t('labOdontogramSettings.treatmentsTab.addTreatment')
                : t('labOdontogramSettings.diagnosticsTab.addDiagnostic')}
            </span>
          </button>
        </div>

        {/* Empty State or Desktop Table + Mobile Cards + Mandatory Pagination */}
        {filteredList.length === 0 ? (
          <div
            className="card"
            style={{
              padding: '52px 24px',
              textAlign: 'center',
            }}
          >
            <div
              style={{
                width: '50px',
                height: '50px',
                borderRadius: '14px',
                backgroundColor: 'var(--bg-surface-muted)',
                border: '1px solid var(--border-color)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'var(--text-muted)',
                marginBottom: '12px',
              }}
            >
              {isTreatment ? <Layers size={24} /> : <Activity size={24} />}
            </div>
            <h4 style={{ margin: '0 0 6px', fontSize: '16px', fontWeight: 700, color: 'var(--text-heading)' }}>
              {t(`labOdontogramSettings.${ns}.emptyTitle`)}
            </h4>
            <p style={{ margin: '0 auto 18px', fontSize: '13.5px', color: 'var(--text-muted)', maxWidth: '440px' }}>
              {t(`labOdontogramSettings.${ns}.emptySubtitle`)}
            </p>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => openCreateModal(kind)}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', minHeight: '40px' }}
            >
              <Plus size={16} />
              <span>
                {isTreatment
                  ? t('labOdontogramSettings.treatmentsTab.addTreatment')
                  : t('labOdontogramSettings.diagnosticsTab.addDiagnostic')}
              </span>
            </button>
          </div>
        ) : (
          <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
            {/* Desktop Table */}
            <div className="lab-odontogram-desktop-table">
              <div className="table-responsive" style={{ overflowX: 'auto' }}>
                <table className="data-table" style={{ width: '100%', minWidth: '760px' }}>
                  <thead>
                    <tr>
                      <th style={{ width: '140px' }}>{t(`labOdontogramSettings.${ns}.color`)}</th>
                      <th>{t(`labOdontogramSettings.${ns}.name`)}</th>
                      <th>{t(`labOdontogramSettings.${ns}.description`)}</th>
                      <th style={{ width: '170px' }}>{t(`labOdontogramSettings.${ns}.appliesTo`)}</th>
                      <th style={{ width: '170px' }}>{t(`labOdontogramSettings.${ns}.branch`)}</th>
                      <th style={{ width: '130px', textAlign: 'right' }}>
                        {t(`labOdontogramSettings.${ns}.actions`)}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {paginatedList.map((item) => (
                      <tr key={item.id} className="table-row-hover">
                        <td>
                          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                            <span
                              style={{
                                width: '20px',
                                height: '20px',
                                borderRadius: '50%',
                                backgroundColor: item.color,
                                boxShadow: '0 0 0 1px rgba(0, 0, 0, 0.15)',
                                flexShrink: 0,
                              }}
                            />
                            <code style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-muted)', fontFamily: 'monospace' }}>
                              {item.color.toUpperCase()}
                            </code>
                          </div>
                        </td>
                        <td style={{ fontWeight: 700, color: 'var(--text-heading)' }}>{item.name}</td>
                        <td style={{ color: 'var(--text-muted)', fontSize: '13px' }}>
                          {item.description || '—'}
                        </td>
                        <td>{renderScopeBadge(kind, item.appliesToWholeTooth)}</td>
                        <td style={{ color: 'var(--text-muted)', fontSize: '13px', fontWeight: 500 }}>
                          {item.branch?.name || activeBranchName}
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', justifyContent: 'flex-end' }}>
                            <Tooltip content={t('common.view', 'View Details')}>
                              <button
                                type="button"
                                className="btn-icon"
                                onClick={() => setViewingModalState({ kind, item })}
                                aria-label={t('common.view', 'View Details')}
                                style={{
                                  width: '32px',
                                  height: '32px',
                                  borderRadius: '8px',
                                  border: '1px solid var(--border-color)',
                                  backgroundColor: 'var(--bg-surface)',
                                  color: 'var(--text-muted)',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  cursor: 'pointer',
                                }}
                              >
                                <Eye size={14} />
                              </button>
                            </Tooltip>

                            <Tooltip content={t('common.edit', 'Edit')}>
                              <button
                                type="button"
                                className="btn-icon"
                                onClick={() => openEditModal(kind, item)}
                                aria-label={t('common.edit', 'Edit')}
                                style={{
                                  width: '32px',
                                  height: '32px',
                                  borderRadius: '8px',
                                  border: '1px solid var(--border-color)',
                                  backgroundColor: 'var(--bg-surface)',
                                  color: 'var(--primary-600)',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  cursor: 'pointer',
                                }}
                              >
                                <Edit2 size={14} />
                              </button>
                            </Tooltip>

                            {isTenantAdmin && (
                              <Tooltip content={t('common.delete', 'Delete')}>
                                <button
                                  type="button"
                                  className="btn-icon btn-icon-danger"
                                  onClick={() => setDeleteModalState({ kind, item })}
                                  aria-label={t('common.delete', 'Delete')}
                                  style={{
                                    width: '32px',
                                    height: '32px',
                                    borderRadius: '8px',
                                    border: '1px solid rgba(244, 63, 94, 0.25)',
                                    backgroundColor: 'var(--badge-danger-bg)',
                                    color: 'var(--badge-danger-text)',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    cursor: 'pointer',
                                  }}
                                >
                                  <Trash2 size={14} />
                                </button>
                              </Tooltip>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Mobile Stacked Cards */}
            <div className="lab-odontogram-mobile-cards">
              {paginatedList.map((item) => (
                <div
                  key={item.id}
                  style={{
                    border: '1px solid var(--border-color)',
                    borderRadius: '12px',
                    backgroundColor: 'var(--bg-surface)',
                    padding: '14px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '10px',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '10px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                      <span
                        style={{
                          width: '22px',
                          height: '22px',
                          borderRadius: '6px',
                          backgroundColor: item.color,
                          border: '1px solid rgba(0, 0, 0, 0.15)',
                          flexShrink: 0,
                        }}
                      />
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: '14.5px', fontWeight: 700, color: 'var(--text-heading)' }}>
                          {item.name}
                        </div>
                        <code style={{ fontSize: '11.5px', fontWeight: 700, color: 'var(--text-muted)', fontFamily: 'monospace' }}>
                          {item.color.toUpperCase()}
                        </code>
                      </div>
                    </div>
                    {renderScopeBadge(kind, item.appliesToWholeTooth)}
                  </div>

                  {item.description && (
                    <div style={{ fontSize: '12.5px', color: 'var(--text-muted)', lineHeight: 1.45 }}>
                      {item.description}
                    </div>
                  )}

                  <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                    <strong>{t(`labOdontogramSettings.${ns}.branch`)}:</strong>{' '}
                    {item.branch?.name || activeBranchName}
                  </div>

                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      paddingTop: '8px',
                      borderTop: '1px solid var(--border-subtle)',
                    }}
                  >
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => setViewingModalState({ kind, item })}
                      style={{ flex: 1, minHeight: '42px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}
                    >
                      <Eye size={15} />
                      <span>{t('common.view', 'View')}</span>
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => openEditModal(kind, item)}
                      style={{ flex: 1, minHeight: '42px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '6px', color: 'var(--primary-600)' }}
                    >
                      <Edit2 size={15} />
                      <span>{t('common.edit', 'Edit')}</span>
                    </button>
                    {isTenantAdmin && (
                      <button
                        type="button"
                        onClick={() => setDeleteModalState({ kind, item })}
                        aria-label={t('common.delete', 'Delete')}
                        style={{
                          minWidth: '42px',
                          minHeight: '42px',
                          borderRadius: '8px',
                          border: '1px solid rgba(244, 63, 94, 0.25)',
                          backgroundColor: 'var(--badge-danger-bg)',
                          color: 'var(--badge-danger-text)',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          cursor: 'pointer',
                        }}
                      >
                        <Trash2 size={15} />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {/* Mandatory Pagination (Rule 11 — always visible whenever filteredList.length > 0) */}
            <Pagination
              currentPage={currentPage}
              totalPages={totalPagesCount}
              totalItems={filteredList.length}
              pageSize={pageSize}
              pageSizeOptions={[10, 25, 50, 100]}
              onPageChange={setPage}
              onPageSizeChange={(sz) => {
                setPageSize(sz);
                setPage(1);
              }}
            />
          </div>
        )}
      </div>
    );
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', overflowX: 'hidden' }}>
      {/* ─── Header Row ─────────────────────────────────── */}
      <div className="lab-odontogram-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <div
            style={{
              width: '44px',
              height: '44px',
              borderRadius: '12px',
              backgroundColor: 'var(--badge-primary-bg)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'var(--primary-600)',
              flexShrink: 0,
            }}
          >
            <ToothIcon size={24} />
          </div>
          <div>
            <h1 className="lab-odontogram-title">{t('labOdontogramSettings.title')}</h1>
            <p className="lab-odontogram-subtitle">{t('labOdontogramSettings.subtitle')}</p>
          </div>
        </div>

        {/* Selected Lab Branch Control */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          {isTenantAdmin ? (
            labBranches.length > 0 && (
              <div style={{ width: '240px', maxWidth: '100%' }}>
                <SearchableSelect
                  options={branchOptions}
                  value={selectedBranchId}
                  onChange={setSelectedBranchId}
                  placeholder={t('labOdontogramSettings.selectBranch')}
                  icon={<Building2 size={14} />}
                  triggerStyle={{ minHeight: '40px' }}
                />
              </div>
            )
          ) : (
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                backgroundColor: 'var(--bg-card)',
                border: '1px solid var(--border-color)',
                borderRadius: 'var(--radius-md)',
                padding: '8px 14px',
                fontSize: '13px',
                fontWeight: 600,
                color: 'var(--text-main)',
                boxShadow: 'var(--shadow-sm)',
              }}
            >
              <Building2 size={16} style={{ color: 'var(--primary-600)' }} />
              <span>{activeBranchName}</span>
            </div>
          )}
        </div>
      </div>

      {/* No Active Lab Branch Fallback */}
      {!branchesLoading && labBranches.length === 0 && isTenantAdmin ? (
        <div className="card" style={{ padding: '48px 24px', textAlign: 'center' }}>
          <Building2 size={36} style={{ color: 'var(--text-muted)', opacity: 0.5, margin: '0 auto 12px' }} />
          <p style={{ margin: 0, fontSize: '14px', color: 'var(--text-muted)' }}>
            {t('labOdontogramSettings.noActiveLabBranch')}
          </p>
        </div>
      ) : (
        <>
          {/* ─── 3-Tab Navigation Bar ───────────────────────── */}
          <div
            className="lab-odontogram-tabs"
            style={{
              borderBottom: '1px solid var(--border-color)',
              paddingBottom: '12px',
            }}
          >
            <button
              type="button"
              className={`btn lab-odontogram-tab-btn ${activeTab === 'DEFAULT' ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => setActiveTab('DEFAULT')}
            >
              <ToothIcon size={16} />
              <span>{t('labOdontogramSettings.tabs.default')}</span>
            </button>

            <button
              type="button"
              className={`btn lab-odontogram-tab-btn ${activeTab === 'TREATMENTS' ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => setActiveTab('TREATMENTS')}
            >
              <Layers size={16} />
              <span>{t('labOdontogramSettings.tabs.treatments')}</span>
              <span
                style={{
                  fontSize: '11px',
                  fontWeight: 700,
                  padding: '2px 8px',
                  borderRadius: '9999px',
                  backgroundColor:
                    activeTab === 'TREATMENTS' ? 'rgba(255, 255, 255, 0.25)' : 'var(--border-color)',
                  color: activeTab === 'TREATMENTS' ? '#ffffff' : 'var(--text-muted)',
                }}
              >
                {treatments.length}
              </span>
            </button>

            <button
              type="button"
              className={`btn lab-odontogram-tab-btn ${activeTab === 'DIAGNOSTICS' ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => setActiveTab('DIAGNOSTICS')}
            >
              <Activity size={16} />
              <span>{t('labOdontogramSettings.tabs.diagnostics')}</span>
              <span
                style={{
                  fontSize: '11px',
                  fontWeight: 700,
                  padding: '2px 8px',
                  borderRadius: '9999px',
                  backgroundColor:
                    activeTab === 'DIAGNOSTICS' ? 'rgba(255, 255, 255, 0.25)' : 'var(--border-color)',
                  color: activeTab === 'DIAGNOSTICS' ? '#ffffff' : 'var(--text-muted)',
                }}
              >
                {diagnostics.length}
              </span>
            </button>
          </div>

          {loading ? (
            <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', padding: '60px 0' }}>
              <Loader2 size={32} className="animate-spin" style={{ color: 'var(--primary-600)' }} />
            </div>
          ) : (
            <>
              {/* ─── TAB 1: DEFAULT TEETH MODEL ─────────────── */}
              {activeTab === 'DEFAULT' && (
                <div className="card" style={{ padding: '24px' }}>
                  <div style={{ marginBottom: '20px' }}>
                    <h3 style={{ margin: '0 0 6px', fontSize: '18px', fontWeight: 800, color: 'var(--text-heading)' }}>
                      {t('labOdontogramSettings.defaultTab.title')}
                    </h3>
                    <p style={{ margin: 0, fontSize: '13.5px', color: 'var(--text-muted)' }}>
                      {t('labOdontogramSettings.defaultTab.subtitle')}
                    </p>
                  </div>

                  <div className="lab-odontogram-models-grid">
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
                      style={{
                        border: `2px solid ${
                          defaultTeethModel === 'ADULT' ? 'var(--primary-600)' : 'var(--border-color)'
                        }`,
                        borderRadius: 'var(--radius-lg)',
                        padding: '22px',
                        backgroundColor:
                          defaultTeethModel === 'ADULT'
                            ? 'rgba(20, 184, 166, 0.06)'
                            : 'var(--bg-surface)',
                        cursor: 'pointer',
                        transition: 'all 0.2s ease',
                        boxShadow:
                          defaultTeethModel === 'ADULT'
                            ? '0 4px 16px rgba(20, 184, 166, 0.14)'
                            : 'none',
                        display: 'flex',
                        flexDirection: 'column',
                        justifyContent: 'space-between',
                      }}
                    >
                      <div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '14px', gap: '8px' }}>
                          <div
                            style={{
                              width: '44px',
                              height: '44px',
                              borderRadius: 'var(--radius-md)',
                              backgroundColor: 'var(--badge-primary-bg)',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              color: 'var(--primary-600)',
                              flexShrink: 0,
                            }}
                          >
                            <ToothIcon size={24} />
                          </div>
                          {defaultTeethModel === 'ADULT' && (
                            <span
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px',
                                fontSize: '11px',
                                fontWeight: 700,
                                padding: '4px 10px',
                                borderRadius: '9999px',
                                backgroundColor: 'var(--badge-primary-bg)',
                                color: 'var(--badge-primary-text)',
                              }}
                            >
                              <Check size={13} />
                              <span>{t('labOdontogramSettings.defaultTab.currentlySelected')}</span>
                            </span>
                          )}
                        </div>
                        <h4 style={{ margin: '0 0 8px', fontSize: '16px', fontWeight: 700, color: 'var(--text-heading)' }}>
                          {t('labOdontogramSettings.defaultTab.adultTitle')}
                        </h4>
                        <p style={{ margin: '0 0 16px', fontSize: '13px', color: 'var(--text-muted)', lineHeight: 1.55 }}>
                          {t('labOdontogramSettings.defaultTab.adultDescription')}
                        </p>
                      </div>
                      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', paddingTop: '14px', borderTop: '1px solid var(--border-color)' }}>
                        <span style={{ fontSize: '11.5px', fontWeight: 600, padding: '4px 9px', borderRadius: 'var(--radius-sm)', backgroundColor: 'var(--bg-surface-muted)', border: '1px solid var(--border-subtle)', color: 'var(--text-main)' }}>
                          {t('labOdontogramSettings.defaultTab.quadrantsAdult')}
                        </span>
                        <span style={{ fontSize: '11.5px', fontWeight: 600, padding: '4px 9px', borderRadius: 'var(--radius-sm)', backgroundColor: 'var(--bg-surface-muted)', border: '1px solid var(--border-subtle)', color: 'var(--text-main)' }}>
                          {t('labOdontogramSettings.defaultTab.teethCountAdult')}
                        </span>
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
                      style={{
                        border: `2px solid ${
                          defaultTeethModel === 'CHILD' ? 'var(--primary-600)' : 'var(--border-color)'
                        }`,
                        borderRadius: 'var(--radius-lg)',
                        padding: '22px',
                        backgroundColor:
                          defaultTeethModel === 'CHILD'
                            ? 'rgba(20, 184, 166, 0.06)'
                            : 'var(--bg-surface)',
                        cursor: 'pointer',
                        transition: 'all 0.2s ease',
                        boxShadow:
                          defaultTeethModel === 'CHILD'
                            ? '0 4px 16px rgba(20, 184, 166, 0.14)'
                            : 'none',
                        display: 'flex',
                        flexDirection: 'column',
                        justifyContent: 'space-between',
                      }}
                    >
                      <div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '14px', gap: '8px' }}>
                          <div
                            style={{
                              width: '44px',
                              height: '44px',
                              borderRadius: 'var(--radius-md)',
                              backgroundColor: 'var(--badge-success-bg)',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              color: 'var(--emerald-500)',
                              flexShrink: 0,
                            }}
                          >
                            <ToothIcon size={24} />
                          </div>
                          {defaultTeethModel === 'CHILD' && (
                            <span
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px',
                                fontSize: '11px',
                                fontWeight: 700,
                                padding: '4px 10px',
                                borderRadius: '9999px',
                                backgroundColor: 'var(--badge-success-bg)',
                                color: 'var(--badge-success-text)',
                              }}
                            >
                              <Check size={13} />
                              <span>{t('labOdontogramSettings.defaultTab.currentlySelected')}</span>
                            </span>
                          )}
                        </div>
                        <h4 style={{ margin: '0 0 8px', fontSize: '16px', fontWeight: 700, color: 'var(--text-heading)' }}>
                          {t('labOdontogramSettings.defaultTab.childTitle')}
                        </h4>
                        <p style={{ margin: '0 0 16px', fontSize: '13px', color: 'var(--text-muted)', lineHeight: 1.55 }}>
                          {t('labOdontogramSettings.defaultTab.childDescription')}
                        </p>
                      </div>
                      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', paddingTop: '14px', borderTop: '1px solid var(--border-color)' }}>
                        <span style={{ fontSize: '11.5px', fontWeight: 600, padding: '4px 9px', borderRadius: 'var(--radius-sm)', backgroundColor: 'var(--bg-surface-muted)', border: '1px solid var(--border-subtle)', color: 'var(--text-main)' }}>
                          {t('labOdontogramSettings.defaultTab.quadrantsChild')}
                        </span>
                        <span style={{ fontSize: '11.5px', fontWeight: 600, padding: '4px 9px', borderRadius: 'var(--radius-sm)', backgroundColor: 'var(--bg-surface-muted)', border: '1px solid var(--border-subtle)', color: 'var(--text-main)' }}>
                          {t('labOdontogramSettings.defaultTab.teethCountChild')}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'flex-end', paddingTop: '16px', borderTop: '1px solid var(--border-color)' }}>
                    <button
                      type="button"
                      className="btn btn-primary lab-odontogram-save-btn"
                      onClick={handleSaveDefaultModel}
                      disabled={savingConfig || !selectedBranchId}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '8px',
                        minHeight: '42px',
                        padding: '8px 20px',
                        fontWeight: 700,
                      }}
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
                </div>
              )}

              {/* ─── TAB 2: ODONTOGRAM TREATMENT ─────────────── */}
              {activeTab === 'TREATMENTS' && renderCatalogSection('treatment')}

              {/* ─── TAB 3: ODONTOGRAM DIAGNOSTICS ───────────── */}
              {activeTab === 'DIAGNOSTICS' && renderCatalogSection('diagnostic')}
            </>
          )}
        </>
      )}

      {/* ─── MODAL: ADD / EDIT TREATMENT OR DIAGNOSTIC ─────── */}
      {formModalState && (
        <div
          className="modal-overlay"
          style={{ zIndex: 1100 }}
          onClick={(e) => {
            if (e.target === e.currentTarget && !savingItem) {
              setFormModalState(null);
            }
          }}
        >
          <div className="modal-content lab-odontogram-modal-dialog" role="dialog" aria-modal="true">
            <div className="modal-header">
              <div>
                <h3 style={{ fontSize: '18px', fontWeight: 800, color: 'var(--text-heading)', margin: '0 0 4px' }}>
                  {formModalState.mode === 'create'
                    ? t(
                        `labOdontogramSettings.${
                          formModalState.kind === 'treatment' ? 'treatmentsTab' : 'diagnosticsTab'
                        }.addModalTitle`,
                      )
                    : t(
                        `labOdontogramSettings.${
                          formModalState.kind === 'treatment' ? 'treatmentsTab' : 'diagnosticsTab'
                        }.editModalTitle`,
                      )}
                </h3>
                <p style={{ fontSize: '12.5px', color: 'var(--text-muted)', margin: 0 }}>
                  {formModalState.mode === 'create'
                    ? t(
                        `labOdontogramSettings.${
                          formModalState.kind === 'treatment' ? 'treatmentsTab' : 'diagnosticsTab'
                        }.subtitle`,
                      )
                    : formModalState.item?.name}
                </p>
              </div>
              <button
                type="button"
                onClick={() => !savingItem && setFormModalState(null)}
                aria-label={t('common.close')}
                style={{
                  width: '36px',
                  height: '36px',
                  borderRadius: '8px',
                  border: 'none',
                  background: 'transparent',
                  color: 'var(--text-muted)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: savingItem ? 'not-allowed' : 'pointer',
                  flexShrink: 0,
                }}
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveCatalogItem}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                {/* Lab Branch Context (Create Mode for Tenant Admin with multiple Lab branches) */}
                {formModalState.mode === 'create' && isTenantAdmin && labBranches.length > 1 && (
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label">
                      {t('labOdontogramSettings.fields.branch')}{' '}
                      <span style={{ color: 'var(--rose-500)' }}>*</span>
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
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">
                    {t(
                      `labOdontogramSettings.${
                        formModalState.kind === 'treatment' ? 'treatmentsTab' : 'diagnosticsTab'
                      }.name`,
                    )}{' '}
                    <span style={{ color: 'var(--rose-500)' }}>*</span>
                  </label>
                  <input
                    type="text"
                    required
                    autoFocus
                    className="form-input"
                    style={{ minHeight: '42px' }}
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
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">
                    {t(
                      `labOdontogramSettings.${
                        formModalState.kind === 'treatment' ? 'treatmentsTab' : 'diagnosticsTab'
                      }.description`,
                    )}
                  </label>
                  <textarea
                    className="form-input"
                    rows={3}
                    placeholder={t(
                      `labOdontogramSettings.${
                        formModalState.kind === 'treatment' ? 'treatmentsTab' : 'diagnosticsTab'
                      }.descPlaceholder`,
                    )}
                    value={itemForm.description}
                    onChange={(e) => setItemForm({ ...itemForm, description: e.target.value })}
                    style={{ resize: 'vertical', minHeight: '80px' }}
                  />
                </div>

                {/* Color Picker (native swatch + hex input only — no preset swatches) */}
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">
                    {t(
                      `labOdontogramSettings.${
                        formModalState.kind === 'treatment' ? 'treatmentsTab' : 'diagnosticsTab'
                      }.color`,
                    )}{' '}
                    <span style={{ color: 'var(--rose-500)' }}>*</span>
                  </label>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '12px',
                      padding: '8px 12px',
                      backgroundColor: 'var(--bg-surface-muted)',
                      border: '1px solid var(--border-color)',
                      borderRadius: 'var(--radius-md)',
                    }}
                  >
                    <div style={{ position: 'relative', width: '36px', height: '36px', flexShrink: 0 }}>
                      <input
                        type="color"
                        value={HEX_COLOR_PATTERN.test(itemForm.color) ? itemForm.color : '#3B82F6'}
                        onChange={(e) =>
                          setItemForm({ ...itemForm, color: e.target.value.toUpperCase() })
                        }
                        aria-label={t('labOdontogramSettings.fields.color')}
                        style={{
                          position: 'absolute',
                          inset: 0,
                          opacity: 0,
                          width: '100%',
                          height: '100%',
                          cursor: 'pointer',
                        }}
                      />
                      <div
                        style={{
                          width: '100%',
                          height: '100%',
                          borderRadius: 'var(--radius-sm)',
                          backgroundColor: HEX_COLOR_PATTERN.test(itemForm.color)
                            ? itemForm.color
                            : '#3B82F6',
                          border: '1px solid rgba(0, 0, 0, 0.15)',
                          pointerEvents: 'none',
                        }}
                      />
                    </div>

                    <input
                      type="text"
                      required
                      maxLength={7}
                      pattern="^#([A-Fa-f0-9]{6}|[A-Fa-f0-9]{3})$"
                      className="form-input"
                      placeholder={formModalState.kind === 'treatment' ? '#3B82F6' : '#EF4444'}
                      value={itemForm.color}
                      onChange={(e) => {
                        let val = e.target.value.toUpperCase();
                        if (val.length > 0 && !val.startsWith('#')) {
                          val = `#${val}`;
                        }
                        setItemForm({ ...itemForm, color: val });
                      }}
                      style={{
                        flex: 1,
                        minHeight: '38px',
                        fontFamily: 'monospace',
                        fontWeight: 700,
                        letterSpacing: '0.05em',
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
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: '12px',
                    padding: '12px 14px',
                    backgroundColor: itemForm.appliesToWholeTooth
                      ? 'rgba(20, 184, 166, 0.08)'
                      : 'var(--bg-surface-muted)',
                    border: `1.5px solid ${
                      itemForm.appliesToWholeTooth ? 'var(--primary-600)' : 'var(--border-color)'
                    }`,
                    borderRadius: 'var(--radius-md)',
                    cursor: 'pointer',
                    transition: 'all 0.15s ease',
                  }}
                >
                  <input
                    type="checkbox"
                    checked={itemForm.appliesToWholeTooth}
                    onChange={(e) =>
                      setItemForm({ ...itemForm, appliesToWholeTooth: e.target.checked })
                    }
                    onClick={(e) => e.stopPropagation()}
                    style={{
                      marginTop: '2px',
                      width: '18px',
                      height: '18px',
                      accentColor: 'var(--primary-600)',
                      cursor: 'pointer',
                      flexShrink: 0,
                    }}
                  />
                  <div style={{ flex: 1 }}>
                    <span style={{ fontWeight: 700, display: 'block', color: 'var(--text-heading)', fontSize: '13.5px' }}>
                      {t(
                        `labOdontogramSettings.${
                          formModalState.kind === 'treatment' ? 'treatmentsTab' : 'diagnosticsTab'
                        }.appliesToWholeTooth`,
                      )}
                    </span>
                    <span style={{ color: 'var(--text-muted)', fontSize: '12px', display: 'block', marginTop: '3px', lineHeight: 1.45 }}>
                      {t(
                        `labOdontogramSettings.${
                          formModalState.kind === 'treatment' ? 'treatmentsTab' : 'diagnosticsTab'
                        }.appliesHelp`,
                      )}
                    </span>
                  </div>
                </div>
              </div>

              <div className="modal-footer lab-odontogram-modal-footer">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setFormModalState(null)}
                  disabled={savingItem}
                  style={{ minHeight: '40px' }}
                >
                  {t('common.cancel', 'Cancel')}
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={savingItem}
                  style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '8px', minHeight: '40px' }}
                >
                  {savingItem ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
                  <span>
                    {formModalState.mode === 'create'
                      ? t('common.create', 'Create')
                      : t('common.saveChanges', 'Save Changes')}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ─── MODAL: VIEW TREATMENT OR DIAGNOSTIC DETAILS ───── */}
      {viewingModalState && (
        <div
          className="modal-overlay"
          style={{ zIndex: 1100 }}
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setViewingModalState(null);
            }
          }}
        >
          <div className="modal-content lab-odontogram-modal-dialog" role="dialog" aria-modal="true">
            <div className="modal-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                <div
                  style={{
                    width: '38px',
                    height: '38px',
                    borderRadius: '10px',
                    backgroundColor: `${viewingModalState.item.color}20`,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: viewingModalState.item.color,
                    flexShrink: 0,
                  }}
                >
                  {viewingModalState.kind === 'treatment' ? <ToothIcon size={20} /> : <Activity size={20} />}
                </div>
                <div style={{ minWidth: 0 }}>
                  <h3 style={{ fontSize: '17px', fontWeight: 800, color: 'var(--text-heading)', margin: 0 }}>
                    {viewingModalState.item.name}
                  </h3>
                  <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '2px 0 0' }}>
                    {viewingModalState.kind === 'treatment'
                      ? t('labOdontogramSettings.viewTreatmentModal.subtitle')
                      : t('labOdontogramSettings.viewDiagnosticModal.subtitle')}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setViewingModalState(null)}
                aria-label={t('common.close')}
                style={{
                  width: '36px',
                  height: '36px',
                  borderRadius: '8px',
                  border: 'none',
                  background: 'transparent',
                  color: 'var(--text-muted)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  flexShrink: 0,
                }}
              >
                <X size={18} />
              </button>
            </div>

            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '12px' }}>
                <div>
                  <span style={{ fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>
                    {t('labOdontogramSettings.fields.color')}
                  </span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span
                      style={{
                        width: '20px',
                        height: '20px',
                        borderRadius: '6px',
                        backgroundColor: viewingModalState.item.color,
                        border: '1px solid rgba(0, 0, 0, 0.15)',
                      }}
                    />
                    <span style={{ fontSize: '12.5px', fontWeight: 700, fontFamily: 'monospace' }}>
                      {viewingModalState.item.color.toUpperCase()}
                    </span>
                  </div>
                </div>

                <div>
                  <span style={{ fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>
                    {t('labOdontogramSettings.fields.scope')}
                  </span>
                  {renderScopeBadge(viewingModalState.kind, viewingModalState.item.appliesToWholeTooth)}
                </div>
              </div>

              <div>
                <span style={{ fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>
                  {t('labOdontogramSettings.fields.branch')}
                </span>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13.5px', color: 'var(--text-heading)', fontWeight: 600 }}>
                  <Building2 size={15} style={{ color: 'var(--sky-500)' }} />
                  <span>{viewingModalState.item.branch?.name || activeBranchName}</span>
                </div>
              </div>

              <div>
                <span style={{ fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>
                  {t('labOdontogramSettings.fields.description')}
                </span>
                <div
                  style={{
                    padding: '12px',
                    borderRadius: '8px',
                    backgroundColor: 'var(--bg-surface-muted)',
                    border: '1px solid var(--border-color)',
                    fontSize: '13px',
                    color: viewingModalState.item.description ? 'var(--text-main)' : 'var(--text-muted)',
                    fontStyle: viewingModalState.item.description ? 'normal' : 'italic',
                  }}
                >
                  {viewingModalState.item.description || t('common.noDescription', 'No description provided.')}
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '12px', paddingTop: '10px', borderTop: '1px solid var(--border-color)', fontSize: '11.5px', color: 'var(--text-muted)' }}>
                <div>
                  <span style={{ display: 'block', fontWeight: 600 }}>{t('common.created', 'Created')}</span>
                  <span>{formatDate(viewingModalState.item.createdAt, { format: 'medium' })}</span>
                </div>
                <div>
                  <span style={{ display: 'block', fontWeight: 600 }}>{t('common.updated', 'Updated')}</span>
                  <span>{formatDate(viewingModalState.item.updatedAt, { format: 'medium' })}</span>
                </div>
              </div>
            </div>

            <div className="modal-footer lab-odontogram-modal-footer">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setViewingModalState(null)}
                style={{ minHeight: '40px' }}
              >
                {t('common.close', 'Close')}
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  const { kind, item } = viewingModalState;
                  setViewingModalState(null);
                  openEditModal(kind, item);
                }}
                style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '6px', minHeight: '40px' }}
              >
                <Edit2 size={14} />
                <span>{t('common.edit', 'Edit')}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─── MODAL: DELETE TREATMENT OR DIAGNOSTIC (TENANT ADMIN ONLY) ─ */}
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
