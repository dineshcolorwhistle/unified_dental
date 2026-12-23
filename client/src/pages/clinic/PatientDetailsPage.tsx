import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import api from '../../services/api';
import { useAuth } from '../../core/context/AuthContext';
import { useToast } from '../../core/context/ToastContext';
import { formatCurrency, formatDate, formatDateTime } from '../../core/utils/dateUtils';
import {
  clinicPatientService,
  PatientProfileOverviewResponse,
  PatientAppointmentItem,
  PatientProductHistoryItem,
  PatientServiceHistoryItem,
  PatientPaymentTransactionItem,
  PatientInvoiceSummaryItem,
  PatientClinicalHistoryResponse,
  PatientNoteRecord,
} from '../../services/clinicPatientService';
import {
  clinicAdvancePaymentService,
  PatientAdvancePaymentItem,
  ClinicReceiptMeta,
} from '../../services/clinicAdvancePaymentService';
import {
  clinicPrescriptionService,
  PatientPrescriptionRecord,
} from '../../services/clinicPrescriptionService';
import { ToothIcon } from '../../components/common/ToothIcon';
import { Pagination } from '../../components/common/Pagination';
import { DeleteConfirmationModal } from '../../components/common/DeleteConfirmationModal';
import { Tooltip } from '../../components/common/Tooltip';
import { AddPatientNoteModal, PatientOptionItem } from '../../components/clinic/AddPatientNoteModal';
import { AddPatientPrescriptionModal } from '../../components/clinic/AddPatientPrescriptionModal';
import { PrescriptionPrintModal } from '../../components/clinic/PrescriptionPrintModal';
import { PatientAdvancePaymentModal } from '../../components/clinic/PatientAdvancePaymentModal';
import { AdvancePaymentReceiptModal } from '../../components/clinic/AdvancePaymentReceiptModal';
import { PatientFormModal, computeAgeYears } from '../../components/clinic/PatientFormModal';
import {
  PageHeader,
  BentoCard,
  KpiStatCard,
  TableFilterBar,
  DataTableShell,
  SegmentedTabs,
  StageBadge,
  AlertBanner,
  EmptyState,
  AppIcon,
  type StageVariant,
} from '../../components/ui';

type ProfileTabKey =
  | 'overview'
  | 'appointments'
  | 'products'
  | 'services'
  | 'clinical'
  | 'prescriptions'
  | 'payments'
  | 'advances';

type ClinicalSubTab = 'notes' | 'odontogram' | 'plans';
type PaymentSubTab = 'transactions' | 'invoices';

const VALID_TABS: ProfileTabKey[] = [
  'overview',
  'appointments',
  'products',
  'services',
  'clinical',
  'prescriptions',
  'payments',
  'advances',
];

const APPT_STATUS_VARIANTS: Record<string, StageVariant> = {
  SCHEDULED: 'blue',
  IN_PROGRESS: 'amber',
  COMPLETED: 'emerald',
  CANCELLED: 'rose',
};

const PLAN_STATUS_VARIANTS: Record<string, StageVariant> = {
  CREATED: 'blue',
  PRESENTED: 'violet',
  ACCEPTED: 'emerald',
  IN_PROGRESS: 'amber',
  COMPLETED: 'emerald',
  CANCELLED: 'slate',
  REJECTED: 'rose',
};

const TREATMENT_STATUS_VARIANTS: Record<string, StageVariant> = {
  PLANNED: 'blue',
  IN_PROGRESS: 'amber',
  COMPLETED: 'emerald',
  CANCELLED: 'slate',
};

