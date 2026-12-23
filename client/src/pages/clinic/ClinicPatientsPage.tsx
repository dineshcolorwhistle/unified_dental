import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import api from '../../services/api';
import { PatientRecord } from '../../services/clinicPatientService';
import { useAuth } from '../../core/context/AuthContext';
import { useToast } from '../../core/context/ToastContext';
import { ToothIcon } from '../../components/common/ToothIcon';
import { DeleteConfirmationModal } from '../../components/common/DeleteConfirmationModal';
import { Tooltip } from '../../components/common/Tooltip';
import { AddPatientNoteModal } from '../../components/clinic/AddPatientNoteModal';
import { AddPatientPrescriptionModal } from '../../components/clinic/AddPatientPrescriptionModal';
import { PatientAdvancePaymentModal } from '../../components/clinic/PatientAdvancePaymentModal';
import { PatientFormModal, computeAgeYears } from '../../components/clinic/PatientFormModal';
import { PatientBulkUploadModal } from '../../components/clinic/PatientBulkUploadModal';
import {
  PageHeader,
  KpiStatCard,
  TableFilterBar,
  DataTableShell,
  StageBadge,
  ActionWellButton,
  AppIcon,
} from '../../components/ui';

interface PatientStats {
  total: number;
  active: number;
  newThisMonth: number;
  withAlerts: number;
}

