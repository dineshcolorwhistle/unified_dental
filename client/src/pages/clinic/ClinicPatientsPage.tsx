import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import api from '../../services/api';
import { useAuth } from '../../core/context/AuthContext';
import { useToast } from '../../core/context/ToastContext';
import { ToothIcon } from '../../components/common/ToothIcon';
import { SearchableSelect, SearchableSelectOption } from '../../components/common/SearchableSelect';
import { DeleteConfirmationModal } from '../../components/common/DeleteConfirmationModal';
import { Tooltip } from '../../components/common/Tooltip';
import { formatDate } from '../../core/utils/dateUtils';
import { AddPatientNoteModal } from '../../components/clinic/AddPatientNoteModal';
import { PatientClinicalHistoryModal } from '../../components/clinic/PatientClinicalHistoryModal';
import { PatientAdvancePaymentModal } from '../../components/clinic/PatientAdvancePaymentModal';
import {
  PageHeader,
  KpiStatCard,
  TableFilterBar,
  DataTableShell,
  ModalShell,
  SegmentedTabs,
  StageBadge,
  AlertBanner,
  AppIcon,
} from '../../components/ui';

interface PatientRecord {
  id: string;
  tenantId: string;
  branchId?: string | null;
  recordNumber: string;
  firstName: string;
  fatherLastName?: string | null;
  motherLastName?: string | null;
  gender?: string | null;
  dateOfBirth?: string | null;
  height?: number | null;
  weight?: number | null;
  email?: string | null;
  phoneCountryCode?: string | null;
  phoneNumber?: string | null;
  address?: string | null;
  emergencyContactName?: string | null;
  emergencyContactRelation?: string | null;
  emergencyContactCountryCode?: string | null;
  emergencyContactPhone?: string | null;
  medications?: string | null;
  allergies?: string | null;
  referralSource?: string | null;
  status: 'ACTIVE' | 'INACTIVE';
  notes?: string | null;
  createdAt: string;
  updatedAt: string;
  branch?: {
    id: string;
    name: string;
    code?: string;
  } | null;
}

interface PatientStats {
  total: number;
  active: number;
  newThisMonth: number;
  withAlerts: number;
}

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

type ModalTab = 'personal' | 'contact' | 'medical';

function computeAgeYears(dateOfBirth?: string | null): number | null {
  if (!dateOfBirth) return null;
  const dob = new Date(dateOfBirth);
  if (isNaN(dob.getTime())) return null;
  const today = new Date();
  let age = today.getFullYear() - dob.getFullYear();
  const m = today.getMonth() - dob.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < dob.getDate())) {
    age--;
  }
  return age >= 0 ? age : null;
}

