import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../core/context/AuthContext';
import { useToast } from '../../core/context/ToastContext';
import {
  doctorService,
  type DoctorListItem,
  type DoctorGroupListItem,
  type DoctorGroupDetail,
} from '../../services/doctor.service';
import api from '../../services/api';
import { SearchableSelect, SearchableSelectOption } from '../../components/common/SearchableSelect';
import { Tooltip } from '../../components/common/Tooltip';
import { DeleteConfirmationModal } from '../../components/common/DeleteConfirmationModal';
import { exportToCSV, type ExportColumnDef } from '../../core/utils/exportUtils';
import { getTodayDateString } from '../../core/utils/dateUtils';
import {
  PageHeader,
  KpiStatCard,
  BentoCard,
  SegmentedTabs,
  TableFilterBar,
  DataTableShell,
  ModalShell,
  StageBadge,
  IconWell,
  ActionWellButton,
  AlertBanner,
  EmptyState,
} from '../../components/ui';
import {
  Plus,
  Search,
  Building2,
  Mail,
  Phone,
  CheckCircle2,
  XCircle,
  Edit2,
  Trash2,
  Layers,
  Tag,
  UserPlus,
  UserMinus,
  Download,
  Users,
  Link as LinkIcon,
} from 'lucide-react';

const COUNTRY_DIALING_CODES: SearchableSelectOption[] = [
  { value: '+52', label: '+52' },
  { value: '+1', label: '+1' },
  { value: '+51', label: '+51' },
  { value: '+34', label: '+34' },
  { value: '+57', label: '+57' },
  { value: '+54', label: '+54' },
  { value: '+56', label: '+56' },
  { value: '+44', label: '+44' },
];