export const ClinicPatientsPage: React.FC = () => {
  const { t } = useTranslation();
  const { user, isTenantAdmin: authIsTenantAdmin, isClinicAdmin } = useAuth();
  const { success, error } = useToast();
  const navigate = useNavigate();

  // Patients Data & Pagination
  const [patients, setPatients] = useState<PatientRecord[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [stats, setStats] = useState<PatientStats>({
    total: 0,
    active: 0,
    newThisMonth: 0,
    withAlerts: 0,
  });

  const [page, setPage] = useState<number>(1);
  const [limit, setLimit] = useState<number>(10);
  const [totalPages, setTotalPages] = useState<number>(1);
  const [totalCount, setTotalCount] = useState<number>(0);

  // Filters
  const [search, setSearch] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [branchFilter, setBranchFilter] = useState<string>('ALL');
  const [availableBranches, setAvailableBranches] = useState<Array<{ id: string; name: string }>>([]);

  // Modals state
  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  const [isBulkUploadOpen, setIsBulkUploadOpen] = useState<boolean>(false);
  const [modalMode, setModalMode] = useState<'create' | 'edit'>('create');
  const [editingPatient, setEditingPatient] = useState<PatientRecord | null>(null);

  // Delete modal
  const [deletePatientTarget, setDeletePatientTarget] = useState<PatientRecord | null>(null);
  const [isDeleting, setIsDeleting] = useState<boolean>(false);

  // Add Note Modal State
  const [isAddNoteOpen, setIsAddNoteOpen] = useState<boolean>(false);
  const [addNoteInitialPatientId, setAddNoteInitialPatientId] = useState<string | null>(null);

  // Add Prescription Modal State (Clinic Admin creates/edits/views; Tenant Admin views/deletes)
  const [isAddPrescriptionOpen, setIsAddPrescriptionOpen] = useState<boolean>(false);
  const [addPrescriptionInitialPatientId, setAddPrescriptionInitialPatientId] = useState<
    string | null
  >(null);

  // Advance Payment Modal State
  const [isAdvancePaymentOpen, setIsAdvancePaymentOpen] = useState<boolean>(false);
  const [advancePaymentPatient, setAdvancePaymentPatient] = useState<PatientRecord | null>(null);

  // Tenant Admin check for deletion and organization controls
  const isTenantAdmin = useMemo(() => {
    return Boolean(
      authIsTenantAdmin ||
        user?.isTenantAdmin ||
        user?.roles?.some((r: string) => {
          const lower = r.toLowerCase();
          return (
            lower === 'tenant-admin' ||
            lower.includes('tenant administrator') ||
            lower.includes('tenant admin')
          );
        }),
    );
  }, [authIsTenantAdmin, user]);

  // Tenant Admin is strictly prohibited from editing or creating patient module data
  const canEditPatient = !isTenantAdmin;
  const canCreatePatient = !isTenantAdmin;
  // Bulk Upload is strictly reserved for Clinic Admin role only
  const canBulkUpload = Boolean(isClinicAdmin && !isTenantAdmin);
  // Prescriptions: Clinic Admin creates/edits/updates/views; Tenant Admin views/deletes
  const canViewPrescriptions = Boolean(isClinicAdmin || isTenantAdmin);
  const canManagePrescriptions = Boolean(isClinicAdmin && !isTenantAdmin);

  // Load Branches (Tenant Admin only)
  useEffect(() => {
    if (!isTenantAdmin) {
      setAvailableBranches([]);
      return;
    }
    const fetchBranches = async () => {
      try {
        const res = await api.get('/branches?moduleKey=CLINIC');
        const list = Array.isArray(res.data) ? res.data : res.data?.branches || [];
        setAvailableBranches(list);
      } catch (err) {
        // Silent fallback
      }
    };
    fetchBranches();
  }, [isTenantAdmin]);

  // Fetch KPI Stats
  const fetchStats = useCallback(async () => {
    try {
      const url =
        branchFilter !== 'ALL'
          ? `/clinic/patients/stats?branchId=${branchFilter}`
          : '/clinic/patients/stats';
      const res = await api.get(url);
      setStats(res.data);
    } catch (err) {
      // stats fallback
    }
  }, [branchFilter]);

  // Fetch Patients List
  const fetchPatients = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const params = new URLSearchParams();
      params.append('page', page.toString());
      params.append('limit', limit.toString());
      if (search.trim()) params.append('search', search.trim());
      if (statusFilter !== 'ALL') params.append('status', statusFilter);
      if (branchFilter !== 'ALL') params.append('branchId', branchFilter);

      const res = await api.get(`/clinic/patients?${params.toString()}`);
      const data = res.data;
      setPatients(data.patients || []);
      setTotalPages(data.totalPages || 1);
      setTotalCount(data.total || 0);
    } catch (err) {
      error(t('clinicPatients.alerts.loadFailed', 'Failed to load patients list.'));
    } finally {
      if (!silent) setLoading(false);
    }
  }, [page, limit, search, statusFilter, branchFilter, error, t]);

  useEffect(() => {
    fetchPatients();
    fetchStats();
  }, [fetchPatients, fetchStats]);

  // Full name helper
  const formatFullName = (p: {
    firstName: string;
    fatherLastName?: string | null;
    motherLastName?: string | null;
  }) => {
    return [p.firstName, p.fatherLastName, p.motherLastName].filter(Boolean).join(' ');
  };

  // Open Create Modal
  const handleOpenCreate = () => {
    setModalMode('create');
    setEditingPatient(null);
    setIsModalOpen(true);
  };

  // Open Edit Modal
  const handleOpenEdit = (p: PatientRecord) => {
    setModalMode('edit');
    setEditingPatient(p);
    setIsModalOpen(true);
  };

  // Handle Delete (Strictly for Tenant Admin)
  const handleDeleteConfirm = async () => {
    if (!deletePatientTarget) return;
    setIsDeleting(true);
    try {
      await api.delete(`/clinic/patients/${deletePatientTarget.id}`);
      success(t('clinicPatients.alerts.deleteSuccess', 'Patient record removed successfully.'));
      setDeletePatientTarget(null);
      fetchPatients(true);
      fetchStats();
    } finally {
      setIsDeleting(false);
    }
  };

  // Handle Clinical Notes & Advance Payments
  const handleOpenAddNote = (patient?: PatientRecord | null) => {
    setAddNoteInitialPatientId(patient ? patient.id : null);
    setIsAddNoteOpen(true);
  };

  const handleOpenAddPrescription = (patient?: PatientRecord | null) => {
    setAddPrescriptionInitialPatientId(patient ? patient.id : null);
    setIsAddPrescriptionOpen(true);
  };

  const handleOpenAdvancePayment = (patient?: PatientRecord | null) => {
    setAdvancePaymentPatient(patient || null);
    setIsAdvancePaymentOpen(true);
  };

  return (
    <div className="flex flex-col gap-5">
      {/* Page Header */}
      <PageHeader
        title={t('clinicPatients.pageTitle', 'Clinic Patients')}
        subtitle={t(
          'clinicPatients.pageSubtitle',
          'Manage clinical patient records, contact directories, medical alerts, and intake history.',
        )}
        leadingIcon={<AppIcon name="group" size="lg" />}
        onRefresh={() => {
          fetchPatients();
          fetchStats();
        }}
        refreshing={loading}
        actions={
          canBulkUpload || canCreatePatient ? (
            <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
              {canBulkUpload && (
                <button
                  type="button"
                  className="ui-btn-secondary !min-h-[42px] flex-1 sm:flex-initial"
                  onClick={() => setIsBulkUploadOpen(true)}
                >
                  <AppIcon name="upload_file" size="sm" />
                  <span>{t('clinicPatients.bulkUpload.buttonLabel')}</span>
                </button>
              )}
              {canCreatePatient && (
                <button
                  type="button"
                  className="ui-btn-primary !min-h-[42px] flex-1 sm:flex-initial"
                  onClick={handleOpenCreate}
                >
                  <AppIcon name="person_add" size="sm" />
                  <span>{t('clinicPatients.addPatientBtn', 'New Patient')}</span>
                </button>
              )}
            </div>
          ) : undefined
        }
      />

      {/* KPI Statistics Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiStatCard
          label={t('clinicPatients.stats.total', 'Total Patients')}
          value={stats.total}
          icon={<AppIcon name="group" size="md" />}
          variant="blue"
        />
        <KpiStatCard
          label={t('clinicPatients.stats.active', 'Active Patients')}
          value={stats.active}
          icon={<AppIcon name="check_circle" size="md" />}
          variant="emerald"
        />
        <KpiStatCard
          label={t('clinicPatients.stats.newThisMonth', 'New This Month')}
          value={stats.newThisMonth}
          icon={<AppIcon name="auto_awesome" size="md" />}
          variant="violet"
        />
        <KpiStatCard
          label={t('clinicPatients.stats.withAlerts', 'Medical Alerts')}
          value={stats.withAlerts}
          icon={<AppIcon name="warning" size="md" />}
          variant="rose"
        />
      </div>

      {/* Search & Filter Toolbar */}
      <TableFilterBar
        searchValue={search}
        onSearchChange={(val) => {
          setSearch(val);
          setPage(1);
        }}
        searchPlaceholder={t(
          'clinicPatients.searchPlaceholder',
          'Search by patient name, record #, phone, or email...',
        )}
        stageFilters={[
          { key: 'ALL', label: t('clinicPatients.allStatus', 'All Statuses'), variant: 'slate' },
          { key: 'ACTIVE', label: t('clinicPatients.activeOnly', 'Active'), variant: 'emerald' },
          { key: 'INACTIVE', label: t('clinicPatients.inactiveOnly', 'Inactive'), variant: 'amber' },
        ]}
        activeStage={statusFilter}
        onStageChange={(val) => {
          setStatusFilter(val);
          setPage(1);
        }}
        dropdownFilters={
          isTenantAdmin && availableBranches.length > 0 ? (
            <select
              className="ui-select min-w-[180px]"
              value={branchFilter}
              onChange={(e) => {
                setBranchFilter(e.target.value);
                setPage(1);
              }}
              aria-label={t('clinicPatients.allBranches', 'All Branches')}
            >
              <option value="ALL">{t('clinicPatients.allBranches', 'All Branches')}</option>
              {availableBranches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          ) : undefined
        }
      />

      {/* Patients Data Table & Mobile Cards */}
      <DataTableShell
        loading={loading}
        isEmpty={patients.length === 0}
        emptyState={{
          icon: <AppIcon name="group" size="lg" />,
          title: t('clinicPatients.table.emptyTitle', 'No Patients Found'),
          description: t(
            'clinicPatients.table.emptyHelp',
            'Get started by clicking "+ New Patient" to register clinical records.',
          ),
          action:
            canBulkUpload || canCreatePatient ? (
              <div className="flex flex-wrap items-center justify-center gap-2.5">
                {canBulkUpload && (
                  <button
                    type="button"
                    className="ui-btn-secondary !min-h-[42px]"
                    onClick={() => setIsBulkUploadOpen(true)}
                  >
                    <AppIcon name="upload_file" size="sm" />
                    <span>{t('clinicPatients.bulkUpload.buttonLabel')}</span>
                  </button>
                )}
                {canCreatePatient && (
                  <button
                    type="button"
                    className="ui-btn-primary !min-h-[42px]"
                    onClick={handleOpenCreate}
                  >
                    <AppIcon name="person_add" size="sm" />
                    <span>{t('clinicPatients.addPatientBtn', 'New Patient')}</span>
                  </button>
                )}
              </div>
            ) : undefined,
        }}
        pagination={
          totalCount > 0
            ? {
                currentPage: page,
                totalPages,
                pageSize: limit,
                pageSizeOptions: [10, 25, 50, 100],
                totalItems: totalCount,
                onPageChange: (p) => setPage(p),
                onPageSizeChange: (newSize) => {
                  setLimit(newSize);
                  setPage(1);
                },
              }
            : null
        }
        mobileCards={patients.map((p) => {
          const fullName = formatFullName(p);
          const hasAllergies = Boolean(p.allergies && p.allergies.trim().length > 0);
          const pAge = computeAgeYears(p.dateOfBirth);

          return (
            <div key={p.id} className="p-4 space-y-3 bg-light-surface">
              {/* Top Header */}
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-sky-500/10 text-medical-blue flex items-center justify-center font-bold text-body-md shrink-0">
                    {p.firstName?.charAt(0)?.toUpperCase() || 'P'}
                  </div>
                  <div className="min-w-0">
                    <button
                      type="button"
                      onClick={() => navigate(`/clinic/patients/${p.id}`)}
                      className="font-bold text-body-md text-light-on-surface hover:text-medical-blue truncate block text-left bg-transparent border-0 p-0 cursor-pointer transition-colors"
                    >
                      {fullName}
                    </button>
                    <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
                      <span className="text-[11px] font-mono font-semibold text-medical-blue bg-sky-500/10 px-1.5 py-0.5 rounded">
                        {p.recordNumber}
                      </span>
                      <span className="text-label-sm text-light-on-surface-variant">
                        {pAge !== null ? `${pAge} yrs` : '—'} ·{' '}
                        <span className="capitalize">{p.gender?.toLowerCase() || 'unspecified'}</span>
                      </span>
                    </div>
                  </div>
                </div>

                <StageBadge variant={p.status === 'ACTIVE' ? 'emerald' : 'slate'} showDot size="sm">
                  {p.status === 'ACTIVE'
                    ? t('clinicPatients.modal.statusActive', 'Active')
                    : t('clinicPatients.modal.statusInactive', 'Inactive')}
                </StageBadge>
              </div>

              {/* Contact & Branch Details */}
              <div className="flex flex-wrap items-center justify-between gap-2 text-body-sm text-light-on-surface-variant bg-light-surface-container-low rounded-lg px-3 py-2 border border-hairline-border">
                <div className="flex flex-col gap-0.5 min-w-0">
                  <div className="flex items-center gap-1.5 font-semibold text-light-on-surface">
                    <AppIcon name="call" size="xs" className="text-light-on-surface-variant" />
                    <span>
                      {p.phoneNumber ? `${p.phoneCountryCode || '+52'} ${p.phoneNumber}` : '—'}
                    </span>
                  </div>
                  {p.email && (
                    <div className="flex items-center gap-1.5 text-label-sm truncate">
                      <AppIcon name="mail" size="xs" />
                      <span className="truncate">{p.email}</span>
                    </div>
                  )}
                </div>

                {isTenantAdmin && p.branch?.name && (
                  <span className="text-label-sm font-medium text-light-on-surface-variant shrink-0">
                    {p.branch.name}
                  </span>
                )}
              </div>

              {/* Allergy Alert */}
              {hasAllergies && (
                <StageBadge variant="rose" size="sm">
                  <AppIcon name="warning" size="xs" />
                  <span>{p.allergies}</span>
                </StageBadge>
              )}

              {/* Clinical Action Pills & Row Actions */}
              <div className="flex items-center justify-between flex-wrap gap-2 pt-1 border-t border-hairline-border">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <button
                    type="button"
                    onClick={() => navigate(`/clinic/patients/${p.id}/odontogram`)}
                    aria-label={t('clinicPatients.table.odontogram', 'Odontogram')}
                    className="w-10 h-10 rounded-lg inline-flex items-center justify-center bg-teal-500/10 text-teal-600 dark:text-teal-400 border border-teal-500/25 cursor-pointer"
                  >
                    <ToothIcon size={16} />
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate(`/clinic/patients/${p.id}/treatment-plan`)}
                    aria-label={t('clinicPatients.table.treatmentPlan', 'Treatment Plans')}
                    className="w-10 h-10 rounded-lg inline-flex items-center justify-center bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25 cursor-pointer"
                  >
                    <AppIcon name="assignment" size="sm" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleOpenAddNote(p)}
                    aria-label={t('clinicPatients.table.addNote', 'Add Note')}
                    className="w-10 h-10 rounded-lg inline-flex items-center justify-center bg-sky-500/10 text-medical-blue border border-sky-500/25 cursor-pointer"
                  >
                    <AppIcon name="note_add" size="sm" />
                  </button>
                  {canViewPrescriptions && (
                    <button
                      type="button"
                      onClick={() => handleOpenAddPrescription(p)}
                      aria-label={
                        canManagePrescriptions
                          ? t('clinicPatients.table.addPrescription', 'Add Prescription')
                          : t('clinicPatients.table.viewPrescriptions', 'View Prescriptions')
                      }
                      className="w-10 h-10 rounded-lg inline-flex items-center justify-center bg-violet-500/10 text-violet-600 dark:text-violet-400 border border-violet-500/25 cursor-pointer"
                    >
                      <AppIcon name="prescriptions" size="sm" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleOpenAdvancePayment(p)}
                    aria-label={t('clinicPatients.table.advancePayment', 'Advance Payment')}
                    className="w-10 h-10 rounded-lg inline-flex items-center justify-center bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25 cursor-pointer"
                  >
                    <AppIcon name="account_balance_wallet" size="sm" />
                  </button>
                </div>

                <div className="flex items-center gap-1.5">
                  <ActionWellButton
                    variant="blue"
                    icon={<AppIcon name="visibility" size="sm" />}
                    label={t('clinicPatients.table.viewDetails', 'View Profile')}
                    onClick={() => navigate(`/clinic/patients/${p.id}`)}
                    className="!w-10 !h-10 !min-w-[40px] !min-h-[40px]"
                  />
                  {canEditPatient && (
                    <ActionWellButton
                      variant="amber"
                      icon={<AppIcon name="edit" size="sm" />}
                      label={t('clinicPatients.table.edit', 'Edit Patient')}
                      onClick={() => handleOpenEdit(p)}
                      className="!w-10 !h-10 !min-w-[40px] !min-h-[40px]"
                    />
                  )}
                  {isTenantAdmin && (
                    <ActionWellButton
                      variant="rose"
                      icon={<AppIcon name="delete" size="sm" />}
                      label={t('clinicPatients.table.delete', 'Delete Patient')}
                      onClick={() => setDeletePatientTarget(p)}
                      className="!w-10 !h-10 !min-w-[40px] !min-h-[40px]"
                    />
                  )}
                </div>
              </div>
            </div>
          );
        })}
      >
        <div className="overflow-x-auto bento-thin-scroll">
          <table className="w-full min-w-[960px] border-collapse text-left">
            <thead>
              <tr className="bg-slate-well border-b border-hairline-border">
                <th
                  className={`px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant ${
                    isTenantAdmin ? 'w-[20%]' : 'w-[23%]'
                  }`}
                >
                  {t('clinicPatients.table.patient', 'Patient Name & Record')}
                </th>
                <th
                  className={`px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant ${
                    isTenantAdmin ? 'w-[10%]' : 'w-[12%]'
                  }`}
                >
                  {t('clinicPatients.table.ageGender', 'Age / Gender')}
                </th>
                <th
                  className={`px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant ${
                    isTenantAdmin ? 'w-[15%]' : 'w-[18%]'
                  }`}
                >
                  {t('clinicPatients.table.contact', 'Contact Info')}
                </th>
                <th
                  className={`px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant ${
                    isTenantAdmin ? 'w-[13%]' : 'w-[15%]'
                  }`}
                >
                  {t('clinicPatients.table.medicalAlert', 'Medical Alert')}
                </th>
                {isTenantAdmin && (
                  <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant w-[12%]">
                    {t('clinicPatients.table.branch', 'Branch')}
                  </th>
                )}
                <th
                  className={`px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant text-center ${
                    isTenantAdmin ? 'w-[7%]' : 'w-[8%]'
                  }`}
                >
                  {t('clinicPatients.table.status', 'Status')}
                </th>
                <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant text-center w-[15%]">
                  {t('clinicPatients.table.clinicalActions', 'Clinical Actions')}
                </th>
                <th
                  className={`px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant text-right ${
                    isTenantAdmin ? 'w-[8%]' : 'w-[9%]'
                  }`}
                >
                  {t('clinicPatients.table.actions', 'Actions')}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-hairline-border">
              {patients.map((p) => {
                const fullName = formatFullName(p);
                const hasAllergies = Boolean(p.allergies && p.allergies.trim().length > 0);
                const pAge = computeAgeYears(p.dateOfBirth);

                return (
                  <tr
                    key={p.id}
                    className="hover:bg-slate-well/60 transition-colors duration-state-change"
                  >
                    {/* Patient Name & Record Folio */}
                    <td className="px-4 py-3.5">
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-xl bg-sky-500/10 text-medical-blue flex items-center justify-center font-bold text-body-sm shrink-0">
                          {p.firstName?.charAt(0)?.toUpperCase() || 'P'}
                        </div>
                        <div className="min-w-0">
                          <button
                            type="button"
                            onClick={() => navigate(`/clinic/patients/${p.id}`)}
                            className="font-bold text-body-md text-light-on-surface hover:text-medical-blue truncate block text-left bg-transparent border-0 p-0 cursor-pointer transition-colors"
                          >
                            {fullName}
                          </button>
                          <span className="text-[11px] font-mono font-semibold text-medical-blue bg-sky-500/10 px-1.5 py-0.5 rounded mt-0.5 inline-block">
                            {p.recordNumber}
                          </span>
                        </div>
                      </div>
                    </td>

                    {/* Age & Gender */}
                    <td className="px-4 py-3.5">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-bold text-body-sm text-light-on-surface tabular-nums">
                          {pAge !== null ? `${pAge} yrs` : '—'}
                        </span>
                        <span className="text-[11px] capitalize px-1.5 py-0.5 rounded bg-light-surface-container-low text-light-on-surface-variant border border-hairline-border">
                          {p.gender?.toLowerCase() || 'unspecified'}
                        </span>
                      </div>
                    </td>

                    {/* Contact Info */}
                    <td className="px-4 py-3.5">
                      <div className="space-y-0.5">
                        {p.phoneNumber ? (
                          <div className="flex items-center gap-1.5 text-label-md font-semibold text-light-on-surface">
                            <AppIcon name="call" size="xs" className="text-light-on-surface-variant" />
                            <span>
                              {p.phoneCountryCode || '+52'} {p.phoneNumber}
                            </span>
                          </div>
                        ) : (
                          <span className="text-light-on-surface-variant">—</span>
                        )}
                        {p.email && (
                          <div className="flex items-center gap-1.5 text-label-sm text-light-on-surface-variant">
                            <AppIcon name="mail" size="xs" />
                            <span className="truncate max-w-[180px]">{p.email}</span>
                          </div>
                        )}
                      </div>
                    </td>

                    {/* Medical Alert */}
                    <td className="px-4 py-3.5">
                      {hasAllergies ? (
                        <StageBadge variant="rose" size="sm">
                          <AppIcon name="warning" size="xs" />
                          <span>{p.allergies}</span>
                        </StageBadge>
                      ) : (
                        <span className="text-label-md text-light-on-surface-variant">
                          {t('clinicPatients.table.noAlerts', 'No alerts')}
                        </span>
                      )}
                    </td>

                    {/* Branch (Tenant Admin only) */}
                    {isTenantAdmin && (
                      <td className="px-4 py-3.5 text-body-sm text-light-on-surface">
                        {p.branch?.name || '—'}
                      </td>
                    )}

                    {/* Status */}
                    <td className="px-4 py-3.5 text-center">
                      <StageBadge
                        variant={p.status === 'ACTIVE' ? 'emerald' : 'slate'}
                        showDot
                        size="sm"
                      >
                        {p.status === 'ACTIVE'
                          ? t('clinicPatients.modal.statusActive', 'Active')
                          : t('clinicPatients.modal.statusInactive', 'Inactive')}
                      </StageBadge>
                    </td>

                    {/* Clinical Actions */}
                    <td className="px-4 py-3.5 text-center">
                      <div className="inline-flex items-center justify-center gap-1.5">
                        <Tooltip content={t('clinicPatients.table.odontogram', 'Odontogram')}>
                          <button
                            type="button"
                            onClick={() => navigate(`/clinic/patients/${p.id}/odontogram`)}
                            aria-label={t('clinicPatients.table.odontogram', 'Odontogram')}
                            className="w-8 h-8 rounded-lg inline-flex items-center justify-center bg-teal-500/10 text-teal-600 dark:text-teal-400 border border-teal-500/25 hover:bg-teal-500/20 hover:border-teal-500 transition-colors cursor-pointer"
                          >
                            <ToothIcon size={15} />
                          </button>
                        </Tooltip>

                        <Tooltip content={t('clinicPatients.table.treatmentPlan', 'Treatment Plans')}>
                          <button
                            type="button"
                            onClick={() => navigate(`/clinic/patients/${p.id}/treatment-plan`)}
                            aria-label={t('clinicPatients.table.treatmentPlan', 'Treatment Plans')}
                            className="w-8 h-8 rounded-lg inline-flex items-center justify-center bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25 hover:bg-emerald-500/20 hover:border-emerald-500 transition-colors cursor-pointer"
                          >
                            <AppIcon name="assignment" size="sm" />
                          </button>
                        </Tooltip>

                        <Tooltip content={t('clinicPatients.table.addNote', 'Add Note')}>
                          <button
                            type="button"
                            onClick={() => handleOpenAddNote(p)}
                            aria-label={t('clinicPatients.table.addNote', 'Add Note')}
                            className="w-8 h-8 rounded-lg inline-flex items-center justify-center bg-sky-500/10 text-medical-blue border border-sky-500/25 hover:bg-sky-500/20 hover:border-medical-blue transition-colors cursor-pointer"
                          >
                            <AppIcon name="note_add" size="sm" />
                          </button>
                        </Tooltip>

                        {canViewPrescriptions && (
                          <Tooltip
                            content={
                              canManagePrescriptions
                                ? t('clinicPatients.table.addPrescription', 'Add Prescription')
                                : t('clinicPatients.table.viewPrescriptions', 'View Prescriptions')
                            }
                          >
                            <button
                              type="button"
                              onClick={() => handleOpenAddPrescription(p)}
                              aria-label={
                                canManagePrescriptions
                                  ? t('clinicPatients.table.addPrescription', 'Add Prescription')
                                  : t(
                                      'clinicPatients.table.viewPrescriptions',
                                      'View Prescriptions',
                                    )
                              }
                              className="w-8 h-8 rounded-lg inline-flex items-center justify-center bg-violet-500/10 text-violet-600 dark:text-violet-400 border border-violet-500/25 hover:bg-violet-500/20 hover:border-violet-500 transition-colors cursor-pointer"
                            >
                              <AppIcon name="prescriptions" size="sm" />
                            </button>
                          </Tooltip>
                        )}

                        <Tooltip content={t('clinicPatients.table.advancePayment', 'Advance Payment')}>
                          <button
                            type="button"
                            onClick={() => handleOpenAdvancePayment(p)}
                            aria-label={t('clinicPatients.table.advancePayment', 'Advance Payment')}
                            className="w-8 h-8 rounded-lg inline-flex items-center justify-center bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25 hover:bg-emerald-500/20 hover:border-emerald-500 transition-colors cursor-pointer"
                          >
                            <AppIcon name="account_balance_wallet" size="sm" />
                          </button>
                        </Tooltip>
                      </div>
                    </td>

                    {/* Row Actions */}
                    <td className="px-4 py-3.5 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <Tooltip content={t('clinicPatients.table.viewDetails', 'View Profile')}>
                          <ActionWellButton
                            variant="blue"
                            icon={<AppIcon name="visibility" size="sm" />}
                            label={t('clinicPatients.table.viewDetails', 'View Profile')}
                            onClick={() => navigate(`/clinic/patients/${p.id}`)}
                          />
                        </Tooltip>
                        {canEditPatient && (
                          <Tooltip content={t('clinicPatients.table.edit', 'Edit Patient')}>
                            <ActionWellButton
                              variant="amber"
                              icon={<AppIcon name="edit" size="sm" />}
                              label={t('clinicPatients.table.edit', 'Edit Patient')}
                              onClick={() => handleOpenEdit(p)}
                            />
                          </Tooltip>
                        )}
                        {isTenantAdmin && (
                          <Tooltip content={t('clinicPatients.table.delete', 'Delete Patient')}>
                            <ActionWellButton
                              variant="rose"
                              icon={<AppIcon name="delete" size="sm" />}
                              label={t('clinicPatients.table.delete', 'Delete Patient')}
                              onClick={() => setDeletePatientTarget(p)}
                            />
                          </Tooltip>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </DataTableShell>

      {/* Shared Registration / Edit Patient Modal */}
      <PatientFormModal
        isOpen={isModalOpen}
        mode={modalMode}
        patient={editingPatient}
        availableBranches={availableBranches}
        isTenantAdmin={isTenantAdmin}
        onClose={() => setIsModalOpen(false)}
        onSuccess={() => {
          fetchPatients(true);
          fetchStats();
        }}
      />

      {/* Delete Confirmation Dialog (Strict Tenant Admin) */}
      <DeleteConfirmationModal
        isOpen={Boolean(deletePatientTarget)}
        onClose={() => !isDeleting && setDeletePatientTarget(null)}
        onConfirm={handleDeleteConfirm}
        title={t('clinicPatients.deleteModal.title', 'Delete Patient Record?')}
        entityName={
          deletePatientTarget
            ? `${formatFullName(deletePatientTarget)} (${deletePatientTarget.recordNumber})`
            : undefined
        }
        message={t(
          'clinicPatients.deleteModal.confirmText',
          'Are you sure you want to delete patient {{name}} ({{recordNumber}})? This action cannot be undone.',
          {
            name: deletePatientTarget ? formatFullName(deletePatientTarget) : '',
            recordNumber: deletePatientTarget?.recordNumber || '',
          },
        )}
        confirmText={t('clinicPatients.table.delete', 'Delete Patient')}
        cancelText={t('clinicPatients.modal.cancelBtn', 'Cancel')}
        loading={isDeleting}
        zIndex={1070}
      />

      {/* Add Patient Note Modal */}
      <AddPatientNoteModal
        isOpen={isAddNoteOpen}
        onClose={() => {
          setIsAddNoteOpen(false);
          setAddNoteInitialPatientId(null);
        }}
        onSuccess={() => {
          // Notes refreshed automatically when reopening or viewing profile
        }}
        initialPatientId={addNoteInitialPatientId}
        patientsList={patients}
      />

      {/* Add / View Patient Prescription Modal */}
      {canViewPrescriptions && (
        <AddPatientPrescriptionModal
          isOpen={isAddPrescriptionOpen}
          onClose={() => {
            setIsAddPrescriptionOpen(false);
            setAddPrescriptionInitialPatientId(null);
          }}
          onSuccess={() => {
            // Prescriptions refreshed automatically when reopening or viewing profile
          }}
          initialPatientId={addPrescriptionInitialPatientId}
          patientsList={patients}
        />
      )}

      {/* Patient Advance Payment Modal */}
      <PatientAdvancePaymentModal
        isOpen={isAdvancePaymentOpen}
        onClose={() => {
          setIsAdvancePaymentOpen(false);
          setAdvancePaymentPatient(null);
        }}
        onSuccess={() => {
          // Advance payment recorded
        }}
        initialPatientId={advancePaymentPatient?.id || null}
        patientsList={patients}
      />

      {/* Patient Bulk Upload Modal (Clinic Admin only) */}
      {canBulkUpload && (
        <PatientBulkUploadModal
          isOpen={isBulkUploadOpen}
          onClose={() => setIsBulkUploadOpen(false)}
          onSuccess={() => {
            fetchPatients(true);
            fetchStats();
          }}
        />
      )}
    </div>
  );
};