export const ClinicPatientsPage: React.FC = () => {
  const { t } = useTranslation();
  const { user, isTenantAdmin: authIsTenantAdmin } = useAuth();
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
  const [modalMode, setModalMode] = useState<'create' | 'edit'>('create');
  const [editingPatientId, setEditingPatientId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<ModalTab>('personal');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  // View Modal State
  const [viewingPatient, setViewingPatient] = useState<PatientRecord | null>(null);
  const [viewActiveTab, setViewActiveTab] = useState<ModalTab>('personal');

  // Delete modal
  const [deletePatientTarget, setDeletePatientTarget] = useState<PatientRecord | null>(null);
  const [isDeleting, setIsDeleting] = useState<boolean>(false);

  // Add Note Modal State
  const [isAddNoteOpen, setIsAddNoteOpen] = useState<boolean>(false);
  const [addNoteInitialPatientId, setAddNoteInitialPatientId] = useState<string | null>(null);

  // Advance Payment Modal State
  const [isAdvancePaymentOpen, setIsAdvancePaymentOpen] = useState<boolean>(false);
  const [advancePaymentPatient, setAdvancePaymentPatient] = useState<PatientRecord | null>(null);

  // Clinical History Modal State
  const [isHistoryOpen, setIsHistoryOpen] = useState<boolean>(false);
  const [historyPatient, setHistoryPatient] = useState<PatientRecord | null>(null);

  // Form State
  const initialFormState = {
    firstName: '',
    fatherLastName: '',
    motherLastName: '',
    gender: 'MALE',
    dateOfBirth: '',
    height: '',
    weight: '',
    status: 'ACTIVE' as 'ACTIVE' | 'INACTIVE',
    branchId: '',
    email: '',
    phoneCountryCode: '+52',
    phoneNumber: '',
    address: '',
    emergencyContactName: '',
    emergencyContactRelation: '',
    emergencyContactCountryCode: '+52',
    emergencyContactPhone: '',
    medications: '',
    allergies: '',
    referralSource: '',
    notes: '',
  };

  const [formData, setFormData] = useState(initialFormState);
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});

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

  // Load Branches
  useEffect(() => {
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
  }, []);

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

  // Real-time Age calculation
  const calculatedAge = useMemo(() => computeAgeYears(formData.dateOfBirth), [formData.dateOfBirth]);

  // Live BMI calculation
  const calculatedBmi = useMemo(() => {
    const h = parseFloat(formData.height);
    const w = parseFloat(formData.weight);
    if (!h || !w || h <= 0 || w <= 0) return null;
    const heightInMeters = h / 100;
    const bmiVal = w / (heightInMeters * heightInMeters);
    const rounded = Math.round(bmiVal * 10) / 10;

    let category = 'Normal';
    let toneClass =
      'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300';

    if (rounded < 18.5) {
      category = 'Underweight';
      toneClass = 'bg-amber-500/10 border-amber-500/30 text-amber-700 dark:text-amber-300';
    } else if (rounded >= 25 && rounded < 30) {
      category = 'Overweight';
      toneClass = 'bg-amber-500/10 border-amber-500/30 text-amber-700 dark:text-amber-300';
    } else if (rounded >= 30) {
      category = 'Obese';
      toneClass = 'bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300';
    }

    return { value: rounded, category, toneClass };
  }, [formData.height, formData.weight]);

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
    setEditingPatientId(null);
    const defaultBranchId =
      !isTenantAdmin && user?.activeBranchId && user.activeBranchId !== 'all'
        ? user.activeBranchId
        : availableBranches[0]?.id || '';
    setFormData({
      ...initialFormState,
      branchId: defaultBranchId,
    });
    setFormErrors({});
    setActiveTab('personal');
    setIsModalOpen(true);
  };

  // Open Edit Modal
  const handleOpenEdit = (p: PatientRecord) => {
    setModalMode('edit');
    setEditingPatientId(p.id);
    let dobString = '';
    if (p.dateOfBirth) {
      dobString = p.dateOfBirth.substring(0, 10);
    }
    setFormData({
      firstName: p.firstName || '',
      fatherLastName: p.fatherLastName || '',
      motherLastName: p.motherLastName || '',
      gender: p.gender || 'MALE',
      dateOfBirth: dobString,
      height: p.height !== null && p.height !== undefined ? p.height.toString() : '',
      weight: p.weight !== null && p.weight !== undefined ? p.weight.toString() : '',
      status: p.status,
      branchId: p.branch?.id || p.branchId || '',
      email: p.email || '',
      phoneCountryCode: p.phoneCountryCode || '+52',
      phoneNumber: p.phoneNumber || '',
      address: p.address || '',
      emergencyContactName: p.emergencyContactName || '',
      emergencyContactRelation: p.emergencyContactRelation || '',
      emergencyContactCountryCode: p.emergencyContactCountryCode || '+52',
      emergencyContactPhone: p.emergencyContactPhone || '',
      medications: p.medications || '',
      allergies: p.allergies || '',
      referralSource: p.referralSource || '',
      notes: p.notes || '',
    });
    setFormErrors({});
    setActiveTab('personal');
    setIsModalOpen(true);
  };

  // Step-by-Step Next Tab Handler
  const handleNextTab = (e?: React.MouseEvent) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }

    if (activeTab === 'personal') {
      const errors: Record<string, string> = {};
      if (!formData.firstName.trim()) {
        errors.firstName = t('clinicPatients.modal.nameRequired', 'First name is required');
      }
      if (!formData.dateOfBirth) {
        errors.dateOfBirth = t('clinicPatients.modal.dobRequired', 'Date of birth is required');
      }
      if (Object.keys(errors).length > 0) {
        setFormErrors(errors);
        return;
      }
      setFormErrors({});
      setActiveTab('contact');
    } else if (activeTab === 'contact') {
      const errors: Record<string, string> = {};
      if (!formData.phoneNumber.trim()) {
        errors.phoneNumber = t(
          'clinicPatients.modal.phoneRequired',
          'Contact phone number is required',
        );
      }
      if (Object.keys(errors).length > 0) {
        setFormErrors(errors);
        return;
      }
      setFormErrors({});
      setActiveTab('medical');
    }
  };

  // Full validation before saving
  const validateAll = () => {
    const errors: Record<string, string> = {};
    if (!formData.firstName.trim()) {
      errors.firstName = t('clinicPatients.modal.nameRequired', 'First name is required');
    }
    if (!formData.dateOfBirth) {
      errors.dateOfBirth = t('clinicPatients.modal.dobRequired', 'Date of birth is required');
    }
    if (!formData.phoneNumber.trim()) {
      errors.phoneNumber = t(
        'clinicPatients.modal.phoneRequired',
        'Contact phone number is required',
      );
    }
    setFormErrors(errors);
    return Object.keys(errors).length === 0;
  };

  // Handle Save
  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateAll()) {
      if (!formData.firstName.trim() || !formData.dateOfBirth) {
        setActiveTab('personal');
      } else if (!formData.phoneNumber.trim()) {
        setActiveTab('contact');
      }
      return;
    }

    setIsSubmitting(true);
    try {
      const payload = {
        firstName: formData.firstName.trim(),
        fatherLastName: formData.fatherLastName.trim() || undefined,
        motherLastName: formData.motherLastName.trim() || undefined,
        gender: formData.gender,
        dateOfBirth: formData.dateOfBirth || undefined,
        height: formData.height ? parseFloat(formData.height) : undefined,
        weight: formData.weight ? parseFloat(formData.weight) : undefined,
        status: formData.status,
        branchId: formData.branchId || undefined,
        email: formData.email.trim() || undefined,
        phoneCountryCode: formData.phoneCountryCode,
        phoneNumber: formData.phoneNumber.trim() || undefined,
        address: formData.address.trim() || undefined,
        emergencyContactName: formData.emergencyContactName.trim() || undefined,
        emergencyContactRelation: formData.emergencyContactRelation.trim() || undefined,
        emergencyContactCountryCode: formData.emergencyContactCountryCode,
        emergencyContactPhone: formData.emergencyContactPhone.trim() || undefined,
        medications: formData.medications.trim() || undefined,
        allergies: formData.allergies.trim() || undefined,
        referralSource: formData.referralSource || undefined,
        notes: formData.notes.trim() || undefined,
      };

      if (modalMode === 'create') {
        await api.post('/clinic/patients', payload);
        success(t('clinicPatients.alerts.createSuccess', 'Patient registered successfully.'));
      } else if (editingPatientId) {
        await api.patch(`/clinic/patients/${editingPatientId}`, payload);
        success(t('clinicPatients.alerts.updateSuccess', 'Patient updated successfully.'));
      }

      setIsModalOpen(false);
      fetchPatients(true);
      fetchStats();
    } catch (err: any) {
      const msg =
        err.response?.data?.message ||
        (modalMode === 'create'
          ? t('clinicPatients.alerts.createFailed')
          : t('clinicPatients.alerts.updateFailed'));
      error(msg);
    } finally {
      setIsSubmitting(false);
    }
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

  // Handle Clinical Notes & History
  const handleOpenAddNote = (patient?: PatientRecord | null) => {
    setAddNoteInitialPatientId(patient ? patient.id : null);
    setIsAddNoteOpen(true);
  };

  const handleOpenAdvancePayment = (patient?: PatientRecord | null) => {
    setAdvancePaymentPatient(patient || null);
    setIsAdvancePaymentOpen(true);
  };

  const handleOpenClinicalHistory = (patient: PatientRecord) => {
    setHistoryPatient(patient);
    setIsHistoryOpen(true);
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
          canCreatePatient ? (
            <button
              type="button"
              className="ui-btn-primary !min-h-[42px]"
              onClick={handleOpenCreate}
            >
              <AppIcon name="person_add" size="sm" />
              <span>{t('clinicPatients.addPatientBtn', 'New Patient')}</span>
            </button>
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
          action: canCreatePatient ? (
            <button type="button" className="ui-btn-primary" onClick={handleOpenCreate}>
              <AppIcon name="person_add" size="sm" />
              <span>{t('clinicPatients.addPatientBtn', 'New Patient')}</span>
            </button>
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
                    <div className="font-bold text-body-md text-light-on-surface truncate">
                      {fullName}
                    </div>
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

                {p.branch?.name && (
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
                  <button
                    type="button"
                    onClick={() => handleOpenAdvancePayment(p)}
                    aria-label={t('clinicPatients.table.advancePayment', 'Advance Payment')}
                    className="w-10 h-10 rounded-lg inline-flex items-center justify-center bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25 cursor-pointer"
                  >
                    <AppIcon name="account_balance_wallet" size="sm" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleOpenClinicalHistory(p)}
                    aria-label={t('clinicPatients.table.clinicalHistory', 'Clinical History')}
                    className="w-10 h-10 rounded-lg inline-flex items-center justify-center bg-violet-500/10 text-violet-600 dark:text-violet-400 border border-violet-500/25 cursor-pointer"
                  >
                    <AppIcon name="history" size="sm" />
                  </button>
                </div>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    className="ui-action-well !w-10 !h-10"
                    onClick={() => {
                      setViewingPatient(p);
                      setViewActiveTab('personal');
                    }}
                    aria-label={t('clinicPatients.table.viewDetails', 'View Profile')}
                  >
                    <AppIcon name="visibility" size="sm" />
                  </button>
                  {canEditPatient && (
                    <button
                      type="button"
                      className="ui-action-well !w-10 !h-10"
                      onClick={() => handleOpenEdit(p)}
                      aria-label={t('clinicPatients.table.edit', 'Edit Patient')}
                    >
                      <AppIcon name="edit" size="sm" />
                    </button>
                  )}
                  {isTenantAdmin && (
                    <button
                      type="button"
                      className="ui-action-well-rose !w-10 !h-10"
                      onClick={() => setDeletePatientTarget(p)}
                      aria-label={t('clinicPatients.table.delete', 'Delete Patient')}
                    >
                      <AppIcon name="delete" size="sm" />
                    </button>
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
                <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant w-[22%]">
                  {t('clinicPatients.table.patient', 'Patient Name & Record')}
                </th>
                <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant w-[10%]">
                  {t('clinicPatients.table.ageGender', 'Age / Gender')}
                </th>
                <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant w-[16%]">
                  {t('clinicPatients.table.contact', 'Contact Info')}
                </th>
                <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant w-[14%]">
                  {t('clinicPatients.table.medicalAlert', 'Medical Alert')}
                </th>
                <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant w-[12%]">
                  {t('clinicPatients.table.branch', 'Branch')}
                </th>
                <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant text-center w-[7%]">
                  {t('clinicPatients.table.status', 'Status')}
                </th>
                <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant text-center w-[11%]">
                  {t('clinicPatients.table.clinicalActions', 'Clinical Actions')}
                </th>
                <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant text-right w-[8%]">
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
                          <div className="font-bold text-body-md text-light-on-surface truncate">
                            {fullName}
                          </div>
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

                    {/* Branch */}
                    <td className="px-4 py-3.5 text-body-sm text-light-on-surface">
                      {p.branch?.name || '—'}
                    </td>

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

                        <Tooltip content={t('clinicPatients.table.clinicalHistory', 'Clinical History')}>
                          <button
                            type="button"
                            onClick={() => handleOpenClinicalHistory(p)}
                            aria-label={t('clinicPatients.table.clinicalHistory', 'Clinical History')}
                            className="w-8 h-8 rounded-lg inline-flex items-center justify-center bg-violet-500/10 text-violet-600 dark:text-violet-400 border border-violet-500/25 hover:bg-violet-500/20 hover:border-violet-500 transition-colors cursor-pointer"
                          >
                            <AppIcon name="history" size="sm" />
                          </button>
                        </Tooltip>
                      </div>
                    </td>

                    {/* Row Actions */}
                    <td className="px-4 py-3.5 text-right">
                      <div className="flex items-center justify-end gap-1">
                        <Tooltip content={t('clinicPatients.table.viewDetails', 'View Profile')}>
                          <button
                            type="button"
                            className="ui-action-well !w-8 !h-8"
                            onClick={() => {
                              setViewingPatient(p);
                              setViewActiveTab('personal');
                            }}
                            aria-label={t('clinicPatients.table.viewDetails', 'View Profile')}
                          >
                            <AppIcon name="visibility" size="sm" />
                          </button>
                        </Tooltip>
                        {canEditPatient && (
                          <Tooltip content={t('clinicPatients.table.edit', 'Edit Patient')}>
                            <button
                              type="button"
                              className="ui-action-well !w-8 !h-8"
                              onClick={() => handleOpenEdit(p)}
                              aria-label={t('clinicPatients.table.edit', 'Edit Patient')}
                            >
                              <AppIcon name="edit" size="sm" />
                            </button>
                          </Tooltip>
                        )}
                        {isTenantAdmin && (
                          <Tooltip content={t('clinicPatients.table.delete', 'Delete Patient')}>
                            <button
                              type="button"
                              className="ui-action-well-rose !w-8 !h-8"
                              onClick={() => setDeletePatientTarget(p)}
                              aria-label={t('clinicPatients.table.delete', 'Delete Patient')}
                            >
                              <AppIcon name="delete" size="sm" />
                            </button>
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

      {/* Registration / Edit Modal */}
      <ModalShell
        isOpen={isModalOpen}
        onClose={() => !isSubmitting && setIsModalOpen(false)}
        title={
          modalMode === 'create'
            ? t('clinicPatients.modal.createTitle', 'Register New Patient')
            : t('clinicPatients.modal.editTitle', 'Edit Patient Record')
        }
        subtitle={t('clinicPatients.pageSubtitle', 'Fill out clinical and demographic intake.')}
        icon={<AppIcon name={modalMode === 'create' ? 'person_add' : 'edit'} size="md" />}
        iconVariant="blue"
        size="2xl"
        zIndex={1050}
        disableClose={isSubmitting}
        bodyClassName="!p-0 !overflow-hidden flex flex-col"
      >
        {/* Modal Tabs */}
        <div className="px-4 sm:px-6 py-2.5 border-b border-hairline-border bg-light-surface-container-low shrink-0">
          <SegmentedTabs
            fullWidth
            value={activeTab}
            onChange={(tab) => {
              setFormErrors({});
              setActiveTab(tab);
            }}
            items={[
              {
                key: 'personal',
                label: t('clinicPatients.tabs.personal', 'Personal'),
                icon: <AppIcon name="person" size="sm" />,
                badge:
                  formErrors.firstName || formErrors.dateOfBirth ? (
                    <span className="w-2 h-2 rounded-full bg-red-500 inline-block" />
                  ) : undefined,
              },
              {
                key: 'contact',
                label: t('clinicPatients.tabs.contact', 'Contact'),
                icon: <AppIcon name="call" size="sm" />,
                badge: formErrors.phoneNumber ? (
                  <span className="w-2 h-2 rounded-full bg-red-500 inline-block" />
                ) : undefined,
              },
              {
                key: 'medical',
                label: t('clinicPatients.tabs.medical', 'Medical'),
                icon: <AppIcon name="medication" size="sm" />,
              },
            ]}
          />
        </div>

        {/* Form Body & Footer */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (activeTab === 'medical') {
              handleSave(e);
            } else {
              handleNextTab();
            }
          }}
          className="flex flex-col flex-1 min-h-0"
        >
          <div className="p-4 sm:p-6 overflow-y-auto flex-1 bento-thin-scroll flex flex-col gap-4">
            {/* TAB 1: PERSONAL */}
            {activeTab === 'personal' && (
              <div className="flex flex-col gap-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-label-md font-semibold text-light-on-surface mb-1">
                      {t('clinicPatients.modal.name', 'First Name')}{' '}
                      <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      className={`ui-input !min-h-[40px] ${
                        formErrors.firstName ? '!border-red-500' : ''
                      }`}
                      placeholder="e.g. Maria"
                      value={formData.firstName}
                      onChange={(e) => {
                        setFormData({ ...formData, firstName: e.target.value });
                        if (formErrors.firstName) setFormErrors({ ...formErrors, firstName: '' });
                      }}
                    />
                    {formErrors.firstName && (
                      <span className="block text-label-sm text-red-500 mt-1">
                        {formErrors.firstName}
                      </span>
                    )}
                  </div>

                  <div>
                    <label className="block text-label-md font-semibold text-light-on-surface mb-1">
                      {t('clinicPatients.modal.fatherLastName', "Father's Last Name")}
                    </label>
                    <input
                      type="text"
                      className="ui-input !min-h-[40px]"
                      placeholder="e.g. Rodriguez"
                      value={formData.fatherLastName}
                      onChange={(e) => setFormData({ ...formData, fatherLastName: e.target.value })}
                    />
                  </div>

                  <div>
                    <label className="block text-label-md font-semibold text-light-on-surface mb-1">
                      {t('clinicPatients.modal.motherLastName', "Mother's Last Name")}
                    </label>
                    <input
                      type="text"
                      className="ui-input !min-h-[40px]"
                      placeholder="e.g. Lopez"
                      value={formData.motherLastName}
                      onChange={(e) => setFormData({ ...formData, motherLastName: e.target.value })}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-start">
                  <div>
                    <label className="block text-label-md font-semibold text-light-on-surface mb-1">
                      {t('clinicPatients.modal.gender', 'Gender')}
                    </label>
                    <SearchableSelect
                      options={[
                        { value: 'MALE', label: t('clinicPatients.modal.genderMale', 'Male') },
                        { value: 'FEMALE', label: t('clinicPatients.modal.genderFemale', 'Female') },
                        { value: 'OTHER', label: t('clinicPatients.modal.genderOther', 'Other') },
                        {
                          value: 'PREFER_NOT_TO_SAY',
                          label: t('clinicPatients.modal.genderPreferNotToSay', 'Prefer not to say'),
                        },
                      ]}
                      value={formData.gender || ''}
                      onChange={(val) => setFormData({ ...formData, gender: val })}
                      placeholder={t('clinicPatients.modal.genderSelect', 'Select Gender')}
                      searchPlaceholder={t('common.search', 'Search...')}
                    />
                  </div>

                  <div>
                    <label className="block text-label-md font-semibold text-light-on-surface mb-1">
                      {t('clinicPatients.modal.dateOfBirth', 'Date of Birth')}{' '}
                      <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="date"
                      className={`ui-input !min-h-[40px] ${
                        formErrors.dateOfBirth ? '!border-red-500' : ''
                      }`}
                      value={formData.dateOfBirth}
                      onChange={(e) => {
                        setFormData({ ...formData, dateOfBirth: e.target.value });
                        if (formErrors.dateOfBirth) {
                          setFormErrors({ ...formErrors, dateOfBirth: '' });
                        }
                      }}
                    />
                    {formErrors.dateOfBirth && (
                      <span className="block text-label-sm text-red-500 mt-1">
                        {formErrors.dateOfBirth}
                      </span>
                    )}
                    <div className="mt-1.5 flex items-center gap-1.5">
                      {calculatedAge !== null ? (
                        <StageBadge variant="blue" size="sm">
                          {t('clinicPatients.modal.ageCalculated', '{{age}} years old', {
                            age: calculatedAge,
                          })}
                        </StageBadge>
                      ) : (
                        <span className="text-label-sm text-light-on-surface-variant">
                          {t('clinicPatients.modal.ageHint', 'Age will be calculated automatically')}
                        </span>
                      )}
                    </div>
                  </div>

                  <div>
                    <label className="block text-label-md font-semibold text-light-on-surface mb-1">
                      {t('clinicPatients.modal.status', 'Status')}
                    </label>
                    <select
                      className="ui-select !min-h-[40px]"
                      value={formData.status}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          status: e.target.value as 'ACTIVE' | 'INACTIVE',
                        })
                      }
                    >
                      <option value="ACTIVE">{t('clinicPatients.modal.statusActive', 'Active')}</option>
                      <option value="INACTIVE">
                        {t('clinicPatients.modal.statusInactive', 'Inactive')}
                      </option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-start">
                  <div>
                    <label className="block text-label-md font-semibold text-light-on-surface mb-1">
                      {t('clinicPatients.modal.height', 'Height')} (
                      {t('clinicPatients.modal.heightUnit', 'cm')})
                    </label>
                    <input
                      type="number"
                      className="ui-input !min-h-[40px]"
                      placeholder="e.g. 170"
                      value={formData.height}
                      onChange={(e) => setFormData({ ...formData, height: e.target.value })}
                    />
                  </div>

                  <div>
                    <label className="block text-label-md font-semibold text-light-on-surface mb-1">
                      {t('clinicPatients.modal.weight', 'Weight')} (
                      {t('clinicPatients.modal.weightUnit', 'kg')})
                    </label>
                    <input
                      type="number"
                      className="ui-input !min-h-[40px]"
                      placeholder="e.g. 68"
                      value={formData.weight}
                      onChange={(e) => setFormData({ ...formData, weight: e.target.value })}
                    />
                  </div>

                  <div>
                    <label className="block text-label-md font-semibold text-light-on-surface mb-1">
                      {t('clinicPatients.modal.bmi', 'BMI Indicator')}
                    </label>
                    <div
                      className={`min-h-[40px] flex items-center px-3 rounded-lg border text-label-md font-semibold ${
                        calculatedBmi
                          ? calculatedBmi.toneClass
                          : 'bg-light-surface-container-low border-hairline-border text-light-on-surface-variant'
                      }`}
                    >
                      {calculatedBmi ? (
                        <span>
                          BMI: <strong>{calculatedBmi.value}</strong> ({calculatedBmi.category})
                        </span>
                      ) : (
                        <span>Enter height & weight</span>
                      )}
                    </div>
                  </div>
                </div>

                {isTenantAdmin && availableBranches.length > 0 && (
                  <div>
                    <label className="block text-label-md font-semibold text-light-on-surface mb-1">
                      {t('clinicPatients.table.branch', 'Clinic Branch')}
                    </label>
                    <select
                      className="ui-select !min-h-[40px]"
                      value={formData.branchId}
                      onChange={(e) => setFormData({ ...formData, branchId: e.target.value })}
                    >
                      <option value="">{t('clinicPatients.allBranches', 'All Branches')}</option>
                      {availableBranches.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            )}

            {/* TAB 2: CONTACT */}
            {activeTab === 'contact' && (
              <div className="flex flex-col gap-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-label-md font-semibold text-light-on-surface mb-1">
                      {t('clinicPatients.modal.phone', 'Contact Number')}{' '}
                      <span className="text-red-500">*</span>
                    </label>
                    <div className="flex gap-2 items-center">
                      <div className="w-[90px] shrink-0">
                        <SearchableSelect
                          options={COUNTRY_DIALING_CODES}
                          value={formData.phoneCountryCode}
                          onChange={(val) => setFormData({ ...formData, phoneCountryCode: val })}
                        />
                      </div>
                      <input
                        type="tel"
                        className={`ui-input flex-1 !min-h-[40px] ${
                          formErrors.phoneNumber ? '!border-red-500' : ''
                        }`}
                        placeholder="55 1234 5678"
                        value={formData.phoneNumber}
                        onChange={(e) => {
                          setFormData({ ...formData, phoneNumber: e.target.value });
                          if (formErrors.phoneNumber) {
                            setFormErrors({ ...formErrors, phoneNumber: '' });
                          }
                        }}
                      />
                    </div>
                    {formErrors.phoneNumber && (
                      <span className="block text-label-sm text-red-500 mt-1">
                        {formErrors.phoneNumber}
                      </span>
                    )}
                  </div>

                  <div>
                    <label className="block text-label-md font-semibold text-light-on-surface mb-1">
                      {t('clinicPatients.modal.email', 'Email Address')}
                    </label>
                    <input
                      type="email"
                      className="ui-input !min-h-[40px]"
                      placeholder="patient@example.com"
                      value={formData.email}
                      onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-label-md font-semibold text-light-on-surface mb-1">
                    {t('clinicPatients.modal.address', 'Address')}
                  </label>
                  <input
                    type="text"
                    className="ui-input !min-h-[40px]"
                    placeholder={t(
                      'clinicPatients.modal.addressPlaceholder',
                      'Street, number, neighborhood...',
                    )}
                    value={formData.address}
                    onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                  />
                </div>

                <div className="p-4 rounded-xl bg-light-surface-container-low border border-hairline-border flex flex-col gap-3">
                  <div className="flex items-center gap-2">
                    <span className="w-7 h-7 rounded-lg bg-sky-500/10 text-medical-blue flex items-center justify-center shrink-0">
                      <AppIcon name="call" size="xs" />
                    </span>
                    <span className="text-body-sm font-bold text-light-on-surface">
                      {t('clinicPatients.modal.emergencySection', 'Guardian / Emergency Contact')}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-label-md font-semibold text-light-on-surface mb-1">
                        {t('clinicPatients.modal.emergencyName', 'Contact Name')}
                      </label>
                      <input
                        type="text"
                        className="ui-input !min-h-[40px]"
                        placeholder="e.g. Carlos Rodriguez"
                        value={formData.emergencyContactName}
                        onChange={(e) =>
                          setFormData({ ...formData, emergencyContactName: e.target.value })
                        }
                      />
                    </div>

                    <div>
                      <label className="block text-label-md font-semibold text-light-on-surface mb-1">
                        {t('clinicPatients.modal.emergencyRelation', 'Contact Relation')}
                      </label>
                      <input
                        type="text"
                        className="ui-input !min-h-[40px]"
                        placeholder={t(
                          'clinicPatients.modal.emergencyRelationPlaceholder',
                          'e.g. Parent, Spouse, Sibling',
                        )}
                        value={formData.emergencyContactRelation}
                        onChange={(e) =>
                          setFormData({ ...formData, emergencyContactRelation: e.target.value })
                        }
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-label-md font-semibold text-light-on-surface mb-1">
                      {t('clinicPatients.modal.emergencyPhone', 'Contact Phone')}
                    </label>
                    <div className="flex gap-2 items-center">
                      <div className="w-[90px] shrink-0">
                        <SearchableSelect
                          options={COUNTRY_DIALING_CODES}
                          value={formData.emergencyContactCountryCode}
                          onChange={(val) =>
                            setFormData({ ...formData, emergencyContactCountryCode: val })
                          }
                        />
                      </div>
                      <input
                        type="tel"
                        className="ui-input flex-1 !min-h-[40px]"
                        placeholder="55 9876 5432"
                        value={formData.emergencyContactPhone}
                        onChange={(e) =>
                          setFormData({ ...formData, emergencyContactPhone: e.target.value })
                        }
                      />
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 3: MEDICAL */}
            {activeTab === 'medical' && (
              <div className="flex flex-col gap-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="flex items-center gap-1.5 text-label-md font-semibold text-light-on-surface mb-1">
                      <AppIcon name="medication" size="xs" />
                      <span>{t('clinicPatients.modal.medications', 'Current Medications')}</span>
                    </label>
                    <textarea
                      className="ui-textarea min-h-[84px]"
                      placeholder={t(
                        'clinicPatients.modal.medicationsPlaceholder',
                        'Add current medications...',
                      )}
                      rows={3}
                      value={formData.medications}
                      onChange={(e) => setFormData({ ...formData, medications: e.target.value })}
                    />
                  </div>

                  <div>
                    <div className="flex justify-between items-center mb-1">
                      <label className="flex items-center gap-1.5 text-label-md font-semibold text-light-on-surface m-0">
                        <AppIcon name="warning" size="xs" className="text-red-500" />
                        <span>{t('clinicPatients.modal.allergies', 'Known Allergies')}</span>
                      </label>
                      {formData.allergies.trim() && (
                        <StageBadge variant="rose" size="sm">
                          {t('clinicPatients.modal.allergiesWarning', 'Medical Alert')}
                        </StageBadge>
                      )}
                    </div>
                    <textarea
                      className="ui-textarea min-h-[84px]"
                      placeholder={t(
                        'clinicPatients.modal.allergiesPlaceholder',
                        'List any known allergies (penicillin, latex, etc.)...',
                      )}
                      rows={3}
                      value={formData.allergies}
                      onChange={(e) => setFormData({ ...formData, allergies: e.target.value })}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-label-md font-semibold text-light-on-surface mb-1">
                      {t('clinicPatients.modal.referralSource', 'How did you hear about our clinic?')}
                    </label>
                    <select
                      className="ui-select !min-h-[40px]"
                      value={formData.referralSource}
                      onChange={(e) => setFormData({ ...formData, referralSource: e.target.value })}
                    >
                      <option value="">
                        {t('clinicPatients.modal.referralSelect', 'Select an option')}
                      </option>
                      <option value="GOOGLE">
                        {t('clinicPatients.modal.referralGoogle', 'Google Search')}
                      </option>
                      <option value="SOCIAL_MEDIA">
                        {t(
                          'clinicPatients.modal.referralSocial',
                          'Social Media (Instagram/Facebook)',
                        )}
                      </option>
                      <option value="FRIEND_FAMILY">
                        {t('clinicPatients.modal.referralFriend', 'Friend or Family Recommendation')}
                      </option>
                      <option value="DOCTOR_REFERRAL">
                        {t('clinicPatients.modal.referralDoctor', 'Doctor or Specialist Referral')}
                      </option>
                      <option value="WALK_IN">
                        {t('clinicPatients.modal.referralWalkin', 'Walk-in / Clinic Signage')}
                      </option>
                      <option value="WEBSITE">
                        {t('clinicPatients.modal.referralWebsite', 'Clinic Website')}
                      </option>
                      <option value="OTHER">{t('clinicPatients.modal.referralOther', 'Other')}</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-label-md font-semibold text-light-on-surface mb-1">
                      {t('clinicPatients.modal.description', 'Internal Description / Notes')}
                    </label>
                    <textarea
                      className="ui-textarea min-h-[84px]"
                      placeholder={t(
                        'clinicPatients.modal.descriptionPlaceholder',
                        'Add internal clinical reception notes...',
                      )}
                      rows={3}
                      value={formData.notes}
                      onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                    />
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Pinned Modal Navigation Actions */}
          <div className="flex items-center justify-between px-4 sm:px-6 py-3.5 border-t border-hairline-border bg-light-surface-container-low shrink-0">
            <button
              type="button"
              className="ui-btn-secondary !min-h-[42px]"
              onClick={() => setIsModalOpen(false)}
              disabled={isSubmitting}
            >
              {t('clinicPatients.modal.cancelBtn', 'Cancel')}
            </button>

            <div className="flex items-center gap-2">
              {activeTab !== 'personal' && (
                <button
                  type="button"
                  className="ui-btn-secondary !min-h-[42px]"
                  onClick={() => {
                    if (activeTab === 'medical') setActiveTab('contact');
                    else if (activeTab === 'contact') setActiveTab('personal');
                  }}
                >
                  <AppIcon name="chevron_left" size="sm" />
                  <span>{t('clinicPatients.modal.prevBtn', 'Previous')}</span>
                </button>
              )}

              {activeTab !== 'medical' ? (
                <button
                  type="button"
                  className="ui-btn-primary !min-h-[42px]"
                  onClick={(e) => handleNextTab(e)}
                >
                  <span>{t('clinicPatients.modal.nextBtn', 'Next')}</span>
                  <AppIcon name="chevron_right" size="sm" />
                </button>
              ) : (
                <button
                  type="submit"
                  className="ui-btn-primary !min-h-[42px]"
                  disabled={isSubmitting}
                >
                  {isSubmitting
                    ? t('clinicPatients.modal.savingBtn', 'Saving...')
                    : modalMode === 'create'
                      ? t('clinicPatients.modal.saveBtn', 'Save Patient')
                      : t('clinicPatients.modal.updateBtn', 'Update Patient')}
                </button>
              )}
            </div>
          </div>
        </form>
      </ModalShell>

      {/* View Patient Profile Modal */}
      <ModalShell
        isOpen={Boolean(viewingPatient)}
        onClose={() => setViewingPatient(null)}
        title={viewingPatient ? formatFullName(viewingPatient) : ''}
        subtitle={viewingPatient?.branch?.name || undefined}
        icon={
          <span className="font-bold text-body-md">
            {viewingPatient?.firstName?.charAt(0)?.toUpperCase() || 'P'}
          </span>
        }
        iconVariant="blue"
        headerBadge={
          viewingPatient ? (
            <div className="flex items-center gap-1.5">
              <StageBadge variant="blue" size="sm" mono>
                {viewingPatient.recordNumber}
              </StageBadge>
              <StageBadge
                variant={viewingPatient.status === 'ACTIVE' ? 'emerald' : 'slate'}
                showDot
                size="sm"
              >
                {viewingPatient.status}
              </StageBadge>
            </div>
          ) : undefined
        }
        size="2xl"
        zIndex={1060}
        bodyClassName="!p-0 !overflow-hidden flex flex-col"
        footer={
          viewingPatient ? (
            <div className="flex flex-wrap items-center justify-end gap-2 w-full">
              <button
                type="button"
                className="ui-btn-secondary !min-h-[40px]"
                onClick={() => setViewingPatient(null)}
              >
                {t('common.close', 'Close')}
              </button>
              <button
                type="button"
                className="ui-btn-secondary !min-h-[40px] !text-medical-blue"
                onClick={() => {
                  const p = viewingPatient;
                  setViewingPatient(null);
                  handleOpenAddNote(p);
                }}
              >
                <AppIcon name="note_add" size="xs" />
                <span>{t('clinicPatients.table.addNote', 'Add Note')}</span>
              </button>
              <button
                type="button"
                className="ui-btn-secondary !min-h-[40px] !text-emerald-700 dark:!text-emerald-300"
                onClick={() => {
                  const p = viewingPatient;
                  setViewingPatient(null);
                  handleOpenAdvancePayment(p);
                }}
              >
                <AppIcon name="account_balance_wallet" size="xs" />
                <span>{t('clinicPatients.table.advancePayment', 'Advance Payment')}</span>
              </button>
              <button
                type="button"
                className="ui-btn-secondary !min-h-[40px] !text-violet-600 dark:!text-violet-300"
                onClick={() => {
                  const p = viewingPatient;
                  setViewingPatient(null);
                  handleOpenClinicalHistory(p);
                }}
              >
                <AppIcon name="history" size="xs" />
                <span>{t('clinicPatients.table.clinicalHistory', 'Clinical History')}</span>
              </button>
              <button
                type="button"
                className="ui-btn-secondary !min-h-[40px] !text-emerald-600 dark:!text-emerald-300"
                onClick={() => {
                  const id = viewingPatient.id;
                  setViewingPatient(null);
                  navigate(`/clinic/patients/${id}/treatment-plan`);
                }}
              >
                <AppIcon name="assignment" size="xs" />
                <span>{t('clinicPatients.table.treatmentPlan', 'Treatment Plans')}</span>
              </button>
              <button
                type="button"
                className="ui-btn-secondary !min-h-[40px] !text-teal-600 dark:!text-teal-300"
                onClick={() => {
                  const id = viewingPatient.id;
                  setViewingPatient(null);
                  navigate(`/clinic/patients/${id}/odontogram`);
                }}
              >
                <ToothIcon size={14} />
                <span>{t('clinicPatients.table.odontogram', 'Odontogram')}</span>
              </button>
              {canEditPatient && (
                <button
                  type="button"
                  className="ui-btn-primary !min-h-[40px]"
                  onClick={() => {
                    const p = viewingPatient;
                    setViewingPatient(null);
                    handleOpenEdit(p);
                  }}
                >
                  <AppIcon name="edit" size="xs" />
                  <span>{t('clinicPatients.table.edit', 'Edit Patient')}</span>
                </button>
              )}
            </div>
          ) : undefined
        }
      >
        {viewingPatient && (
          <>
            <div className="px-4 sm:px-6 py-2.5 border-b border-hairline-border bg-light-surface-container-low shrink-0">
              <SegmentedTabs<ModalTab>
                fullWidth
                value={viewActiveTab}
                onChange={setViewActiveTab}
                items={[
                  {
                    key: 'personal',
                    label: t('clinicPatients.tabs.personal', 'Personal'),
                    icon: <AppIcon name="person" size="sm" />,
                  },
                  {
                    key: 'contact',
                    label: t('clinicPatients.tabs.contact', 'Contact'),
                    icon: <AppIcon name="call" size="sm" />,
                  },
                  {
                    key: 'medical',
                    label: t('clinicPatients.tabs.medical', 'Medical'),
                    icon: <AppIcon name="medication" size="sm" />,
                  },
                ]}
              />
            </div>

            <div className="p-4 sm:p-6 overflow-y-auto flex-1 bento-thin-scroll">
              {viewActiveTab === 'personal' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-body-sm">
                  <div className="p-3 rounded-xl bg-light-surface-container-low border border-hairline-border">
                    <span className="text-label-sm text-light-on-surface-variant block mb-0.5">
                      {t('clinicPatients.modal.gender')}
                    </span>
                    <div className="font-semibold text-light-on-surface">
                      {viewingPatient.gender || '—'}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-light-surface-container-low border border-hairline-border">
                    <span className="text-label-sm text-light-on-surface-variant block mb-0.5">
                      {t('clinicPatients.modal.dateOfBirth')}
                    </span>
                    <div className="font-semibold text-light-on-surface">
                      {viewingPatient.dateOfBirth ? formatDate(viewingPatient.dateOfBirth) : '—'}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-light-surface-container-low border border-hairline-border">
                    <span className="text-label-sm text-light-on-surface-variant block mb-0.5">
                      {t('clinicPatients.modal.height')}
                    </span>
                    <div className="font-semibold text-light-on-surface">
                      {viewingPatient.height ? `${viewingPatient.height} cm` : '—'}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-light-surface-container-low border border-hairline-border">
                    <span className="text-label-sm text-light-on-surface-variant block mb-0.5">
                      {t('clinicPatients.modal.weight')}
                    </span>
                    <div className="font-semibold text-light-on-surface">
                      {viewingPatient.weight ? `${viewingPatient.weight} kg` : '—'}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-light-surface-container-low border border-hairline-border">
                    <span className="text-label-sm text-light-on-surface-variant block mb-0.5">
                      {t('clinicPatients.table.branch')}
                    </span>
                    <div className="font-semibold text-light-on-surface">
                      {viewingPatient.branch?.name || '—'}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-light-surface-container-low border border-hairline-border">
                    <span className="text-label-sm text-light-on-surface-variant block mb-0.5">
                      {t('clinicPatients.table.registered')}
                    </span>
                    <div className="font-semibold text-light-on-surface">
                      {formatDate(viewingPatient.createdAt)}
                    </div>
                  </div>
                </div>
              )}

              {viewActiveTab === 'contact' && (
                <div className="flex flex-col gap-4 text-body-sm">
                  <div className="p-4 rounded-xl bg-light-surface-container-low border border-hairline-border space-y-2.5">
                    <div className="flex items-center gap-2 font-semibold text-light-on-surface">
                      <AppIcon name="call" size="sm" className="text-medical-blue" />
                      <span>
                        {viewingPatient.phoneCountryCode || '+52'}{' '}
                        {viewingPatient.phoneNumber || '—'}
                      </span>
                    </div>
                    {viewingPatient.email && (
                      <div className="flex items-center gap-2 text-light-on-surface-variant">
                        <AppIcon name="mail" size="sm" />
                        <span>{viewingPatient.email}</span>
                      </div>
                    )}
                    {viewingPatient.address && (
                      <div className="flex items-center gap-2 text-light-on-surface-variant">
                        <AppIcon name="location_on" size="sm" />
                        <span>{viewingPatient.address}</span>
                      </div>
                    )}
                  </div>

                  {viewingPatient.emergencyContactName && (
                    <div className="p-4 rounded-xl bg-light-surface-container-low border border-hairline-border">
                      <div className="text-label-sm font-bold text-light-on-surface-variant uppercase tracking-wide mb-1">
                        {t('clinicPatients.modal.emergencySection', 'Guardian / Emergency Contact')}
                      </div>
                      <div className="font-bold text-body-md text-light-on-surface">
                        {viewingPatient.emergencyContactName}
                      </div>
                      <div className="text-label-md text-light-on-surface-variant mt-0.5">
                        {viewingPatient.emergencyContactRelation || 'Emergency Contact'} •{' '}
                        {viewingPatient.emergencyContactCountryCode || '+52'}{' '}
                        {viewingPatient.emergencyContactPhone || ''}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {viewActiveTab === 'medical' && (
                <div className="flex flex-col gap-4 text-body-sm">
                  {viewingPatient.allergies ? (
                    <AlertBanner
                      variant="danger"
                      title={t('clinicPatients.modal.allergiesWarning', 'Medical Alert')}
                      message={viewingPatient.allergies}
                    />
                  ) : (
                    <div className="text-label-md text-light-on-surface-variant">
                      No critical allergies recorded.
                    </div>
                  )}

                  <div className="flex flex-col gap-3">
                    <div className="p-3 rounded-xl bg-light-surface-container-low border border-hairline-border">
                      <span className="text-label-sm text-light-on-surface-variant block mb-0.5">
                        {t('clinicPatients.modal.medications')}
                      </span>
                      <div className="font-medium text-light-on-surface">
                        {viewingPatient.medications || 'None recorded'}
                      </div>
                    </div>
                    {viewingPatient.referralSource && (
                      <div className="p-3 rounded-xl bg-light-surface-container-low border border-hairline-border">
                        <span className="text-label-sm text-light-on-surface-variant block mb-0.5">
                          {t('clinicPatients.modal.referralSource')}
                        </span>
                        <div className="font-medium text-light-on-surface">
                          {viewingPatient.referralSource}
                        </div>
                      </div>
                    )}
                    {viewingPatient.notes && (
                      <div className="p-3 rounded-xl bg-light-surface-container-low border border-hairline-border">
                        <span className="text-label-sm text-light-on-surface-variant block mb-0.5">
                          {t('clinicPatients.modal.description')}
                        </span>
                        <div className="font-medium text-light-on-surface whitespace-pre-wrap">
                          {viewingPatient.notes}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </>
        )}
      </ModalShell>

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
          // History modal or other views can be updated
        }}
        initialPatientId={addNoteInitialPatientId}
        patientsList={patients}
      />

      {/* Patient Clinical History Modal */}
      <PatientClinicalHistoryModal
        isOpen={isHistoryOpen}
        onClose={() => {
          setIsHistoryOpen(false);
          setHistoryPatient(null);
        }}
        patient={historyPatient}
        onOpenAddNote={(pid) => {
          setAddNoteInitialPatientId(pid);
          setIsAddNoteOpen(true);
        }}
      />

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
    </div>
  );
};