export const LabDoctorsPage: React.FC = () => {
  const { t } = useTranslation();
  const { user, isTenantAdmin } = useAuth();
  const { toast } = useToast();

  const isLabAdmin = Boolean(
    !isTenantAdmin &&
      user?.roles?.some((r) => {
        const lower = r.toLowerCase();
        return lower === 'lab admin' || lower === 'lab-admin';
      }),
  );

  // Active Main Tab
  const [activeTab, setActiveTab] = useState<'ALL_DOCTORS' | 'DOCTOR_LISTS'>('ALL_DOCTORS');

  // Doctor Directory Data
  const [doctors, setDoctors] = useState<DoctorListItem[]>([]);
  const [branches, setBranches] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [selectedBranchFilter, setSelectedBranchFilter] = useState('all');
  const [selectedStatusFilter, setSelectedStatusFilter] = useState('ALL');
  const [selectedTypeFilter, setSelectedTypeFilter] = useState('ALL');

  // Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Doctor Modals
  const [showCreateDoctorModal, setShowCreateDoctorModal] = useState(false);
  const [editingDoctor, setEditingDoctor] = useState<DoctorListItem | null>(null);
  const [deletingDoctor, setDeletingDoctor] = useState<DoctorListItem | null>(null);
  const [submittingDoctor, setSubmittingDoctor] = useState(false);

  // Doctor Form State
  const [doctorFormData, setDoctorFormData] = useState({
    name: '',
    clinicName: '',
    email: '',
    phoneCountryCode: '+52',
    phoneNumber: '',
    address: '',
    specialization: '',
  });

  // Doctor Groups / Lists Data
  const [doctorLists, setDoctorLists] = useState<DoctorGroupListItem[]>([]);
  const [loadingLists, setLoadingLists] = useState(false);
  const [showCreateGroupModal, setShowCreateGroupModal] = useState(false);
  const [editingGroup, setEditingGroup] = useState<DoctorGroupListItem | null>(null);
  const [deletingGroup, setDeletingGroup] = useState<DoctorGroupListItem | null>(null);
  const [submittingGroup, setSubmittingGroup] = useState(false);

  const [groupFormData, setGroupFormData] = useState({
    name: '',
    description: '',
  });

  // Doctor selection inside Create/Edit Group Modal
  const [selectableDoctors, setSelectableDoctors] = useState<DoctorListItem[]>([]);
  const [selectedGroupDoctorIds, setSelectedGroupDoctorIds] = useState<string[]>([]);
  const [groupDoctorSearch, setGroupDoctorSearch] = useState('');

  const loadSelectableDoctors = useCallback(async () => {
    try {
      const allDocs = await doctorService.getAll({
        branchId: selectedBranchFilter !== 'all' ? selectedBranchFilter : undefined,
        status: 'ACTIVE',
      });
      setSelectableDoctors(allDocs);
    } catch (err) {
      console.error(err);
    }
  }, [selectedBranchFilter]);

  const filteredGroupDoctors = useMemo(() => {
    const q = groupDoctorSearch.toLowerCase().trim();
    if (!q) return selectableDoctors;
    return selectableDoctors.filter(
      (d) =>
        d.name.toLowerCase().includes(q) ||
        (d.clinicName && d.clinicName.toLowerCase().includes(q)) ||
        (d.specialization && d.specialization.toLowerCase().includes(q)),
    );
  }, [selectableDoctors, groupDoctorSearch]);

  const toggleDoctorSelection = (doctorId: string) => {
    setSelectedGroupDoctorIds((prev) =>
      prev.includes(doctorId) ? prev.filter((id) => id !== doctorId) : [...prev, doctorId],
    );
  };

  const handleSelectAllGroupDoctors = () => {
    const allFilteredIds = filteredGroupDoctors.map((d) => d.id);
    setSelectedGroupDoctorIds((prev) => Array.from(new Set([...prev, ...allFilteredIds])));
  };

  const handleDeselectAllGroupDoctors = () => {
    const filteredIdsSet = new Set(filteredGroupDoctors.map((d) => d.id));
    setSelectedGroupDoctorIds((prev) => prev.filter((id) => !filteredIdsSet.has(id)));
  };

  // Manage Group Members Modal
  const [managingGroup, setManagingGroup] = useState<DoctorGroupDetail | null>(null);
  const [selectedDoctorToAdd, setSelectedDoctorToAdd] = useState('');
  const [updatingMembers, setUpdatingMembers] = useState(false);

  // Fetch Branches (for Tenant Admin)
  useEffect(() => {
    if (isTenantAdmin) {
      api
        .get('/branches', { params: { moduleKey: 'LAB' } })
        .then((res) => {
          const labBranches = res.data.filter(
            (b: any) => b.moduleKey === 'LAB' && b.status === 'ACTIVE',
          );
          setBranches(labBranches);
        })
        .catch(() => {});
    }
  }, [isTenantAdmin]);

  // Fetch Doctors
  const fetchDoctors = useCallback(async () => {
    try {
      setLoading(true);
      const data = await doctorService.getAll({
        branchId: selectedBranchFilter !== 'all' ? selectedBranchFilter : undefined,
        status: selectedStatusFilter !== 'ALL' ? selectedStatusFilter : undefined,
        type: selectedTypeFilter !== 'ALL' ? selectedTypeFilter : undefined,
        search: search.trim() || undefined,
      });
      setDoctors(data);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || err.message || t('labDoctors.alerts.createFailed'));
    } finally {
      setLoading(false);
    }
  }, [selectedBranchFilter, selectedStatusFilter, selectedTypeFilter, search, toast, t]);

  // Fetch Doctor Groups
  const fetchGroups = useCallback(async () => {
    try {
      setLoadingLists(true);
      const data = await doctorService.getAllLists(
        selectedBranchFilter !== 'all' ? selectedBranchFilter : undefined,
      );
      setDoctorLists(data);
    } catch (err: any) {
      console.error(err);
    } finally {
      setLoadingLists(false);
    }
  }, [selectedBranchFilter]);

  useEffect(() => {
    fetchDoctors();
  }, [fetchDoctors]);

  useEffect(() => {
    if (activeTab === 'DOCTOR_LISTS') {
      fetchGroups();
    }
  }, [activeTab, fetchGroups]);

  // Reset pagination on filter change
  useEffect(() => {
    setCurrentPage(1);
  }, [search, selectedBranchFilter, selectedStatusFilter, selectedTypeFilter]);

  // KPI Calculations
  const kpiStats = useMemo(() => {
    const total = doctors.length;
    const active = doctors.filter((d) => d.isActive).length;
    const local = doctors.filter((d) => d.type === 'LOCAL').length;
    const integrated = doctors.filter((d) => d.type === 'INTEGRATED').length;
    return { total, active, local, integrated };
  }, [doctors]);

  // Paginated Doctors
  const paginatedDoctors = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return doctors.slice(start, start + pageSize);
  }, [doctors, currentPage, pageSize]);

  // Branch Filter Options
  const branchOptions: SearchableSelectOption[] = useMemo(() => {
    return [
      { value: 'all', label: t('labDoctors.filterAllBranches') },
      ...branches.map((b) => ({
        value: b.id,
        label: `${b.name}${b.code ? ` (${b.code})` : ''}`,
      })),
    ];
  }, [branches, t]);

  const statusOptions: SearchableSelectOption[] = useMemo(
    () => [
      { value: 'ALL', label: t('labDoctors.filterAllStatus') },
      { value: 'ACTIVE', label: t('labDoctors.filterStatusActive') },
      { value: 'INACTIVE', label: t('labDoctors.filterStatusInactive') },
    ],
    [t],
  );

  const typeOptions: SearchableSelectOption[] = useMemo(
    () => [
      { value: 'ALL', label: t('labDoctors.filterAllTypes') },
      { value: 'LOCAL', label: t('labDoctors.filterTypeLocal') },
      { value: 'INTEGRATED', label: t('labDoctors.filterTypeIntegrated') },
    ],
    [t],
  );

  // Export Doctors to CSV
  const handleExportDoctors = () => {
    if (doctors.length === 0) {
      toast.error(t('exportDoctors.noRecordsToast', 'No doctors available to export'));
      return;
    }

    const columns: ExportColumnDef<DoctorListItem>[] = [
      {
        header: t('exportDoctors.doctorName', 'Doctor Name'),
        accessor: (doc) => doc.name || '',
      },
      {
        header: t('exportDoctors.clinicPractice', 'Clinic / Practice'),
        accessor: (doc) => doc.clinicName || doc.branch?.name || '',
      },
      {
        header: t('exportDoctors.email', 'Email'),
        accessor: (doc) => doc.email || '',
      },
      {
        header: t('exportDoctors.phone', 'Phone'),
        accessor: (doc) => doc.phone || '',
      },
      {
        header: t('exportDoctors.specialization', 'Specialization'),
        accessor: (doc) => doc.specialization || '',
      },
      {
        header: t('exportDoctors.address', 'Address'),
        accessor: (doc) => doc.address || '',
      },
    ];

    const todayStr = getTodayDateString();
    const filename = `doctors_lab_${todayStr}`;
    const exported = exportToCSV(filename, columns, doctors);

    if (exported) {
      toast.success(
        t('exportDoctors.successToast', {
          count: doctors.length,
          defaultValue: `Exported ${doctors.length} doctor records successfully`,
        }),
      );
    }
  };

  // Doctor Form Handlers
  const handleOpenCreateDoctor = () => {
    setDoctorFormData({
      name: '',
      clinicName: '',
      email: '',
      phoneCountryCode: '+52',
      phoneNumber: '',
      address: '',
      specialization: '',
    });
    setShowCreateDoctorModal(true);
  };

  const handleOpenEditDoctor = (doctor: DoctorListItem) => {
    setEditingDoctor(doctor);
    let code = '+52';
    let rawPhone = doctor.phone || '';

    for (const item of COUNTRY_DIALING_CODES) {
      if (rawPhone.startsWith(item.value)) {
        code = item.value;
        rawPhone = rawPhone.substring(item.value.length).trim();
        break;
      }
    }

    setDoctorFormData({
      name: doctor.name,
      clinicName: doctor.clinicName || '',
      email: doctor.email || '',
      phoneCountryCode: code,
      phoneNumber: rawPhone,
      address: doctor.address || '',
      specialization: doctor.specialization || '',
    });
  };

  const handleSaveDoctor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!doctorFormData.name.trim()) return;

    const fullPhone = doctorFormData.phoneNumber.trim()
      ? `${doctorFormData.phoneCountryCode} ${doctorFormData.phoneNumber.trim()}`
      : undefined;

    setSubmittingDoctor(true);
    try {
      if (editingDoctor) {
        await doctorService.update(editingDoctor.id, {
          name: doctorFormData.name.trim(),
          clinicName: doctorFormData.clinicName.trim() || undefined,
          email: doctorFormData.email.trim() || undefined,
          phone: fullPhone,
          address: doctorFormData.address.trim() || undefined,
          specialization: doctorFormData.specialization.trim() || undefined,
        });
        toast.success(t('labDoctors.alerts.updateSuccess', { name: doctorFormData.name }));
        setEditingDoctor(null);
      } else {
        await doctorService.create({
          name: doctorFormData.name.trim(),
          clinicName: doctorFormData.clinicName.trim() || undefined,
          email: doctorFormData.email.trim() || undefined,
          phone: fullPhone,
          address: doctorFormData.address.trim() || undefined,
          specialization: doctorFormData.specialization.trim() || undefined,
          type: 'LOCAL',
        });
        toast.success(t('labDoctors.alerts.createSuccess', { name: doctorFormData.name }));
        setShowCreateDoctorModal(false);
      }
      fetchDoctors();
    } catch (err: any) {
      const msg = err?.response?.data?.message || err.message;
      toast.error(
        msg,
        editingDoctor ? t('labDoctors.alerts.updateFailed') : t('labDoctors.alerts.createFailed'),
      );
    } finally {
      setSubmittingDoctor(false);
    }
  };

  const handleToggleDoctorStatus = async (doctor: DoctorListItem) => {
    try {
      await doctorService.update(doctor.id, {
        isActive: !doctor.isActive,
      });
      toast.success(t('labDoctors.alerts.statusSuccess'));
      fetchDoctors();
    } catch (err: any) {
      toast.error(
        err?.response?.data?.message || err.message || t('labDoctors.alerts.statusFailed'),
      );
    }
  };

  const handleDeleteDoctor = async () => {
    if (!deletingDoctor) return;
    setSubmittingDoctor(true);
    try {
      await doctorService.delete(deletingDoctor.id);
      toast.success(t('labDoctors.alerts.deleteSuccess'));
      setDeletingDoctor(null);
      fetchDoctors();
    } finally {
      setSubmittingDoctor(false);
    }
  };

  // Group Handlers
  const handleOpenCreateGroup = () => {
    setGroupFormData({ name: '', description: '' });
    setSelectedGroupDoctorIds([]);
    setGroupDoctorSearch('');
    loadSelectableDoctors();
    setShowCreateGroupModal(true);
  };

  const handleOpenEditGroup = async (group: DoctorGroupListItem) => {
    setEditingGroup(group);
    setGroupFormData({
      name: group.name,
      description: group.description || '',
    });
    setGroupDoctorSearch('');
    loadSelectableDoctors();
    try {
      const detail = await doctorService.getListById(group.id);
      setSelectedGroupDoctorIds(detail.members.map((m) => m.doctor.id));
    } catch {
      setSelectedGroupDoctorIds([]);
    }
  };

  const handleSaveGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!groupFormData.name.trim()) return;

    setSubmittingGroup(true);
    try {
      if (editingGroup) {
        await doctorService.updateList(editingGroup.id, {
          name: groupFormData.name.trim(),
          description: groupFormData.description.trim() || undefined,
          doctorIds: selectedGroupDoctorIds,
        });
        toast.success(t('labDoctors.alerts.updateGroupSuccess'));
        setEditingGroup(null);
      } else {
        await doctorService.createList({
          name: groupFormData.name.trim(),
          description: groupFormData.description.trim() || undefined,
          branchId: selectedBranchFilter !== 'all' ? selectedBranchFilter : undefined,
          doctorIds: selectedGroupDoctorIds,
        });
        toast.success(t('labDoctors.alerts.createGroupSuccess', { name: groupFormData.name }));
        setShowCreateGroupModal(false);
      }
      fetchGroups();
    } catch (err: any) {
      const msg = err?.response?.data?.message || err.message;
      toast.error(
        msg,
        editingGroup
          ? t('labDoctors.alerts.updateGroupFailed')
          : t('labDoctors.alerts.createGroupFailed'),
      );
    } finally {
      setSubmittingGroup(false);
    }
  };

  const handleDeleteGroup = async () => {
    if (!deletingGroup) return;
    setSubmittingGroup(true);
    try {
      await doctorService.deleteList(deletingGroup.id);
      toast.success(t('labDoctors.alerts.deleteGroupSuccess'));
      setDeletingGroup(null);
      fetchGroups();
    } catch (err: any) {
      toast.error(
        err?.response?.data?.message || err.message || t('labDoctors.alerts.deleteGroupFailed'),
      );
    } finally {
      setSubmittingGroup(false);
    }
  };

  // Group Members Handlers
  const handleOpenManageMembers = async (group: DoctorGroupListItem) => {
    try {
      const detail = await doctorService.getListById(group.id);
      setManagingGroup(detail);
      setSelectedDoctorToAdd('');
    } catch (err: any) {
      toast.error(err.message || t('labDoctors.alerts.createFailed'));
    }
  };

  const handleAddMemberToGroup = async () => {
    if (!managingGroup || !selectedDoctorToAdd) return;
    setUpdatingMembers(true);
    try {
      const updated = await doctorService.addListMembers(managingGroup.id, [selectedDoctorToAdd]);
      setManagingGroup(updated);
      setSelectedDoctorToAdd('');
      toast.success(t('labDoctors.alerts.addMemberSuccess'));
      fetchGroups();
    } catch (err: any) {
      toast.error(
        err?.response?.data?.message || err.message || t('labDoctors.alerts.addMemberFailed'),
      );
    } finally {
      setUpdatingMembers(false);
    }
  };

  const handleRemoveMemberFromGroup = async (doctorId: string) => {
    if (!managingGroup) return;
    setUpdatingMembers(true);
    try {
      await doctorService.removeListMember(managingGroup.id, doctorId);
      setManagingGroup((prev) =>
        prev
          ? {
              ...prev,
              members: prev.members.filter((m) => m.doctor.id !== doctorId),
              _count: { members: Math.max(0, prev._count.members - 1) },
            }
          : null,
      );
      toast.success(t('labDoctors.alerts.removeMemberSuccess'));
      fetchGroups();
    } catch (err: any) {
      toast.error(
        err?.response?.data?.message || err.message || t('labDoctors.alerts.removeMemberFailed'),
      );
    } finally {
      setUpdatingMembers(false);
    }
  };

  // Available Doctors to Add to Group
  const availableDoctorsToAdd: SearchableSelectOption[] = useMemo(() => {
    if (!managingGroup) return [];
    const memberIds = new Set(managingGroup.members.map((m) => m.doctor.id));
    return doctors
      .filter((d) => !memberIds.has(d.id))
      .map((d) => ({
        value: d.id,
        label: `${d.name}${d.clinicName ? ` — ${d.clinicName}` : ''} (${
          d.type === 'LOCAL' ? t('labDoctors.typeLocal') : t('labDoctors.typeIntegrated')
        })`,
      }));
  }, [doctors, managingGroup, t]);

  return (
    <div className="flex flex-col gap-5">
      {/* ─── Header & Top Actions ────────────────────────── */}
      <PageHeader
        title={t('labDoctors.pageTitle')}
        subtitle={t('labDoctors.pageDesc')}
        leadingIcon={<IconWell icon="stethoscope" variant="blue" size="lg" />}
        onRefresh={() => (activeTab === 'ALL_DOCTORS' ? fetchDoctors() : fetchGroups())}
        refreshing={loading || loadingLists}
        actions={
          <div className="flex flex-wrap items-center gap-2.5">
            {activeTab === 'ALL_DOCTORS' && (
              <button
                type="button"
                className="ui-btn-secondary w-full sm:w-auto"
                onClick={handleExportDoctors}
                disabled={loading || doctors.length === 0}
                title={t('exportDoctors.exportBtn', 'Export CSV')}
              >
                <Download size={15} />
                <span>{t('exportDoctors.exportBtn', 'Export CSV')}</span>
              </button>
            )}

            {isLabAdmin && activeTab === 'ALL_DOCTORS' && (
              <button
                type="button"
                className="ui-btn-primary w-full sm:w-auto"
                onClick={handleOpenCreateDoctor}
              >
                <Plus size={16} />
                <span>{t('labDoctors.addDoctor')}</span>
              </button>
            )}

            {activeTab === 'DOCTOR_LISTS' && (
              <button
                type="button"
                className="ui-btn-primary w-full sm:w-auto"
                onClick={handleOpenCreateGroup}
              >
                <Plus size={16} />
                <span>{t('labDoctors.createGroup')}</span>
              </button>
            )}
          </div>
        }
      />

      {/* Tenant Admin notice */}
      {isTenantAdmin && activeTab === 'ALL_DOCTORS' && (
        <AlertBanner
          variant="blue"
          icon="verified_user"
          message={t('labDoctors.tenantAdminCreationNotice')}
        />
      )}

      {/* ─── KPI Summary Cards ───────────────────────────── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiStatCard
          label={t('labDoctors.kpiTotalDoctors')}
          value={kpiStats.total}
          icon="stethoscope"
          variant="blue"
          onClick={() => {
            setActiveTab('ALL_DOCTORS');
            setSelectedStatusFilter('ALL');
            setSelectedTypeFilter('ALL');
          }}
        />
        <KpiStatCard
          label={t('labDoctors.kpiActiveDoctors')}
          value={kpiStats.active}
          icon="check_circle"
          variant="emerald"
          onClick={() => {
            setActiveTab('ALL_DOCTORS');
            setSelectedStatusFilter('ACTIVE');
          }}
        />
        <KpiStatCard
          label={t('labDoctors.kpiLocalDoctors')}
          value={kpiStats.local}
          icon="sell"
          variant="amber"
          onClick={() => {
            setActiveTab('ALL_DOCTORS');
            setSelectedTypeFilter('LOCAL');
          }}
        />
        <KpiStatCard
          label={t('labDoctors.kpiIntegratedDoctors')}
          value={kpiStats.integrated}
          icon="link"
          variant="violet"
          onClick={() => {
            setActiveTab('ALL_DOCTORS');
            setSelectedTypeFilter('INTEGRATED');
          }}
        />
      </div>

      {/* ─── Main Tabs Navigation ────────────────────────── */}
      <SegmentedTabs<'ALL_DOCTORS' | 'DOCTOR_LISTS'>
        value={activeTab}
        onChange={setActiveTab}
        items={[
          {
            key: 'ALL_DOCTORS',
            label: t('labDoctors.tabAllDoctors'),
            icon: 'stethoscope',
            count: doctors.length,
            countVariant: 'blue',
          },
          {
            key: 'DOCTOR_LISTS',
            label: t('labDoctors.tabDoctorLists'),
            icon: <Layers size={14} />,
            count: doctorLists.length,
            countVariant: 'violet',
          },
        ]}
      />

      {/* ─── TAB 1: DOCTOR DIRECTORY ──────────────────────── */}
      {activeTab === 'ALL_DOCTORS' && (
        <div className="flex flex-col gap-4">
          <TableFilterBar
            searchValue={search}
            onSearchChange={setSearch}
            searchPlaceholder={t('labDoctors.searchPlaceholder')}
            dropdownFilters={
              <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
                {isTenantAdmin && (
                  <div className="w-full sm:w-[200px]">
                    <SearchableSelect
                      options={branchOptions}
                      value={selectedBranchFilter}
                      onChange={setSelectedBranchFilter}
                      placeholder={t('labDoctors.filterAllBranches')}
                      icon={<Building2 size={14} />}
                    />
                  </div>
                )}

                <div className="w-full sm:w-[165px]">
                  <SearchableSelect
                    options={statusOptions}
                    value={selectedStatusFilter}
                    onChange={setSelectedStatusFilter}
                    placeholder={t('labDoctors.filterAllStatus')}
                  />
                </div>

                <div className="w-full sm:w-[175px]">
                  <SearchableSelect
                    options={typeOptions}
                    value={selectedTypeFilter}
                    onChange={setSelectedTypeFilter}
                    placeholder={t('labDoctors.filterAllTypes')}
                    icon={<Tag size={14} />}
                  />
                </div>
              </div>
            }
          />

          <DataTableShell
            loading={loading}
            isEmpty={!loading && paginatedDoctors.length === 0}
            tableBreakpoint="lg"
            emptyState={{
              icon: 'stethoscope',
              title: t('labDoctors.emptyTitle'),
              description: isTenantAdmin
                ? t('labDoctors.emptyTenantAdminDesc')
                : t('labDoctors.emptyDesc'),
              action: isLabAdmin ? (
                <button
                  type="button"
                  className="ui-btn-primary"
                  onClick={handleOpenCreateDoctor}
                >
                  <Plus size={15} />
                  <span>{t('labDoctors.emptyAction')}</span>
                </button>
              ) : undefined,
            }}
            pagination={
              doctors.length > 0
                ? {
                    currentPage,
                    totalPages: Math.ceil(doctors.length / pageSize) || 1,
                    totalItems: doctors.length,
                    pageSize,
                    pageSizeOptions: [10, 25, 50, 100],
                    onPageChange: setCurrentPage,
                    onPageSizeChange: (sz) => {
                      setPageSize(sz);
                      setCurrentPage(1);
                    },
                  }
                : undefined
            }
            mobileCards={paginatedDoctors.map((doc) => (
              <div
                key={doc.id}
                className="p-4 flex flex-col gap-3 bg-light-surface"
              >
                <div className="flex items-start justify-between gap-2.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-lg bg-stage-blue-bg text-stage-blue-text flex items-center justify-center font-bold text-[13.5px] shrink-0">
                      {doc.name.charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <div className="font-bold text-[14px] text-light-on-surface truncate">
                        {doc.name}
                      </div>
                      {doc.specialization && (
                        <div className="text-[11.5px] text-light-on-surface-variant truncate">
                          {doc.specialization}
                        </div>
                      )}
                    </div>
                  </div>
                  <StageBadge variant={doc.isActive ? 'emerald' : 'slate'} size="sm" showDot>
                    {doc.isActive
                      ? t('labDoctors.filterStatusActive')
                      : t('labDoctors.filterStatusInactive')}
                  </StageBadge>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <StageBadge variant={doc.type === 'LOCAL' ? 'emerald' : 'violet'} size="sm">
                    {doc.type === 'LOCAL'
                      ? t('labDoctors.typeLocal')
                      : t('labDoctors.typeIntegrated')}
                  </StageBadge>
                  {doc.clinicName && (
                    <span className="inline-flex items-center gap-1 text-[12px] text-light-on-surface">
                      <Building2 size={12} className="opacity-65" />
                      {doc.clinicName}
                    </span>
                  )}
                  {isTenantAdmin && doc.branch && (
                    <StageBadge variant="slate" size="sm">
                      {doc.branch.name}
                    </StageBadge>
                  )}
                </div>

                {(doc.email || doc.phone) && (
                  <div className="flex flex-wrap gap-3 text-[12px] text-light-on-surface-variant">
                    {doc.email && (
                      <span className="inline-flex items-center gap-1">
                        <Mail size={12} />
                        {doc.email}
                      </span>
                    )}
                    {doc.phone && (
                      <span className="inline-flex items-center gap-1">
                        <Phone size={12} />
                        {doc.phone}
                      </span>
                    )}
                  </div>
                )}

                {doc.listMembers && doc.listMembers.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {doc.listMembers.map((m) => (
                      <span
                        key={m.doctorList.id}
                        className="text-[10.5px] font-semibold px-2 py-0.5 rounded bg-light-surface-container-low border border-hairline-border text-light-on-surface-variant"
                      >
                        {m.doctorList.name}
                      </span>
                    ))}
                  </div>
                )}

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-hairline-border">
                  <ActionWellButton
                    icon={doc.isActive ? <CheckCircle2 size={15} /> : <XCircle size={15} />}
                    label={
                      doc.isActive
                        ? t('labDoctors.statusToggleActive')
                        : t('labDoctors.statusToggleInactive')
                    }
                    variant={doc.isActive ? 'emerald' : 'slate'}
                    onClick={() => handleToggleDoctorStatus(doc)}
                    className="!min-h-[40px] !min-w-[40px]"
                  />
                  <ActionWellButton
                    icon={<Edit2 size={15} />}
                    label={t('labDoctors.editDoctor')}
                    variant="blue"
                    onClick={() => handleOpenEditDoctor(doc)}
                    className="!min-h-[40px] !min-w-[40px]"
                  />
                  {isTenantAdmin && (
                    <ActionWellButton
                      icon={<Trash2 size={15} />}
                      label={t('labDoctors.deleteDoctor')}
                      variant="rose"
                      onClick={() => setDeletingDoctor(doc)}
                      className="!min-h-[40px] !min-w-[40px]"
                    />
                  )}
                </div>
              </div>
            ))}
          >
            <table className="ui-data-table w-full min-w-[780px] border-collapse">
              <thead>
                <tr className="bg-slate-well border-b border-hairline-border text-left">
                  <th className="px-4 py-3 font-label text-label-sm font-bold uppercase tracking-wider text-light-on-surface-variant whitespace-nowrap">
                    {t('labDoctors.colDoctor')}
                  </th>
                  <th className="px-4 py-3 font-label text-label-sm font-bold uppercase tracking-wider text-light-on-surface-variant whitespace-nowrap">
                    {t('labDoctors.colClinic')}
                  </th>
                  <th className="px-4 py-3 font-label text-label-sm font-bold uppercase tracking-wider text-light-on-surface-variant whitespace-nowrap">
                    {t('labDoctors.colType')}
                  </th>
                  <th className="px-4 py-3 font-label text-label-sm font-bold uppercase tracking-wider text-light-on-surface-variant whitespace-nowrap">
                    {t('labDoctors.colContact')}
                  </th>
                  {isTenantAdmin && (
                    <th className="px-4 py-3 font-label text-label-sm font-bold uppercase tracking-wider text-light-on-surface-variant whitespace-nowrap">
                      {t('labDoctors.colBranch')}
                    </th>
                  )}
                  <th className="px-4 py-3 font-label text-label-sm font-bold uppercase tracking-wider text-light-on-surface-variant whitespace-nowrap">
                    {t('labDoctors.colStatus')}
                  </th>
                  <th className="px-4 py-3 text-right font-label text-label-sm font-bold uppercase tracking-wider text-light-on-surface-variant whitespace-nowrap">
                    {t('labDoctors.colActions')}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline-border bg-light-surface">
                {paginatedDoctors.map((doc) => (
                  <tr
                    key={doc.id}
                    className="hover:bg-light-surface-container-low transition-colors"
                  >
                    <td className="px-4 py-3.5 align-middle">
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-lg bg-stage-blue-bg text-stage-blue-text flex items-center justify-center font-bold text-[13px] shrink-0">
                            {doc.name.charAt(0).toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <div className="font-bold text-[13px] text-light-on-surface">
                              {doc.name}
                            </div>
                            {doc.specialization && (
                              <div className="text-[11px] text-light-on-surface-variant">
                                {doc.specialization}
                              </div>
                            )}
                            {doc.listMembers && doc.listMembers.length > 0 && (
                              <div className="flex flex-wrap gap-1 mt-1">
                                {doc.listMembers.map((m) => (
                                  <span
                                    key={m.doctorList.id}
                                    className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-light-surface-container-low border border-hairline-border text-light-on-surface-variant"
                                  >
                                    {m.doctorList.name}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>
                      </td>

                      <td className="px-4 py-3.5 align-middle text-[13px] text-light-on-surface">
                        {doc.clinicName ? (
                          <div className="flex items-center gap-1.5">
                            <Building2 size={13} className="text-light-on-surface-variant shrink-0" />
                            <span className="font-medium">{doc.clinicName}</span>
                          </div>
                        ) : (
                          <span className="text-light-on-surface-variant/60">—</span>
                        )}
                      </td>

                      <td className="px-4 py-3.5 align-middle">
                        <StageBadge
                          variant={doc.type === 'LOCAL' ? 'emerald' : 'violet'}
                          size="sm"
                          showDot={doc.type === 'LOCAL'}
                        >
                          {doc.type === 'LOCAL' ? (
                            t('labDoctors.typeLocal')
                          ) : (
                            <span className="inline-flex items-center gap-1">
                              <LinkIcon size={11} />
                              <span>{t('labDoctors.typeIntegrated')}</span>
                            </span>
                          )}
                        </StageBadge>
                      </td>

                      <td className="px-4 py-3.5 align-middle text-[12px] text-light-on-surface-variant">
                        <div className="flex flex-col gap-0.5">
                          {doc.email && (
                            <div className="flex items-center gap-1.5">
                              <Mail size={12} className="opacity-65 shrink-0" />
                              <span>{doc.email}</span>
                            </div>
                          )}
                          {doc.phone && (
                            <div className="flex items-center gap-1.5">
                              <Phone size={12} className="opacity-65 shrink-0" />
                              <span>{doc.phone}</span>
                            </div>
                          )}
                          {!doc.email && !doc.phone && (
                            <span className="opacity-50">—</span>
                          )}
                        </div>
                      </td>

                      {isTenantAdmin && (
                        <td className="px-4 py-3.5 align-middle">
                          {doc.branch ? (
                            <StageBadge variant="slate" size="sm">
                              {doc.branch.name}
                              {doc.branch.code ? ` (${doc.branch.code})` : ''}
                            </StageBadge>
                          ) : (
                            <span className="text-light-on-surface-variant/60">—</span>
                          )}
                        </td>
                      )}

                      <td className="px-4 py-3.5 align-middle">
                        <StageBadge variant={doc.isActive ? 'emerald' : 'slate'} size="sm" showDot>
                          {doc.isActive
                            ? t('labDoctors.filterStatusActive')
                            : t('labDoctors.filterStatusInactive')}
                        </StageBadge>
                      </td>

                      <td className="px-4 py-3.5 align-middle text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <Tooltip
                            content={
                              doc.isActive
                                ? t('labDoctors.statusToggleActive')
                                : t('labDoctors.statusToggleInactive')
                            }
                          >
                            <ActionWellButton
                              icon={doc.isActive ? <CheckCircle2 size={14} /> : <XCircle size={14} />}
                              label={
                                doc.isActive
                                  ? t('labDoctors.statusToggleActive')
                                  : t('labDoctors.statusToggleInactive')
                              }
                              variant={doc.isActive ? 'emerald' : 'slate'}
                              onClick={() => handleToggleDoctorStatus(doc)}
                            />
                          </Tooltip>

                          <Tooltip content={t('labDoctors.editDoctor')}>
                            <ActionWellButton
                              icon={<Edit2 size={14} />}
                              label={t('labDoctors.editDoctor')}
                              variant="blue"
                              onClick={() => handleOpenEditDoctor(doc)}
                            />
                          </Tooltip>

                          {isTenantAdmin && (
                            <Tooltip content={t('labDoctors.deleteDoctor')}>
                              <ActionWellButton
                                icon={<Trash2 size={14} />}
                                label={t('labDoctors.deleteDoctor')}
                                variant="rose"
                                onClick={() => setDeletingDoctor(doc)}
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
      )}

      {/* ─── TAB 2: DOCTOR GROUPS & LISTS ─────────────────── */}
      {activeTab === 'DOCTOR_LISTS' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {loadingLists ? (
            <BentoCard padding="lg" radius="xl" className="col-span-full text-center py-12">
              <div className="inline-flex items-center gap-2 text-light-on-surface-variant text-[13.5px]">
                <span>{t('common.loading')}</span>
              </div>
            </BentoCard>
          ) : doctorLists.length === 0 ? (
            <BentoCard padding="lg" radius="xl" className="col-span-full">
              <EmptyState
                icon={<Layers size={24} />}
                title={t('labDoctors.emptyGroupsTitle')}
                description={t('labDoctors.emptyGroupsDesc')}
                action={
                  <button
                    type="button"
                    className="ui-btn-primary"
                    onClick={handleOpenCreateGroup}
                  >
                    <Plus size={15} />
                    <span>{t('labDoctors.createGroup')}</span>
                  </button>
                }
              />
            </BentoCard>
          ) : (
            doctorLists.map((list) => (
              <BentoCard
                key={list.id}
                padding="md"
                radius="xl"
                className="flex flex-col justify-between gap-4 hover:shadow-md transition-all"
              >
                <div>
                  <div className="flex items-start justify-between gap-3 mb-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <IconWell icon={<Layers size={16} />} variant="blue" size="sm" />
                      <h3 className="text-[15px] font-bold text-light-on-surface m-0 truncate">
                        {list.name}
                      </h3>
                    </div>

                    <StageBadge variant="slate" size="sm" mono>
                      {t('labDoctors.groupMembersCount', { count: list._count.members })}
                    </StageBadge>
                  </div>

                  <p className="text-[12.5px] text-light-on-surface-variant m-0 leading-relaxed min-h-[36px]">
                    {list.description || <span className="opacity-50">—</span>}
                  </p>

                  {list.members && list.members.length > 0 && (
                    <div className="mt-3 flex flex-wrap items-center gap-1.5">
                      {list.members.map((m, idx) => (
                        <span
                          key={idx}
                          className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-light-surface-container-low text-light-on-surface-variant border border-hairline-border"
                        >
                          {m.doctor.name}
                        </span>
                      ))}
                      {list._count.members > 5 && (
                        <span className="text-[11px] font-semibold text-light-on-surface-variant">
                          +{list._count.members - 5}
                        </span>
                      )}
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between pt-3 border-t border-hairline-border gap-2">
                  <button
                    type="button"
                    className="ui-btn-secondary !min-h-[36px] !px-3 !py-1.5 text-[12px]"
                    onClick={() => handleOpenManageMembers(list)}
                  >
                    <Users size={13} />
                    <span>{t('labDoctors.manageMembers')}</span>
                  </button>

                  <div className="flex items-center gap-1.5">
                    <Tooltip content={t('labDoctors.editGroup')}>
                      <ActionWellButton
                        icon={<Edit2 size={13} />}
                        label={t('labDoctors.editGroup')}
                        variant="blue"
                        onClick={() => handleOpenEditGroup(list)}
                      />
                    </Tooltip>

                    <Tooltip content={t('labDoctors.deleteGroup')}>
                      <ActionWellButton
                        icon={<Trash2 size={13} />}
                        label={t('labDoctors.deleteGroup')}
                        variant="rose"
                        onClick={() => setDeletingGroup(list)}
                      />
                    </Tooltip>
                  </div>
                </div>
              </BentoCard>
            ))
          )}
        </div>
      )}

      {/* ─── MODAL: CREATE / EDIT DOCTOR ──────────────────── */}
      <ModalShell
        isOpen={showCreateDoctorModal || Boolean(editingDoctor)}
        onClose={() => {
          if (submittingDoctor) return;
          setShowCreateDoctorModal(false);
          setEditingDoctor(null);
        }}
        title={
          editingDoctor ? t('labDoctors.editModal.title') : t('labDoctors.createModal.title')
        }
        subtitle={
          editingDoctor
            ? t('labDoctors.editModal.subtitle')
            : t('labDoctors.createModal.subtitle')
        }
        icon="stethoscope"
        iconVariant="blue"
        size="md"
        zIndex={1100}
        disableClose={submittingDoctor}
        footer={
          <div className="flex flex-col-reverse sm:flex-row w-full justify-end gap-2.5">
            <button
              type="button"
              className="ui-btn-secondary w-full sm:w-auto"
              onClick={() => {
                setShowCreateDoctorModal(false);
                setEditingDoctor(null);
              }}
              disabled={submittingDoctor}
            >
              {editingDoctor
                ? t('labDoctors.editModal.cancelBtn')
                : t('labDoctors.createModal.cancelBtn')}
            </button>
            <button
              type="submit"
              form="lab-doctor-form"
              className="ui-btn-primary w-full sm:w-auto"
              disabled={submittingDoctor || !doctorFormData.name.trim()}
            >
              {submittingDoctor
                ? t('common.loading')
                : editingDoctor
                  ? t('labDoctors.editModal.submitBtn')
                  : t('labDoctors.createModal.submitBtn')}
            </button>
          </div>
        }
      >
        <form
          id="lab-doctor-form"
          onSubmit={handleSaveDoctor}
          className="flex flex-col gap-3.5"
        >
          {!editingDoctor && (
            <AlertBanner
              variant="emerald"
              icon="auto_awesome"
              message={t('labDoctors.createModal.typeLocalNotice')}
            />
          )}

          {/* Doctor Name */}
          <div className="flex flex-col gap-1.5">
            <label className="text-[12.5px] font-semibold text-light-on-surface">
              {t('labDoctors.createModal.nameLabel')} <span className="text-stage-rose-text">*</span>
            </label>
            <input
              type="text"
              required
              className="ui-input"
              placeholder={!editingDoctor ? t('labDoctors.createModal.namePlaceholder') : undefined}
              value={doctorFormData.name}
              onChange={(e) => setDoctorFormData({ ...doctorFormData, name: e.target.value })}
            />
          </div>

          {/* Clinic Name */}
          <div className="flex flex-col gap-1.5">
            <label className="text-[12.5px] font-semibold text-light-on-surface">
              {t('labDoctors.createModal.clinicLabel')}
            </label>
            <input
              type="text"
              className="ui-input"
              placeholder={!editingDoctor ? t('labDoctors.createModal.clinicPlaceholder') : undefined}
              value={doctorFormData.clinicName}
              onChange={(e) => setDoctorFormData({ ...doctorFormData, clinicName: e.target.value })}
            />
          </div>

          {/* Specialization */}
          <div className="flex flex-col gap-1.5">
            <label className="text-[12.5px] font-semibold text-light-on-surface">
              {t('labDoctors.createModal.specializationLabel')}
            </label>
            <input
              type="text"
              className="ui-input"
              placeholder={
                !editingDoctor ? t('labDoctors.createModal.specializationPlaceholder') : undefined
              }
              value={doctorFormData.specialization}
              onChange={(e) =>
                setDoctorFormData({ ...doctorFormData, specialization: e.target.value })
              }
            />
          </div>

          {/* Email */}
          <div className="flex flex-col gap-1.5">
            <label className="text-[12.5px] font-semibold text-light-on-surface">
              {t('labDoctors.createModal.emailLabel')}
            </label>
            <input
              type="email"
              className="ui-input"
              placeholder={!editingDoctor ? t('labDoctors.createModal.emailPlaceholder') : undefined}
              value={doctorFormData.email}
              onChange={(e) => setDoctorFormData({ ...doctorFormData, email: e.target.value })}
            />
          </div>

          {/* Phone with Rule-6 Country Code */}
          <div className="flex flex-col gap-1.5">
            <label className="text-[12.5px] font-semibold text-light-on-surface">
              {t('labDoctors.createModal.phoneLabel')}
            </label>
            <div className="flex gap-2 items-center">
              <div className="w-[90px] shrink-0">
                <SearchableSelect
                  options={COUNTRY_DIALING_CODES}
                  value={doctorFormData.phoneCountryCode}
                  onChange={(val) =>
                    setDoctorFormData({ ...doctorFormData, phoneCountryCode: val })
                  }
                />
              </div>
              <input
                type="tel"
                className="ui-input flex-1 min-w-0"
                placeholder={!editingDoctor ? t('labDoctors.createModal.phonePlaceholder') : undefined}
                value={doctorFormData.phoneNumber}
                onChange={(e) =>
                  setDoctorFormData({ ...doctorFormData, phoneNumber: e.target.value })
                }
              />
            </div>
          </div>

          {/* Address */}
          <div className="flex flex-col gap-1.5">
            <label className="text-[12.5px] font-semibold text-light-on-surface">
              {t('labDoctors.createModal.addressLabel')}
            </label>
            <textarea
              className="ui-textarea min-h-[68px]"
              rows={2}
              placeholder={
                !editingDoctor ? t('labDoctors.createModal.addressPlaceholder') : undefined
              }
              value={doctorFormData.address}
              onChange={(e) => setDoctorFormData({ ...doctorFormData, address: e.target.value })}
            />
          </div>
        </form>
      </ModalShell>

      {/* ─── MODAL: DELETE DOCTOR ─────────────────────────── */}
      <DeleteConfirmationModal
        isOpen={Boolean(deletingDoctor)}
        onClose={() => !submittingDoctor && setDeletingDoctor(null)}
        onConfirm={handleDeleteDoctor}
        title={t('labDoctors.deleteModal.title')}
        entityName={deletingDoctor?.name}
        message={t('labDoctors.deleteModal.confirm', { name: deletingDoctor?.name || '' })}
        warning={t('labDoctors.deleteModal.warning')}
        confirmText={t('labDoctors.deleteModal.confirmBtn')}
        loading={submittingDoctor}
        isBlocked={Boolean(deletingDoctor && (deletingDoctor._count?.workOrders || 0) > 0)}
        blockedMessage={
          deletingDoctor
            ? t('common.deleteBlocked.labDoctor', {
                name: deletingDoctor.name,
                count: deletingDoctor._count?.workOrders || 0,
              })
            : undefined
        }
        dependencies={
          deletingDoctor && (deletingDoctor._count?.workOrders || 0) > 0
            ? [
                {
                  label: t('common.deleteBlocked.labDoctorDepLabel'),
                  count: deletingDoctor._count?.workOrders || 0,
                },
              ]
            : undefined
        }
      />

      {/* ─── MODAL: CREATE / EDIT DOCTOR GROUP ─────────────── */}
      <ModalShell
        isOpen={showCreateGroupModal || Boolean(editingGroup)}
        onClose={() => {
          if (submittingGroup) return;
          setShowCreateGroupModal(false);
          setEditingGroup(null);
        }}
        title={
          editingGroup
            ? t('labDoctors.editGroupModal.title')
            : t('labDoctors.createGroupModal.title')
        }
        subtitle={
          editingGroup
            ? t('labDoctors.editGroupModal.subtitle')
            : t('labDoctors.createGroupModal.subtitle')
        }
        icon={<Layers size={18} />}
        iconVariant="violet"
        size="md"
        zIndex={1100}
        disableClose={submittingGroup}
        footer={
          <div className="flex flex-col-reverse sm:flex-row w-full justify-end gap-2.5">
            <button
              type="button"
              className="ui-btn-secondary w-full sm:w-auto"
              onClick={() => {
                setShowCreateGroupModal(false);
                setEditingGroup(null);
              }}
              disabled={submittingGroup}
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              form="lab-doctor-group-form"
              className="ui-btn-primary w-full sm:w-auto"
              disabled={submittingGroup || !groupFormData.name.trim()}
            >
              {submittingGroup
                ? t('common.loading')
                : editingGroup
                  ? t('labDoctors.editGroupModal.submitBtn')
                  : t('labDoctors.createGroupModal.submitBtn')}
            </button>
          </div>
        }
      >
        <form
          id="lab-doctor-group-form"
          onSubmit={handleSaveGroup}
          className="flex flex-col gap-3.5"
        >
          <div className="flex flex-col gap-1.5">
            <label className="text-[12.5px] font-semibold text-light-on-surface">
              {t('labDoctors.createGroupModal.nameLabel')}{' '}
              <span className="text-stage-rose-text">*</span>
            </label>
            <input
              type="text"
              required
              className="ui-input"
              placeholder={t('labDoctors.createGroupModal.namePlaceholder')}
              value={groupFormData.name}
              onChange={(e) => setGroupFormData({ ...groupFormData, name: e.target.value })}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-[12.5px] font-semibold text-light-on-surface">
              {t('labDoctors.createGroupModal.descLabel')}
            </label>
            <textarea
              className="ui-textarea min-h-[68px]"
              rows={2}
              placeholder={t('labDoctors.createGroupModal.descPlaceholder')}
              value={groupFormData.description}
              onChange={(e) => setGroupFormData({ ...groupFormData, description: e.target.value })}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-[12.5px] font-semibold text-light-on-surface">
                {t('labDoctors.createGroupModal.selectDoctorsLabel')}{' '}
                <span className="text-[11px] font-bold text-light-primary ml-1">
                  ({t('labDoctors.createGroupModal.selectedCount', {
                    count: selectedGroupDoctorIds.length,
                  })})
                </span>
              </label>
              <div className="flex items-center gap-2 text-[11.5px] font-semibold">
                <button
                  type="button"
                  onClick={handleSelectAllGroupDoctors}
                  className="text-light-primary hover:underline bg-transparent border-0 cursor-pointer p-0"
                >
                  {t('labDoctors.createGroupModal.selectAll')}
                </button>
                <span className="text-hairline-border">|</span>
                <button
                  type="button"
                  onClick={handleDeselectAllGroupDoctors}
                  className="text-light-on-surface-variant hover:underline bg-transparent border-0 cursor-pointer p-0"
                >
                  {t('labDoctors.createGroupModal.deselectAll')}
                </button>
              </div>
            </div>

            <div className="relative">
              <Search
                size={14}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-light-on-surface-variant pointer-events-none"
              />
              <input
                type="text"
                className="ui-input pl-9"
                placeholder={t('labDoctors.createGroupModal.searchDoctorsPlaceholder')}
                value={groupDoctorSearch}
                onChange={(e) => setGroupDoctorSearch(e.target.value)}
              />
            </div>

            <div className="max-h-[200px] overflow-y-auto bento-thin-scroll rounded-xl border border-hairline-border bg-light-surface-container-low divide-y divide-hairline-border">
              {filteredGroupDoctors.length === 0 ? (
                <div className="py-5 px-4 text-center text-[12px] text-light-on-surface-variant">
                  {selectableDoctors.length === 0
                    ? t('labDoctors.createGroupModal.noDoctorsAvailable')
                    : t('labDoctors.createGroupModal.noDoctorsFound')}
                </div>
              ) : (
                filteredGroupDoctors.map((doc) => {
                  const isSelected = selectedGroupDoctorIds.includes(doc.id);
                  return (
                    <div
                      key={doc.id}
                      onClick={() => toggleDoctorSelection(doc.id)}
                      className={`flex items-center justify-between gap-2.5 px-3 py-2 cursor-pointer transition-colors ${
                        isSelected
                          ? 'bg-stage-blue-bg/50'
                          : 'hover:bg-slate-well/70'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <input
                          type="checkbox"
                          className="ui-checkbox"
                          checked={isSelected}
                          onChange={() => {}}
                        />
                        <div className="w-7 h-7 rounded-md bg-stage-blue-bg text-stage-blue-text flex items-center justify-center font-bold text-[11px] shrink-0">
                          {doc.name.charAt(0).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <div className="text-[13px] font-semibold text-light-on-surface truncate">
                            {doc.name}
                          </div>
                          <div className="text-[11px] text-light-on-surface-variant truncate">
                            {doc.clinicName ||
                              doc.specialization ||
                              (doc.branch ? doc.branch.name : '')}
                          </div>
                        </div>
                      </div>

                      <StageBadge
                        variant={doc.type === 'LOCAL' ? 'emerald' : 'violet'}
                        size="sm"
                      >
                        {doc.type === 'LOCAL'
                          ? t('labDoctors.typeLocal')
                          : t('labDoctors.typeIntegrated')}
                      </StageBadge>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </form>
      </ModalShell>

      {/* ─── MODAL: DELETE DOCTOR GROUP ─────────────────────── */}
      <DeleteConfirmationModal
        isOpen={Boolean(deletingGroup)}
        onClose={() => !submittingGroup && setDeletingGroup(null)}
        onConfirm={handleDeleteGroup}
        title={t('labDoctors.deleteGroupModal.title')}
        entityName={deletingGroup?.name}
        message={t('labDoctors.deleteGroupModal.confirm', { name: deletingGroup?.name || '' })}
        warning={t('labDoctors.deleteGroupModal.warning')}
        confirmText={t('labDoctors.deleteGroupModal.confirmBtn')}
        loading={submittingGroup}
      />

      {/* ─── MODAL: MANAGE GROUP MEMBERS ───────────────────── */}
      <ModalShell
        isOpen={Boolean(managingGroup)}
        onClose={() => setManagingGroup(null)}
        title={t('labDoctors.manageMembersModal.title', {
          name: managingGroup?.name || '',
        })}
        subtitle={t('labDoctors.manageMembersModal.subtitle')}
        icon={<Users size={18} />}
        iconVariant="blue"
        size="md"
        zIndex={1100}
        footer={
          <div className="flex w-full justify-end">
            <button
              type="button"
              className="ui-btn-primary w-full sm:w-auto"
              onClick={() => setManagingGroup(null)}
            >
              {t('labDoctors.manageMembersModal.doneBtn')}
            </button>
          </div>
        }
      >
        {managingGroup && (
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <label className="text-[12.5px] font-semibold text-light-on-surface">
                {t('labDoctors.manageMembersModal.addDoctorLabel')}
              </label>
              <div className="flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center">
                <div className="flex-1 min-w-0">
                  <SearchableSelect
                    options={availableDoctorsToAdd}
                    value={selectedDoctorToAdd}
                    onChange={setSelectedDoctorToAdd}
                    placeholder={t('labDoctors.manageMembersModal.selectDoctorPlaceholder')}
                    icon={<UserPlus size={14} />}
                  />
                </div>
                <button
                  type="button"
                  className="ui-btn-primary shrink-0 w-full sm:w-auto"
                  onClick={handleAddMemberToGroup}
                  disabled={!selectedDoctorToAdd || updatingMembers}
                >
                  <Plus size={14} />
                  <span>{t('common.create')}</span>
                </button>
              </div>
            </div>

            <div>
              <div className="text-[11.5px] font-bold uppercase tracking-wider text-light-on-surface-variant mb-2">
                {t('labDoctors.manageMembersModal.currentMembers', {
                  count: managingGroup.members.length,
                })}
              </div>

              <div className="max-h-[260px] overflow-y-auto bento-thin-scroll rounded-xl border border-hairline-border bg-light-surface-container-low divide-y divide-hairline-border">
                {managingGroup.members.length === 0 ? (
                  <div className="py-6 px-4 text-center text-[13px] text-light-on-surface-variant">
                    {t('labDoctors.manageMembersModal.noMembers')}
                  </div>
                ) : (
                  managingGroup.members.map((m) => (
                    <div
                      key={m.doctor.id}
                      className="flex items-center justify-between gap-2.5 px-3.5 py-2.5"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-7 h-7 rounded-md bg-stage-blue-bg text-stage-blue-text flex items-center justify-center font-bold text-[11px] shrink-0">
                          {m.doctor.name.charAt(0).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <div className="text-[13px] font-semibold text-light-on-surface truncate">
                            {m.doctor.name}
                          </div>
                          {m.doctor.clinicName && (
                            <div className="text-[11px] text-light-on-surface-variant truncate">
                              {m.doctor.clinicName}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <StageBadge
                          variant={m.doctor.type === 'LOCAL' ? 'emerald' : 'violet'}
                          size="sm"
                        >
                          {m.doctor.type === 'LOCAL'
                            ? t('labDoctors.typeLocal')
                            : t('labDoctors.typeIntegrated')}
                        </StageBadge>

                        <Tooltip content={t('labDoctors.manageMembersModal.removeDoctor')}>
                          <ActionWellButton
                            icon={<UserMinus size={14} />}
                            label={t('labDoctors.manageMembersModal.removeDoctor')}
                            variant="rose"
                            onClick={() => handleRemoveMemberFromGroup(m.doctor.id)}
                            disabled={updatingMembers}
                          />
                        </Tooltip>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}
      </ModalShell>
    </div>
  );
};
