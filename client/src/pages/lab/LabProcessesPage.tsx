import React, { useState, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import api from '../../services/api';
import { useAuth } from '../../core/context/AuthContext';
import { useToast } from '../../core/context/ToastContext';
import { SearchableSelect, SearchableSelectOption } from '../../components/common/SearchableSelect';
import { DeleteConfirmationModal } from '../../components/common/DeleteConfirmationModal';
import { UserRoleBadge } from '../../components/common/UserRoleBadge';
import {
  ActionWellButton,
  AlertBanner,
  DataTableShell,
  IconWell,
  KpiStatCard,
  ModalShell,
  PageHeader,
  StageBadge,
  TableFilterBar,
  type StageFilterOption,
} from '../../components/ui';
import { formatDate } from '../../core/utils/dateUtils';
import {
  Building2,
  Edit2,
  Layers,
  Plus,
  ShieldCheck,
  Stethoscope,
  Trash2,
  Workflow,
  Wrench,
} from 'lucide-react';

type ProcessType = 'PRODUCTION' | 'INTERNAL_VERIFICATION' | 'EXTERNAL_VERIFICATION';
type ProcessTypeFilter = 'all' | ProcessType;

interface ProcessRecord {
  id: string;
  name: string;
  type: ProcessType;
  processAreaId?: string | null;
  defaultTechnicianId?: string | null;
  branchId?: string | null;
  createdAt: string;
  branch: {
    id: string;
    name: string;
    code?: string | null;
  } | null;
  processArea?: {
    id: string;
    name: string;
  } | null;
  defaultTechnician?: {
    id: string;
    name: string;
    email: string;
  } | null;
  _count?: {
    prosthesisTypeAssignments: number;
  };
}

export const LabProcessesPage: React.FC = () => {
  const { t } = useTranslation();
  const { user, isTenantAdmin } = useAuth();
  const { toast } = useToast();

  const [processes, setProcesses] = useState<ProcessRecord[]>([]);
  const [branches, setBranches] = useState<any[]>([]);
  const [processAreas, setProcessAreas] = useState<any[]>([]);
  const [technicians, setTechnicians] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  // Filters
  const [selectedBranchFilter, setSelectedBranchFilter] = useState('all');
  const [selectedAreaFilter, setSelectedAreaFilter] = useState('all');
  const [selectedTypeFilter, setSelectedTypeFilter] = useState<ProcessTypeFilter>('all');

  // Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Modals
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [editingProcess, setEditingProcess] = useState<ProcessRecord | null>(null);
  const [deletingProcess, setDeletingProcess] = useState<ProcessRecord | null>(null);

  // Form State
  const [formData, setFormData] = useState({
    name: '',
    type: 'PRODUCTION' as ProcessType,
    processAreaId: '',
    defaultTechnicianId: '',
    branchId: '',
  });

  const [formErrors, setFormErrors] = useState<{ [key: string]: string }>({});

  // Fetch branches
  useEffect(() => {
    const fetchBranches = async () => {
      try {
        const res = await api.get('/branches', { params: { moduleKey: 'LAB' } });
        const list = Array.isArray(res.data) ? res.data : res.data?.data || [];
        setBranches(list);
      } catch (err) {
        console.error('Failed to load branches', err);
      }
    };
    fetchBranches();
  }, []);

  // Fetch process areas for active branch
  const activeBranchId = isTenantAdmin
    ? selectedBranchFilter !== 'all'
      ? selectedBranchFilter
      : branches[0]?.id
    : user?.activeBranchId || user?.availableBranches?.[0]?.id;

  useEffect(() => {
    const fetchAreas = async () => {
      try {
        const res = await api.get('/lab/process-areas', {
          params: activeBranchId ? { branchId: activeBranchId } : {},
        });
        const list = Array.isArray(res.data) ? res.data : res.data?.data || [];
        setProcessAreas(list);
      } catch (err) {
        console.error('Failed to load process areas', err);
      }
    };
    fetchAreas();
  }, [activeBranchId]);

  // Fetch technicians & lab admins for modal assignment (strictly scoped to branch)
  useEffect(() => {
    const fetchAssignees = async () => {
      try {
        const branchForModal =
          formData.branchId ||
          branches[0]?.id ||
          (!isTenantAdmin ? user?.activeBranchId : undefined) ||
          user?.availableBranches?.[0]?.id;

        if (!branchForModal) return;

        const [techsRes, adminsRes] = await Promise.all([
          api.get('/lab/users/technicians', {
            params: { branchId: branchForModal },
          }),
          api.get('/lab/users/admin', {
            params: { branchId: branchForModal },
          }),
        ]);

        const rawTechs = Array.isArray(techsRes.data)
          ? techsRes.data
          : techsRes.data?.data || [];
        const rawAdmins = Array.isArray(adminsRes.data)
          ? adminsRes.data
          : adminsRes.data?.data || [];

        const combined: {
          id: string;
          name: string;
          email: string;
          roleType: 'admin' | 'technician';
        }[] = [];
        const seenIds = new Set<string>();

        rawAdmins.forEach((a: any) => {
          if (!seenIds.has(a.id)) {
            seenIds.add(a.id);
            combined.push({
              id: a.id,
              name: a.name,
              email: a.email,
              roleType: 'admin',
            });
          }
        });

        rawTechs.forEach((tItem: any) => {
          if (!seenIds.has(tItem.id)) {
            seenIds.add(tItem.id);
            combined.push({
              id: tItem.id,
              name: tItem.name,
              email: tItem.email,
              roleType: 'technician',
            });
          }
        });

        setTechnicians(combined);
      } catch (err) {
        console.error('Failed to load assignees for branch', err);
      }
    };
    if (showCreateModal || editingProcess) {
      fetchAssignees();
    }
  }, [showCreateModal, editingProcess, formData.branchId, isTenantAdmin, branches, user]);

  // Fetch Processes
  const fetchProcesses = async () => {
    setLoading(true);
    try {
      const params: any = {};
      if (selectedBranchFilter && selectedBranchFilter !== 'all') {
        params.branchId = selectedBranchFilter;
      }
      if (selectedAreaFilter && selectedAreaFilter !== 'all') {
        params.processAreaId = selectedAreaFilter;
      }
      if (selectedTypeFilter && selectedTypeFilter !== 'all') {
        params.type = selectedTypeFilter;
      }
      if (search.trim()) {
        params.search = search.trim();
      }

      const res = await api.get('/lab/processes', { params });
      const list = Array.isArray(res.data) ? res.data : res.data?.data || [];
      setProcesses(list);
    } catch (err: any) {
      console.error('Failed to fetch processes', err);
      toast.error(err?.response?.data?.message || t('labProcesses.alerts.createFailed'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchProcesses();
  }, [selectedBranchFilter, selectedAreaFilter, selectedTypeFilter]);

  // Branch Options
  const branchOptions: SearchableSelectOption[] = useMemo(() => {
    const options: SearchableSelectOption[] = [
      { value: 'all', label: t('labProcessAreas.allBranches') },
    ];
    branches.forEach((b) => {
      options.push({ value: b.id, label: b.name });
    });
    return options;
  }, [branches, t]);

  // Area Options for Filter
  const areaFilterOptions: SearchableSelectOption[] = useMemo(() => {
    const options: SearchableSelectOption[] = [
      { value: 'all', label: t('labProcesses.allAreas') },
    ];
    processAreas.forEach((a) => {
      options.push({ value: a.id, label: a.name });
    });
    return options;
  }, [processAreas, t]);

  // Process Type Options for Modal
  const processTypeModalOptions: SearchableSelectOption[] = [
    { value: 'PRODUCTION', label: t('labProcesses.types.PRODUCTION') },
    { value: 'INTERNAL_VERIFICATION', label: t('labProcesses.types.INTERNAL_VERIFICATION') },
    { value: 'EXTERNAL_VERIFICATION', label: t('labProcesses.types.EXTERNAL_VERIFICATION') },
  ];

  const stageFilterOptions: StageFilterOption<ProcessTypeFilter>[] = [
    { key: 'all', label: t('labProcesses.allTypes'), variant: 'blue' },
    { key: 'PRODUCTION', label: t('labProcesses.types.PRODUCTION'), variant: 'slate' },
    {
      key: 'INTERNAL_VERIFICATION',
      label: t('labProcesses.types.INTERNAL_VERIFICATION'),
      variant: 'amber',
    },
    {
      key: 'EXTERNAL_VERIFICATION',
      label: t('labProcesses.types.EXTERNAL_VERIFICATION'),
      variant: 'emerald',
    },
  ];

  const modalAreaOptions: SearchableSelectOption[] = useMemo(() => {
    return processAreas.map((a) => ({ value: a.id, label: a.name }));
  }, [processAreas]);

  // Modal Assignee Options:
  // - PRODUCTION: displays both Admin and Technician
  // - INTERNAL_VERIFICATION: displays ONLY Admin
  const modalTechOptions: SearchableSelectOption[] = useMemo(() => {
    let list = technicians;
    if (formData.type === 'INTERNAL_VERIFICATION') {
      list = technicians.filter((item) => item.roleType === 'admin');
    }

    return list.map((item) => ({
      value: item.id,
      label: item.name,
      group:
        item.roleType === 'admin'
          ? t('roles.groups.administrators', 'Lab Administrators')
          : t('roles.groups.technicians', 'Technicians'),
      badge:
        item.roleType === 'admin'
          ? t('roles.labAdmin', 'Lab Admin')
          : t('roles.technician', 'Technician'),
      badgeBg:
        item.roleType === 'admin' ? 'rgba(79, 70, 229, 0.12)' : 'rgba(2, 132, 199, 0.12)',
      badgeColor: item.roleType === 'admin' ? '#4338ca' : '#0284c7',
      icon:
        item.roleType === 'admin' ? (
          <ShieldCheck size={12} style={{ color: '#4338ca', flexShrink: 0 }} />
        ) : (
          <Wrench size={12} style={{ color: '#0284c7', flexShrink: 0 }} />
        ),
    }));
  }, [technicians, formData.type, t]);

  const modalBranchOptions: SearchableSelectOption[] = useMemo(() => {
    return branches.map((b) => ({ value: b.id, label: b.name }));
  }, [branches]);

  // Client-side filtering & pagination
  const filteredProcesses = useMemo(() => {
    let result = processes;
    if (search.trim()) {
      const q = search.toLowerCase().trim();
      result = result.filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          (p.processArea && p.processArea.name.toLowerCase().includes(q)) ||
          (p.defaultTechnician && p.defaultTechnician.name.toLowerCase().includes(q)),
      );
    }
    return result;
  }, [processes, search]);

  const totalPages = Math.ceil(filteredProcesses.length / pageSize) || 1;
  const paginatedProcesses = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredProcesses.slice(start, start + pageSize);
  }, [filteredProcesses, currentPage, pageSize]);

  // Handle type change with instant select value correction
  const handleTypeChange = (newType: ProcessType) => {
    setFormData((prev) => {
      let nextAssigneeId = prev.defaultTechnicianId;

      if (newType === 'EXTERNAL_VERIFICATION') {
        nextAssigneeId = '';
      } else if (newType === 'INTERNAL_VERIFICATION') {
        const currentAssignee = technicians.find((tech) => tech.id === prev.defaultTechnicianId);
        if (!currentAssignee || currentAssignee.roleType !== 'admin') {
          const firstAdmin = technicians.find((tech) => tech.roleType === 'admin');
          nextAssigneeId = firstAdmin ? firstAdmin.id : '';
        }
      } else if (newType === 'PRODUCTION') {
        if (!nextAssigneeId) {
          nextAssigneeId = technicians[0]?.id || '';
        }
      }

      return {
        ...prev,
        type: newType,
        defaultTechnicianId: nextAssigneeId,
      };
    });

    if (formErrors.defaultTechnicianId) {
      setFormErrors((prev) => ({ ...prev, defaultTechnicianId: '' }));
    }
  };

  // Handle branch change with instant state reset
  const handleBranchChange = (newBranchId: string) => {
    setFormData((prev) => ({
      ...prev,
      branchId: newBranchId,
      processAreaId: '',
      defaultTechnicianId: '',
    }));
    if (formErrors.branchId) {
      setFormErrors((prev) => ({ ...prev, branchId: '' }));
    }
  };

  // Auto-select assignee when technicians finish loading in create modal
  useEffect(() => {
    if (showCreateModal && !formData.defaultTechnicianId && technicians.length > 0) {
      if (formData.type === 'INTERNAL_VERIFICATION') {
        const admin = technicians.find((tech) => tech.roleType === 'admin');
        if (admin) setFormData((prev) => ({ ...prev, defaultTechnicianId: admin.id }));
      } else if (formData.type === 'PRODUCTION') {
        setFormData((prev) => ({ ...prev, defaultTechnicianId: technicians[0]?.id || '' }));
      }
    }
  }, [technicians, showCreateModal, formData.type]);

  // Open Create
  const openCreateModal = () => {
    const defaultBranch = branches[0]?.id || user?.activeBranchId || '';
    const initialAdmin = technicians.find((tech) => tech.roleType === 'admin')?.id;
    const initialTech = technicians[0]?.id;

    setFormData({
      name: '',
      type: 'PRODUCTION',
      processAreaId: processAreas[0]?.id || '',
      defaultTechnicianId: initialTech || initialAdmin || '',
      branchId: defaultBranch,
    });
    setFormErrors({});
    setShowCreateModal(true);
  };

  // Open Edit
  const openEditModal = (proc: ProcessRecord) => {
    setEditingProcess(proc);
    setFormData({
      name: proc.name,
      type: proc.type,
      processAreaId: proc.processAreaId || processAreas[0]?.id || '',
      defaultTechnicianId: proc.defaultTechnicianId || '',
      branchId: proc.branchId || branches[0]?.id || '',
    });
    setFormErrors({});
  };

  // Validate form
  const validateForm = () => {
    const errors: { [key: string]: string } = {};
    if (!formData.name.trim()) {
      errors.name = t('labProcesses.errors.nameRequired', 'Process name is required');
    }
    if (!formData.processAreaId) {
      errors.processAreaId = t('labProcesses.errors.areaRequired', 'Process area is mandatory');
    }
    if (formData.type === 'INTERNAL_VERIFICATION') {
      if (!formData.defaultTechnicianId) {
        errors.defaultTechnicianId = t(
          'labProcesses.errors.adminAssigneeRequired',
          'Internal verification requires a Lab Administrator',
        );
      } else {
        const assigned = technicians.find((tech) => tech.id === formData.defaultTechnicianId);
        if (assigned && assigned.roleType !== 'admin') {
          errors.defaultTechnicianId = t(
            'labProcesses.errors.adminAssigneeRequired',
            'Internal verification requires a Lab Administrator',
          );
        }
      }
    } else if (formData.type === 'PRODUCTION') {
      if (!formData.defaultTechnicianId) {
        errors.defaultTechnicianId = t(
          'labProcesses.errors.assigneeRequired',
          'Default technician or lab admin is mandatory',
        );
      }
    }
    if (isTenantAdmin && !formData.branchId) {
      errors.branchId = t('labProcesses.modal.branchRequired', 'Branch selection is required');
    }
    setFormErrors(errors);
    return Object.keys(errors).length === 0;
  };

  // Create Submit
  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateForm()) return;

    setSubmitting(true);
    try {
      const payload: any = {
        name: formData.name.trim(),
        type: formData.type,
        processAreaId: formData.processAreaId || undefined,
        defaultTechnicianId:
          formData.type === 'EXTERNAL_VERIFICATION'
            ? undefined
            : formData.defaultTechnicianId || undefined,
      };
      if (isTenantAdmin && formData.branchId) {
        payload.branchId = formData.branchId;
      }

      await api.post('/lab/processes', payload);
      toast.success(t('labProcesses.alerts.createSuccess', { name: formData.name }));
      setShowCreateModal(false);
      fetchProcesses();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || t('labProcesses.alerts.createFailed'));
    } finally {
      setSubmitting(false);
    }
  };

  // Edit Submit
  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProcess || !validateForm()) return;

    setSubmitting(true);
    try {
      const payload: any = {
        name: formData.name.trim(),
        type: formData.type,
        processAreaId: formData.processAreaId || null,
        defaultTechnicianId:
          formData.type === 'EXTERNAL_VERIFICATION'
            ? null
            : formData.defaultTechnicianId || null,
      };
      if (isTenantAdmin && formData.branchId) {
        payload.branchId = formData.branchId;
      }

      await api.patch(`/lab/processes/${editingProcess.id}`, payload);
      toast.success(t('labProcesses.alerts.updateSuccess', { name: formData.name }));
      setEditingProcess(null);
      fetchProcesses();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || t('labProcesses.alerts.updateFailed'));
    } finally {
      setSubmitting(false);
    }
  };

  // Delete Confirm
  const handleDelete = async () => {
    if (!deletingProcess) return;

    setSubmitting(true);
    try {
      await api.delete(`/lab/processes/${deletingProcess.id}`);
      toast.success(t('labProcesses.alerts.deleteSuccess', { name: deletingProcess.name }));
      setDeletingProcess(null);
      fetchProcesses();
    } finally {
      setSubmitting(false);
    }
  };

  // Stats calculation
  const stats = useMemo(() => {
    const total = processes.length;
    const prod = processes.filter((p) => p.type === 'PRODUCTION').length;
    const verif = total - prod;
    return { total, prod, verif };
  }, [processes]);

  // Render Type Badge
  const renderTypeBadge = (type: ProcessType) => {
    switch (type) {
      case 'PRODUCTION':
        return (
          <StageBadge variant="slate" size="sm">
            <Workflow size={12} className="inline mr-1" />
            {t('labProcesses.types.PRODUCTION')}
          </StageBadge>
        );
      case 'INTERNAL_VERIFICATION':
        return (
          <StageBadge variant="amber" size="sm">
            <ShieldCheck size={12} className="inline mr-1" />
            {t('labProcesses.types.INTERNAL_VERIFICATION')}
          </StageBadge>
        );
      case 'EXTERNAL_VERIFICATION':
        return (
          <StageBadge variant="emerald" size="sm">
            <Stethoscope size={12} className="inline mr-1" />
            {t('labProcesses.types.EXTERNAL_VERIFICATION')}
          </StageBadge>
        );
    }
  };

  const renderAssignee = (proc: ProcessRecord) => {
    if (proc.type === 'EXTERNAL_VERIFICATION') {
      return (
        <UserRoleBadge
          role="doctor"
          name={t('labProcesses.table.externalDocBadge', 'Clinic Doctor')}
        />
      );
    }
    if (proc.defaultTechnician) {
      return (
        <UserRoleBadge
          role={
            technicians.find((tech) => tech.id === proc.defaultTechnician?.id)?.roleType ===
            'admin'
              ? 'admin'
              : 'technician'
          }
          name={proc.defaultTechnician.name}
        />
      );
    }
    return (
      <span className="font-body text-body-sm text-light-on-surface-variant">
        {t('labProcesses.table.unassignedBadge')}
      </span>
    );
  };

  const closeFormModal = () => {
    if (submitting) return;
    setShowCreateModal(false);
    setEditingProcess(null);
  };

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title={t('labProcesses.pageTitle')}
        subtitle={t('labProcesses.pageDesc')}
        leadingIcon={<IconWell icon="account_tree" variant="blue" size="lg" iconSize="lg" />}
        onRefresh={fetchProcesses}
        refreshing={loading}
        actions={
          <button
            type="button"
            onClick={openCreateModal}
            className="ui-btn-primary whitespace-nowrap"
          >
            <Plus size={16} />
            <span>{t('labProcesses.createBtn')}</span>
          </button>
        }
      />

      {/* KPI Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <KpiStatCard
          label={t('labProcesses.stats.totalProcesses')}
          value={stats.total}
          icon="account_tree"
          variant="blue"
          onClick={() => {
            setSelectedTypeFilter('all');
            setCurrentPage(1);
          }}
        />
        <KpiStatCard
          label={t('labProcesses.stats.productionSteps')}
          value={stats.prod}
          icon="layers"
          variant="emerald"
          onClick={() => {
            setSelectedTypeFilter('PRODUCTION');
            setCurrentPage(1);
          }}
        />
        <KpiStatCard
          label={t('labProcesses.stats.verificationSteps')}
          value={stats.verif}
          icon="verified_user"
          variant="amber"
          onClick={() => {
            setSelectedTypeFilter('INTERNAL_VERIFICATION');
            setCurrentPage(1);
          }}
        />
      </section>

      {/* Filter Toolbar */}
      <TableFilterBar<ProcessTypeFilter>
        searchValue={search}
        onSearchChange={(val) => {
          setSearch(val);
          setCurrentPage(1);
        }}
        searchPlaceholder={t('labProcesses.searchPlaceholder')}
        stageFilters={stageFilterOptions}
        activeStage={selectedTypeFilter}
        onStageChange={(val) => {
          setSelectedTypeFilter(val);
          setCurrentPage(1);
        }}
        dropdownFilters={
          <div className="flex flex-col sm:flex-row sm:items-center gap-3 w-full">
            {isTenantAdmin && branches.length > 0 && (
              <div className="w-full sm:w-56">
                <SearchableSelect
                  options={branchOptions}
                  value={selectedBranchFilter}
                  onChange={(val) => {
                    setSelectedBranchFilter(val);
                    setCurrentPage(1);
                  }}
                />
              </div>
            )}
            <div className="w-full sm:w-56">
              <SearchableSelect
                options={areaFilterOptions}
                value={selectedAreaFilter}
                onChange={(val) => {
                  setSelectedAreaFilter(val);
                  setCurrentPage(1);
                }}
              />
            </div>
          </div>
        }
      />

      {/* Responsive Table + Mobile Cards + Rule-11 Pagination */}
      <DataTableShell
        loading={loading}
        isEmpty={paginatedProcesses.length === 0}
        emptyState={{
          icon: 'account_tree',
          title: t('labProcesses.table.noProcessesTitle'),
          description: t('labProcesses.table.noProcessesDesc'),
          action: (
            <button type="button" onClick={openCreateModal} className="ui-btn-primary">
              <Plus size={16} />
              <span>{t('labProcesses.table.createFirstBtn')}</span>
            </button>
          ),
        }}
        pagination={{
          currentPage,
          totalPages,
          pageSize,
          pageSizeOptions: [10, 25, 50, 100],
          totalItems: filteredProcesses.length,
          onPageChange: setCurrentPage,
          onPageSizeChange: (size) => {
            setPageSize(size);
            setCurrentPage(1);
          },
        }}
        mobileCards={
          <div className="divide-y divide-hairline-border">
            {paginatedProcesses.map((proc) => (
              <div key={proc.id} className="p-4 space-y-3">
                <div className="flex items-start justify-between gap-2.5">
                  <div className="min-w-0 space-y-1.5">
                    <div className="font-body text-body-md font-semibold text-light-on-surface break-words">
                      {proc.name}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {renderTypeBadge(proc.type)}
                      {proc.processArea && (
                        <StageBadge variant="blue" size="sm">
                          <Layers size={11} className="inline mr-1" />
                          {proc.processArea.name}
                        </StageBadge>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3 text-body-sm text-light-on-surface-variant">
                  {renderAssignee(proc)}
                  {isTenantAdmin && proc.branch?.name && (
                    <span className="inline-flex items-center gap-1">
                      <Building2 size={13} />
                      <span>{proc.branch.name}</span>
                    </span>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-hairline-border">
                  <span className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
                    {formatDate(proc.createdAt)}
                  </span>
                  <div className="flex items-center gap-2">
                    <ActionWellButton
                      icon={<Edit2 size={15} />}
                      variant="slate"
                      label={t('labProcesses.table.editTooltip')}
                      onClick={() => openEditModal(proc)}
                    />
                    {isTenantAdmin && (
                      <ActionWellButton
                        icon={<Trash2 size={15} />}
                        variant="rose"
                        label={t('labProcesses.table.deleteTooltip')}
                        onClick={() => setDeletingProcess(proc)}
                      />
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        }
      >
        <table className="w-full min-w-[820px] border-collapse text-left">
          <thead>
            <tr className="bg-slate-well border-b border-hairline-border">
              <th className="px-4 py-3 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                {t('labProcesses.table.name')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                {t('labProcesses.table.type')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                {t('labProcesses.table.area')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                {t('labProcesses.table.assignee')}
              </th>
              {isTenantAdmin && (
                <th className="px-4 py-3 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                  {t('labProcesses.table.branch')}
                </th>
              )}
              <th className="px-4 py-3 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                {t('labProcesses.table.created')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider text-right">
                {t('labProcesses.table.actions')}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-hairline-border">
            {paginatedProcesses.map((proc) => (
              <tr key={proc.id} className="hover:bg-slate-well/40 transition-colors">
                <td className="px-4 py-3 font-body text-body-md font-semibold text-light-on-surface">
                  {proc.name}
                </td>
                <td className="px-4 py-3">{renderTypeBadge(proc.type)}</td>
                <td className="px-4 py-3 font-body text-body-sm text-light-on-surface">
                  {proc.processArea ? (
                    <div className="inline-flex items-center gap-1.5">
                      <Layers size={14} className="text-light-on-surface-variant shrink-0" />
                      <span>{proc.processArea.name}</span>
                    </div>
                  ) : (
                    <span className="text-light-on-surface-variant">—</span>
                  )}
                </td>
                <td className="px-4 py-3">{renderAssignee(proc)}</td>
                {isTenantAdmin && (
                  <td className="px-4 py-3 font-body text-body-sm text-light-on-surface">
                    <div className="inline-flex items-center gap-1.5">
                      <Building2 size={14} className="text-light-on-surface-variant shrink-0" />
                      <span>{proc.branch?.name || '—'}</span>
                    </div>
                  </td>
                )}
                <td className="px-4 py-3 font-body text-body-sm text-light-on-surface-variant tabular-nums">
                  {formatDate(proc.createdAt)}
                </td>
                <td className="px-4 py-3 text-right">
                  <div className="inline-flex items-center justify-end gap-1.5">
                    <ActionWellButton
                      icon={<Edit2 size={14} />}
                      variant="slate"
                      label={t('labProcesses.table.editTooltip')}
                      onClick={() => openEditModal(proc)}
                    />
                    {isTenantAdmin && (
                      <ActionWellButton
                        icon={<Trash2 size={14} />}
                        variant="rose"
                        label={t('labProcesses.table.deleteTooltip')}
                        onClick={() => setDeletingProcess(proc)}
                      />
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </DataTableShell>

      {/* Create / Edit Modal */}
      <ModalShell
        isOpen={Boolean(showCreateModal || editingProcess)}
        onClose={closeFormModal}
        disableClose={submitting}
        size="md"
        icon={<Workflow size={18} />}
        iconVariant="blue"
        title={
          editingProcess ? t('labProcesses.modal.editTitle') : t('labProcesses.modal.createTitle')
        }
        subtitle={
          editingProcess
            ? t('labProcesses.modal.editSubtitle')
            : t('labProcesses.modal.createSubtitle')
        }
        footer={
          <>
            <button
              type="button"
              className="ui-btn-secondary"
              onClick={closeFormModal}
              disabled={submitting}
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              form="lab-process-form"
              className="ui-btn-primary min-w-[120px]"
              disabled={submitting}
            >
              {submitting
                ? t('labProcesses.modal.submitting')
                : editingProcess
                ? t('labProcesses.modal.submitEdit')
                : t('labProcesses.modal.submitCreate')}
            </button>
          </>
        }
      >
        <form
          id="lab-process-form"
          onSubmit={editingProcess ? handleEditSubmit : handleCreateSubmit}
          className="space-y-4"
        >
          {/* Process Name */}
          <div>
            <label className="block font-label text-label-md font-semibold text-light-on-surface mb-1.5">
              {t('labProcesses.modal.name')} *
            </label>
            <input
              type="text"
              className={`ui-input ${formErrors.name ? 'border-light-error' : ''}`}
              value={formData.name}
              onChange={(e) => {
                setFormData({ ...formData, name: e.target.value });
                if (formErrors.name) setFormErrors({ ...formErrors, name: '' });
              }}
              placeholder={t('labProcesses.modal.namePlaceholder')}
            />
            {formErrors.name && (
              <span className="block font-body text-body-sm text-stage-rose-text mt-1">
                {formErrors.name}
              </span>
            )}
          </div>

          {/* Process Type */}
          <div>
            <label className="block font-label text-label-md font-semibold text-light-on-surface mb-1.5">
              {t('labProcesses.modal.type')} *
            </label>
            <SearchableSelect
              options={processTypeModalOptions}
              value={formData.type}
              onChange={(val) => handleTypeChange(val as ProcessType)}
            />
          </div>

          {/* Process Area */}
          <div>
            <label className="block font-label text-label-md font-semibold text-light-on-surface mb-1.5">
              {t('labProcesses.modal.area')} *
            </label>
            <SearchableSelect
              options={modalAreaOptions}
              value={formData.processAreaId}
              onChange={(val) => {
                setFormData({ ...formData, processAreaId: val });
                if (formErrors.processAreaId) setFormErrors({ ...formErrors, processAreaId: '' });
              }}
              placeholder={t('labProcesses.modal.areaPlaceholder')}
            />
            {formErrors.processAreaId && (
              <span className="block font-body text-body-sm text-stage-rose-text mt-1">
                {formErrors.processAreaId}
              </span>
            )}
            <span className="block font-body text-body-sm text-light-on-surface-variant mt-1">
              {t('labProcesses.modal.areaHelp')}
            </span>
          </div>

          {/* Assignee or External Doctor Verification Banner */}
          {formData.type === 'EXTERNAL_VERIFICATION' ? (
            <AlertBanner
              variant="emerald"
              description={t('labProcesses.modal.externalVerificationHelp')}
            />
          ) : (
            <div>
              <label className="block font-label text-label-md font-semibold text-light-on-surface mb-1.5">
                {formData.type === 'INTERNAL_VERIFICATION'
                  ? `${t('labProcesses.modal.assigneeAdmin', 'Default Assignee (Lab Admin)')} *`
                  : `${t('labProcesses.modal.assigneeProduction', 'Default Assignee (Admin / Technician)')} *`}
              </label>
              <SearchableSelect
                options={modalTechOptions}
                value={formData.defaultTechnicianId}
                onChange={(val) => {
                  setFormData({ ...formData, defaultTechnicianId: val });
                  if (formErrors.defaultTechnicianId) {
                    setFormErrors({ ...formErrors, defaultTechnicianId: '' });
                  }
                }}
                placeholder={
                  formData.type === 'INTERNAL_VERIFICATION'
                    ? t('labProcesses.modal.assigneeAdminPlaceholder', 'Select lab admin...')
                    : t('labProcesses.modal.assigneePlaceholder', 'Select technician or admin...')
                }
              />
              {formErrors.defaultTechnicianId && (
                <span className="block font-body text-body-sm text-stage-rose-text mt-1">
                  {formErrors.defaultTechnicianId}
                </span>
              )}
              <span className="block font-body text-body-sm text-light-on-surface-variant mt-1">
                {formData.type === 'INTERNAL_VERIFICATION'
                  ? t(
                      'labProcesses.modal.assigneeAdminHelp',
                      'Internal verification must be verified by a Lab Administrator in this branch',
                    )
                  : t(
                      'labProcesses.modal.assigneeHelp',
                      'Assigns this production step to a technician or lab administrator in this branch',
                    )}
              </span>
            </div>
          )}

          {/* Branch Selection (Tenant Admin only) */}
          {isTenantAdmin && (
            <div>
              <label className="block font-label text-label-md font-semibold text-light-on-surface mb-1.5">
                {t('labProcesses.modal.branch')} *
              </label>
              <SearchableSelect
                options={modalBranchOptions}
                value={formData.branchId}
                onChange={(val) => handleBranchChange(val)}
                placeholder={t('labProcesses.modal.branchPlaceholder')}
              />
              {formErrors.branchId && (
                <span className="block font-body text-body-sm text-stage-rose-text mt-1">
                  {formErrors.branchId}
                </span>
              )}
            </div>
          )}
        </form>
      </ModalShell>

      {/* Delete Confirmation & Restriction Modal (Tenant Admin Only) */}
      <DeleteConfirmationModal
        isOpen={Boolean(deletingProcess)}
        onClose={() => !submitting && setDeletingProcess(null)}
        onConfirm={handleDelete}
        title={t('labProcesses.deleteModal.title')}
        entityName={deletingProcess?.name}
        message={t('labProcesses.deleteModal.confirm', { name: deletingProcess?.name || '' })}
        warning={t('labProcesses.deleteModal.warning')}
        confirmText={t('labProcesses.deleteModal.confirmBtn')}
        loading={submitting}
        isBlocked={Boolean(
          deletingProcess && (deletingProcess._count?.prosthesisTypeAssignments || 0) > 0,
        )}
        blockedMessage={
          deletingProcess
            ? t('common.deleteBlocked.labProcess', {
                name: deletingProcess.name,
                count: deletingProcess._count?.prosthesisTypeAssignments || 0,
              })
            : undefined
        }
        dependencies={
          deletingProcess && (deletingProcess._count?.prosthesisTypeAssignments || 0) > 0
            ? [
                {
                  label: t('common.deleteBlocked.labProcessDepLabel'),
                  count: deletingProcess._count?.prosthesisTypeAssignments || 0,
                  items: ((deletingProcess as any).prosthesisTypeAssignments || [])
                    .map((a: any) => a?.prosthesisType?.name)
                    .filter(Boolean),
                },
              ]
            : undefined
        }
      />
    </div>
  );
};