function useDebouncedValue<T>(value: T, delayMs = 300): T {
  const [debounced, setDebounced] = useState<T>(value);
  useEffect(() => {
    if (typeof value === 'string' && value === '') {
      setDebounced(value);
      return;
    }
    const timer = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
}

export const PatientDetailsPage: React.FC = () => {
  const { patientId } = useParams<{ patientId: string }>();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { t, i18n } = useTranslation();
  const { user, isTenantAdmin: authIsTenantAdmin, isClinicAdmin, isClinicDoctor } = useAuth();
  const { success, error } = useToast();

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

  const canEditPatient = !isTenantAdmin && !isClinicDoctor;
  const canAddNote = !isTenantAdmin;
  const canViewPrescriptions = Boolean(isClinicAdmin || isTenantAdmin);
  const canManagePrescriptions = Boolean(isClinicAdmin && !isTenantAdmin);
  const canDeletePrescriptions = Boolean(isTenantAdmin);

  // URL-synced primary tab
  const rawTab = searchParams.get('tab') as ProfileTabKey | null;
  const activeTab: ProfileTabKey =
    rawTab && VALID_TABS.includes(rawTab) && (rawTab !== 'prescriptions' || canViewPrescriptions)
      ? rawTab
      : 'overview';

  const handleSelectTab = (tab: ProfileTabKey) => {
    const next = new URLSearchParams(searchParams);
    if (tab === 'overview') next.delete('tab');
    else next.set('tab', tab);
    setSearchParams(next, { replace: true });
  };

  // Overview state
  const [overview, setOverview] = useState<PatientProfileOverviewResponse | null>(null);
  const [overviewLoading, setOverviewLoading] = useState<boolean>(true);
  const [availableBranches, setAvailableBranches] = useState<Array<{ id: string; name: string }>>([]);

  // Modals state
  const [isEditOpen, setIsEditOpen] = useState<boolean>(false);
  const [isAddNoteOpen, setIsAddNoteOpen] = useState<boolean>(false);
  const [isAdvanceModalOpen, setIsAdvanceModalOpen] = useState<boolean>(false);
  const [receiptTarget, setReceiptTarget] = useState<PatientAdvancePaymentItem | null>(null);
  const [deleteNoteId, setDeleteNoteId] = useState<string | null>(null);
  const [isDeletingNote, setIsDeletingNote] = useState<boolean>(false);

  // Tab B: Appointments
  const [appointments, setAppointments] = useState<PatientAppointmentItem[]>([]);
  const [apptsLoading, setApptsLoading] = useState<boolean>(false);
  const [apptsSearch, setApptsSearch] = useState<string>('');
  const [apptsStatus, setApptsStatus] = useState<string>('ALL');
  const [apptsPage, setApptsPage] = useState<number>(1);
  const [apptsLimit, setApptsLimit] = useState<number>(10);
  const [apptsTotal, setApptsTotal] = useState<number>(0);
  const [apptsTotalPages, setApptsTotalPages] = useState<number>(1);

  // Tab C: Products
  const [products, setProducts] = useState<PatientProductHistoryItem[]>([]);
  const [productsLoading, setProductsLoading] = useState<boolean>(false);
  const [productsSearch, setProductsSearch] = useState<string>('');
  const [productsPage, setProductsPage] = useState<number>(1);
  const [productsLimit, setProductsLimit] = useState<number>(10);
  const [productsTotal, setProductsTotal] = useState<number>(0);
  const [productsTotalPages, setProductsTotalPages] = useState<number>(1);
  const [productsSummary, setProductsSummary] = useState({
    totalQuantity: 0,
    totalItems: 0,
    totalAmount: 0,
  });

  // Tab D: Services
  const [services, setServices] = useState<PatientServiceHistoryItem[]>([]);
  const [servicesLoading, setServicesLoading] = useState<boolean>(false);
  const [servicesSearch, setServicesSearch] = useState<string>('');
  const [servicesStatus, setServicesStatus] = useState<string>('ALL');
  const [servicesPage, setServicesPage] = useState<number>(1);
  const [servicesLimit, setServicesLimit] = useState<number>(10);
  const [servicesTotal, setServicesTotal] = useState<number>(0);
  const [servicesTotalPages, setServicesTotalPages] = useState<number>(1);
  const [servicesSummary, setServicesSummary] = useState({
    totalLines: 0,
    completedCount: 0,
    pendingCount: 0,
    totalQuantity: 0,
    completedAmount: 0,
  });

  // Tab E: Clinical History
  const [clinicalSubTab, setClinicalSubTab] = useState<ClinicalSubTab>('notes');
  const [notes, setNotes] = useState<PatientNoteRecord[]>([]);
  const [notesLoading, setNotesLoading] = useState<boolean>(false);
  const [notesSearch, setNotesSearch] = useState<string>('');
  const [notesPage, setNotesPage] = useState<number>(1);
  const [notesLimit, setNotesLimit] = useState<number>(10);
  const [notesTotal, setNotesTotal] = useState<number>(0);
  const [notesTotalPages, setNotesTotalPages] = useState<number>(1);

  const [clinicalData, setClinicalData] = useState<PatientClinicalHistoryResponse | null>(null);
  const [clinicalLoading, setClinicalLoading] = useState<boolean>(false);
  const [treatmentsPage, setTreatmentsPage] = useState<number>(1);
  const [treatmentsLimit, setTreatmentsLimit] = useState<number>(10);
  const [diagnosticsPage, setDiagnosticsPage] = useState<number>(1);
  const [diagnosticsLimit, setDiagnosticsLimit] = useState<number>(10);

  // Tab F: Payment History
  const [paymentSubTab, setPaymentSubTab] = useState<PaymentSubTab>('transactions');
  const [paymentTransactions, setPaymentTransactions] = useState<PatientPaymentTransactionItem[]>([]);
  const [paymentInvoices, setPaymentInvoices] = useState<PatientInvoiceSummaryItem[]>([]);
  const [paymentsLoading, setPaymentsLoading] = useState<boolean>(false);
  const [paymentsSearch, setPaymentsSearch] = useState<string>('');
  const [paymentsTypeFilter, setPaymentsTypeFilter] = useState<'ALL' | 'APPOINTMENT' | 'INVENTORY'>('ALL');
  const [paymentsStatusFilter, setPaymentsStatusFilter] = useState<string>('ALL');
  const [paymentsPage, setPaymentsPage] = useState<number>(1);
  const [paymentsLimit, setPaymentsLimit] = useState<number>(10);
  const [paymentsTotal, setPaymentsTotal] = useState<number>(0);
  const [paymentsTotalPages, setPaymentsTotalPages] = useState<number>(1);
  const [paymentsSummary, setPaymentsSummary] = useState({
    totalBilled: 0,
    totalPaid: 0,
    directPaid: 0,
    advanceApplied: 0,
    pendingBalance: 0,
    invoicesCount: 0,
    transactionsCount: 0,
  });

  // Tab G: Advance Payments
  const [advances, setAdvances] = useState<PatientAdvancePaymentItem[]>([]);
  const [advancesLoading, setAdvancesLoading] = useState<boolean>(false);
  const [advancesSearch, setAdvancesSearch] = useState<string>('');
  const [advancesStatus, setAdvancesStatus] = useState<string>('ALL');
  const [advancesPage, setAdvancesPage] = useState<number>(1);
  const [advancesLimit, setAdvancesLimit] = useState<number>(10);
  const [advancesTotal, setAdvancesTotal] = useState<number>(0);
  const [advancesTotalPages, setAdvancesTotalPages] = useState<number>(1);
  const [advancesTotalAdded, setAdvancesTotalAdded] = useState<number>(0);
  const [advancesRemaining, setAdvancesRemaining] = useState<number>(0);
  const [advancesClinicMeta, setAdvancesClinicMeta] = useState<ClinicReceiptMeta | null>(null);

  // Tab H: Prescriptions
  const [prescriptions, setPrescriptions] = useState<PatientPrescriptionRecord[]>([]);
  const [prescriptionsLoading, setPrescriptionsLoading] = useState<boolean>(false);
  const [prescriptionsSearch, setPrescriptionsSearch] = useState<string>('');
  const [prescriptionsPage, setPrescriptionsPage] = useState<number>(1);
  const [prescriptionsLimit, setPrescriptionsLimit] = useState<number>(10);
  const [prescriptionsTotal, setPrescriptionsTotal] = useState<number>(0);
  const [prescriptionsTotalPages, setPrescriptionsTotalPages] = useState<number>(1);
  const [prescriptionsSummary, setPrescriptionsSummary] = useState<{
    totalPrescriptions: number;
    totalMedicinesCount: number;
    lastPrescribedDate?: string | null;
  }>({
    totalPrescriptions: 0,
    totalMedicinesCount: 0,
    lastPrescribedDate: null,
  });
  const [isRxModalOpen, setIsRxModalOpen] = useState<boolean>(false);
  const [editingRx, setEditingRx] = useState<PatientPrescriptionRecord | null>(null);
  const [copyingRx, setCopyingRx] = useState<PatientPrescriptionRecord | null>(null);
  const [printRxTarget, setPrintRxTarget] = useState<PatientPrescriptionRecord | null>(null);
  const [deleteRxTarget, setDeleteRxTarget] = useState<PatientPrescriptionRecord | null>(null);
  const [isDeletingRx, setIsDeletingRx] = useState<boolean>(false);

  const debouncedApptsSearch = useDebouncedValue(apptsSearch, 300);
  const debouncedProductsSearch = useDebouncedValue(productsSearch, 300);
  const debouncedServicesSearch = useDebouncedValue(servicesSearch, 300);
  const debouncedNotesSearch = useDebouncedValue(notesSearch, 300);
  const debouncedPaymentsSearch = useDebouncedValue(paymentsSearch, 300);
  const debouncedAdvancesSearch = useDebouncedValue(advancesSearch, 300);
  const debouncedPrescriptionsSearch = useDebouncedValue(prescriptionsSearch, 300);

  const errorRef = useRef(error);
  useEffect(() => {
    errorRef.current = error;
  }, [error]);

  const currency =
    overview?.clinic?.currency ||
    (overview?.patient?.tenant?.settings as any)?.currency ||
    user?.activeTenant?.settings?.currency ||
    'MXN';
  const currencyLocale = i18n.language?.startsWith('en') ? 'en' : 'es-MX';

  const fmtMoney = useCallback(
    (val: number | string | null | undefined) => formatCurrency(val, currency, currencyLocale),
    [currency, currencyLocale],
  );

  useEffect(() => {
    if (!isTenantAdmin) return;
    api
      .get('/branches?moduleKey=CLINIC')
      .then((res) => {
        const list = Array.isArray(res.data) ? res.data : res.data?.branches || [];
        setAvailableBranches(list);
      })
      .catch(() => {});
  }, [isTenantAdmin]);

  // Fetch Overview
  const fetchOverview = useCallback(
    async (silent = false) => {
      if (!patientId) return;
      if (!silent) setOverviewLoading(true);
      try {
        const res = await clinicPatientService.getProfileOverview(patientId);
        setOverview(res);
        if (res.clinic) setAdvancesClinicMeta(res.clinic);
        if (res.stats) {
          setProductsSummary({
            totalQuantity: res.stats.products.totalQuantity,
            totalItems: res.stats.products.totalRecordsCount,
            totalAmount: res.stats.products.totalSpent,
          });
          setServicesSummary({
            totalLines: res.stats.services.totalLinesCount,
            completedCount: res.stats.services.completedCount,
            pendingCount: res.stats.services.pendingCount,
            totalQuantity: res.stats.services.totalQuantity,
            completedAmount: res.stats.services.completedAmount,
          });
          setPaymentsSummary({
            totalBilled: res.stats.financials.totalBilled,
            totalPaid: res.stats.financials.totalPaid,
            directPaid: res.stats.financials.directPaid,
            advanceApplied: res.stats.financials.advanceApplied,
            pendingBalance: res.stats.financials.pendingBalance,
            invoicesCount: res.stats.financials.invoicesCount,
            transactionsCount: res.stats.financials.paymentsCount,
          });
          setAdvancesTotalAdded(res.stats.advances.totalDeposited);
          setAdvancesRemaining(res.stats.advances.availableBalance);
        }
      } catch (err: any) {
        errorRef.current(
          err?.response?.data?.message ||
            t('clinicPatients.profile.loadFailed', 'Failed to load patient profile details.'),
        );
      } finally {
        if (!silent) setOverviewLoading(false);
      }
    },
    [patientId, t],
  );

  useEffect(() => {
    fetchOverview();
  }, [fetchOverview]);

  // Fetch Tab B: Appointments
  const fetchAppointments = useCallback(async () => {
    if (!patientId) return;
    setApptsLoading(true);
    try {
      const res = await clinicPatientService.getAppointments(patientId, {
        page: apptsPage,
        limit: apptsLimit,
        search: debouncedApptsSearch,
        status: apptsStatus,
      });
      setAppointments(res.appointments || []);
      setApptsTotal(res.total || 0);
      setApptsTotalPages(res.totalPages || 1);
    } catch {
      setAppointments([]);
    } finally {
      setApptsLoading(false);
    }
  }, [patientId, apptsPage, apptsLimit, debouncedApptsSearch, apptsStatus]);

  // Fetch Tab C: Products
  const fetchProducts = useCallback(async () => {
    if (!patientId) return;
    setProductsLoading(true);
    try {
      const res = await clinicPatientService.getProducts(patientId, {
        page: productsPage,
        limit: productsLimit,
        search: debouncedProductsSearch,
      });
      setProducts(res.items || []);
      setProductsTotal(res.total || 0);
      setProductsTotalPages(res.totalPages || 1);
      if (res.summary) setProductsSummary(res.summary);
    } catch {
      setProducts([]);
    } finally {
      setProductsLoading(false);
    }
  }, [patientId, productsPage, productsLimit, debouncedProductsSearch]);

  // Fetch Tab D: Services
  const fetchServices = useCallback(async () => {
    if (!patientId) return;
    setServicesLoading(true);
    try {
      const res = await clinicPatientService.getServices(patientId, {
        page: servicesPage,
        limit: servicesLimit,
        search: debouncedServicesSearch,
        status: servicesStatus,
      });
      setServices(res.items || []);
      setServicesTotal(res.total || 0);
      setServicesTotalPages(res.totalPages || 1);
      if (res.summary) setServicesSummary(res.summary);
    } catch {
      setServices([]);
    } finally {
      setServicesLoading(false);
    }
  }, [patientId, servicesPage, servicesLimit, debouncedServicesSearch, servicesStatus]);

  // Fetch Tab E: Clinical Notes & Odontogram
  const fetchNotes = useCallback(async () => {
    if (!patientId) return;
    setNotesLoading(true);
    try {
      const res = await clinicPatientService.getNotes(patientId, {
        page: notesPage,
        limit: notesLimit,
        search: debouncedNotesSearch,
      });
      setNotes(res.notes || []);
      setNotesTotal(res.total || 0);
      setNotesTotalPages(res.totalPages || 1);
    } catch {
      setNotes([]);
    } finally {
      setNotesLoading(false);
    }
  }, [patientId, notesPage, notesLimit, debouncedNotesSearch]);

  const fetchClinicalHistory = useCallback(async () => {
    if (!patientId) return;
    setClinicalLoading(true);
    try {
      const res = await clinicPatientService.getClinicalHistory(patientId);
      setClinicalData(res);
    } catch {
      setClinicalData(null);
    } finally {
      setClinicalLoading(false);
    }
  }, [patientId]);

  // Fetch Tab F: Payment History
  const fetchPayments = useCallback(async () => {
    if (!patientId) return;
    setPaymentsLoading(true);
    try {
      const res = await clinicPatientService.getPayments(patientId, {
        page: paymentsPage,
        limit: paymentsLimit,
        search: debouncedPaymentsSearch,
        status: paymentsStatusFilter,
        incomeType: paymentsTypeFilter,
        view: paymentSubTab,
      });
      if (paymentSubTab === 'invoices') {
        setPaymentInvoices((res.items || []) as PatientInvoiceSummaryItem[]);
      } else {
        setPaymentTransactions((res.items || []) as PatientPaymentTransactionItem[]);
      }
      setPaymentsTotal(res.total || 0);
      setPaymentsTotalPages(res.totalPages || 1);
      if (res.summary) setPaymentsSummary(res.summary);
    } catch {
      setPaymentTransactions([]);
      setPaymentInvoices([]);
    } finally {
      setPaymentsLoading(false);
    }
  }, [
    patientId,
    paymentsPage,
    paymentsLimit,
    debouncedPaymentsSearch,
    paymentsStatusFilter,
    paymentsTypeFilter,
    paymentSubTab,
  ]);

  // Fetch Tab G: Advance Payments
  const fetchAdvances = useCallback(async () => {
    if (!patientId) return;
    setAdvancesLoading(true);
    try {
      const res = await clinicAdvancePaymentService.getPatientAdvancePayments(patientId, {
        page: advancesPage,
        limit: advancesLimit,
        search: debouncedAdvancesSearch,
        status: advancesStatus !== 'ALL' ? advancesStatus : undefined,
      });
      setAdvances(res.payments || []);
      setAdvancesTotal(res.total || 0);
      setAdvancesTotalPages(res.totalPages || 1);
      setAdvancesTotalAdded(res.totalAdvancesAmount || 0);
      setAdvancesRemaining(res.totalAvailableBalance || 0);
      if (res.clinic) setAdvancesClinicMeta(res.clinic);
    } catch {
      setAdvances([]);
    } finally {
      setAdvancesLoading(false);
    }
  }, [patientId, advancesPage, advancesLimit, debouncedAdvancesSearch, advancesStatus]);

  // Fetch Tab H: Prescriptions
  const fetchPrescriptions = useCallback(async () => {
    if (!patientId || !canViewPrescriptions) return;
    setPrescriptionsLoading(true);
    try {
      const res = await clinicPrescriptionService.getPatientPrescriptions(patientId, {
        page: prescriptionsPage,
        limit: prescriptionsLimit,
        search: debouncedPrescriptionsSearch,
      });
      setPrescriptions(res.prescriptions || []);
      setPrescriptionsTotal(res.total || 0);
      setPrescriptionsTotalPages(res.totalPages || 1);
      if (res.summary) setPrescriptionsSummary(res.summary);
    } catch {
      setPrescriptions([]);
    } finally {
      setPrescriptionsLoading(false);
    }
  }, [
    patientId,
    canViewPrescriptions,
    prescriptionsPage,
    prescriptionsLimit,
    debouncedPrescriptionsSearch,
  ]);

  // Lazy load active tab data only when selected
  useEffect(() => {
    if (activeTab === 'appointments') fetchAppointments();
    else if (activeTab === 'products') fetchProducts();
    else if (activeTab === 'services') fetchServices();
    else if (activeTab === 'clinical') {
      if (clinicalSubTab === 'notes') fetchNotes();
      else fetchClinicalHistory();
    } else if (activeTab === 'prescriptions') fetchPrescriptions();
    else if (activeTab === 'payments') fetchPayments();
    else if (activeTab === 'advances') fetchAdvances();
  }, [
    activeTab,
    clinicalSubTab,
    fetchAppointments,
    fetchProducts,
    fetchServices,
    fetchNotes,
    fetchClinicalHistory,
    fetchPrescriptions,
    fetchPayments,
    fetchAdvances,
  ]);

  const handleRefreshActive = () => {
    fetchOverview(true);
    if (activeTab === 'appointments') fetchAppointments();
    else if (activeTab === 'products') fetchProducts();
    else if (activeTab === 'services') fetchServices();
    else if (activeTab === 'clinical') {
      if (clinicalSubTab === 'notes') fetchNotes();
      else fetchClinicalHistory();
    } else if (activeTab === 'prescriptions') fetchPrescriptions();
    else if (activeTab === 'payments') fetchPayments();
    else if (activeTab === 'advances') fetchAdvances();
  };

  const handleDeletePrescriptionConfirm = async () => {
    if (!patientId || !deleteRxTarget || !canDeletePrescriptions) return;
    setIsDeletingRx(true);
    try {
      await clinicPrescriptionService.deletePrescription(patientId, deleteRxTarget.id);
      success(
        t(
          'clinicPatients.profile.prescriptions.deleteSuccess',
          'Prescription deleted successfully.',
        ),
      );
      setDeleteRxTarget(null);
      fetchPrescriptions();
      fetchOverview(true);
    } catch (err: any) {
      error(
        err?.response?.data?.message ||
          t(
            'clinicPatients.profile.prescriptions.deleteFailed',
            'Failed to delete prescription.',
          ),
      );
    } finally {
      setIsDeletingRx(false);
    }
  };

  const handleDeleteNoteConfirm = async () => {
    if (!patientId || !deleteNoteId) return;
    setIsDeletingNote(true);
    try {
      await clinicPatientService.deleteNote(patientId, deleteNoteId);
      success(
        t('clinicPatients.clinicalHistoryModal.deleteSuccess', 'Clinical note deleted successfully.'),
      );
      setDeleteNoteId(null);
      fetchNotes();
      fetchOverview(true);
    } catch (err: any) {
      error(
        err?.response?.data?.message ||
          t('clinicPatients.clinicalHistoryModal.deleteFailed', 'Failed to delete clinical note.'),
      );
    } finally {
      setIsDeletingNote(false);
    }
  };

  const patient = overview?.patient || null;
  const stats = overview?.stats || null;

  const patientFullName = useMemo(() => {
    if (!patient) return '';
    return [patient.firstName, patient.fatherLastName, patient.motherLastName]
      .filter(Boolean)
      .join(' ');
  }, [patient]);

  const patientAge = useMemo(() => computeAgeYears(patient?.dateOfBirth), [patient?.dateOfBirth]);

  const patientBmi = useMemo(() => {
    if (!patient?.height || !patient?.weight || patient.height <= 0 || patient.weight <= 0) {
      return null;
    }
    const hMeters = patient.height / 100;
    const val = Math.round((patient.weight / (hMeters * hMeters)) * 10) / 10;
    let label = t('clinicPatients.profile.bmiNormal', 'Normal');
    let variant: StageVariant = 'emerald';
    if (val < 18.5) {
      label = t('clinicPatients.profile.bmiUnderweight', 'Underweight');
      variant = 'amber';
    } else if (val >= 25 && val < 30) {
      label = t('clinicPatients.profile.bmiOverweight', 'Overweight');
      variant = 'amber';
    } else if (val >= 30) {
      label = t('clinicPatients.profile.bmiObese', 'Obese');
      variant = 'rose';
    }
    return { val, label, variant };
  }, [patient?.height, patient?.weight, t]);

  const singlePatientOption: PatientOptionItem[] = useMemo(() => {
    if (!patient) return [];
    return [
      {
        id: patient.id,
        recordNumber: patient.recordNumber,
        firstName: patient.firstName,
        fatherLastName: patient.fatherLastName,
        motherLastName: patient.motherLastName,
        phoneCountryCode: patient.phoneCountryCode,
        phoneNumber: patient.phoneNumber,
        branchId: patient.branchId,
      },
    ];
  }, [patient]);

  const formatGenderLabel = (gender?: string | null) => {
    switch (gender?.toUpperCase()) {
      case 'MALE':
        return t('clinicPatients.modal.genderMale', 'Male');
      case 'FEMALE':
        return t('clinicPatients.modal.genderFemale', 'Female');
      case 'OTHER':
        return t('clinicPatients.modal.genderOther', 'Other');
      case 'PREFER_NOT_TO_SAY':
        return t('clinicPatients.modal.genderPreferNotToSay', 'Prefer not to say');
      default:
        return '—';
    }
  };

  const formatReferralLabel = (source?: string | null) => {
    switch (source) {
      case 'GOOGLE':
        return t('clinicPatients.modal.referralGoogle', 'Google Search');
      case 'SOCIAL_MEDIA':
        return t('clinicPatients.modal.referralSocial', 'Social Media (Instagram/Facebook)');
      case 'FRIEND_FAMILY':
        return t('clinicPatients.modal.referralFriend', 'Friend or Family Recommendation');
      case 'DOCTOR_REFERRAL':
        return t('clinicPatients.modal.referralDoctor', 'Doctor or Specialist Referral');
      case 'WALK_IN':
        return t('clinicPatients.modal.referralWalkin', 'Walk-in / Clinic Signage');
      case 'WEBSITE':
        return t('clinicPatients.modal.referralWebsite', 'Clinic Website');
      case 'OTHER':
        return t('clinicPatients.modal.referralOther', 'Other');
      default:
        return source || '—';
    }
  };

  const getAppointmentStatusLabel = (status: string) => {
    switch (status) {
      case 'SCHEDULED':
        return t('clinicPatients.profile.appointments.scheduled', 'Scheduled');
      case 'IN_PROGRESS':
        return t('clinicPatients.profile.appointments.inProgress', 'In Progress');
      case 'COMPLETED':
        return t('clinicPatients.profile.appointments.completed', 'Completed');
      case 'CANCELLED':
        return t('clinicPatients.profile.appointments.cancelled', 'Cancelled');
      default:
        return status;
    }
  };

  const getAllocationLabel = (alloc?: string) => {
    if (alloc === 'SERVICES') {
      return t('clinicPatients.profile.payments.allocServices', 'Services');
    }
    if (alloc === 'PRODUCTS') {
      return t('clinicPatients.profile.payments.allocProducts', 'Products');
    }
    return t('clinicPatients.profile.payments.allocBoth', 'Both');
  };

  const getIncomeHref = (income: {
    id: string;
    incomeType?: string;
    appointmentId?: string | null;
  }) => {
    if (income.incomeType === 'INVENTORY' || !income.appointmentId) {
      return `/clinic/income/${income.id}`;
    }
    return `/clinic/appointments/${income.appointmentId}/income`;
  };

  // Client-side pagination slices for Odontogram Treatments & Diagnostics
  const pagedTreatments = useMemo(() => {
    const list = clinicalData?.treatments || [];
    const start = (treatmentsPage - 1) * treatmentsLimit;
    return list.slice(start, start + treatmentsLimit);
  }, [clinicalData?.treatments, treatmentsPage, treatmentsLimit]);

  const pagedDiagnostics = useMemo(() => {
    const list = clinicalData?.diagnostics || [];
    const start = (diagnosticsPage - 1) * diagnosticsLimit;
    return list.slice(start, start + diagnosticsLimit);
  }, [clinicalData?.diagnostics, diagnosticsPage, diagnosticsLimit]);

  if (overviewLoading) {
    return (
      <div className="flex flex-col gap-5">
        <BentoCard padding="lg" className="py-16 flex flex-col items-center justify-center gap-3">
          <AppIcon name="progress_activity" size="xl" className="animate-spin text-medical-blue" />
          <span className="text-body-sm text-light-on-surface-variant">
            {t('common.loading', 'Loading...')}
          </span>
        </BentoCard>
      </div>
    );
  }

  if (!patient || !stats) {
    return (
      <div className="flex flex-col gap-5">
        <BentoCard padding="lg">
          <EmptyState
            icon={<AppIcon name="person_off" size="lg" />}
            title={t('clinicPatients.profile.notFound', 'Patient record could not be found.')}
            action={
              <button
                type="button"
                className="ui-btn-primary"
                onClick={() => navigate('/clinic/patients')}
              >
                <AppIcon name="arrow_back" size="sm" />
                <span>{t('clinicPatients.profile.backToPatients', 'Back to Patients')}</span>
              </button>
            }
          />
        </BentoCard>
      </div>
    );
  }

  const totalClinicalCount =
    stats.clinical.notesCount + stats.clinical.odontogramTreatmentsCount;

  return (
    <div className="flex flex-col gap-5">
      {/* 1. Command Header */}
      <PageHeader
        elevated
        title={patientFullName}
        subtitle={t(
          'clinicPatients.profile.pageSubtitle',
          'Centralized clinical, activity, purchase, and financial dashboard.',
        )}
        leadingIcon={
          <div className="w-12 h-12 rounded-2xl bg-sky-500/12 border border-sky-500/25 text-medical-blue flex items-center justify-center font-headline font-extrabold text-xl shrink-0">
            {patient.firstName?.charAt(0)?.toUpperCase() || 'P'}
          </div>
        }
        badge={{
          label:
            patient.status === 'ACTIVE'
              ? t('clinicPatients.modal.statusActive', 'Active')
              : t('clinicPatients.modal.statusInactive', 'Inactive'),
          variant: patient.status === 'ACTIVE' ? 'emerald' : 'slate',
          showDot: true,
        }}
        onRefresh={handleRefreshActive}
        refreshing={overviewLoading}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => navigate('/clinic/patients')}
              className="ui-btn-secondary !min-h-[40px]"
            >
              <AppIcon name="arrow_back" size="sm" />
              <span>{t('clinicPatients.profile.backToPatients', 'Back to Patients')}</span>
            </button>

            <button
              type="button"
              onClick={() => navigate(`/clinic/patients/${patient.id}/odontogram`)}
              className="ui-btn-secondary !min-h-[40px] !text-teal-700 dark:!text-teal-300"
            >
              <ToothIcon size={15} />
              <span>{t('clinicPatients.table.odontogram', 'Odontogram')}</span>
            </button>

            <button
              type="button"
              onClick={() => navigate(`/clinic/patients/${patient.id}/treatment-plan`)}
              className="ui-btn-secondary !min-h-[40px] !text-emerald-700 dark:!text-emerald-300"
            >
              <AppIcon name="assignment" size="sm" />
              <span>{t('clinicPatients.table.treatmentPlan', 'Treatment Plans')}</span>
            </button>

            {canAddNote && (
              <button
                type="button"
                onClick={() => setIsAddNoteOpen(true)}
                className="ui-btn-secondary !min-h-[40px] !text-medical-blue"
              >
                <AppIcon name="note_add" size="sm" />
                <span>{t('clinicPatients.table.addNote', 'Add Note')}</span>
              </button>
            )}

            {canManagePrescriptions && (
              <button
                type="button"
                onClick={() => {
                  setEditingRx(null);
                  setCopyingRx(null);
                  setIsRxModalOpen(true);
                }}
                className="ui-btn-secondary !min-h-[40px] !text-violet-700 dark:!text-violet-300"
              >
                <AppIcon name="prescriptions" size="sm" />
                <span>{t('clinicPatients.table.addPrescription', 'Add Prescription')}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setIsAdvanceModalOpen(true)}
              className="ui-btn-secondary !min-h-[40px] !text-emerald-700 dark:!text-emerald-300"
            >
              <AppIcon name="account_balance_wallet" size="sm" />
              <span>{t('clinicPatients.table.advancePayment', 'Advance Payment')}</span>
            </button>

            {canEditPatient && (
              <button
                type="button"
                onClick={() => setIsEditOpen(true)}
                className="ui-btn-primary !min-h-[40px]"
              >
                <AppIcon name="edit" size="sm" />
                <span>{t('clinicPatients.profile.editPatient', 'Edit Patient')}</span>
              </button>
            )}
          </div>
        }
        footer={
          <div className="flex flex-wrap items-center gap-2.5 text-label-md">
            <StageBadge variant="blue" size="sm" mono>
              {patient.recordNumber}
            </StageBadge>

            {patientAge !== null && (
              <StageBadge variant="slate" size="sm">
                {t('clinicPatients.profile.overview.ageYears', {
                  age: patientAge,
                  defaultValue: `${patientAge} yrs`,
                })}{' '}
                · {formatGenderLabel(patient.gender)}
              </StageBadge>
            )}

            {patient.phoneNumber && (
              <span className="inline-flex items-center gap-1.5 text-light-on-surface-variant font-medium">
                <AppIcon name="call" size="xs" className="text-medical-blue" />
                <span>
                  {patient.phoneCountryCode || '+52'} {patient.phoneNumber}
                </span>
              </span>
            )}

            {patient.email && (
              <span className="inline-flex items-center gap-1.5 text-light-on-surface-variant">
                <AppIcon name="mail" size="xs" />
                <span>{patient.email}</span>
              </span>
            )}

            {isTenantAdmin && patient.branch?.name && (
              <StageBadge variant="violet" size="sm">
                <AppIcon name="apartment" size="xs" />
                <span>{patient.branch.name}</span>
              </StageBadge>
            )}
          </div>
        }
      />

      {/* Critical Medical Alert Banner */}
      {patient.allergies && patient.allergies.trim().length > 0 && (
        <AlertBanner
          variant="danger"
          title={t('clinicPatients.modal.allergiesWarning', 'Critical Medical Alert')}
          message={patient.allergies}
        />
      )}

      {/* 2. Interactive KPI Summary Cards (6 Compact Cards) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3.5">
        <KpiStatCard
          label={t('clinicPatients.profile.kpi.totalAppointments', 'Total Appointments')}
          value={stats.appointments.total}
          icon={<AppIcon name="calendar_month" size="md" />}
          variant="blue"
          layout="expanded"
          footerLeft={`${stats.appointments.completed} ${t(
            'clinicPatients.profile.kpi.completedShort',
            'completed',
          )}`}
          footerRight={`${stats.appointments.scheduled} ${t(
            'clinicPatients.profile.kpi.scheduledShort',
            'scheduled',
          )}`}
          onClick={() => handleSelectTab('appointments')}
        />

        <KpiStatCard
          label={t('clinicPatients.profile.kpi.productsPurchased', 'Products Purchased')}
          value={stats.products.totalQuantity}
          icon={<AppIcon name="inventory_2" size="md" />}
          variant="violet"
          layout="expanded"
          footerLeft={t('clinicPatients.profile.kpi.totalSpend', 'total spend')}
          footerRight={fmtMoney(stats.products.totalSpent)}
          onClick={() => handleSelectTab('products')}
        />

        <KpiStatCard
          label={t('clinicPatients.profile.kpi.servicesReceived', 'Services Received')}
          value={stats.services.completedCount}
          icon={<AppIcon name="medical_services" size="md" />}
          variant="emerald"
          layout="expanded"
          footerLeft={t('clinicPatients.profile.kpi.billedShort', 'billed')}
          footerRight={fmtMoney(stats.services.completedAmount)}
          onClick={() => handleSelectTab('services')}
        />

        <KpiStatCard
          label={t('clinicPatients.profile.kpi.totalPaid', 'Total Paid')}
          value={fmtMoney(stats.financials.totalPaid)}
          icon={<AppIcon name="payments" size="md" />}
          variant="blue"
          layout="expanded"
          footerLeft={t('clinicPatients.profile.kpi.pendingShort', 'pending')}
          footerRight={fmtMoney(stats.financials.pendingBalance)}
          onClick={() => handleSelectTab('payments')}
        />

        <KpiStatCard
          label={t('clinicPatients.profile.kpi.clinicalRecords', 'Clinical Records')}
          value={totalClinicalCount}
          icon={<AppIcon name="clinical_notes" size="md" />}
          variant="amber"
          layout="expanded"
          footerLeft={`${stats.clinical.notesCount} ${t(
            'clinicPatients.profile.kpi.notesShort',
            'notes',
          )}`}
          footerRight={`${stats.clinical.odontogramTreatmentsCount} ${t(
            'clinicPatients.profile.kpi.treatmentsShort',
            'treatments',
          )}`}
          onClick={() => handleSelectTab('clinical')}
        />

        <KpiStatCard
          label={t('clinicPatients.profile.kpi.remainingAdvance', 'Advance Balance')}
          value={fmtMoney(stats.advances.availableBalance)}
          icon={<AppIcon name="account_balance_wallet" size="md" />}
          variant="emerald"
          layout="expanded"
          footerLeft={t('clinicPatients.profile.kpi.totalAdded', 'added')}
          footerRight={fmtMoney(stats.advances.totalDeposited)}
          onClick={() => handleSelectTab('advances')}
        />
      </div>

      {/* 3. Primary 7-Tab Switcher (Only Active Tab Renders Below) */}
      <div className="bg-light-surface rounded-xl border border-hairline-border p-2 shadow-bento">
        <SegmentedTabs<ProfileTabKey>
          value={activeTab}
          onChange={handleSelectTab}
          className="w-full"
          items={[
            {
              key: 'overview',
              label: t('clinicPatients.profile.tabs.overview', 'Basic Info'),
              icon: <AppIcon name="person" size="sm" />,
            },
            {
              key: 'appointments',
              label: t('clinicPatients.profile.tabs.appointments', 'Appointments'),
              icon: <AppIcon name="calendar_today" size="sm" />,
              count: stats.appointments.total,
            },
            {
              key: 'products',
              label: t('clinicPatients.profile.tabs.products', 'Products'),
              icon: <AppIcon name="shopping_bag" size="sm" />,
              count: stats.products.totalQuantity,
            },
            {
              key: 'services',
              label: t('clinicPatients.profile.tabs.services', 'Services'),
              icon: <AppIcon name="medical_services" size="sm" />,
              count: stats.services.totalLinesCount,
            },
            {
              key: 'clinical',
              label: t('clinicPatients.profile.tabs.clinicalHistory', 'Clinical History'),
              icon: <AppIcon name="history" size="sm" />,
              count: totalClinicalCount,
            },
            ...(canViewPrescriptions
              ? [
                  {
                    key: 'prescriptions' as ProfileTabKey,
                    label: t('clinicPatients.profile.tabs.prescriptions', 'Prescriptions'),
                    icon: <AppIcon name="prescriptions" size="sm" />,
                    count: stats.prescriptions?.totalCount ?? 0,
                  },
                ]
              : []),
            {
              key: 'payments',
              label: t('clinicPatients.profile.tabs.paymentHistory', 'Payment History'),
              icon: <AppIcon name="receipt_long" size="sm" />,
              count: stats.financials.paymentsCount,
            },
            {
              key: 'advances',
              label: t('clinicPatients.profile.tabs.advancePayments', 'Advance Payments'),
              icon: <AppIcon name="account_balance_wallet" size="sm" />,
              count: stats.advances.totalCount,
            },
          ]}
        />
      </div>

      {/* =================================================================== */}
      {/* TAB A: BASIC PATIENT INFORMATION                                    */}
      {/* =================================================================== */}
      {activeTab === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Card 1: Personal Info & Vitals */}
          <BentoCard padding="md" className="flex flex-col gap-4">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-hairline-border">
              <div className="flex items-center gap-2">
                <AppIcon name="badge" size="sm" className="text-medical-blue" />
                <h2 className="font-headline text-body-lg font-bold text-light-on-surface m-0">
                  {t('clinicPatients.profile.overview.personalInfo', 'Personal Information & Vitals')}
                </h2>
              </div>
              <StageBadge variant={patient.status === 'ACTIVE' ? 'emerald' : 'slate'} showDot size="sm">
                {patient.status === 'ACTIVE'
                  ? t('clinicPatients.modal.statusActive', 'Active')
                  : t('clinicPatients.modal.statusInactive', 'Inactive')}
              </StageBadge>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-body-sm">
              <div className="p-3 rounded-lg bg-light-surface-container-low border border-hairline-border">
                <span className="text-label-sm text-light-on-surface-variant block mb-0.5">
                  {t('clinicPatients.profile.overview.fullName', 'Full Name')}
                </span>
                <div className="font-semibold text-light-on-surface">{patientFullName}</div>
              </div>

              <div className="p-3 rounded-lg bg-light-surface-container-low border border-hairline-border">
                <span className="text-label-sm text-light-on-surface-variant block mb-0.5">
                  {t('clinicPatients.modal.recordNumber', 'Record #')}
                </span>
                <div className="font-mono font-bold text-medical-blue">{patient.recordNumber}</div>
              </div>

              <div className="p-3 rounded-lg bg-light-surface-container-low border border-hairline-border">
                <span className="text-label-sm text-light-on-surface-variant block mb-0.5">
                  {t('clinicPatients.modal.gender', 'Gender')}
                </span>
                <div className="font-semibold text-light-on-surface">
                  {formatGenderLabel(patient.gender)}
                </div>
              </div>

              <div className="p-3 rounded-lg bg-light-surface-container-low border border-hairline-border">
                <span className="text-label-sm text-light-on-surface-variant block mb-0.5">
                  {t('clinicPatients.modal.dateOfBirth', 'Date of Birth')}
                </span>
                <div className="font-semibold text-light-on-surface flex items-center gap-2 flex-wrap">
                  <span>{patient.dateOfBirth ? formatDate(patient.dateOfBirth) : '—'}</span>
                  {patientAge !== null && (
                    <StageBadge variant="blue" size="sm">
                      {t('clinicPatients.profile.overview.ageYears', {
                        age: patientAge,
                        defaultValue: `${patientAge} yrs`,
                      })}
                    </StageBadge>
                  )}
                </div>
              </div>

              <div className="p-3 rounded-lg bg-light-surface-container-low border border-hairline-border">
                <span className="text-label-sm text-light-on-surface-variant block mb-0.5">
                  {t('clinicPatients.modal.height', 'Height')} /{' '}
                  {t('clinicPatients.modal.weight', 'Weight')}
                </span>
                <div className="font-semibold text-light-on-surface tabular-nums">
                  {patient.height ? `${patient.height} cm` : '—'} ·{' '}
                  {patient.weight ? `${patient.weight} kg` : '—'}
                </div>
              </div>

              <div className="p-3 rounded-lg bg-light-surface-container-low border border-hairline-border">
                <span className="text-label-sm text-light-on-surface-variant block mb-0.5">
                  {t('clinicPatients.profile.overview.bmiLabel', 'BMI Indicator')}
                </span>
                {patientBmi ? (
                  <StageBadge variant={patientBmi.variant} size="sm">
                    {patientBmi.val} · {patientBmi.label}
                  </StageBadge>
                ) : (
                  <span className="text-light-on-surface-variant">—</span>
                )}
              </div>

              <div className="p-3 rounded-lg bg-light-surface-container-low border border-hairline-border">
                <span className="text-label-sm text-light-on-surface-variant block mb-0.5">
                  {t('clinicPatients.profile.overview.registeredOn', 'Registered On')}
                </span>
                <div className="font-semibold text-light-on-surface">
                  {formatDate(patient.createdAt)}
                </div>
              </div>

              <div className="p-3 rounded-lg bg-light-surface-container-low border border-hairline-border">
                <span className="text-label-sm text-light-on-surface-variant block mb-0.5">
                  {t('clinicPatients.profile.overview.registeredBy', 'Registered By')}
                </span>
                <div className="font-semibold text-light-on-surface">
                  {patient.createdBy?.name || '—'}
                </div>
              </div>

              {isTenantAdmin && (
                <div className="p-3 rounded-lg bg-light-surface-container-low border border-hairline-border sm:col-span-2">
                  <span className="text-label-sm text-light-on-surface-variant block mb-0.5">
                    {t('clinicPatients.table.branch', 'Branch')}
                  </span>
                  <div className="font-semibold text-light-on-surface">
                    {patient.branch?.name || '—'}
                  </div>
                </div>
              )}
            </div>
          </BentoCard>

          {/* Card 2: Contact & Emergency Info */}
          <BentoCard padding="md" className="flex flex-col gap-4">
            <div className="flex items-center gap-2 pb-3 border-b border-hairline-border">
              <AppIcon name="contact_phone" size="sm" className="text-medical-blue" />
              <h2 className="font-headline text-body-lg font-bold text-light-on-surface m-0">
                {t('clinicPatients.profile.overview.contactInfo', 'Contact & Emergency Info')}
              </h2>
            </div>

            <div className="flex flex-col gap-3 text-body-sm">
              <div className="p-3.5 rounded-lg bg-light-surface-container-low border border-hairline-border space-y-2.5">
                <div className="flex items-center gap-2.5 font-semibold text-light-on-surface">
                  <AppIcon name="call" size="sm" className="text-medical-blue shrink-0" />
                  <span>
                    {patient.phoneNumber
                      ? `${patient.phoneCountryCode || '+52'} ${patient.phoneNumber}`
                      : t('clinicPatients.profile.overview.noPhone', 'No phone recorded')}
                  </span>
                </div>

                <div className="flex items-center gap-2.5 text-light-on-surface">
                  <AppIcon name="mail" size="sm" className="text-light-on-surface-variant shrink-0" />
                  <span>
                    {patient.email ||
                      t('clinicPatients.profile.overview.noEmail', 'No email recorded')}
                  </span>
                </div>

                <div className="flex items-start gap-2.5 text-light-on-surface">
                  <AppIcon
                    name="location_on"
                    size="sm"
                    className="text-light-on-surface-variant shrink-0 mt-0.5"
                  />
                  <span>
                    {patient.address ||
                      t('clinicPatients.profile.overview.noAddress', 'No address recorded')}
                  </span>
                </div>
              </div>

              <div className="p-3.5 rounded-lg bg-light-surface-container-low border border-hairline-border">
                <div className="text-label-sm font-bold text-light-on-surface-variant uppercase tracking-wide mb-1.5 flex items-center gap-1.5">
                  <AppIcon name="emergency" size="xs" className="text-rose-500" />
                  <span>
                    {t('clinicPatients.modal.emergencySection', 'Guardian / Emergency Contact')}
                  </span>
                </div>

                {patient.emergencyContactName ? (
                  <div className="space-y-1">
                    <div className="font-bold text-body-md text-light-on-surface">
                      {patient.emergencyContactName}
                    </div>
                    <div className="text-label-md text-light-on-surface-variant flex items-center flex-wrap gap-2">
                      {patient.emergencyContactRelation && (
                        <span>{patient.emergencyContactRelation}</span>
                      )}
                      {patient.emergencyContactPhone && (
                        <span className="font-semibold text-light-on-surface">
                          • {patient.emergencyContactCountryCode || '+52'}{' '}
                          {patient.emergencyContactPhone}
                        </span>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="text-label-md text-light-on-surface-variant">
                    {t(
                      'clinicPatients.profile.overview.noEmergencyContact',
                      'No guardian or emergency contact recorded.',
                    )}
                  </div>
                )}
              </div>
            </div>
          </BentoCard>

          {/* Card 3: Medical Profile & Intake */}
          <BentoCard padding="md" className="flex flex-col gap-4">
            <div className="flex items-center gap-2 pb-3 border-b border-hairline-border">
              <AppIcon name="medication" size="sm" className="text-rose-500" />
              <h2 className="font-headline text-body-lg font-bold text-light-on-surface m-0">
                {t('clinicPatients.profile.overview.medicalSummary', 'Medical Profile & Intake')}
              </h2>
            </div>

            <div className="flex flex-col gap-3 text-body-sm">
              <div className="p-3 rounded-lg bg-light-surface-container-low border border-hairline-border">
                <span className="text-label-sm text-light-on-surface-variant block mb-1">
                  {t('clinicPatients.modal.allergies', 'Known Allergies')}
                </span>
                {patient.allergies ? (
                  <StageBadge variant="rose" size="sm">
                    <AppIcon name="warning" size="xs" />
                    <span>{patient.allergies}</span>
                  </StageBadge>
                ) : (
                  <span className="text-light-on-surface-variant">
                    {t(
                      'clinicPatients.profile.overview.noAllergies',
                      'No known allergies recorded.',
                    )}
                  </span>
                )}
              </div>

              <div className="p-3 rounded-lg bg-light-surface-container-low border border-hairline-border">
                <span className="text-label-sm text-light-on-surface-variant block mb-1">
                  {t('clinicPatients.modal.medications', 'Current Medications')}
                </span>
                <div className="font-medium text-light-on-surface whitespace-pre-wrap">
                  {patient.medications ||
                    t(
                      'clinicPatients.profile.overview.noMedications',
                      'No current medications recorded.',
                    )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3 rounded-lg bg-light-surface-container-low border border-hairline-border">
                  <span className="text-label-sm text-light-on-surface-variant block mb-1">
                    {t('clinicPatients.modal.referralSource', 'How did you hear about our clinic?')}
                  </span>
                  <div className="font-medium text-light-on-surface">
                    {formatReferralLabel(patient.referralSource)}
                  </div>
                </div>

                <div className="p-3 rounded-lg bg-light-surface-container-low border border-hairline-border">
                  <span className="text-label-sm text-light-on-surface-variant block mb-1">
                    {t('clinicPatients.modal.description', 'Internal Description / Notes')}
                  </span>
                  <div className="font-medium text-light-on-surface whitespace-pre-wrap">
                    {patient.notes ||
                      t('clinicPatients.profile.overview.noNotes', 'No internal reception notes.')}
                  </div>
                </div>
              </div>
            </div>
          </BentoCard>

          {/* Card 4: Financial & Activity Snapshot */}
          <BentoCard padding="md" className="flex flex-col gap-4">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-hairline-border">
              <div className="flex items-center gap-2">
                <AppIcon name="account_balance" size="sm" className="text-emerald-600" />
                <h2 className="font-headline text-body-lg font-bold text-light-on-surface m-0">
                  {t(
                    'clinicPatients.profile.overview.financialSnapshot',
                    'Financial & Activity Snapshot',
                  )}
                </h2>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-body-sm">
              <div className="p-3 rounded-lg bg-light-surface-container-low border border-hairline-border">
                <span className="text-label-sm text-light-on-surface-variant block mb-0.5">
                  {t('clinicPatients.profile.overview.totalBilled', 'Total Billed')}
                </span>
                <div className="text-body-lg font-extrabold text-light-on-surface tabular-nums">
                  {fmtMoney(stats.financials.totalBilled)}
                </div>
              </div>

              <div className="p-3 rounded-lg bg-emerald-500/[0.08] border border-emerald-500/25">
                <span className="text-label-sm text-emerald-700 dark:text-emerald-300 block mb-0.5">
                  {t('clinicPatients.profile.overview.totalPaid', 'Total Paid')}
                </span>
                <div className="text-body-lg font-extrabold text-emerald-700 dark:text-emerald-300 tabular-nums">
                  {fmtMoney(stats.financials.totalPaid)}
                </div>
              </div>

              <div className="p-3 rounded-lg bg-light-surface-container-low border border-hairline-border">
                <span className="text-label-sm text-light-on-surface-variant block mb-0.5">
                  {t('clinicPatients.profile.overview.directPaid', 'Direct Cash / Card Paid')}
                </span>
                <div className="font-bold text-light-on-surface tabular-nums">
                  {fmtMoney(stats.financials.directPaid)}
                </div>
              </div>

              <div className="p-3 rounded-lg bg-light-surface-container-low border border-hairline-border">
                <span className="text-label-sm text-light-on-surface-variant block mb-0.5">
                  {t('clinicPatients.profile.overview.advanceApplied', 'Paid via Advance')}
                </span>
                <div className="font-bold text-light-on-surface tabular-nums">
                  {fmtMoney(stats.financials.advanceApplied)}
                </div>
              </div>

              <div className="p-3 rounded-lg bg-amber-500/[0.08] border border-amber-500/25">
                <span className="text-label-sm text-amber-800 dark:text-amber-300 block mb-0.5">
                  {t('clinicPatients.profile.overview.pendingBalance', 'Pending Balance Due')}
                </span>
                <div className="text-body-lg font-extrabold text-amber-700 dark:text-amber-300 tabular-nums">
                  {fmtMoney(stats.financials.pendingBalance)}
                </div>
              </div>

              <div className="p-3 rounded-lg bg-sky-500/[0.08] border border-sky-500/25">
                <span className="text-label-sm text-medical-blue block mb-0.5">
                  {t('clinicPatients.profile.overview.availableAdvance', 'Remaining Advance Balance')}
                </span>
                <div className="text-body-lg font-extrabold text-medical-blue tabular-nums">
                  {fmtMoney(stats.advances.availableBalance)}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 pt-1 mt-auto">
              <button
                type="button"
                onClick={() => handleSelectTab('payments')}
                className="ui-btn-secondary !min-h-[40px] flex-1"
              >
                <AppIcon name="receipt_long" size="xs" />
                <span>
                  {t('clinicPatients.profile.overview.viewPaymentsBtn', 'View Payment History')}
                </span>
              </button>
              <button
                type="button"
                onClick={() => handleSelectTab('advances')}
                className="ui-btn-secondary !min-h-[40px] flex-1"
              >
                <AppIcon name="account_balance_wallet" size="xs" />
                <span>
                  {t('clinicPatients.profile.overview.viewAdvancesBtn', 'Manage Advances')}
                </span>
              </button>
            </div>
          </BentoCard>

          {/* Card 5 (Full Width): Recent Prescriptions Summary */}
          {canViewPrescriptions && (
            <BentoCard padding="md" className="lg:col-span-2 flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-hairline-border">
                <div className="flex items-center gap-2">
                  <AppIcon name="prescriptions" size="sm" className="text-violet-600" />
                  <h2 className="font-headline text-body-lg font-bold text-light-on-surface m-0">
                    {t('clinicPatients.profile.prescriptions.recentTitle', 'Recent Prescriptions')}
                  </h2>
                  <StageBadge variant="violet" size="sm" mono>
                    {stats.prescriptions?.totalCount ?? 0}
                  </StageBadge>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {canManagePrescriptions && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingRx(null);
                        setCopyingRx(null);
                        setIsRxModalOpen(true);
                      }}
                      className="ui-btn-primary !min-h-[38px]"
                    >
                      <AppIcon name="prescriptions" size="xs" />
                      <span>{t('clinicPatients.table.addPrescription', 'Add Prescription')}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleSelectTab('prescriptions')}
                    className="ui-btn-secondary !min-h-[38px]"
                  >
                    <span>
                      {t('clinicPatients.profile.prescriptions.viewAllBtn', 'View All Prescriptions')}
                    </span>
                    <AppIcon name="arrow_forward" size="xs" />
                  </button>
                </div>
              </div>

              {!overview?.recentPrescriptions || overview.recentPrescriptions.length === 0 ? (
                <div className="p-4 rounded-xl bg-light-surface-container-low border border-hairline-border text-body-sm text-light-on-surface-variant">
                  {t(
                    'clinicPatients.profile.prescriptions.emptyDesc',
                    'No prescriptions recorded for this patient yet.',
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {overview.recentPrescriptions.map((rx) => (
                    <div
                      key={rx.id}
                      className="rounded-xl border border-hairline-border bg-light-surface-container-low p-3.5 flex flex-col justify-between gap-2.5"
                    >
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <StageBadge variant="violet" size="sm" mono>
                            {rx.prescriptionNumber}
                          </StageBadge>
                          <span className="text-label-sm text-light-on-surface-variant tabular-nums">
                            {formatDate(rx.prescriptionDate)}
                          </span>
                        </div>

                        {rx.diagnosis && (
                          <div className="text-label-md font-semibold text-light-on-surface truncate">
                            {rx.diagnosis}
                          </div>
                        )}

                        <div className="space-y-1">
                          {(rx.items || []).slice(0, 3).map((item, idx) => (
                            <div
                              key={item.id || idx}
                              className="text-label-sm bg-light-surface px-2.5 py-1.5 rounded-lg border border-hairline-border"
                            >
                              <div className="font-bold text-light-on-surface truncate">
                                {item.medicineName}
                                {item.dosage ? ` · ${item.dosage}` : ''}
                              </div>
                              <div className="text-[11px] text-light-on-surface-variant truncate">
                                {[item.dosageForm, item.frequency, item.duration]
                                  .filter(Boolean)
                                  .join(' • ') || item.instructions || '—'}
                              </div>
                            </div>
                          ))}
                          {(rx.items?.length || 0) > 3 && (
                            <div className="text-label-sm text-violet-600 font-semibold">
                              +{(rx.items?.length || 0) - 3}{' '}
                              {t('clinicPatients.profile.prescriptions.moreMedicines', 'more medicines')}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="pt-2 border-t border-hairline-border flex items-center justify-between gap-2 text-label-sm">
                        <span className="text-light-on-surface-variant truncate">
                          {rx.doctor?.name ? `Dr. ${rx.doctor.name}` : rx.createdBy?.name || '—'}
                        </span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => setPrintRxTarget(rx)}
                            className="ui-btn-secondary !min-h-[32px] px-2 text-label-sm"
                          >
                            <AppIcon name="print" size="xs" />
                            <span>{t('clinicPatients.prescriptionPrint.printShort', 'Print')}</span>
                          </button>
                          {canManagePrescriptions && (
                            <button
                              type="button"
                              onClick={() => {
                                setCopyingRx(null);
                                setEditingRx(rx);
                                setIsRxModalOpen(true);
                              }}
                              className="ui-action-well-amber !w-8 !h-8"
                              aria-label={t('common.edit', 'Edit')}
                            >
                              <AppIcon name="edit" size="xs" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </BentoCard>
          )}
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB B: APPOINTMENT OVERVIEW                                         */}
      {/* =================================================================== */}
      {activeTab === 'appointments' && (
        <div className="flex flex-col gap-4">
          <TableFilterBar<string>
            searchValue={apptsSearch}
            onSearchChange={(val) => {
              setApptsSearch(val);
              setApptsPage(1);
            }}
            searchPlaceholder={t(
              'clinicPatients.profile.appointments.searchPlaceholder',
              'Search by appointment #, doctor, reason, or plan...',
            )}
            stageFilters={[
              {
                key: 'ALL',
                label: t('clinicPatients.profile.appointments.allStatuses', 'All'),
                count: stats.appointments.total,
                variant: 'slate',
              },
              {
                key: 'SCHEDULED',
                label: t('clinicPatients.profile.appointments.scheduled', 'Scheduled'),
                count: stats.appointments.scheduled,
                variant: 'blue',
              },
              {
                key: 'IN_PROGRESS',
                label: t('clinicPatients.profile.appointments.inProgress', 'In Progress'),
                count: stats.appointments.inProgress,
                variant: 'amber',
              },
              {
                key: 'COMPLETED',
                label: t('clinicPatients.profile.appointments.completed', 'Completed'),
                count: stats.appointments.completed,
                variant: 'emerald',
              },
              {
                key: 'CANCELLED',
                label: t('clinicPatients.profile.appointments.cancelled', 'Cancelled'),
                count: stats.appointments.cancelled,
                variant: 'rose',
              },
            ]}
            activeStage={apptsStatus}
            onStageChange={(val) => {
              setApptsStatus(val);
              setApptsPage(1);
            }}
          />

          <DataTableShell
            loading={apptsLoading}
            isEmpty={appointments.length === 0}
            emptyState={{
              icon: <AppIcon name="calendar_today" size="lg" />,
              title: t('clinicPatients.profile.appointments.emptyTitle', 'No Appointments Found'),
              description: t(
                'clinicPatients.profile.appointments.emptyDesc',
                'This patient has no appointments matching the current filter.',
              ),
            }}
            pagination={
              apptsTotal > 0
                ? {
                    currentPage: apptsPage,
                    totalPages: apptsTotalPages,
                    pageSize: apptsLimit,
                    pageSizeOptions: [10, 25, 50, 100],
                    totalItems: apptsTotal,
                    onPageChange: (p) => setApptsPage(p),
                    onPageSizeChange: (sz) => {
                      setApptsLimit(sz);
                      setApptsPage(1);
                    },
                  }
                : null
            }
            mobileCards={appointments.map((apt) => {
              const stVariant = APPT_STATUS_VARIANTS[apt.status] || 'slate';
              const isIncomeReady = apt.status === 'IN_PROGRESS' || apt.status === 'COMPLETED';
              return (
                <div key={apt.id} className="p-4 space-y-2.5 bg-light-surface">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <StageBadge variant="blue" size="sm" mono>
                        {apt.appointmentNumber}
                      </StageBadge>
                      <div className="text-body-sm font-bold text-light-on-surface mt-1">
                        {formatDate(apt.date)} · {apt.startTime}–{apt.endTime}
                      </div>
                    </div>
                    <StageBadge variant={stVariant} showDot size="sm">
                      {getAppointmentStatusLabel(apt.status)}
                    </StageBadge>
                  </div>

                  <div className="text-label-md text-light-on-surface-variant flex flex-wrap gap-2">
                    {apt.doctor?.name && <span>Dr. {apt.doctor.name}</span>}
                    {apt.treatmentPlanGroupName && <span>• {apt.treatmentPlanGroupName}</span>}
                  </div>

                  {apt.incomeRecord && (
                    <div className="flex items-center justify-between bg-light-surface-container-low rounded-lg px-3 py-2 border border-hairline-border text-label-sm">
                      <span>
                        {fmtMoney(apt.incomeRecord.totalPaid)} /{' '}
                        {fmtMoney(apt.incomeRecord.grandTotal)}
                      </span>
                      {Number(apt.incomeRecord.balanceDue) > 0 && (
                        <span className="font-bold text-amber-600 dark:text-amber-400">
                          {t('clinicPatients.profile.appointments.dueShort', 'Due')}:{' '}
                          {fmtMoney(apt.incomeRecord.balanceDue)}
                        </span>
                      )}
                    </div>
                  )}

                  <div className="flex items-center justify-end gap-2 pt-1">
                    {isIncomeReady && (
                      <button
                        type="button"
                        onClick={() => navigate(`/clinic/appointments/${apt.id}/income`)}
                        className="ui-btn-secondary !min-h-[40px] text-label-md"
                      >
                        <AppIcon name="attach_money" size="xs" />
                        <span>{t('clinicPatients.profile.appointments.openIncome', 'Income')}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => navigate(`/clinic/appointments/${apt.id}/edit`)}
                      className="ui-btn-secondary !min-h-[40px] text-label-md"
                    >
                      <AppIcon name="open_in_new" size="xs" />
                      <span>
                        {t('clinicPatients.profile.appointments.editAppointment', 'Open')}
                      </span>
                    </button>
                  </div>
                </div>
              );
            })}
          >
            <div className="overflow-x-auto bento-thin-scroll">
              <table className="w-full min-w-[820px] border-collapse text-left">
                <thead>
                  <tr className="bg-slate-well border-b border-hairline-border">
                    <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                      {t('clinicPatients.profile.appointments.colAppointment', 'Appointment')}
                    </th>
                    <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                      {t('clinicPatients.profile.appointments.colDateTime', 'Date & Time')}
                    </th>
                    <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                      {t('clinicPatients.profile.appointments.colDoctor', 'Doctor')}
                    </th>
                    <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                      {t('clinicPatients.profile.appointments.colReasonPlan', 'Reason / Plan')}
                    </th>
                    <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                      {t('clinicPatients.profile.appointments.colStatus', 'Status')}
                    </th>
                    <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                      {t('clinicPatients.profile.appointments.colBilling', 'Billing')}
                    </th>
                    <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant text-right">
                      {t('clinicPatients.profile.appointments.colAction', 'Action')}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline-border">
                  {appointments.map((apt) => {
                    const stVariant = APPT_STATUS_VARIANTS[apt.status] || 'slate';
                    const isIncomeReady = apt.status === 'IN_PROGRESS' || apt.status === 'COMPLETED';
                    return (
                      <tr key={apt.id} className="hover:bg-slate-well/60 transition-colors">
                        <td className="px-4 py-3.5">
                          <StageBadge variant="blue" size="sm" mono>
                            {apt.appointmentNumber}
                          </StageBadge>
                          <div className="text-label-sm text-light-on-surface-variant mt-1 capitalize">
                            {apt.type?.toLowerCase().replace(/_/g, ' ')}
                          </div>
                        </td>
                        <td className="px-4 py-3.5 tabular-nums">
                          <div className="font-semibold text-body-sm text-light-on-surface">
                            {formatDate(apt.date)}
                          </div>
                          <div className="text-label-sm text-light-on-surface-variant">
                            {apt.startTime} – {apt.endTime} ({apt.durationMinutes}m)
                          </div>
                        </td>
                        <td className="px-4 py-3.5 text-body-sm font-medium text-light-on-surface">
                          <div className="flex items-center gap-2">
                            {apt.doctor?.colorCode && (
                              <span
                                className="w-2.5 h-2.5 rounded-full shrink-0"
                                style={{ backgroundColor: apt.doctor.colorCode }}
                              />
                            )}
                            <span>{apt.doctor?.name ? `Dr. ${apt.doctor.name}` : '—'}</span>
                          </div>
                        </td>
                        <td className="px-4 py-3.5 text-body-sm text-light-on-surface max-w-[240px]">
                          <div className="truncate">{apt.reason || apt.treatmentPlanGroupName || '—'}</div>
                          {apt.treatmentPlanGroupName && apt.reason && (
                            <div className="text-label-sm text-light-on-surface-variant truncate">
                              {apt.treatmentPlanGroupName}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3.5">
                          <StageBadge variant={stVariant} showDot size="sm">
                            {getAppointmentStatusLabel(apt.status)}
                          </StageBadge>
                        </td>
                        <td className="px-4 py-3.5 text-body-sm tabular-nums">
                          {apt.incomeRecord ? (
                            <div>
                              <div className="font-bold text-light-on-surface">
                                {fmtMoney(apt.incomeRecord.grandTotal)}
                              </div>
                              <div className="text-label-sm text-light-on-surface-variant">
                                {fmtMoney(apt.incomeRecord.totalPaid)} /{' '}
                                <span
                                  className={
                                    Number(apt.incomeRecord.balanceDue) > 0
                                      ? 'text-amber-600 dark:text-amber-400 font-semibold'
                                      : 'text-emerald-600 dark:text-emerald-400'
                                  }
                                >
                                  {t('clinicPatients.profile.appointments.dueShort', 'Due')}:{' '}
                                  {fmtMoney(apt.incomeRecord.balanceDue)}
                                </span>
                              </div>
                            </div>
                          ) : (
                            <span className="text-label-sm text-light-on-surface-variant">
                              {t('clinicPatients.profile.appointments.noBilling', 'No billing')}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {isIncomeReady && (
                              <Tooltip
                                content={t(
                                  'clinicPatients.profile.appointments.openIncome',
                                  'Income',
                                )}
                              >
                                <button
                                  type="button"
                                  onClick={() => navigate(`/clinic/appointments/${apt.id}/income`)}
                                  className="ui-action-well-emerald !w-8 !h-8"
                                  aria-label={t(
                                    'clinicPatients.profile.appointments.openIncome',
                                    'Income',
                                  )}
                                >
                                  <AppIcon name="attach_money" size="sm" />
                                </button>
                              </Tooltip>
                            )}
                            <Tooltip
                              content={t(
                                'clinicPatients.profile.appointments.editAppointment',
                                'Open',
                              )}
                            >
                              <button
                                type="button"
                                onClick={() => navigate(`/clinic/appointments/${apt.id}/edit`)}
                                className="ui-action-well-blue !w-8 !h-8"
                                aria-label={t(
                                  'clinicPatients.profile.appointments.editAppointment',
                                  'Open',
                                )}
                              >
                                <AppIcon name="open_in_new" size="sm" />
                              </button>
                            </Tooltip>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </DataTableShell>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB C: PRODUCT PURCHASE HISTORY                                     */}
      {/* =================================================================== */}
      {activeTab === 'products' && (
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <KpiStatCard
              label={t('clinicPatients.profile.products.totalUnits', 'Total Units Purchased')}
              value={productsSummary.totalQuantity}
              icon={<AppIcon name="shopping_bag" size="md" />}
              variant="violet"
            />
            <KpiStatCard
              label={t('clinicPatients.profile.products.totalLineItems', 'Line Items')}
              value={productsSummary.totalItems}
              icon={<AppIcon name="list_alt" size="md" />}
              variant="blue"
            />
            <KpiStatCard
              label={t('clinicPatients.profile.products.totalAmount', 'Total Product Spend')}
              value={fmtMoney(productsSummary.totalAmount)}
              icon={<AppIcon name="payments" size="md" />}
              variant="emerald"
            />
          </div>

          <TableFilterBar
            searchValue={productsSearch}
            onSearchChange={(val) => {
              setProductsSearch(val);
              setProductsPage(1);
            }}
            searchPlaceholder={t(
              'clinicPatients.profile.products.searchPlaceholder',
              'Search by product name, SKU, invoice #, or doctor...',
            )}
          />

          <DataTableShell
            loading={productsLoading}
            isEmpty={products.length === 0}
            emptyState={{
              icon: <AppIcon name="shopping_bag" size="lg" />,
              title: t(
                'clinicPatients.profile.products.emptyTitle',
                'No Product Purchases Found',
              ),
              description: t(
                'clinicPatients.profile.products.emptyDesc',
                'Products purchased during visits or direct inventory sales will appear here.',
              ),
            }}
            pagination={
              productsTotal > 0
                ? {
                    currentPage: productsPage,
                    totalPages: productsTotalPages,
                    pageSize: productsLimit,
                    pageSizeOptions: [10, 25, 50, 100],
                    totalItems: productsTotal,
                    onPageChange: (p) => setProductsPage(p),
                    onPageSizeChange: (sz) => {
                      setProductsLimit(sz);
                      setProductsPage(1);
                    },
                  }
                : null
            }
            mobileCards={products.map((item) => {
              const refLabel =
                item.incomeRecord.appointment?.appointmentNumber ||
                item.incomeRecord.incomeNumber ||
                '—';
              const purchaseDate =
                item.incomeRecord.appointment?.date ||
                item.incomeRecord.incomeDate ||
                item.createdAt;
              return (
                <div key={item.id} className="p-4 space-y-2 bg-light-surface">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-bold text-body-md text-light-on-surface">
                        {item.productName}
                      </div>
                      {item.inventoryItem?.sku && (
                        <span className="text-[11px] font-mono text-light-on-surface-variant">
                          SKU: {item.inventoryItem.sku}
                        </span>
                      )}
                    </div>
                    <StageBadge
                      variant={item.paymentStatus === 'PAID' ? 'emerald' : 'amber'}
                      size="sm"
                    >
                      {item.paymentStatus === 'PAID'
                        ? t('clinicPatients.profile.products.paidBadge', 'Paid')
                        : t('clinicPatients.profile.products.pendingBadge', 'Pending')}
                    </StageBadge>
                  </div>

                  <div className="flex items-center justify-between text-label-md text-light-on-surface-variant">
                    <span>{formatDate(purchaseDate)}</span>
                    <button
                      type="button"
                      onClick={() => navigate(getIncomeHref(item.incomeRecord))}
                      className="font-mono font-bold text-medical-blue hover:underline bg-transparent border-0 p-0 cursor-pointer"
                    >
                      {refLabel}
                    </button>
                  </div>

                  <div className="flex items-center justify-between bg-light-surface-container-low px-3 py-2 rounded-lg border border-hairline-border text-body-sm">
                    <span className="tabular-nums">
                      {item.quantity} × {fmtMoney(item.unitPrice)}
                    </span>
                    <strong className="text-light-on-surface tabular-nums">
                      {fmtMoney(item.lineTotal)}
                    </strong>
                  </div>
                </div>
              );
            })}
          >
            <div className="overflow-x-auto bento-thin-scroll">
              <table className="w-full min-w-[820px] border-collapse text-left">
                <thead>
                  <tr className="bg-slate-well border-b border-hairline-border">
                    <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                      {t('clinicPatients.profile.products.colProduct', 'Product & SKU')}
                    </th>
                    <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                      {t('clinicPatients.profile.products.colPurchaseDate', 'Purchase Date')}
                    </th>
                    <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                      {t('clinicPatients.profile.products.colReference', 'Invoice / Source')}
                    </th>
                    <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                      {t('clinicPatients.profile.products.colDoctor', 'Doctor')}
                    </th>
                    <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant text-right">
                      {t('clinicPatients.profile.products.colQtyUnit', 'Qty × Price')}
                    </th>
                    <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant text-right">
                      {t('clinicPatients.profile.products.colTotal', 'Amount')}
                    </th>
                    <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant text-center">
                      {t('clinicPatients.profile.products.colPaymentStatus', 'Payment')}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline-border">
                  {products.map((item) => {
                    const refLabel =
                      item.incomeRecord.appointment?.appointmentNumber ||
                      item.incomeRecord.incomeNumber ||
                      '—';
                    const purchaseDate =
                      item.incomeRecord.appointment?.date ||
                      item.incomeRecord.incomeDate ||
                      item.createdAt;
                    const isInventory =
                      item.incomeRecord.incomeType === 'INVENTORY' || !item.incomeRecord.appointmentId;
                    return (
                      <tr key={item.id} className="hover:bg-slate-well/60 transition-colors">
                        <td className="px-4 py-3.5">
                          <div className="font-bold text-body-sm text-light-on-surface">
                            {item.productName}
                          </div>
                          <div className="text-label-sm text-light-on-surface-variant font-mono">
                            {item.inventoryItem?.sku || '—'}
                            {item.inventoryItem?.category?.name &&
                              ` · ${item.inventoryItem.category.name}`}
                          </div>
                        </td>
                        <td className="px-4 py-3.5 text-body-sm tabular-nums">
                          {formatDate(purchaseDate)}
                        </td>
                        <td className="px-4 py-3.5">
                          <button
                            type="button"
                            onClick={() => navigate(getIncomeHref(item.incomeRecord))}
                            className="font-mono text-label-md font-bold text-medical-blue hover:underline bg-transparent border-0 p-0 cursor-pointer"
                          >
                            {refLabel}
                          </button>
                          <div className="text-[11px] text-light-on-surface-variant mt-0.5">
                            {isInventory
                              ? t('clinicPatients.profile.products.inventorySource', 'Direct Sale')
                              : t('clinicPatients.profile.products.appointmentSource', 'Appointment')}
                          </div>
                        </td>
                        <td className="px-4 py-3.5 text-body-sm text-light-on-surface">
                          {item.incomeRecord.doctor?.name
                            ? `Dr. ${item.incomeRecord.doctor.name}`
                            : '—'}
                        </td>
                        <td className="px-4 py-3.5 text-right text-body-sm tabular-nums">
                          {item.quantity} × {fmtMoney(item.unitPrice)}
                        </td>
                        <td className="px-4 py-3.5 text-right font-bold text-body-sm text-light-on-surface tabular-nums">
                          {fmtMoney(item.lineTotal)}
                        </td>
                        <td className="px-4 py-3.5 text-center">
                          <StageBadge
                            variant={item.paymentStatus === 'PAID' ? 'emerald' : 'amber'}
                            size="sm"
                          >
                            {item.paymentStatus === 'PAID'
                              ? t('clinicPatients.profile.products.paidBadge', 'Paid')
                              : t('clinicPatients.profile.products.pendingBadge', 'Pending')}
                          </StageBadge>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </DataTableShell>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB D: SERVICES HISTORY                                             */}
      {/* =================================================================== */}
      {activeTab === 'services' && (
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <KpiStatCard
              label={t('clinicPatients.profile.services.totalReceived', 'Services Completed')}
              value={servicesSummary.completedCount}
              icon={<AppIcon name="check_circle" size="md" />}
              variant="emerald"
            />
            <KpiStatCard
              label={t('clinicPatients.profile.services.pendingCount', 'Pending Completion')}
              value={servicesSummary.pendingCount}
              icon={<AppIcon name="pending_actions" size="md" />}
              variant="amber"
            />
            <KpiStatCard
              label={t('clinicPatients.profile.services.totalBilled', 'Total Billed Amount')}
              value={fmtMoney(servicesSummary.completedAmount)}
              icon={<AppIcon name="payments" size="md" />}
              variant="blue"
            />
          </div>

          <TableFilterBar<string>
            searchValue={servicesSearch}
            onSearchChange={(val) => {
              setServicesSearch(val);
              setServicesPage(1);
            }}
            searchPlaceholder={t(
              'clinicPatients.profile.services.searchPlaceholder',
              'Search by service name, doctor, or reference #...',
            )}
            stageFilters={[
              {
                key: 'ALL',
                label: t('clinicPatients.profile.services.filterAll', 'All Services'),
                count: servicesSummary.totalLines,
                variant: 'slate',
              },
              {
                key: 'COMPLETED',
                label: t('clinicPatients.profile.services.filterCompleted', 'Completed'),
                count: servicesSummary.completedCount,
                variant: 'emerald',
              },
              {
                key: 'PENDING',
                label: t('clinicPatients.profile.services.filterPending', 'Pending'),
                count: servicesSummary.pendingCount,
                variant: 'amber',
              },
            ]}
            activeStage={servicesStatus}
            onStageChange={(val) => {
              setServicesStatus(val);
              setServicesPage(1);
            }}
          />

          <DataTableShell
            loading={servicesLoading}
            isEmpty={services.length === 0}
            emptyState={{
              icon: <AppIcon name="medical_services" size="lg" />,
              title: t('clinicPatients.profile.services.emptyTitle', 'No Services Recorded'),
              description: t(
                'clinicPatients.profile.services.emptyDesc',
                'Clinical services linked to this patient will appear here.',
              ),
            }}
            pagination={
              servicesTotal > 0
                ? {
                    currentPage: servicesPage,
                    totalPages: servicesTotalPages,
                    pageSize: servicesLimit,
                    pageSizeOptions: [10, 25, 50, 100],
                    totalItems: servicesTotal,
                    onPageChange: (p) => setServicesPage(p),
                    onPageSizeChange: (sz) => {
                      setServicesLimit(sz);
                      setServicesPage(1);
                    },
                  }
                : null
            }
            mobileCards={services.map((srv) => {
              const refLabel =
                srv.incomeRecord.appointment?.appointmentNumber ||
                srv.incomeRecord.incomeNumber ||
                '—';
              const srvDate =
                srv.completedAt ||
                srv.incomeRecord.appointment?.date ||
                srv.incomeRecord.incomeDate ||
                srv.createdAt;
              return (
                <div key={srv.id} className="p-4 space-y-2 bg-light-surface">
                  <div className="flex items-start justify-between gap-2">
                    <div className="font-bold text-body-md text-light-on-surface">
                      {srv.serviceName}
                    </div>
                    <StageBadge variant={srv.isCompleted ? 'emerald' : 'amber'} size="sm">
                      {srv.isCompleted
                        ? t('clinicPatients.profile.services.completedBadge', 'Completed')
                        : t('clinicPatients.profile.services.pendingBadge', 'Pending')}
                    </StageBadge>
                  </div>

                  <div className="flex items-center justify-between text-label-md text-light-on-surface-variant">
                    <span>
                      {formatDate(srvDate)} · {srv.doctor?.name ? `Dr. ${srv.doctor.name}` : '—'}
                    </span>
                    <button
                      type="button"
                      onClick={() => navigate(getIncomeHref(srv.incomeRecord))}
                      className="font-mono font-bold text-medical-blue hover:underline bg-transparent border-0 p-0 cursor-pointer"
                    >
                      {refLabel}
                    </button>
                  </div>

                  <div className="flex items-center justify-between bg-light-surface-container-low px-3 py-2 rounded-lg border border-hairline-border text-body-sm">
                    <span className="tabular-nums">
                      {srv.quantity} × {fmtMoney(srv.unitPrice)}
                    </span>
                    <strong className="text-light-on-surface tabular-nums">
                      {fmtMoney(srv.lineTotal)}
                    </strong>
                  </div>
                </div>
              );
            })}
          >
            <div className="overflow-x-auto bento-thin-scroll">
              <table className="w-full min-w-[860px] border-collapse text-left">
                <thead>
                  <tr className="bg-slate-well border-b border-hairline-border">
                    <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                      {t('clinicPatients.profile.services.colService', 'Service')}
                    </th>
                    <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                      {t('clinicPatients.profile.services.colDate', 'Date')}
                    </th>
                    <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                      {t('clinicPatients.profile.services.colReference', 'Reference')}
                    </th>
                    <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                      {t('clinicPatients.profile.services.colDoctor', 'Doctor')}
                    </th>
                    <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant text-right">
                      {t('clinicPatients.profile.services.colQtyPrice', 'Qty × Price')}
                    </th>
                    <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant text-right">
                      {t('clinicPatients.profile.services.colDiscount', 'Discount')}
                    </th>
                    <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant text-right">
                      {t('clinicPatients.profile.services.colTotal', 'Net Amount')}
                    </th>
                    <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant text-center">
                      {t('clinicPatients.profile.services.colStatus', 'Status')}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline-border">
                  {services.map((srv) => {
                    const refLabel =
                      srv.incomeRecord.appointment?.appointmentNumber ||
                      srv.incomeRecord.incomeNumber ||
                      '—';
                    const srvDate =
                      srv.completedAt ||
                      srv.incomeRecord.appointment?.date ||
                      srv.incomeRecord.incomeDate ||
                      srv.createdAt;
                    const discountAmt = Number(srv.discountAmount || 0);
                    return (
                      <tr key={srv.id} className="hover:bg-slate-well/60 transition-colors">
                        <td className="px-4 py-3.5 font-bold text-body-sm text-light-on-surface">
                          {srv.serviceName}
                        </td>
                        <td className="px-4 py-3.5 text-body-sm tabular-nums">
                          {formatDate(srvDate)}
                        </td>
                        <td className="px-4 py-3.5">
                          <button
                            type="button"
                            onClick={() => navigate(getIncomeHref(srv.incomeRecord))}
                            className="font-mono text-label-md font-bold text-medical-blue hover:underline bg-transparent border-0 p-0 cursor-pointer"
                          >
                            {refLabel}
                          </button>
                        </td>
                        <td className="px-4 py-3.5 text-body-sm text-light-on-surface">
                          {srv.doctor?.name ? `Dr. ${srv.doctor.name}` : '—'}
                        </td>
                        <td className="px-4 py-3.5 text-right text-body-sm tabular-nums">
                          {srv.quantity} × {fmtMoney(srv.unitPrice)}
                        </td>
                        <td className="px-4 py-3.5 text-right text-body-sm text-light-on-surface-variant tabular-nums">
                          {discountAmt > 0 ? `-${fmtMoney(discountAmt)}` : '—'}
                        </td>
                        <td className="px-4 py-3.5 text-right font-bold text-body-sm text-light-on-surface tabular-nums">
                          {fmtMoney(srv.lineTotal)}
                        </td>
                        <td className="px-4 py-3.5 text-center">
                          <div className="inline-flex items-center gap-1 flex-wrap justify-center">
                            <StageBadge
                              variant={srv.isCompleted ? 'emerald' : 'amber'}
                              size="sm"
                            >
                              {srv.isCompleted
                                ? t('clinicPatients.profile.services.completedBadge', 'Completed')
                                : t('clinicPatients.profile.services.pendingBadge', 'Pending')}
                            </StageBadge>
                            {srv.isCompleted && (
                              <StageBadge
                                variant={srv.paymentStatus === 'PAID' ? 'blue' : 'slate'}
                                size="sm"
                              >
                                {srv.paymentStatus === 'PAID'
                                  ? t('clinicPatients.profile.services.paidBadge', 'Paid')
                                  : t('clinicPatients.profile.services.unpaidBadge', 'Unpaid')}
                              </StageBadge>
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
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB E: CLINICAL HISTORY (Notes, Odontogram/Treatments, Plans)       */}
      {/* =================================================================== */}
      {activeTab === 'clinical' && (
        <div className="flex flex-col gap-4">
          <BentoCard padding="sm">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <SegmentedTabs<ClinicalSubTab>
                value={clinicalSubTab}
                onChange={setClinicalSubTab}
                items={[
                  {
                    key: 'notes',
                    label: t('clinicPatients.profile.clinical.subTabNotes', 'Clinical Notes'),
                    icon: <AppIcon name="description" size="sm" />,
                    count: stats.clinical.notesCount,
                  },
                  {
                    key: 'odontogram',
                    label: t(
                      'clinicPatients.profile.clinical.subTabOdontogram',
                      'Odontogram & Treatments',
                    ),
                    icon: <ToothIcon size={15} />,
                    count:
                      stats.clinical.odontogramTreatmentsCount +
                      stats.clinical.odontogramDiagnosticsCount,
                  },
                  {
                    key: 'plans',
                    label: t('clinicPatients.profile.clinical.subTabPlans', 'Treatment Plans'),
                    icon: <AppIcon name="assignment" size="sm" />,
                    count: stats.clinical.treatmentPlansCount,
                  },
                ]}
              />

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {clinicalSubTab === 'notes' && canAddNote && (
                  <button
                    type="button"
                    onClick={() => setIsAddNoteOpen(true)}
                    className="ui-btn-primary !min-h-[40px]"
                  >
                    <AppIcon name="note_add" size="sm" />
                    <span>{t('clinicPatients.clinicalHistoryModal.addNoteBtn', 'Add Note')}</span>
                  </button>
                )}
                {clinicalSubTab === 'odontogram' && (
                  <button
                    type="button"
                    onClick={() => navigate(`/clinic/patients/${patient.id}/odontogram`)}
                    className="ui-btn-secondary !min-h-[40px]"
                  >
                    <ToothIcon size={15} />
                    <span>
                      {t('clinicPatients.profile.clinical.openOdontogram', 'Open Odontogram')}
                    </span>
                  </button>
                )}
                {clinicalSubTab === 'plans' && (
                  <button
                    type="button"
                    onClick={() => navigate(`/clinic/patients/${patient.id}/treatment-plan`)}
                    className="ui-btn-secondary !min-h-[40px]"
                  >
                    <AppIcon name="assignment" size="sm" />
                    <span>
                      {t(
                        'clinicPatients.profile.clinical.openTreatmentPlan',
                        'Open Treatment Plan',
                      )}
                    </span>
                  </button>
                )}
              </div>
            </div>
          </BentoCard>

          {/* Sub-Tab 1: Clinical Notes */}
          {clinicalSubTab === 'notes' && (
            <div className="flex flex-col gap-4">
              <TableFilterBar
                searchValue={notesSearch}
                onSearchChange={(val) => {
                  setNotesSearch(val);
                  setNotesPage(1);
                }}
                searchPlaceholder={t(
                  'clinicPatients.clinicalHistoryModal.searchPlaceholder',
                  'Search notes by topic or content...',
                )}
              />

              <BentoCard padding="md" className="flex flex-col gap-3">
                {notesLoading ? (
                  <div className="py-10 flex flex-col items-center justify-center gap-2 text-light-on-surface-variant">
                    <AppIcon name="progress_activity" size="lg" className="animate-spin text-medical-blue" />
                    <span className="text-body-sm">
                      {t('clinicPatients.clinicalHistoryModal.loading', 'Loading clinical history...')}
                    </span>
                  </div>
                ) : notes.length === 0 ? (
                  <EmptyState
                    icon={<AppIcon name="description" size="lg" />}
                    title={t(
                      'clinicPatients.clinicalHistoryModal.emptyTitle',
                      'No Clinical Notes Recorded',
                    )}
                    description={t(
                      'clinicPatients.clinicalHistoryModal.emptyHelp',
                      'No clinical notes have been added for this patient yet.',
                    )}
                    action={
                      canAddNote ? (
                        <button
                          type="button"
                          onClick={() => setIsAddNoteOpen(true)}
                          className="ui-btn-primary !min-h-[40px]"
                        >
                          <AppIcon name="note_add" size="sm" />
                          <span>
                            {t('clinicPatients.clinicalHistoryModal.addNoteBtn', 'Add Note')}
                          </span>
                        </button>
                      ) : undefined
                    }
                  />
                ) : (
                  <div className="flex flex-col gap-3">
                    {notes.map((item) => {
                      const canDeleteNote =
                        isTenantAdmin || (user?.id && item.createdById === user.id);
                      return (
                        <div
                          key={item.id}
                          className="bg-light-surface-container-low border border-hairline-border rounded-xl p-4 flex flex-col gap-2.5"
                        >
                          <div className="flex items-start justify-between flex-wrap gap-2">
                            <div className="flex items-center gap-2 flex-wrap">
                              <StageBadge variant="blue" size="sm">
                                <AppIcon name="calendar_today" size="xs" />
                                <span>{formatDate(item.noteDate, { format: 'medium' })}</span>
                              </StageBadge>
                              {item.topic && (
                                <StageBadge variant="violet" size="sm">
                                  <span>{item.topic}</span>
                                </StageBadge>
                              )}
                            </div>

                            {canDeleteNote && (
                              <Tooltip
                                content={t(
                                  'clinicPatients.clinicalHistoryModal.deleteNoteTitle',
                                  'Delete Clinical Note',
                                )}
                              >
                                <button
                                  type="button"
                                  onClick={() => setDeleteNoteId(item.id)}
                                  className="ui-action-well-rose !w-8 !h-8"
                                  aria-label={t(
                                    'clinicPatients.clinicalHistoryModal.deleteNoteTitle',
                                    'Delete Clinical Note',
                                  )}
                                >
                                  <AppIcon name="delete" size="xs" />
                                </button>
                              </Tooltip>
                            )}
                          </div>

                          <div className="text-body-md text-light-on-surface whitespace-pre-wrap break-words leading-relaxed">
                            {item.note}
                          </div>

                          <div className="flex items-center justify-between flex-wrap gap-2 pt-2 border-t border-dashed border-hairline-border text-label-sm text-light-on-surface-variant">
                            <span>
                              {t('clinicPatients.clinicalHistoryModal.createdBy', 'Created by')}:{' '}
                              <strong className="text-light-on-surface">
                                {item.createdBy?.name || item.createdBy?.email || 'Staff'}
                              </strong>
                            </span>
                            <span className="tabular-nums">{formatDateTime(item.createdAt)}</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {notesTotal > 0 && (
                  <div className="pt-2 border-t border-hairline-border">
                    <Pagination
                      currentPage={notesPage}
                      totalPages={notesTotalPages}
                      pageSize={notesLimit}
                      pageSizeOptions={[10, 25, 50, 100]}
                      totalItems={notesTotal}
                      onPageChange={(p) => setNotesPage(p)}
                      onPageSizeChange={(sz) => {
                        setNotesLimit(sz);
                        setNotesPage(1);
                      }}
                    />
                  </div>
                )}
              </BentoCard>
            </div>
          )}

          {/* Sub-Tab 2: Odontogram & Tooth Treatments */}
          {clinicalSubTab === 'odontogram' && (
            <div className="flex flex-col gap-4">
              {clinicalData?.odontogram && (
                <BentoCard padding="sm">
                  <div className="flex items-center justify-between flex-wrap gap-2 text-body-sm">
                    <div className="flex items-center gap-2">
                      <ToothIcon size={16} className="text-teal-600" />
                      <span className="font-semibold text-light-on-surface">
                        {t('clinicPatients.profile.clinical.teethModel', 'Teeth Model')}:
                      </span>
                      <StageBadge variant="blue" size="sm">
                        {clinicalData.odontogram.teethModel}
                      </StageBadge>
                    </div>
                    {clinicalData.odontogram.notes && (
                      <span className="text-light-on-surface-variant">
                        {clinicalData.odontogram.notes}
                      </span>
                    )}
                  </div>
                </BentoCard>
              )}

              {/* Treatments Section */}
              <div className="space-y-2">
                <h3 className="font-headline text-body-lg font-bold text-light-on-surface m-0">
                  {t('clinicPatients.profile.clinical.treatmentsTitle', 'Tooth Treatments')} (
                  {clinicalData?.treatments.length || 0})
                </h3>
                <DataTableShell
                  loading={clinicalLoading}
                  isEmpty={!clinicalData || clinicalData.treatments.length === 0}
                  emptyState={{
                    icon: <ToothIcon size={24} />,
                    title: t(
                      'clinicPatients.profile.clinical.emptyTreatments',
                      'No odontogram treatments recorded yet.',
                    ),
                  }}
                  pagination={
                    clinicalData && clinicalData.treatments.length > 0
                      ? {
                          currentPage: treatmentsPage,
                          totalPages: Math.max(
                            1,
                            Math.ceil(clinicalData.treatments.length / treatmentsLimit),
                          ),
                          pageSize: treatmentsLimit,
                          pageSizeOptions: [10, 25, 50, 100],
                          totalItems: clinicalData.treatments.length,
                          onPageChange: (p) => setTreatmentsPage(p),
                          onPageSizeChange: (sz) => {
                            setTreatmentsLimit(sz);
                            setTreatmentsPage(1);
                          },
                        }
                      : null
                  }
                  mobileCards={pagedTreatments.map((tr) => (
                    <div key={tr.id} className="p-4 space-y-2 bg-light-surface">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span
                            className="w-3 h-3 rounded-full shrink-0"
                            style={{ backgroundColor: tr.color }}
                          />
                          <span className="font-bold text-body-md text-light-on-surface">
                            {tr.treatmentName}
                          </span>
                        </div>
                        <StageBadge
                          variant={TREATMENT_STATUS_VARIANTS[tr.status] || 'slate'}
                          size="sm"
                        >
                          {t(
                            `clinicPatients.profile.clinical.treatmentStatuses.${tr.status}`,
                            tr.status,
                          )}
                        </StageBadge>
                      </div>
                      <div className="text-label-md text-light-on-surface-variant">
                        #{tr.toothNumber} ·{' '}
                        {tr.surface === 'WHOLE'
                          ? t('clinicPatients.profile.clinical.wholeTooth', 'Whole Tooth')
                          : tr.surface}
                        {tr.cost ? ` · ${fmtMoney(tr.cost)}` : ''}
                      </div>
                    </div>
                  ))}
                >
                  <div className="overflow-x-auto bento-thin-scroll">
                    <table className="w-full min-w-[760px] border-collapse text-left">
                      <thead>
                        <tr className="bg-slate-well border-b border-hairline-border">
                          <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                            {t('clinicPatients.profile.clinical.colTooth', 'Tooth')}
                          </th>
                          <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                            {t('clinicPatients.profile.clinical.colSurface', 'Surface')}
                          </th>
                          <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                            {t('clinicPatients.profile.clinical.colFinding', 'Condition / Procedure')}
                          </th>
                          <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                            {t('clinicPatients.profile.clinical.colStatus', 'Status')}
                          </th>
                          <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant text-right">
                            {t('clinicPatients.profile.clinical.colCost', 'Cost')}
                          </th>
                          <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                            {t('clinicPatients.profile.clinical.colDate', 'Date')}
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-hairline-border">
                        {pagedTreatments.map((tr) => (
                          <tr key={tr.id} className="hover:bg-slate-well/60 transition-colors">
                            <td className="px-4 py-3 font-mono font-bold text-body-sm">
                              #{tr.toothNumber}
                            </td>
                            <td className="px-4 py-3 text-body-sm">
                              {tr.surface === 'WHOLE'
                                ? t('clinicPatients.profile.clinical.wholeTooth', 'Whole Tooth')
                                : tr.surface}
                            </td>
                            <td className="px-4 py-3 text-body-sm font-semibold text-light-on-surface">
                              <div className="flex items-center gap-2">
                                <span
                                  className="w-2.5 h-2.5 rounded-full shrink-0"
                                  style={{ backgroundColor: tr.color }}
                                />
                                <span>{tr.treatmentName}</span>
                              </div>
                            </td>
                            <td className="px-4 py-3">
                              <StageBadge
                                variant={TREATMENT_STATUS_VARIANTS[tr.status] || 'slate'}
                                size="sm"
                              >
                                {t(
                                  `clinicPatients.profile.clinical.treatmentStatuses.${tr.status}`,
                                  tr.status,
                                )}
                              </StageBadge>
                            </td>
                            <td className="px-4 py-3 text-right font-semibold tabular-nums text-body-sm">
                              {tr.cost ? fmtMoney(tr.cost) : '—'}
                            </td>
                            <td className="px-4 py-3 text-body-sm tabular-nums">
                              {formatDate(tr.completedDate || tr.plannedDate || tr.createdAt)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </DataTableShell>
              </div>

              {/* Diagnostics Section */}
              <div className="space-y-2">
                <h3 className="font-headline text-body-lg font-bold text-light-on-surface m-0">
                  {t('clinicPatients.profile.clinical.diagnosticsTitle', 'Odontogram Diagnostics')}{' '}
                  ({clinicalData?.diagnostics.length || 0})
                </h3>
                <DataTableShell
                  loading={clinicalLoading}
                  isEmpty={!clinicalData || clinicalData.diagnostics.length === 0}
                  emptyState={{
                    icon: <AppIcon name="biotech" size="lg" />,
                    title: t(
                      'clinicPatients.profile.clinical.emptyDiagnostics',
                      'No odontogram diagnostics recorded yet.',
                    ),
                  }}
                  pagination={
                    clinicalData && clinicalData.diagnostics.length > 0
                      ? {
                          currentPage: diagnosticsPage,
                          totalPages: Math.max(
                            1,
                            Math.ceil(clinicalData.diagnostics.length / diagnosticsLimit),
                          ),
                          pageSize: diagnosticsLimit,
                          pageSizeOptions: [10, 25, 50, 100],
                          totalItems: clinicalData.diagnostics.length,
                          onPageChange: (p) => setDiagnosticsPage(p),
                          onPageSizeChange: (sz) => {
                            setDiagnosticsLimit(sz);
                            setDiagnosticsPage(1);
                          },
                        }
                      : null
                  }
                  mobileCards={pagedDiagnostics.map((d) => (
                    <div key={d.id} className="p-4 space-y-1.5 bg-light-surface">
                      <div className="flex items-center gap-2">
                        <span
                          className="w-3 h-3 rounded-full shrink-0"
                          style={{ backgroundColor: d.color }}
                        />
                        <span className="font-bold text-body-md text-light-on-surface">
                          {d.diagnosticName}
                        </span>
                      </div>
                      <div className="text-label-md text-light-on-surface-variant">
                        #{d.toothNumber} ·{' '}
                        {d.surface === 'WHOLE'
                          ? t('clinicPatients.profile.clinical.wholeTooth', 'Whole Tooth')
                          : d.surface}{' '}
                        · {formatDate(d.diagnosedAt)}
                      </div>
                    </div>
                  ))}
                >
                  <div className="overflow-x-auto bento-thin-scroll">
                    <table className="w-full min-w-[720px] border-collapse text-left">
                      <thead>
                        <tr className="bg-slate-well border-b border-hairline-border">
                          <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                            {t('clinicPatients.profile.clinical.colTooth', 'Tooth')}
                          </th>
                          <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                            {t('clinicPatients.profile.clinical.colSurface', 'Surface')}
                          </th>
                          <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                            {t('clinicPatients.profile.clinical.colFinding', 'Condition / Procedure')}
                          </th>
                          <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                            {t('clinicPatients.profile.clinical.colBy', 'Recorded By')}
                          </th>
                          <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                            {t('clinicPatients.profile.clinical.colDate', 'Date')}
                          </th>
                          <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                            {t('clinicPatients.profile.clinical.colNotes', 'Notes')}
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-hairline-border">
                        {pagedDiagnostics.map((d) => (
                          <tr key={d.id} className="hover:bg-slate-well/60 transition-colors">
                            <td className="px-4 py-3 font-mono font-bold text-body-sm">
                              #{d.toothNumber}
                            </td>
                            <td className="px-4 py-3 text-body-sm">
                              {d.surface === 'WHOLE'
                                ? t('clinicPatients.profile.clinical.wholeTooth', 'Whole Tooth')
                                : d.surface}
                            </td>
                            <td className="px-4 py-3 text-body-sm font-semibold text-light-on-surface">
                              <div className="flex items-center gap-2">
                                <span
                                  className="w-2.5 h-2.5 rounded-full shrink-0"
                                  style={{ backgroundColor: d.color }}
                                />
                                <span>{d.diagnosticName}</span>
                              </div>
                            </td>
                            <td className="px-4 py-3 text-body-sm">
                              {d.diagnosedBy?.name || '—'}
                            </td>
                            <td className="px-4 py-3 text-body-sm tabular-nums">
                              {formatDate(d.diagnosedAt)}
                            </td>
                            <td className="px-4 py-3 text-body-sm text-light-on-surface-variant">
                              {d.notes || '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </DataTableShell>
              </div>
            </div>
          )}

          {/* Sub-Tab 3: Proposed Treatment Plans */}
          {clinicalSubTab === 'plans' && (
            <BentoCard padding="md" className="flex flex-col gap-3">
              {clinicalLoading ? (
                <div className="py-10 flex items-center justify-center">
                  <AppIcon name="progress_activity" size="lg" className="animate-spin text-medical-blue" />
                </div>
              ) : !clinicalData || clinicalData.treatmentPlans.length === 0 ? (
                <EmptyState
                  icon={<AppIcon name="assignment" size="lg" />}
                  title={t(
                    'clinicPatients.profile.clinical.emptyPlans',
                    'No proposed treatment plans created yet.',
                  )}
                  action={
                    <button
                      type="button"
                      onClick={() => navigate(`/clinic/patients/${patient.id}/treatment-plan`)}
                      className="ui-btn-primary !min-h-[40px]"
                    >
                      <AppIcon name="assignment" size="sm" />
                      <span>
                        {t(
                          'clinicPatients.profile.clinical.openTreatmentPlan',
                          'Open Treatment Plan',
                        )}
                      </span>
                    </button>
                  }
                />
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {clinicalData.treatmentPlans.map((plan) => (
                    <div
                      key={plan.id}
                      className="rounded-xl border border-hairline-border bg-light-surface-container-low p-4 flex flex-col gap-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="font-headline font-bold text-body-lg text-light-on-surface">
                            {plan.name}
                          </div>
                          <div className="text-label-sm text-light-on-surface-variant mt-0.5">
                            {t('clinicPatients.profile.clinical.servicesCount', {
                              count: plan.itemsCount,
                              defaultValue: `${plan.itemsCount} service(s)`,
                            })}
                          </div>
                        </div>
                        <StageBadge variant={PLAN_STATUS_VARIANTS[plan.status] || 'slate'} size="sm">
                          {plan.status}
                        </StageBadge>
                      </div>

                      {plan.items.length > 0 && (
                        <div className="space-y-1.5 max-h-[210px] overflow-y-auto bento-thin-scroll pr-1">
                          {plan.items.map((it) => (
                            <div
                              key={it.id}
                              className="flex items-center justify-between gap-2 bg-light-surface px-3 py-2 rounded-lg border border-hairline-border text-label-md"
                            >
                              <div className="min-w-0">
                                <div className="font-semibold text-light-on-surface truncate">
                                  {it.treatmentName || it.serviceName || 'Treatment'}
                                </div>
                                <div className="text-[11px] text-light-on-surface-variant">
                                  {it.otTeethNumber ? `#${it.otTeethNumber}` : ''}
                                  {it.doctorName ? ` · Dr. ${it.doctorName}` : ''}
                                </div>
                              </div>
                              <strong className="font-mono text-light-on-surface tabular-nums shrink-0">
                                {fmtMoney(it.subtotal)}
                              </strong>
                            </div>
                          ))}
                        </div>
                      )}

                      <div className="flex items-center justify-between pt-2 border-t border-hairline-border mt-auto">
                        <span className="text-label-md font-semibold text-light-on-surface-variant">
                          {t('patientTreatmentPlan.total', 'Total')}
                        </span>
                        <span className="text-body-lg font-extrabold text-emerald-700 dark:text-emerald-300 tabular-nums">
                          {fmtMoney(plan.totalAmount)}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </BentoCard>
          )}
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB F: PAYMENT HISTORY (Transactions & Invoices Sub-Tabs)           */}
      {/* =================================================================== */}
      {activeTab === 'payments' && (
        <div className="flex flex-col gap-4">
          {/* 4-Card Summary Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <KpiStatCard
              label={t('clinicPatients.profile.payments.totalBilled', 'Total Billed')}
              value={fmtMoney(paymentsSummary.totalBilled)}
              icon={<AppIcon name="receipt" size="md" />}
              variant="slate"
            />
            <KpiStatCard
              label={t('clinicPatients.profile.payments.totalPaid', 'Total Paid')}
              value={fmtMoney(paymentsSummary.totalPaid)}
              icon={<AppIcon name="payments" size="md" />}
              variant="emerald"
            />
            <KpiStatCard
              label={t('clinicPatients.profile.payments.advanceApplied', 'Advance Applied')}
              value={fmtMoney(paymentsSummary.advanceApplied)}
              icon={<AppIcon name="account_balance_wallet" size="md" />}
              variant="blue"
            />
            <KpiStatCard
              label={t('clinicPatients.profile.payments.pendingBalance', 'Pending Balance')}
              value={fmtMoney(paymentsSummary.pendingBalance)}
              icon={<AppIcon name="pending_actions" size="md" />}
              variant="amber"
            />
          </div>

          <BentoCard padding="sm">
            <SegmentedTabs<PaymentSubTab>
              value={paymentSubTab}
              onChange={(sub) => {
                setPaymentSubTab(sub);
                setPaymentsStatusFilter('ALL');
                setPaymentsPage(1);
              }}
              items={[
                {
                  key: 'transactions',
                  label: t(
                    'clinicPatients.profile.payments.subTabTransactions',
                    'Payment Transactions',
                  ),
                  icon: <AppIcon name="payments" size="sm" />,
                  count: paymentsSummary.transactionsCount,
                },
                {
                  key: 'invoices',
                  label: t(
                    'clinicPatients.profile.payments.subTabInvoices',
                    'Invoices & Balances',
                  ),
                  icon: <AppIcon name="receipt_long" size="sm" />,
                  count: paymentsSummary.invoicesCount,
                },
              ]}
            />
          </BentoCard>

          <TableFilterBar
            searchValue={paymentsSearch}
            onSearchChange={(val) => {
              setPaymentsSearch(val);
              setPaymentsPage(1);
            }}
            searchPlaceholder={t(
              'clinicPatients.profile.payments.searchPlaceholder',
              'Search by reference #, method, doctor, or notes...',
            )}
            dropdownFilters={
              <div className="flex flex-wrap items-center gap-2.5">
                <select
                  className="ui-select min-w-[160px]"
                  value={paymentsTypeFilter}
                  onChange={(e) => {
                    setPaymentsTypeFilter(e.target.value as 'ALL' | 'APPOINTMENT' | 'INVENTORY');
                    setPaymentsPage(1);
                  }}
                >
                  <option value="ALL">
                    {t('clinicPatients.profile.payments.allTypes', 'All Types')}
                  </option>
                  <option value="APPOINTMENT">
                    {t('clinicPatients.profile.payments.typeAppointment', 'Appointment')}
                  </option>
                  <option value="INVENTORY">
                    {t('clinicPatients.profile.payments.typeInventory', 'Inventory')}
                  </option>
                </select>

                {paymentSubTab === 'transactions' ? (
                  <select
                    className="ui-select min-w-[170px]"
                    value={paymentsStatusFilter}
                    onChange={(e) => {
                      setPaymentsStatusFilter(e.target.value);
                      setPaymentsPage(1);
                    }}
                  >
                    <option value="ALL">
                      {t('clinicPatients.profile.payments.allPaymentModes', 'All Modes')}
                    </option>
                    <option value="DIRECT">
                      {t('clinicPatients.profile.payments.modeDirect', 'Direct Payment')}
                    </option>
                    <option value="ADVANCE_USED">
                      {t('clinicPatients.profile.payments.modeAdvanceUsed', 'Uses Advance')}
                    </option>
                  </select>
                ) : (
                  <select
                    className="ui-select min-w-[170px]"
                    value={paymentsStatusFilter}
                    onChange={(e) => {
                      setPaymentsStatusFilter(e.target.value);
                      setPaymentsPage(1);
                    }}
                  >
                    <option value="ALL">
                      {t('clinicPatients.profile.payments.allStatuses', 'All Statuses')}
                    </option>
                    <option value="PAID">
                      {t('clinicPatients.profile.payments.statusPaid', 'Paid')}
                    </option>
                    <option value="PARTIAL">
                      {t('clinicPatients.profile.payments.statusPartial', 'Partially Paid')}
                    </option>
                    <option value="PENDING">
                      {t('clinicPatients.profile.payments.statusPending', 'Pending')}
                    </option>
                  </select>
                )}
              </div>
            }
          />

          {paymentSubTab === 'transactions' ? (
            <DataTableShell
              loading={paymentsLoading}
              isEmpty={paymentTransactions.length === 0}
              emptyState={{
                icon: <AppIcon name="payments" size="lg" />,
                title: t(
                  'clinicPatients.profile.payments.emptyTransactionsTitle',
                  'No Payment Transactions Found',
                ),
                description: t(
                  'clinicPatients.profile.payments.emptyTransactionsDesc',
                  'Recorded appointment and inventory payments will appear here.',
                ),
              }}
              pagination={
                paymentsTotal > 0
                  ? {
                      currentPage: paymentsPage,
                      totalPages: paymentsTotalPages,
                      pageSize: paymentsLimit,
                      pageSizeOptions: [10, 25, 50, 100],
                      totalItems: paymentsTotal,
                      onPageChange: (p) => setPaymentsPage(p),
                      onPageSizeChange: (sz) => {
                        setPaymentsLimit(sz);
                        setPaymentsPage(1);
                      },
                    }
                  : null
              }
              mobileCards={paymentTransactions.map((pay) => {
                const directAmt = Number(pay.amount || 0);
                const advAmt = Number(pay.advanceUsed || 0);
                const totalAmt = directAmt + advAmt;
                const refLabel =
                  pay.incomeRecord.appointment?.appointmentNumber ||
                  pay.incomeRecord.incomeNumber ||
                  '—';
                return (
                  <div key={pay.id} className="p-4 space-y-2 bg-light-surface">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <button
                          type="button"
                          onClick={() => navigate(getIncomeHref(pay.incomeRecord))}
                          className="font-mono font-bold text-medical-blue hover:underline bg-transparent border-0 p-0 cursor-pointer"
                        >
                          {refLabel}
                        </button>
                        <div className="text-label-sm text-light-on-surface-variant">
                          {formatDate(pay.paymentDate)} · {pay.paymentMethodName}
                        </div>
                      </div>
                      <span className="font-extrabold text-body-md text-emerald-700 dark:text-emerald-300 tabular-nums">
                        {fmtMoney(totalAmt)}
                      </span>
                    </div>

                    <div className="flex items-center justify-between text-label-sm bg-light-surface-container-low px-3 py-2 rounded-lg border border-hairline-border">
                      <span>
                        {t('clinicPatients.profile.payments.colDirectAmount', 'Direct Paid')}:{' '}
                        <strong>{fmtMoney(directAmt)}</strong>
                      </span>
                      <span>
                        {t('clinicPatients.profile.payments.colAdvanceUsed', 'Advance Used')}:{' '}
                        <strong>{fmtMoney(advAmt)}</strong>
                      </span>
                    </div>
                  </div>
                );
              })}
            >
              <div className="overflow-x-auto bento-thin-scroll">
                <table className="w-full min-w-[920px] border-collapse text-left">
                  <thead>
                    <tr className="bg-slate-well border-b border-hairline-border">
                      <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                        {t('clinicPatients.profile.payments.colDate', 'Date')}
                      </th>
                      <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                        {t('clinicPatients.profile.payments.colReference', 'Invoice / Ref #')}
                      </th>
                      <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                        {t('clinicPatients.profile.payments.colDoctor', 'Doctor')}
                      </th>
                      <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                        {t('clinicPatients.profile.payments.colMethod', 'Method')}
                      </th>
                      <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                        {t('clinicPatients.profile.payments.colAllocation', 'Allocation')}
                      </th>
                      <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant text-right">
                        {t('clinicPatients.profile.payments.colDirectAmount', 'Direct Paid')}
                      </th>
                      <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant text-right">
                        {t('clinicPatients.profile.payments.colAdvanceUsed', 'Advance Used')}
                      </th>
                      <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant text-right">
                        {t('clinicPatients.profile.payments.colTotalPaid', 'Total Paid')}
                      </th>
                      <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                        {t('clinicPatients.profile.payments.colRecordedBy', 'Recorded By')}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline-border">
                    {paymentTransactions.map((pay) => {
                      const directAmt = Number(pay.amount || 0);
                      const advAmt = Number(pay.advanceUsed || 0);
                      const totalAmt = directAmt + advAmt;
                      const refLabel =
                        pay.incomeRecord.appointment?.appointmentNumber ||
                        pay.incomeRecord.incomeNumber ||
                        '—';
                      const receiptNumbers =
                        pay.advanceUsages && pay.advanceUsages.length > 0
                          ? pay.advanceUsages
                              .map((u) => u.advancePayment?.receiptNumber)
                              .filter(Boolean)
                          : pay.advancePayment?.receiptNumber
                            ? [pay.advancePayment.receiptNumber]
                            : [];

                      return (
                        <tr key={pay.id} className="hover:bg-slate-well/60 transition-colors">
                          <td className="px-4 py-3.5 text-body-sm tabular-nums">
                            {formatDate(pay.paymentDate)}
                          </td>
                          <td className="px-4 py-3.5">
                            <button
                              type="button"
                              onClick={() => navigate(getIncomeHref(pay.incomeRecord))}
                              className="font-mono text-label-md font-bold text-medical-blue hover:underline bg-transparent border-0 p-0 cursor-pointer"
                            >
                              {refLabel}
                            </button>
                            <div className="text-[11px] text-light-on-surface-variant">
                              {pay.incomeRecord.incomeType === 'INVENTORY'
                                ? t('clinicPatients.profile.payments.typeInventory', 'Inventory')
                                : t('clinicPatients.profile.payments.typeAppointment', 'Appointment')}
                            </div>
                          </td>
                          <td className="px-4 py-3.5 text-body-sm">
                            {pay.incomeRecord.doctor?.name
                              ? `Dr. ${pay.incomeRecord.doctor.name}`
                              : '—'}
                          </td>
                          <td className="px-4 py-3.5 text-body-sm">
                            <span>{pay.paymentMethodName}</span>
                            {receiptNumbers.length > 0 && (
                              <div className="flex flex-wrap gap-1 mt-1">
                                {receiptNumbers.map((rn) => (
                                  <span
                                    key={rn}
                                    className="text-[10.5px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                                  >
                                    {rn}
                                  </span>
                                ))}
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3.5">
                            <StageBadge variant="slate" size="sm">
                              {getAllocationLabel(pay.allocation)}
                            </StageBadge>
                          </td>
                          <td className="px-4 py-3.5 text-right text-body-sm tabular-nums">
                            {fmtMoney(directAmt)}
                          </td>
                          <td className="px-4 py-3.5 text-right text-body-sm text-medical-blue font-semibold tabular-nums">
                            {advAmt > 0 ? fmtMoney(advAmt) : '—'}
                          </td>
                          <td className="px-4 py-3.5 text-right font-bold text-body-sm text-emerald-700 dark:text-emerald-300 tabular-nums">
                            {fmtMoney(totalAmt)}
                          </td>
                          <td className="px-4 py-3.5 text-body-sm text-light-on-surface-variant">
                            {pay.createdBy?.name || '—'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </DataTableShell>
          ) : (
            <DataTableShell
              loading={paymentsLoading}
              isEmpty={paymentInvoices.length === 0}
              emptyState={{
                icon: <AppIcon name="receipt_long" size="lg" />,
                title: t(
                  'clinicPatients.profile.payments.emptyInvoicesTitle',
                  'No Invoices Found',
                ),
                description: t(
                  'clinicPatients.profile.payments.emptyInvoicesDesc',
                  'Bills generated from appointments or product sales will appear here.',
                ),
              }}
              pagination={
                paymentsTotal > 0
                  ? {
                      currentPage: paymentsPage,
                      totalPages: paymentsTotalPages,
                      pageSize: paymentsLimit,
                      pageSizeOptions: [10, 25, 50, 100],
                      totalItems: paymentsTotal,
                      onPageChange: (p) => setPaymentsPage(p),
                      onPageSizeChange: (sz) => {
                        setPaymentsLimit(sz);
                        setPaymentsPage(1);
                      },
                    }
                  : null
              }
              mobileCards={paymentInvoices.map((inv) => {
                const refLabel =
                  inv.appointment?.appointmentNumber || inv.incomeNumber || '—';
                const paid = Number(inv.totalPaid || 0);
                const due = Number(inv.balanceDue || 0);
                const grand = Number(inv.grandTotal || 0);
                const statusLabel =
                  paid > 0 && due <= 0
                    ? t('clinicPatients.profile.payments.statusPaid', 'Paid')
                    : paid > 0 && due > 0
                      ? t('clinicPatients.profile.payments.statusPartial', 'Partially Paid')
                      : t('clinicPatients.profile.payments.statusPending', 'Pending');
                const statusVar: StageVariant =
                  paid > 0 && due <= 0 ? 'emerald' : paid > 0 && due > 0 ? 'blue' : 'amber';
                return (
                  <div key={inv.id} className="p-4 space-y-2.5 bg-light-surface">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="font-mono font-bold text-medical-blue">{refLabel}</span>
                        <div className="text-label-sm text-light-on-surface-variant">
                          {formatDate(inv.appointment?.date || inv.incomeDate)}
                        </div>
                      </div>
                      <StageBadge variant={statusVar} size="sm">
                        {statusLabel}
                      </StageBadge>
                    </div>
                    <div className="grid grid-cols-3 gap-2 text-label-sm bg-light-surface-container-low p-2.5 rounded-lg border border-hairline-border tabular-nums">
                      <div>
                        <span className="block text-light-on-surface-variant">
                          {t('clinicPatients.profile.payments.colGrandTotal', 'Grand Total')}
                        </span>
                        <strong>{fmtMoney(grand)}</strong>
                      </div>
                      <div>
                        <span className="block text-light-on-surface-variant">
                          {t('clinicPatients.profile.payments.colTotalPaid', 'Total Paid')}
                        </span>
                        <strong className="text-emerald-600">{fmtMoney(paid)}</strong>
                      </div>
                      <div>
                        <span className="block text-light-on-surface-variant">
                          {t('clinicPatients.profile.payments.colBalanceDue', 'Balance Due')}
                        </span>
                        <strong className="text-amber-600">{fmtMoney(due)}</strong>
                      </div>
                    </div>
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => navigate(getIncomeHref(inv))}
                        className="ui-btn-secondary !min-h-[40px] text-label-md"
                      >
                        <AppIcon name="open_in_new" size="xs" />
                        <span>{t('clinicPatients.profile.payments.manageInvoice', 'Manage')}</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            >
              <div className="overflow-x-auto bento-thin-scroll">
                <table className="w-full min-w-[860px] border-collapse text-left">
                  <thead>
                    <tr className="bg-slate-well border-b border-hairline-border">
                      <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                        {t('clinicPatients.profile.payments.colReference', 'Invoice / Ref #')}
                      </th>
                      <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                        {t('clinicPatients.profile.payments.colDate', 'Date')}
                      </th>
                      <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                        {t('clinicPatients.profile.payments.colDoctor', 'Doctor')}
                      </th>
                      <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant text-right">
                        {t('clinicPatients.profile.payments.colGrandTotal', 'Grand Total')}
                      </th>
                      <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant text-right">
                        {t('clinicPatients.profile.payments.colTotalPaid', 'Total Paid')}
                      </th>
                      <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant text-right">
                        {t('clinicPatients.profile.payments.colBalanceDue', 'Balance Due')}
                      </th>
                      <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant text-center">
                        {t('clinicPatients.profile.payments.colStatus', 'Status')}
                      </th>
                      <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant text-right">
                        {t('clinicPatients.profile.payments.colAction', 'Action')}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline-border">
                    {paymentInvoices.map((inv) => {
                      const refLabel =
                        inv.appointment?.appointmentNumber || inv.incomeNumber || '—';
                      const paid = Number(inv.totalPaid || 0);
                      const due = Number(inv.balanceDue || 0);
                      const grand = Number(inv.grandTotal || 0);
                      const statusLabel =
                        paid > 0 && due <= 0
                          ? t('clinicPatients.profile.payments.statusPaid', 'Paid')
                          : paid > 0 && due > 0
                            ? t('clinicPatients.profile.payments.statusPartial', 'Partially Paid')
                            : t('clinicPatients.profile.payments.statusPending', 'Pending');
                      const statusVar: StageVariant =
                        paid > 0 && due <= 0
                          ? 'emerald'
                          : paid > 0 && due > 0
                            ? 'blue'
                            : 'amber';

                      return (
                        <tr key={inv.id} className="hover:bg-slate-well/60 transition-colors">
                          <td className="px-4 py-3.5">
                            <span className="font-mono font-bold text-body-sm text-medical-blue">
                              {refLabel}
                            </span>
                            <div className="text-[11px] text-light-on-surface-variant">
                              {inv.incomeType === 'INVENTORY'
                                ? t('clinicPatients.profile.payments.typeInventory', 'Inventory')
                                : t(
                                    'clinicPatients.profile.payments.typeAppointment',
                                    'Appointment',
                                  )}
                            </div>
                          </td>
                          <td className="px-4 py-3.5 text-body-sm tabular-nums">
                            {formatDate(inv.appointment?.date || inv.incomeDate)}
                          </td>
                          <td className="px-4 py-3.5 text-body-sm">
                            {inv.doctor?.name ? `Dr. ${inv.doctor.name}` : '—'}
                          </td>
                          <td className="px-4 py-3.5 text-right font-semibold text-body-sm tabular-nums">
                            {fmtMoney(grand)}
                          </td>
                          <td className="px-4 py-3.5 text-right font-bold text-body-sm text-emerald-700 dark:text-emerald-300 tabular-nums">
                            {fmtMoney(paid)}
                          </td>
                          <td className="px-4 py-3.5 text-right font-bold text-body-sm text-amber-700 dark:text-amber-300 tabular-nums">
                            {fmtMoney(due)}
                          </td>
                          <td className="px-4 py-3.5 text-center">
                            <StageBadge variant={statusVar} size="sm">
                              {statusLabel}
                            </StageBadge>
                          </td>
                          <td className="px-4 py-3.5 text-right">
                            <button
                              type="button"
                              onClick={() => navigate(getIncomeHref(inv))}
                              className="ui-btn-secondary !min-h-[40px] text-label-md"
                            >
                              <AppIcon name="open_in_new" size="xs" />
                              <span>
                                {t('clinicPatients.profile.payments.manageInvoice', 'Manage')}
                              </span>
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </DataTableShell>
          )}
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB G: ADVANCE PAYMENT DETAILS & UTILIZATION                        */}
      {/* =================================================================== */}
      {activeTab === 'advances' && (
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <KpiStatCard
              label={t('clinicPatients.profile.advances.totalAdded', 'Total Advance Added')}
              value={fmtMoney(advancesTotalAdded)}
              icon={<AppIcon name="account_balance_wallet" size="md" />}
              variant="blue"
            />
            <KpiStatCard
              label={t('clinicPatients.profile.advances.totalUtilized', 'Total Utilized')}
              value={fmtMoney(Math.max(0, advancesTotalAdded - advancesRemaining))}
              icon={<AppIcon name="receipt_long" size="md" />}
              variant="amber"
            />
            <KpiStatCard
              label={t('clinicPatients.profile.advances.remainingBalance', 'Remaining Balance')}
              value={fmtMoney(advancesRemaining)}
              icon={<AppIcon name="savings" size="md" />}
              variant="emerald"
            />
            <KpiStatCard
              label={t('clinicPatients.profile.advances.transactionsCount', 'Advance Entries')}
              value={advancesTotal}
              icon={<AppIcon name="format_list_numbered" size="md" />}
              variant="violet"
            />
          </div>

          <TableFilterBar<string>
            searchValue={advancesSearch}
            onSearchChange={(val) => {
              setAdvancesSearch(val);
              setAdvancesPage(1);
            }}
            searchPlaceholder={t(
              'clinicPatients.profile.advances.searchPlaceholder',
              'Search by receipt #, doctor, method, or notes...',
            )}
            topRightActions={
              <button
                type="button"
                onClick={() => setIsAdvanceModalOpen(true)}
                className="ui-btn-primary !min-h-[40px] !bg-emerald-600 hover:!bg-emerald-700"
              >
                <AppIcon name="add" size="sm" />
                <span>
                  {t('clinicPatients.profile.advances.addAdvanceBtn', 'Add Advance Payment')}
                </span>
              </button>
            }
            stageFilters={[
              {
                key: 'ALL',
                label: t('clinicPatients.profile.advances.allStatuses', 'All Statuses'),
                variant: 'slate',
              },
              {
                key: 'AVAILABLE',
                label: t('clinicPatients.advancePaymentModal.status.AVAILABLE', 'Available'),
                variant: 'emerald',
              },
              {
                key: 'PARTIALLY_USED',
                label: t(
                  'clinicPatients.advancePaymentModal.status.PARTIALLY_USED',
                  'Partially Used',
                ),
                variant: 'amber',
              },
              {
                key: 'CONSUMED',
                label: t('clinicPatients.advancePaymentModal.status.CONSUMED', 'Consumed'),
                variant: 'slate',
              },
            ]}
            activeStage={advancesStatus}
            onStageChange={(val) => {
              setAdvancesStatus(val);
              setAdvancesPage(1);
            }}
          />

          <BentoCard padding="md" className="flex flex-col gap-3">
            {advancesLoading ? (
              <div className="py-12 flex flex-col items-center justify-center gap-2 text-light-on-surface-variant">
                <AppIcon name="progress_activity" size="lg" className="animate-spin text-medical-blue" />
                <span className="text-body-sm">{t('common.loading', 'Loading...')}</span>
              </div>
            ) : advances.length === 0 ? (
              <EmptyState
                icon={<AppIcon name="account_balance_wallet" size="lg" />}
                title={t(
                  'clinicPatients.profile.advances.emptyTitle',
                  'No Advance Payments Recorded',
                )}
                description={t(
                  'clinicPatients.profile.advances.emptyDesc',
                  'Click "+ Add Advance Payment" to record a deposit for this patient.',
                )}
                action={
                  <button
                    type="button"
                    onClick={() => setIsAdvanceModalOpen(true)}
                    className="ui-btn-primary !min-h-[40px] !bg-emerald-600 hover:!bg-emerald-700"
                  >
                    <AppIcon name="add" size="sm" />
                    <span>
                      {t('clinicPatients.profile.advances.addAdvanceBtn', 'Add Advance Payment')}
                    </span>
                  </button>
                }
              />
            ) : (
              <div className="flex flex-col gap-3">
                {advances.map((adv) => {
                  const originalAmt = Number(adv.amount || 0);
                  const remainingAmt = Number(adv.balanceRemaining ?? originalAmt);
                  const utilizedAmt = Math.max(0, originalAmt - remainingAmt);

                  const statusVariant: StageVariant =
                    adv.status === 'AVAILABLE'
                      ? 'emerald'
                      : adv.status === 'PARTIALLY_USED'
                        ? 'amber'
                        : adv.status === 'CONSUMED'
                          ? 'slate'
                          : 'rose';

                  const usages =
                    adv.advanceUsages && adv.advanceUsages.length > 0
                      ? adv.advanceUsages.map((u) => ({
                          id: u.id,
                          amountUsed: Number(u.amountUsed || 0),
                          balanceBefore: Number(u.balanceBefore || 0),
                          balanceAfter: Number(u.balanceAfter || 0),
                          date: u.incomePayment?.paymentDate || u.createdAt,
                          incomeRecord: u.incomeRecord,
                        }))
                      : (adv.incomePayments || []).map((ip) => ({
                          id: ip.id,
                          amountUsed: Number(ip.advanceUsed || 0),
                          balanceBefore: undefined as number | undefined,
                          balanceAfter: undefined as number | undefined,
                          date: ip.paymentDate,
                          incomeRecord: ip.incomeRecord,
                        }));

                  return (
                    <div
                      key={adv.id}
                      className="rounded-xl border border-hairline-border bg-light-surface-container-low p-4 flex flex-col gap-3"
                    >
                      {/* Header Row */}
                      <div className="flex items-start justify-between flex-wrap gap-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <StageBadge variant="blue" size="sm" mono>
                            {adv.receiptNumber}
                          </StageBadge>
                          <StageBadge variant={statusVariant} size="sm">
                            {t(`clinicPatients.advancePaymentModal.status.${adv.status}`, adv.status)}
                          </StageBadge>
                          {adv.doctor ? (
                            <StageBadge variant="violet" size="sm">
                              <AppIcon name="stethoscope" size="xs" />
                              <span>Dr. {adv.doctor.name}</span>
                            </StageBadge>
                          ) : (
                            <StageBadge variant="slate" size="sm">
                              <span>
                                {t(
                                  'clinicPatients.advancePaymentReceipt.generalPurposeValue',
                                  'General-Purpose Advance',
                                )}
                              </span>
                            </StageBadge>
                          )}
                          {adv.paymentMethod && (
                            <span className="text-label-sm font-semibold px-2 py-0.5 rounded bg-light-surface border border-hairline-border text-light-on-surface-variant">
                              {adv.paymentMethod}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-2">
                          <span className="text-label-md text-light-on-surface-variant tabular-nums">
                            {formatDate(adv.paymentDate)}
                          </span>
                          <button
                            type="button"
                            onClick={() => setReceiptTarget(adv)}
                            className="ui-btn-secondary !min-h-[40px] !border-emerald-500/35 !text-emerald-700 dark:!text-emerald-300"
                          >
                            <AppIcon name="receipt_long" size="xs" />
                            <span>
                              {t('clinicPatients.advancePaymentReceipt.viewReceiptBtn', 'Receipt')}
                            </span>
                          </button>
                        </div>
                      </div>

                      {/* Monetary Grid */}
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 bg-light-surface rounded-lg p-3 border border-hairline-border text-body-sm tabular-nums">
                        <div>
                          <span className="text-label-sm text-light-on-surface-variant block">
                            {t('clinicPatients.profile.advances.colOriginal', 'Deposited')}
                          </span>
                          <strong className="text-body-md text-light-on-surface">
                            {fmtMoney(originalAmt)}
                          </strong>
                        </div>
                        <div>
                          <span className="text-label-sm text-light-on-surface-variant block">
                            {t('clinicPatients.profile.advances.colUtilized', 'Utilized')}
                          </span>
                          <strong className="text-body-md text-amber-600 dark:text-amber-400">
                            {fmtMoney(utilizedAmt)}
                          </strong>
                        </div>
                        <div>
                          <span className="text-label-sm text-light-on-surface-variant block">
                            {t('clinicPatients.profile.advances.colRemaining', 'Remaining')}
                          </span>
                          <strong className="text-body-md text-emerald-600 dark:text-emerald-400">
                            {fmtMoney(remainingAmt)}
                          </strong>
                        </div>
                      </div>

                      {adv.notes && (
                        <div className="text-body-sm text-light-on-surface bg-light-surface px-3 py-2 rounded-lg border border-hairline-border">
                          {adv.notes}
                        </div>
                      )}

                      {/* Utilization Breakdown */}
                      <div className="border-t border-dashed border-hairline-border pt-2.5 flex flex-col gap-1.5">
                        <div className="text-[11px] font-bold uppercase tracking-wider text-light-on-surface-variant">
                          {t(
                            'clinicPatients.profile.advances.utilizationTitle',
                            'Utilization History (Applied to Invoices)',
                          )}
                        </div>
                        {usages.length === 0 ? (
                          <div className="text-label-sm text-light-on-surface-variant italic">
                            {t(
                              'clinicPatients.profile.advances.notAppliedYet',
                              'Not yet applied to any income record',
                            )}
                          </div>
                        ) : (
                          usages.map((u) => {
                            const inc = u.incomeRecord;
                            const billRef =
                              inc?.appointment?.appointmentNumber ||
                              inc?.incomeNumber ||
                              (inc?.incomeType === 'INVENTORY' ? 'INC' : 'APT');
                            return (
                              <div
                                key={u.id}
                                className="flex items-center justify-between flex-wrap gap-2 bg-light-surface px-3 py-2 rounded-lg border border-hairline-border text-label-md"
                              >
                                <div className="flex items-center gap-2 flex-wrap">
                                  {inc?.id ? (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        navigate(
                                          getIncomeHref({
                                            id: inc.id,
                                            incomeType: inc.incomeType,
                                            appointmentId: inc.appointment?.id,
                                          }),
                                        )
                                      }
                                      className="font-mono font-bold text-medical-blue hover:underline bg-transparent border-0 p-0 cursor-pointer"
                                    >
                                      {billRef}
                                    </button>
                                  ) : (
                                    <span className="font-mono font-bold">{billRef}</span>
                                  )}
                                  {inc?.doctor?.name && (
                                    <span className="text-light-on-surface-variant">
                                      · Dr. {inc.doctor.name}
                                    </span>
                                  )}
                                  {u.date && (
                                    <span className="text-light-on-surface-variant">
                                      · {formatDate(u.date)}
                                    </span>
                                  )}
                                </div>

                                <div className="flex items-center gap-2 font-mono tabular-nums">
                                  <strong className="text-amber-600 dark:text-amber-400">
                                    -{fmtMoney(u.amountUsed)}
                                  </strong>
                                  {u.balanceBefore !== undefined && u.balanceAfter !== undefined && (
                                    <span className="text-[11px] text-light-on-surface-variant">
                                      ({fmtMoney(u.balanceBefore)} → {fmtMoney(u.balanceAfter)})
                                    </span>
                                  )}
                                </div>
                              </div>
                            );
                          })
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {advancesTotal > 0 && (
              <div className="pt-2 border-t border-hairline-border">
                <Pagination
                  currentPage={advancesPage}
                  totalPages={advancesTotalPages}
                  pageSize={advancesLimit}
                  pageSizeOptions={[10, 25, 50, 100]}
                  totalItems={advancesTotal}
                  onPageChange={(p) => setAdvancesPage(p)}
                  onPageSizeChange={(sz) => {
                    setAdvancesLimit(sz);
                    setAdvancesPage(1);
                  }}
                />
              </div>
            )}
          </BentoCard>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB H: PRESCRIPTIONS (Clinic Admin & Tenant Admin)                  */}
      {/* =================================================================== */}
      {activeTab === 'prescriptions' && canViewPrescriptions && (
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <KpiStatCard
              label={t(
                'clinicPatients.profile.prescriptions.totalPrescriptions',
                'Total Prescriptions',
              )}
              value={prescriptionsSummary.totalPrescriptions}
              icon={<AppIcon name="prescriptions" size="md" />}
              variant="violet"
            />
            <KpiStatCard
              label={t(
                'clinicPatients.profile.prescriptions.totalMedicines',
                'Medicines Prescribed',
              )}
              value={prescriptionsSummary.totalMedicinesCount}
              icon={<AppIcon name="medication" size="md" />}
              variant="blue"
            />
            <KpiStatCard
              label={t(
                'clinicPatients.profile.prescriptions.lastPrescribed',
                'Latest Prescription',
              )}
              value={
                prescriptionsSummary.lastPrescribedDate
                  ? formatDate(prescriptionsSummary.lastPrescribedDate)
                  : '—'
              }
              icon={<AppIcon name="calendar_today" size="md" />}
              variant="emerald"
            />
            <KpiStatCard
              label={t('clinicPatients.modal.allergies', 'Known Allergies')}
              value={
                patient.allergies && patient.allergies.trim()
                  ? t('clinicPatients.profile.prescriptions.allergyAlertYes', 'Alert Active')
                  : t('clinicPatients.table.noAlerts', 'No alerts')
              }
              icon={<AppIcon name="warning" size="md" />}
              variant={patient.allergies && patient.allergies.trim() ? 'rose' : 'slate'}
            />
          </div>

          <TableFilterBar
            searchValue={prescriptionsSearch}
            onSearchChange={(val) => {
              setPrescriptionsSearch(val);
              setPrescriptionsPage(1);
            }}
            searchPlaceholder={t(
              'clinicPatients.addPrescriptionModal.searchPlaceholder',
              'Search past prescriptions by medicine, diagnosis, Rx #...',
            )}
            topRightActions={
              canManagePrescriptions ? (
                <button
                  type="button"
                  onClick={() => {
                    setEditingRx(null);
                    setCopyingRx(null);
                    setIsRxModalOpen(true);
                  }}
                  className="ui-btn-primary !min-h-[40px]"
                >
                  <AppIcon name="add" size="sm" />
                  <span>{t('clinicPatients.table.addPrescription', 'Add Prescription')}</span>
                </button>
              ) : undefined
            }
          />

          <BentoCard padding="md" className="flex flex-col gap-3">
            {prescriptionsLoading ? (
              <div className="py-12 flex flex-col items-center justify-center gap-2 text-light-on-surface-variant">
                <AppIcon name="progress_activity" size="lg" className="animate-spin text-violet-600" />
                <span className="text-body-sm">{t('common.loading', 'Loading...')}</span>
              </div>
            ) : prescriptions.length === 0 ? (
              <EmptyState
                icon={<AppIcon name="prescriptions" size="lg" />}
                title={t(
                  'clinicPatients.profile.prescriptions.emptyTitle',
                  'No Prescriptions Found',
                )}
                description={t(
                  'clinicPatients.profile.prescriptions.emptyDesc',
                  'No prescriptions recorded for this patient yet.',
                )}
                action={
                  canManagePrescriptions ? (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingRx(null);
                        setCopyingRx(null);
                        setIsRxModalOpen(true);
                      }}
                      className="ui-btn-primary !min-h-[40px]"
                    >
                      <AppIcon name="prescriptions" size="sm" />
                      <span>{t('clinicPatients.table.addPrescription', 'Add Prescription')}</span>
                    </button>
                  ) : undefined
                }
              />
            ) : (
              <div className="flex flex-col gap-4">
                {prescriptions.map((rx) => (
                  <div
                    key={rx.id}
                    className="rounded-xl border border-hairline-border bg-light-surface-container-low p-4 flex flex-col gap-3"
                  >
                    {/* Prescription Header */}
                    <div className="flex items-start justify-between flex-wrap gap-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <StageBadge variant="violet" size="sm" mono>
                          {rx.prescriptionNumber}
                        </StageBadge>
                        <StageBadge variant="blue" size="sm">
                          <AppIcon name="calendar_today" size="xs" />
                          <span>{formatDate(rx.prescriptionDate)}</span>
                        </StageBadge>
                        {rx.doctor?.name && (
                          <StageBadge variant="emerald" size="sm">
                            <AppIcon name="stethoscope" size="xs" />
                            <span>Dr. {rx.doctor.name}</span>
                          </StageBadge>
                        )}
                        {rx.diagnosis && (
                          <StageBadge variant="amber" size="sm">
                            <span>{rx.diagnosis}</span>
                          </StageBadge>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setPrintRxTarget(rx)}
                          className="ui-btn-secondary !min-h-[38px]"
                        >
                          <AppIcon name="print" size="xs" />
                          <span>
                            {t('clinicPatients.prescriptionPrint.printShort', 'Print')}
                          </span>
                        </button>

                        {canManagePrescriptions && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingRx(null);
                                setCopyingRx(rx);
                                setIsRxModalOpen(true);
                              }}
                              className="ui-btn-secondary !min-h-[38px]"
                            >
                              <AppIcon name="content_copy" size="xs" />
                              <span>
                                {t('clinicPatients.addPrescriptionModal.repeatBtn', 'Repeat Rx')}
                              </span>
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                setCopyingRx(null);
                                setEditingRx(rx);
                                setIsRxModalOpen(true);
                              }}
                              className="ui-btn-secondary !min-h-[38px] !text-amber-700 dark:!text-amber-300"
                            >
                              <AppIcon name="edit" size="xs" />
                              <span>{t('common.edit', 'Edit')}</span>
                            </button>
                          </>
                        )}

                        {canDeletePrescriptions && (
                          <Tooltip content={t('common.delete', 'Delete')}>
                            <button
                              type="button"
                              onClick={() => setDeleteRxTarget(rx)}
                              className="ui-action-well-rose !w-10 !h-10"
                              aria-label={t('common.delete', 'Delete')}
                            >
                              <AppIcon name="delete" size="sm" />
                            </button>
                          </Tooltip>
                        )}
                      </div>
                    </div>

                    {/* Desktop Medicines Table */}
                    <div className="hidden md:block overflow-x-auto bento-thin-scroll rounded-lg border border-hairline-border bg-light-surface">
                      <table className="w-full min-w-[780px] border-collapse text-left">
                        <thead>
                          <tr className="bg-slate-well border-b border-hairline-border">
                            <th className="px-3 py-2.5 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                              {t('clinicMedicines.fields.name', 'Medicine Name')}
                            </th>
                            <th className="px-3 py-2.5 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                              {t('clinicMedicines.fields.category', 'Category')}
                            </th>
                            <th className="px-3 py-2.5 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                              {t('clinicMedicines.table.dosageForm', 'Dosage & Form')}
                            </th>
                            <th className="px-3 py-2.5 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                              {t('clinicPatients.prescriptionPrint.colRegimen', 'Frequency & Duration')}
                            </th>
                            <th className="px-3 py-2.5 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                              {t('clinicPatients.addPrescriptionModal.quantity', 'Quantity')}
                            </th>
                            <th className="px-3 py-2.5 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                              {t('clinicMedicines.fields.instructions', 'Instructions & Notes')}
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-hairline-border">
                          {(rx.items || []).map((item, idx) => (
                            <tr key={item.id || idx}>
                              <td className="px-3 py-2.5 align-top">
                                <div className="font-bold text-body-sm text-light-on-surface">
                                  {item.medicineName}
                                </div>
                              </td>
                              <td className="px-3 py-2.5 align-top text-body-sm">
                                {item.category ? (
                                  <StageBadge variant="slate" size="sm">
                                    {item.category}
                                  </StageBadge>
                                ) : (
                                  '—'
                                )}
                              </td>
                              <td className="px-3 py-2.5 align-top">
                                <div className="flex flex-wrap gap-1">
                                  {item.dosage && (
                                    <StageBadge variant="blue" size="sm" mono>
                                      {item.dosage}
                                    </StageBadge>
                                  )}
                                  {item.dosageForm && (
                                    <StageBadge variant="violet" size="sm">
                                      {item.dosageForm}
                                    </StageBadge>
                                  )}
                                  {!item.dosage && !item.dosageForm && (
                                    <span className="text-body-sm text-light-on-surface-variant">—</span>
                                  )}
                                </div>
                              </td>
                              <td className="px-3 py-2.5 align-top text-body-sm">
                                <div className="font-semibold text-light-on-surface">
                                  {item.frequency || '—'}
                                </div>
                                {item.duration && (
                                  <div className="text-label-sm text-light-on-surface-variant">
                                    {item.duration}
                                  </div>
                                )}
                              </td>
                              <td className="px-3 py-2.5 align-top text-body-sm font-semibold">
                                {item.quantity || '—'}
                              </td>
                              <td className="px-3 py-2.5 align-top text-body-sm text-light-on-surface-variant max-w-[260px]">
                                {item.instructions && (
                                  <div className="text-light-on-surface">{item.instructions}</div>
                                )}
                                {item.description && (
                                  <div className="text-label-sm mt-0.5">{item.description}</div>
                                )}
                                {!item.instructions && !item.description && '—'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    {/* Mobile Medicines Stack */}
                    <div className="md:hidden space-y-2">
                      {(rx.items || []).map((item, idx) => (
                        <div
                          key={item.id || idx}
                          className="bg-light-surface rounded-lg border border-hairline-border p-3 space-y-1.5"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="font-bold text-body-sm text-light-on-surface">
                              {item.medicineName}
                            </div>
                            {item.dosage && (
                              <StageBadge variant="blue" size="sm" mono>
                                {item.dosage}
                              </StageBadge>
                            )}
                          </div>

                          <div className="flex flex-wrap gap-1">
                            {item.category && (
                              <StageBadge variant="slate" size="sm">
                                {item.category}
                              </StageBadge>
                            )}
                            {item.dosageForm && (
                              <StageBadge variant="violet" size="sm">
                                {item.dosageForm}
                              </StageBadge>
                            )}
                          </div>

                          <div className="text-label-sm text-light-on-surface-variant space-y-0.5">
                            {(item.frequency || item.duration || item.quantity) && (
                              <div className="font-semibold text-light-on-surface">
                                {[item.frequency, item.duration, item.quantity ? `Qty: ${item.quantity}` : null]
                                  .filter(Boolean)
                                  .join(' • ')}
                              </div>
                            )}
                            {item.instructions && (
                              <div className="text-light-on-surface">{item.instructions}</div>
                            )}
                            {item.description && <div>{item.description}</div>}
                          </div>
                        </div>
                      ))}
                    </div>

                    {rx.notes && (
                      <div className="bg-light-surface rounded-lg border border-hairline-border px-3 py-2 text-body-sm text-light-on-surface whitespace-pre-wrap">
                        {rx.notes}
                      </div>
                    )}

                    <div className="flex items-center justify-between flex-wrap gap-2 pt-2 border-t border-dashed border-hairline-border text-label-sm text-light-on-surface-variant">
                      <span>
                        {t('clinicPatients.addPrescriptionModal.recordedBy', 'Recorded by')}:{' '}
                        <strong className="text-light-on-surface">
                          {rx.createdBy?.name || rx.createdBy?.email || 'Admin'}
                        </strong>
                      </span>
                      <span className="tabular-nums">{formatDateTime(rx.createdAt)}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {prescriptionsTotal > 0 && (
              <div className="pt-2 border-t border-hairline-border">
                <Pagination
                  currentPage={prescriptionsPage}
                  totalPages={prescriptionsTotalPages}
                  pageSize={prescriptionsLimit}
                  pageSizeOptions={[10, 25, 50, 100]}
                  totalItems={prescriptionsTotal}
                  onPageChange={(p) => setPrescriptionsPage(p)}
                  onPageSizeChange={(sz) => {
                    setPrescriptionsLimit(sz);
                    setPrescriptionsPage(1);
                  }}
                />
              </div>
            )}
          </BentoCard>
        </div>
      )}

      {/* Embedded Modals */}
      <PatientFormModal
        isOpen={isEditOpen}
        mode="edit"
        patient={patient}
        availableBranches={availableBranches}
        isTenantAdmin={isTenantAdmin}
        onClose={() => setIsEditOpen(false)}
        onSuccess={() => {
          fetchOverview(true);
        }}
      />

      <AddPatientNoteModal
        isOpen={isAddNoteOpen}
        onClose={() => setIsAddNoteOpen(false)}
        onSuccess={() => {
          fetchOverview(true);
          if (activeTab === 'clinical' && clinicalSubTab === 'notes') {
            fetchNotes();
          }
        }}
        initialPatientId={patient.id}
        patientsList={singlePatientOption}
      />

      {canViewPrescriptions && (
        <AddPatientPrescriptionModal
          isOpen={isRxModalOpen}
          onClose={() => {
            setIsRxModalOpen(false);
            setEditingRx(null);
            setCopyingRx(null);
          }}
          onSuccess={() => {
            fetchOverview(true);
            if (activeTab === 'prescriptions') {
              fetchPrescriptions();
            }
          }}
          initialPatientId={patient.id}
          initialEditingPrescription={editingRx}
          initialCopyPrescription={copyingRx}
          patientsList={singlePatientOption}
        />
      )}

      <PrescriptionPrintModal
        isOpen={Boolean(printRxTarget)}
        onClose={() => setPrintRxTarget(null)}
        prescription={printRxTarget}
        patient={patient}
        clinicMeta={overview?.clinic || null}
      />

      {canDeletePrescriptions && (
        <DeleteConfirmationModal
          isOpen={Boolean(deleteRxTarget)}
          onClose={() => !isDeletingRx && setDeleteRxTarget(null)}
          onConfirm={handleDeletePrescriptionConfirm}
          title={t(
            'clinicPatients.profile.prescriptions.deleteTitle',
            'Delete Prescription',
          )}
          entityName={deleteRxTarget?.prescriptionNumber}
          message={t(
            'clinicPatients.profile.prescriptions.deleteConfirm',
            'Are you sure you want to delete prescription {{rxNumber}}? This action cannot be undone.',
            { rxNumber: deleteRxTarget?.prescriptionNumber || '' },
          )}
          confirmText={t('common.delete', 'Delete')}
          cancelText={t('common.cancel', 'Cancel')}
          loading={isDeletingRx}
          zIndex={1300}
        />
      )}

      <PatientAdvancePaymentModal
        isOpen={isAdvanceModalOpen}
        onClose={() => setIsAdvanceModalOpen(false)}
        onSuccess={() => {
          fetchOverview(true);
          if (activeTab === 'advances') {
            fetchAdvances();
          }
        }}
        initialPatientId={patient.id}
        patientsList={singlePatientOption}
      />

      <AdvancePaymentReceiptModal
        isOpen={Boolean(receiptTarget)}
        onClose={() => setReceiptTarget(null)}
        payment={receiptTarget}
        patient={patient}
        clinicMeta={advancesClinicMeta}
      />

      <DeleteConfirmationModal
        isOpen={Boolean(deleteNoteId)}
        onClose={() => !isDeletingNote && setDeleteNoteId(null)}
        onConfirm={handleDeleteNoteConfirm}
        title={t('clinicPatients.clinicalHistoryModal.deleteNoteTitle', 'Delete Clinical Note')}
        message={t(
          'clinicPatients.clinicalHistoryModal.deleteNoteConfirm',
          'Are you sure you want to delete this clinical note? This action cannot be undone.',
        )}
        confirmText={t('common.delete', 'Delete')}
        cancelText={t('clinicPatients.addNoteModal.cancelBtn', 'Cancel')}
        loading={isDeletingNote}
        zIndex={1300}
      />
    </div>
  );
};
