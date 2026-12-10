import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../core/context/AuthContext';
import { useToast } from '../../core/context/ToastContext';
import { SearchableSelect, SearchableSelectOption } from '../common/SearchableSelect';
import { Pagination } from '../common/Pagination';
import { Tooltip } from '../common/Tooltip';
import { formatDate, getTodayDateString } from '../../core/utils/dateUtils';
import {
  clinicAdvancePaymentService,
  ClinicReceiptMeta,
  PatientAdvancePaymentItem,
  TreatmentPlanDoctorItem,
} from '../../services/clinicAdvancePaymentService';
import { paymentMethodService, PaymentMethodItem } from '../../services/paymentMethodService';
import { PatientOptionItem } from './AddPatientNoteModal';
import {
  AdvancePaymentReceiptModal,
  ReceiptPatientSummary,
} from './AdvancePaymentReceiptModal';
import {
  ModalShell,
  SegmentedTabs,
  StageBadge,
  EmptyState,
  AppIcon,
} from '../ui';

interface PatientAdvancePaymentModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
  initialPatientId?: string | null;
  patientsList?: PatientOptionItem[];
}

const DEFAULT_PATIENTS_LIST: PatientOptionItem[] = [];

export const PatientAdvancePaymentModal: React.FC<PatientAdvancePaymentModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  initialPatientId,
  patientsList = DEFAULT_PATIENTS_LIST,
}) => {
  const { t } = useTranslation();
  const { user, isTenantAdmin } = useAuth();
  const { success, error } = useToast();

  const [allPatients, setAllPatients] = useState<PatientOptionItem[]>(patientsList);

  // Form states
  const [patientId, setPatientId] = useState<string>(initialPatientId || '');
  const [amount, setAmount] = useState<string>('');
  const [selectedDoctorId, setSelectedDoctorId] = useState<string>('');
  const [paymentMethod, setPaymentMethod] = useState<string>('Cash');
  const [paymentDate, setPaymentDate] = useState<string>(getTodayDateString());
  const [notes, setNotes] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [validationErrors, setValidationErrors] = useState<Record<string, string>>({});

  // Dynamic Payment Methods (Branch-wise, Income + Both)
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethodItem[]>([]);
  const [loadingMethods, setLoadingMethods] = useState<boolean>(false);
  const [patientBranchId, setPatientBranchId] = useState<string | null>(null);

  // Doctor & Treatment Plan Context
  const [loadingContext, setLoadingContext] = useState<boolean>(false);
  const [hasTreatmentPlan, setHasTreatmentPlan] = useState<boolean>(false);
  const [planDoctors, setPlanDoctors] = useState<TreatmentPlanDoctorItem[]>([]);

  // Existing Advance Payments History states
  const [payments, setPayments] = useState<PatientAdvancePaymentItem[]>([]);
  const [loadingPayments, setLoadingPayments] = useState<boolean>(false);
  const [searchKeyword, setSearchKeyword] = useState<string>('');
  const [page, setPage] = useState<number>(1);
  const [limit, setLimit] = useState<number>(5);
  const [total, setTotal] = useState<number>(0);
  const [totalPages, setTotalPages] = useState<number>(1);
  const [totalAdvancesAmount, setTotalAdvancesAmount] = useState<number>(0);
  const [totalAvailableBalance, setTotalAvailableBalance] = useState<number>(0);

  const [activeMobileTab, setActiveMobileTab] = useState<'form' | 'history'>('form');
  const [autoPreviewReceipt, setAutoPreviewReceipt] = useState<boolean>(true);
  const [lastCreatedPayment, setLastCreatedPayment] = useState<PatientAdvancePaymentItem | null>(
    null,
  );
  const [receiptTarget, setReceiptTarget] = useState<PatientAdvancePaymentItem | null>(null);
  const [clinicMeta, setClinicMeta] = useState<ClinicReceiptMeta | null>(null);
  const [receiptPatient, setReceiptPatient] = useState<ReceiptPatientSummary | null>(null);
  const searchTimeoutRef = useRef<any>(null);

  // Fetch dynamic payment methods configured for clinic branch (Income and Both only)
  const fetchPaymentMethods = useCallback(
    async (targetBranchId?: string | null) => {
      setLoadingMethods(true);
      try {
        const branch =
          targetBranchId ||
          (!isTenantAdmin && user?.activeBranchId && user.activeBranchId !== 'all'
            ? user.activeBranchId
            : undefined) ||
          undefined;
        const res = await paymentMethodService.getAll({
          moduleKey: 'CLINIC',
          branchId: branch,
          activeOnly: true,
          type: 'INCOME',
        });
        const validMethods = (res || []).filter(
          (m) => m.isActive && (m.type === 'INCOME' || m.type === 'BOTH'),
        );
        setPaymentMethods(validMethods);
        if (validMethods.length > 0) {
          setPaymentMethod((prev) => {
            return validMethods.some((m) => m.name === prev) ? prev : validMethods[0].name;
          });
        }
      } catch (err) {
        console.warn('Failed to load clinic payment methods:', err);
        setPaymentMethods([]);
      } finally {
        setLoadingMethods(false);
      }
    },
    [user?.activeBranchId],
  );

  // Sync patientsList if provided
  useEffect(() => {
    if (patientsList && patientsList.length > 0) {
      setAllPatients(patientsList);
    }
  }, [patientsList]);

  // Selected Patient Details
  const selectedPatient = useMemo(() => {
    if (!patientId) return null;
    return allPatients.find((p) => p.id === patientId) || null;
  }, [allPatients, patientId]);

  // Sync initial patient & load payment methods on open
  useEffect(() => {
    if (isOpen) {
      if (initialPatientId) {
        setPatientId(initialPatientId);
      }
      setAmount('');
      setSelectedDoctorId('');
      setPaymentDate(getTodayDateString());
      setNotes('');
      setValidationErrors({});
      setSearchKeyword('');
      setPage(1);
      setActiveMobileTab('form');
      setLastCreatedPayment(null);
      setReceiptTarget(null);

      const matched = allPatients.find((p) => p.id === (initialPatientId || patientId));
      const initialBranch =
        matched?.branchId ||
        patientBranchId ||
        (!isTenantAdmin && user?.activeBranchId && user.activeBranchId !== 'all'
          ? user.activeBranchId
          : null) ||
        null;
      fetchPaymentMethods(initialBranch);
    }
  }, [isOpen, initialPatientId, fetchPaymentMethods]);

  const patientSelectOptions: SearchableSelectOption[] = useMemo(() => {
    return allPatients.map((p) => {
      const parts = [p.firstName, p.fatherLastName, p.motherLastName].filter(Boolean);
      const fullName = parts.join(' ').trim();
      const phone = p.phoneNumber ? `${p.phoneCountryCode || '+52'}${p.phoneNumber}` : '';
      const displayLabel = phone ? `${fullName} - ${phone}` : fullName;

      return {
        value: p.id,
        label: displayLabel,
        sublabel: p.recordNumber,
      };
    });
  }, [allPatients]);

  // Fetch Treatment Plan & Doctor Context for Selected Patient
  const fetchContext = useCallback(
    async (pId: string) => {
      if (!pId) {
        setHasTreatmentPlan(false);
        setPlanDoctors([]);
        return;
      }
      setLoadingContext(true);
      try {
        const res = await clinicAdvancePaymentService.getAdvancePaymentContext(pId);
        setHasTreatmentPlan(res.hasTreatmentPlan);
        setPlanDoctors(res.doctors || []);
        const resolvedBranch = res.branchId || null;
        setPatientBranchId(resolvedBranch);
        fetchPaymentMethods(resolvedBranch);

        if (res.hasTreatmentPlan && res.doctors?.length > 0) {
          setSelectedDoctorId(res.doctors[0].id);
        } else {
          setSelectedDoctorId('');
        }
      } catch (err) {
        console.warn('Failed to load advance payment context:', err);
        setHasTreatmentPlan(false);
        setPlanDoctors([]);
        setSelectedDoctorId('');
      } finally {
        setLoadingContext(false);
      }
    },
    [fetchPaymentMethods],
  );

  // Fetch Existing Advance Payments
  const fetchPayments = useCallback(
    async (pId: string, pageNum: number, pageSize: number, search: string) => {
      if (!pId) {
        setPayments([]);
        setTotal(0);
        setTotalPages(1);
        setTotalAdvancesAmount(0);
        setTotalAvailableBalance(0);
        return;
      }
      setLoadingPayments(true);
      try {
        const res = await clinicAdvancePaymentService.getPatientAdvancePayments(pId, {
          page: pageNum,
          limit: pageSize,
          search,
        });
        setPayments(res.payments || []);
        setTotal(res.total || 0);
        setTotalPages(res.totalPages || 1);
        setTotalAdvancesAmount(res.totalAdvancesAmount || 0);
        setTotalAvailableBalance(res.totalAvailableBalance || 0);
        if (res.clinic) setClinicMeta(res.clinic);
        if (res.patient) setReceiptPatient(res.patient);
      } catch (err) {
        console.warn('Failed to load patient advance payments:', err);
        setPayments([]);
        setTotal(0);
        setTotalPages(1);
      } finally {
        setLoadingPayments(false);
      }
    },
    [],
  );

  useEffect(() => {
    if (isOpen && patientId) {
      fetchContext(patientId);
      fetchPayments(patientId, page, limit, searchKeyword);
    }
  }, [isOpen, patientId, page, limit, fetchContext, fetchPayments]);

  const handleSearchChange = (val: string) => {
    setSearchKeyword(val);
    if (searchTimeoutRef.current) {
      clearTimeout(searchTimeoutRef.current);
    }
    searchTimeoutRef.current = setTimeout(() => {
      setPage(1);
      if (patientId) {
        fetchPayments(patientId, 1, limit, val);
      }
    }, 300);
  };

  const handleRefreshPayments = () => {
    if (patientId) {
      fetchPayments(patientId, page, limit, searchKeyword);
      fetchContext(patientId);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const errors: Record<string, string> = {};

    if (!patientId) {
      errors.patientId = t(
        'clinicPatients.advancePaymentModal.patientRequired',
        'Patient is required',
      );
    }

    const numAmount = parseFloat(amount);
    if (isNaN(numAmount) || numAmount <= 0) {
      errors.amount = t(
        'clinicPatients.advancePaymentModal.amountRequired',
        'Amount must be greater than 0',
      );
    }

    if (Object.keys(errors).length > 0) {
      setValidationErrors(errors);
      return;
    }

    setIsSubmitting(true);
    try {
      const created = await clinicAdvancePaymentService.createAdvancePayment(patientId, {
        patientId,
        doctorId: selectedDoctorId ? selectedDoctorId : null,
        amount: numAmount,
        paymentMethod,
        paymentDate,
        notes: notes.trim() || undefined,
      });

      success(
        t(
          'clinicPatients.advancePaymentModal.createSuccess',
          'Advance payment recorded successfully.',
        ),
      );

      setLastCreatedPayment(created);
      if (created.clinic) setClinicMeta(created.clinic);
      if (created.patient) setReceiptPatient(created.patient);

      setAmount('');
      setNotes('');
      setValidationErrors({});
      fetchPayments(patientId, 1, limit, searchKeyword);
      setActiveMobileTab('history');
      if (autoPreviewReceipt) {
        setReceiptTarget(created);
      }
      if (onSuccess) {
        onSuccess();
      }
    } catch (err: any) {
      const msg =
        err.response?.data?.message ||
        t(
          'clinicPatients.advancePaymentModal.createFailed',
          'Failed to record advance payment.',
        );
      error(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const getStatusBadgeVariant = (status: string) => {
    switch (status) {
      case 'AVAILABLE':
        return 'emerald';
      case 'PARTIALLY_USED':
        return 'amber';
      case 'CONSUMED':
        return 'slate';
      default:
        return 'rose';
    }
  };

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={onClose}
      title={t('clinicPatients.advancePaymentModal.title', 'Advance Payment')}
      subtitle={t(
        'clinicPatients.advancePaymentModal.subtitle',
        'Record and track patient advance deposits against treatment plans or general balance.',
      )}
      icon={<AppIcon name="account_balance_wallet" size="md" />}
      iconVariant="emerald"
      headerBadge={
        selectedPatient ? (
          <StageBadge variant="emerald" size="sm">
            <span>#{selectedPatient.recordNumber}</span>
            <span>·</span>
            <span>
              {selectedPatient.firstName} {selectedPatient.fatherLastName || ''}
            </span>
          </StageBadge>
        ) : undefined
      }
      size="4xl"
      zIndex={1060}
      disableClose={isSubmitting}
      bodyClassName="!p-0 !overflow-hidden flex flex-col"
    >
      {/* Mobile Segmented Switcher (< md) */}
      <div className="md:hidden px-3 py-2 border-b border-hairline-border bg-light-surface-container-low shrink-0">
        <SegmentedTabs<'form' | 'history'>
          fullWidth
          value={activeMobileTab}
          onChange={setActiveMobileTab}
          items={[
            {
              key: 'form',
              label: t('clinicPatients.advancePaymentModal.tabForm', 'New Payment'),
              icon: <AppIcon name="credit_card" size="sm" />,
            },
            {
              key: 'history',
              label: t('clinicPatients.advancePaymentModal.tabHistory', 'Payment History'),
              icon: <AppIcon name="receipt_long" size="sm" />,
              count: total > 0 ? total : undefined,
              countVariant: 'emerald',
            },
          ]}
        />
      </div>

      {/* Dual Column Modal Body */}
      <div className="flex flex-col md:flex-row flex-1 min-h-0 overflow-hidden">
        {/* Left Column: Creation Form */}
        <div
          className={`${
            activeMobileTab === 'form' ? 'flex' : 'hidden md:flex'
          } w-full md:w-[460px] md:shrink-0 md:border-r border-hairline-border flex-col bg-light-surface min-h-0 overflow-y-auto bento-thin-scroll`}
        >
          <form onSubmit={handleSubmit} className="p-4 sm:p-5 flex flex-col gap-4 flex-1">
            {/* 1. Patient Selection */}
            <div>
              <label className="block text-label-md font-semibold text-light-on-surface mb-1.5">
                {t('clinicPatients.advancePaymentModal.patient', 'Patient')}{' '}
                <span className="text-red-500">*</span>
              </label>
              {initialPatientId ? (
                <div className="px-3.5 py-2.5 rounded-xl bg-light-surface-container-low border border-hairline-border text-body-sm font-semibold text-light-on-surface flex items-center gap-2">
                  <AppIcon name="person" size="sm" className="text-emerald-600" />
                  <span>
                    {selectedPatient
                      ? `${selectedPatient.firstName} ${selectedPatient.fatherLastName || ''}`.trim()
                      : `#${initialPatientId}`}
                  </span>
                </div>
              ) : (
                <SearchableSelect
                  options={patientSelectOptions}
                  value={patientId}
                  onChange={(val) => {
                    setPatientId(val);
                    setValidationErrors((prev) => ({ ...prev, patientId: '' }));
                  }}
                  placeholder={t('clinicPatients.addNoteModal.patientPlaceholder', 'Select patient...')}
                />
              )}
              {validationErrors.patientId && (
                <span className="block text-label-sm text-red-500 mt-1 font-medium">
                  {validationErrors.patientId}
                </span>
              )}
            </div>

            {/* 2. Amount Input & Payment Date */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-label-md font-semibold text-light-on-surface mb-1.5">
                  {t('clinicPatients.advancePaymentModal.amount', 'Advance Amount')}{' '}
                  <span className="text-red-500">*</span>
                </label>
                <div className="relative">
                  <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-body-sm font-bold text-light-on-surface-variant">
                    $
                  </span>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={amount}
                    onChange={(e) => {
                      setAmount(e.target.value);
                      setValidationErrors((prev) => ({ ...prev, amount: '' }));
                    }}
                    placeholder="0.00"
                    className={`ui-input !pl-7 !min-h-[40px] !font-bold text-emerald-700 dark:text-emerald-300 tabular-nums ${
                      validationErrors.amount ? '!border-red-500' : ''
                    }`}
                  />
                </div>
                {validationErrors.amount && (
                  <span className="block text-label-sm text-red-500 mt-1 font-medium">
                    {validationErrors.amount}
                  </span>
                )}
              </div>

              <div>
                <label className="block text-label-md font-semibold text-light-on-surface mb-1.5">
                  {t('clinicPatients.advancePaymentModal.paymentDate', 'Payment Date')}
                </label>
                <input
                  type="date"
                  value={paymentDate}
                  onChange={(e) => setPaymentDate(e.target.value)}
                  className="ui-input !min-h-[40px]"
                />
              </div>
            </div>

            {/* 3. Doctor Attribution */}
            <div>
              <label className="flex items-center gap-1.5 text-label-md font-semibold text-light-on-surface mb-1.5">
                <AppIcon name="stethoscope" size="xs" className="text-medical-blue" />
                <span>{t('clinicPatients.advancePaymentModal.doctor', 'Attending Doctor')}</span>
              </label>

              {loadingContext ? (
                <div className="text-body-sm text-light-on-surface-variant flex items-center gap-2 py-2">
                  <AppIcon name="progress_activity" size="xs" className="animate-spin" />
                  <span>{t('common.loading', 'Loading...')}</span>
                </div>
              ) : hasTreatmentPlan && planDoctors.length > 0 ? (
                <>
                  <select
                    value={selectedDoctorId}
                    onChange={(e) => setSelectedDoctorId(e.target.value)}
                    className="ui-select !min-h-[40px] font-semibold"
                  >
                    <option value="">
                      {t(
                        'clinicPatients.advancePaymentModal.generalAdvanceOption',
                        'General Advance (No Doctor Assigned)',
                      )}
                    </option>
                    {planDoctors.map((doc) => (
                      <option key={doc.id} value={doc.id}>
                        {doc.name} {doc.specialization ? `(${doc.specialization})` : ''}
                      </option>
                    ))}
                  </select>
                  <div className="flex items-start gap-1.5 text-label-sm text-emerald-700 dark:text-emerald-400 mt-1.5 leading-snug">
                    <AppIcon name="check_circle" size="xs" className="shrink-0 mt-0.5" />
                    <span>
                      {t(
                        'clinicPatients.advancePaymentModal.hasTreatmentPlanHelp',
                        'Patient has an active treatment plan. Associate payment with an assigned doctor.',
                      )}
                    </span>
                  </div>
                </>
              ) : (
                <div className="px-3 py-2.5 rounded-xl bg-light-surface-container-low border border-dashed border-hairline-border text-label-sm text-light-on-surface-variant flex items-center gap-2">
                  <AppIcon name="info" size="sm" className="text-amber-500 shrink-0" />
                  <span>
                    {t(
                      'clinicPatients.advancePaymentModal.noTreatmentPlanHelp',
                      'No treatment plan found for this patient. This payment will be recorded as a General Advance.',
                    )}
                  </span>
                </div>
              )}
            </div>

            {/* 4. Payment Method */}
            <div>
              <label className="block text-label-md font-semibold text-light-on-surface mb-1.5">
                {t('clinicPatients.advancePaymentModal.paymentMethod', 'Payment Method')}
              </label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value)}
                disabled={loadingMethods}
                className="ui-select !min-h-[40px] font-semibold"
              >
                {loadingMethods ? (
                  <option value="" disabled>
                    {t('common.loading', 'Loading...')}
                  </option>
                ) : paymentMethods.length === 0 ? (
                  <option value="Cash">Cash</option>
                ) : (
                  paymentMethods.map((pm) => (
                    <option key={pm.id} value={pm.name}>
                      {pm.name}
                    </option>
                  ))
                )}
              </select>
            </div>

            {/* 5. Notes / Observations */}
            <div>
              <label className="block text-label-md font-semibold text-light-on-surface mb-1.5">
                {t('clinicPatients.advancePaymentModal.notes', 'Notes & Observations')}
              </label>
              <textarea
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder={t(
                  'clinicPatients.advancePaymentModal.notesPlaceholder',
                  'Add reference notes regarding this payment...',
                )}
                className="ui-textarea resize-none"
              />
            </div>

            {/* 6. Real-Time Calculation Preview Card */}
            {parseFloat(amount) > 0 && (
              <div className="p-3 rounded-xl bg-emerald-500/[0.08] border border-emerald-500/25 flex flex-col gap-1">
                <div className="flex items-center justify-between">
                  <span className="text-label-md font-semibold text-emerald-700 dark:text-emerald-300">
                    {t('clinicPatients.advancePaymentModal.amount', 'Advance Amount')}:
                  </span>
                  <span className="text-body-lg font-extrabold text-emerald-700 dark:text-emerald-300 tabular-nums">
                    ${parseFloat(amount).toFixed(2)} MXN
                  </span>
                </div>
                <div className="flex items-center justify-between text-label-sm text-light-on-surface-variant">
                  <span>{t('clinicPatients.advancePaymentModal.doctorAttribution', 'Doctor')}:</span>
                  <span className="font-semibold text-light-on-surface">
                    {selectedDoctorId
                      ? planDoctors.find((d) => d.id === selectedDoctorId)?.name || 'Doctor'
                      : t('clinicPatients.advancePaymentModal.general', 'General Advance')}
                  </span>
                </div>
              </div>
            )}

            {/* Post-Save Receipt Quick Preview Banner */}
            {lastCreatedPayment && (
              <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/35 flex flex-col gap-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 text-label-md font-bold text-emerald-800 dark:text-emerald-300">
                    <AppIcon name="check_circle" size="sm" />
                    <span>
                      {t('clinicPatients.advancePaymentReceipt.createdBannerTitle', {
                        receiptNumber: lastCreatedPayment.receiptNumber,
                        defaultValue: `Advance payment ${lastCreatedPayment.receiptNumber} recorded successfully.`,
                      })}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setLastCreatedPayment(null)}
                    className="text-light-on-surface-variant hover:text-light-on-surface bg-transparent border-0 p-0.5 cursor-pointer"
                    aria-label={t('common.close', 'Close')}
                  >
                    <AppIcon name="close" size="xs" />
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => setReceiptTarget(lastCreatedPayment)}
                  className="ui-btn-secondary w-full !min-h-[38px] !border-emerald-500/40 !text-emerald-700 dark:!text-emerald-300"
                >
                  <AppIcon name="print" size="xs" />
                  <span>
                    {t(
                      'clinicPatients.advancePaymentReceipt.previewAndPrintBtn',
                      'Preview & Print Receipt',
                    )}
                  </span>
                </button>
              </div>
            )}

            {/* Option to auto-preview receipt after recording */}
            <label className="flex items-center gap-2 text-label-sm font-medium text-light-on-surface-variant cursor-pointer select-none">
              <input
                type="checkbox"
                checked={autoPreviewReceipt}
                onChange={(e) => setAutoPreviewReceipt(e.target.checked)}
                className="w-4 h-4 rounded border-hairline-border text-emerald-600 focus:ring-emerald-500"
              />
              <span>
                {t(
                  'clinicPatients.advancePaymentReceipt.autoPreviewCheckbox',
                  'Preview & print receipt after recording',
                )}
              </span>
            </label>

            {/* Form Action Buttons */}
            <div className="flex items-center justify-end gap-2.5 mt-auto pt-3 border-t border-hairline-border">
              <button
                type="button"
                className="ui-btn-secondary !min-h-[42px]"
                onClick={onClose}
                disabled={isSubmitting}
              >
                {t('common.cancel', 'Cancel')}
              </button>
              <button
                type="submit"
                className="ui-btn-primary !min-h-[42px] !bg-emerald-600 hover:!bg-emerald-700"
                disabled={isSubmitting}
              >
                {isSubmitting ? (
                  <>
                    <AppIcon name="progress_activity" size="sm" className="animate-spin" />
                    <span>{t('clinicPatients.advancePaymentModal.savingBtn', 'Recording...')}</span>
                  </>
                ) : (
                  <>
                    <AppIcon name="account_balance_wallet" size="sm" />
                    <span>
                      {t('clinicPatients.advancePaymentModal.saveBtn', 'Record Advance Payment')}
                    </span>
                  </>
                )}
              </button>
            </div>
          </form>
        </div>

        {/* Right Column: Advance Payment History */}
        <div
          className={`${
            activeMobileTab === 'history' ? 'flex' : 'hidden md:flex'
          } flex-1 flex-col bg-light-surface-container-low min-h-0 overflow-hidden`}
        >
          {/* Header with Search and KPI stats */}
          <div className="p-4 border-b border-hairline-border bg-light-surface flex flex-col gap-3 shrink-0">
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-light-on-surface-variant flex items-center">
                  <AppIcon name="search" size="xs" />
                </span>
                <input
                  type="text"
                  value={searchKeyword}
                  onChange={(e) => handleSearchChange(e.target.value)}
                  placeholder={t(
                    'clinicPatients.advancePaymentModal.searchPlaceholder',
                    'Search by receipt #, doctor, or notes...',
                  )}
                  className="ui-input !pl-9 !min-h-[38px]"
                />
              </div>
              <Tooltip content={t('clinicPatients.addNoteModal.refreshNotes', 'Refresh')}>
                <button
                  type="button"
                  className="ui-btn-icon !w-10 !h-[38px]"
                  onClick={handleRefreshPayments}
                  aria-label={t('clinicPatients.addNoteModal.refreshNotes', 'Refresh')}
                >
                  <AppIcon
                    name="refresh"
                    size="sm"
                    className={loadingPayments ? 'animate-spin' : ''}
                  />
                </button>
              </Tooltip>
            </div>

            {/* KPI Summary Cards */}
            <div className="grid grid-cols-2 gap-2.5">
              <div className="px-3 py-2.5 rounded-xl bg-light-surface border border-hairline-border">
                <div className="text-[11px] font-semibold text-light-on-surface-variant uppercase tracking-wide">
                  {t('clinicPatients.advancePaymentModal.totalAdvances', 'Total Advances')}
                </div>
                <div className="text-body-lg font-extrabold text-light-on-surface mt-0.5 tabular-nums">
                  ${totalAdvancesAmount.toFixed(2)} MXN
                </div>
              </div>

              <div className="px-3 py-2.5 rounded-xl bg-emerald-500/[0.08] border border-emerald-500/25">
                <div className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 uppercase tracking-wide">
                  {t('clinicPatients.advancePaymentModal.availableBalance', 'Available Balance')}
                </div>
                <div className="text-body-lg font-extrabold text-emerald-700 dark:text-emerald-300 mt-0.5 tabular-nums">
                  ${totalAvailableBalance.toFixed(2)} MXN
                </div>
              </div>
            </div>
          </div>

          {/* History List */}
          <div className="flex-1 overflow-y-auto bento-thin-scroll p-4 flex flex-col gap-2.5">
            {loadingPayments ? (
              <div className="flex flex-col items-center justify-center py-10 text-light-on-surface-variant gap-2">
                <AppIcon name="progress_activity" size="lg" className="animate-spin text-medical-blue" />
                <span className="text-body-sm">{t('common.loading', 'Loading...')}</span>
              </div>
            ) : payments.length === 0 ? (
              <EmptyState
                icon={<AppIcon name="receipt_long" size="lg" />}
                title={
                  searchKeyword
                    ? t(
                        'clinicPatients.advancePaymentModal.noSearchMatch',
                        'No advance payments match your search keyword.',
                      )
                    : t(
                        'clinicPatients.advancePaymentModal.noPaymentsFound',
                        'No previous advance payments found for this patient.',
                      )
                }
              />
            ) : (
              payments.map((p) => {
                const originalAmt = Number(p.amount || 0);
                const remainingAmt = Number(p.balanceRemaining ?? originalAmt);

                const usages =
                  p.advanceUsages && p.advanceUsages.length > 0
                    ? p.advanceUsages.map((u) => ({
                        id: u.id,
                        amountUsed: Number(u.amountUsed || 0),
                        balanceBefore: Number(u.balanceBefore || 0),
                        balanceAfter: Number(u.balanceAfter || 0),
                        date: u.incomePayment?.paymentDate || u.createdAt,
                        billRef:
                          u.incomeRecord?.appointment?.appointmentNumber ||
                          u.incomeRecord?.incomeNumber ||
                          '',
                        incomeType: u.incomeRecord?.incomeType,
                      }))
                    : (p.incomePayments || []).map((ip) => ({
                        id: ip.id,
                        amountUsed: Number(ip.advanceUsed || 0),
                        balanceBefore: undefined as number | undefined,
                        balanceAfter: undefined as number | undefined,
                        date: ip.paymentDate,
                        billRef:
                          ip.incomeRecord?.appointment?.appointmentNumber ||
                          ip.incomeRecord?.incomeNumber ||
                          '',
                        incomeType: ip.incomeRecord?.incomeType,
                      }));

                return (
                  <div
                    key={p.id}
                    className="bg-light-surface rounded-xl border border-hairline-border p-3.5 shadow-xs flex flex-col gap-2"
                  >
                    {/* Top row */}
                    <div className="flex items-center justify-between flex-wrap gap-1.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-body-lg font-extrabold text-light-on-surface tabular-nums">
                          ${originalAmt.toFixed(2)} MXN
                        </span>
                        <StageBadge variant={getStatusBadgeVariant(p.status)} size="sm">
                          {t(`clinicPatients.advancePaymentModal.status.${p.status}`, p.status)}
                        </StageBadge>
                      </div>

                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-label-sm text-light-on-surface-variant flex items-center gap-1 tabular-nums">
                          <AppIcon name="calendar_today" size="xs" />
                          <span>{formatDate(p.paymentDate)}</span>
                        </span>
                        <Tooltip
                          content={t(
                            'clinicPatients.advancePaymentReceipt.previewAndPrintBtn',
                            'Preview & Print Receipt',
                          )}
                        >
                          <button
                            type="button"
                            onClick={() => setReceiptTarget(p)}
                            className="inline-flex items-center gap-1 px-2.5 min-h-[30px] rounded-lg text-label-sm font-semibold bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25 hover:bg-emerald-500/20 cursor-pointer transition-colors"
                          >
                            <AppIcon name="receipt_long" size="xs" />
                            <span>
                              {t('clinicPatients.advancePaymentReceipt.viewReceiptBtn', 'Receipt')}
                            </span>
                          </button>
                        </Tooltip>
                      </div>
                    </div>

                    {/* Receipt # pill */}
                    <div className="text-[11px] font-mono font-semibold text-light-on-surface-variant">
                      {p.receiptNumber}
                    </div>

                    {/* Balance Breakdown */}
                    <div className="flex items-center justify-between flex-wrap gap-2 bg-light-surface-container-low border border-hairline-border rounded-lg px-2.5 py-1.5 text-label-sm">
                      <span className="text-light-on-surface-variant">
                        {t('clinicPatients.advancePaymentModal.originalAmountLabel')}:{' '}
                        <strong className="text-light-on-surface tabular-nums">
                          ${originalAmt.toFixed(2)}
                        </strong>
                      </span>
                      <span className="text-light-on-surface-variant">
                        {t('clinicPatients.advancePaymentModal.remainingBalanceLabel')}:{' '}
                        <strong
                          className={`tabular-nums ${
                            remainingAmt > 0
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-light-on-surface-variant'
                          }`}
                        >
                          ${remainingAmt.toFixed(2)}
                        </strong>
                      </span>
                    </div>

                    {/* Doctor & Payment Method */}
                    <div className="flex items-center justify-start flex-wrap gap-1.5">
                      {p.doctor ? (
                        <StageBadge variant="blue" size="sm">
                          <AppIcon name="stethoscope" size="xs" />
                          <span>{p.doctor.name}</span>
                        </StageBadge>
                      ) : (
                        <StageBadge variant="slate" size="sm">
                          <AppIcon name="person" size="xs" />
                          <span>{t('clinicPatients.advancePaymentModal.general', 'General')}</span>
                        </StageBadge>
                      )}

                      {p.paymentMethod && (
                        <span className="text-label-sm font-semibold text-light-on-surface-variant bg-light-surface-container-low border border-hairline-border px-2 py-0.5 rounded-md capitalize">
                          {p.paymentMethod}
                        </span>
                      )}
                    </div>

                    {p.notes && (
                      <div className="text-body-sm text-light-on-surface bg-light-surface-container-low px-2.5 py-1.5 rounded-md leading-snug">
                        {p.notes}
                      </div>
                    )}

                    {/* Applied To Bills History */}
                    {usages.length > 0 && (
                      <div className="border-t border-dashed border-hairline-border pt-2 flex flex-col gap-1">
                        <div className="text-[11px] font-bold text-light-on-surface-variant uppercase tracking-wide">
                          {t('clinicPatients.advancePaymentModal.appliedToBills')}
                        </div>
                        {usages.map((u) => (
                          <div
                            key={u.id}
                            className="flex items-center justify-between flex-wrap gap-1.5 text-label-sm px-2 py-1.5 rounded-md bg-light-surface-container-low border border-hairline-border"
                          >
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-bold text-light-on-surface font-mono">
                                {u.billRef || (u.incomeType === 'INVENTORY' ? 'INC' : 'APT')}
                              </span>
                              {u.date && (
                                <span className="text-light-on-surface-variant">
                                  • {formatDate(u.date)}
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-2 font-mono tabular-nums">
                              <span className="font-bold text-amber-600 dark:text-amber-400">
                                -${u.amountUsed.toFixed(2)}
                              </span>
                              {u.balanceBefore !== undefined && u.balanceAfter !== undefined && (
                                <span className="text-[10.5px] text-light-on-surface-variant">
                                  (${u.balanceBefore.toFixed(2)} → ${u.balanceAfter.toFixed(2)})
                                </span>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {p.createdBy && (
                      <div className="text-[11px] text-light-on-surface-variant flex items-center gap-1">
                        <AppIcon name="schedule" size="xs" />
                        <span>
                          {t('clinicPatients.advancePaymentModal.recordedBy', 'Recorded by')}{' '}
                          {p.createdBy.name}
                        </span>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>

          {/* Mandatory Table Pagination Standard (Rule 11) */}
          {total > 0 && (
            <div className="px-4 py-2 bg-light-surface border-t border-hairline-border shrink-0">
              <Pagination
                currentPage={page}
                totalPages={totalPages}
                totalItems={total}
                pageSize={limit}
                pageSizeOptions={[5, 10, 25, 50]}
                onPageChange={(p) => setPage(p)}
                onPageSizeChange={(sz) => {
                  setLimit(sz);
                  setPage(1);
                }}
              />
            </div>
          )}
        </div>
      </div>

      {/* Advance Payment Receipt Preview Modal */}
      <AdvancePaymentReceiptModal
        isOpen={Boolean(receiptTarget)}
        onClose={() => setReceiptTarget(null)}
        payment={receiptTarget}
        patient={receiptPatient || selectedPatient}
        clinicMeta={clinicMeta}
      />
    </ModalShell>
  );
};
