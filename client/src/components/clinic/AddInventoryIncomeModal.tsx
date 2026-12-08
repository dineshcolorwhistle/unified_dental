import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { ModalShell, AlertBanner, AppIcon } from '../ui';
import api from '../../services/api';
import { useAuth } from '../../core/context/AuthContext';
import { useToast } from '../../core/context/ToastContext';
import { formatCurrency } from '../../core/utils/dateUtils';
import {
  incomeService,
  CreateInventoryIncomeResponse,
} from '../../services/incomeService';
import { paymentMethodService, PaymentMethodItem } from '../../services/paymentMethodService';
import {
  clinicAdvancePaymentService,
  PatientAdvancePaymentItem,
} from '../../services/clinicAdvancePaymentService';
import { SearchableSelect, SearchableSelectOption } from '../common/SearchableSelect';
import { AdvancePaymentSelector } from './AdvancePaymentSelector';

export interface DoctorOption {
  id: string;
  name: string;
  email: string;
  colorCode?: string | null;
  roleName?: string;
}

interface PatientOption {
  id: string;
  recordNumber: string;
  firstName: string;
  fatherLastName?: string | null;
  motherLastName?: string | null;
  phoneNumber?: string | null;
  branchId?: string | null;
}

interface InventoryProductOption {
  id: string;
  name: string;
  sku: string;
  unitPrice: number;
  quantity: number;
  minQuantity: number;
  status: string;
  branchId?: string;
}

interface ItemLineDraft {
  rowKey: string;
  inventoryItemId: string;
  quantity: number;
  unitPrice: number;
}

interface AddInventoryIncomeModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreated: (response: CreateInventoryIncomeResponse) => void;
  initialDoctors?: DoctorOption[];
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

const getTodayString = (): string => {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const createRowKey = () => `row-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

export const AddInventoryIncomeModal: React.FC<AddInventoryIncomeModalProps> = ({
  isOpen,
  onClose,
  onCreated,
  initialDoctors = [],
}) => {
  const { t, i18n } = useTranslation();
  const isSpanish = i18n.language?.startsWith('es');
  const { user, isTenantAdmin } = useAuth();
  const { success, error: toastError } = useToast();

  const currency = user?.activeTenant?.settings?.currency || 'MXN';
  const currencyLocale = i18n.language?.startsWith('en') ? 'en' : 'es-MX';
  const fmtMoney = useCallback(
    (val: number | string | null | undefined) => formatCurrency(val, currency, currencyLocale),
    [currency, currencyLocale],
  );

  // Tenant Admin without operational clinic role cannot create patients directly
  const canCreatePatient = !isTenantAdmin || Boolean(user?.isSuperAdmin);

  const clinicBranches = useMemo(() => {
    const all = user?.availableBranches || [];
    return all.filter((b) => (b.moduleKey || 'CLINIC').toUpperCase() === 'CLINIC');
  }, [user?.availableBranches]);

  // Catalogs & Lookups
  const [patients, setPatients] = useState<PatientOption[]>([]);
  const [doctors, setDoctors] = useState<DoctorOption[]>(initialDoctors);
  const [inventoryItems, setInventoryItems] = useState<InventoryProductOption[]>([]);
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethodItem[]>([]);
  const [advancePayments, setAdvancePayments] = useState<PatientAdvancePaymentItem[]>([]);
  const [loadingCatalogs, setLoadingCatalogs] = useState<boolean>(false);

  // Main Form State
  const [selectedBranchId, setSelectedBranchId] = useState<string>('');
  const [patientId, setPatientId] = useState<string>('');
  const [doctorId, setDoctorId] = useState<string>('');
  const [incomeDate, setIncomeDate] = useState<string>(getTodayString());
  const [notes, setNotes] = useState<string>('');
  const [itemLines, setItemLines] = useState<ItemLineDraft[]>([
    { rowKey: createRowKey(), inventoryItemId: '', quantity: 1, unitPrice: 0 },
  ]);

  // Payment State
  const [recordPaymentNow, setRecordPaymentNow] = useState<boolean>(true);
  const [paymentDate, setPaymentDate] = useState<string>(getTodayString());
  const [paymentDateTouched, setPaymentDateTouched] = useState<boolean>(false);
  const [paymentMethodId, setPaymentMethodId] = useState<string>('');
  const [paymentAmount, setPaymentAmount] = useState<number>(0);
  const [paymentAmountTouched, setPaymentAmountTouched] = useState<boolean>(false);
  const [advanceSelections, setAdvanceSelections] = useState<Record<string, number>>({});
  const [loadingAdvances, setLoadingAdvances] = useState<boolean>(false);
  const [paymentNotes, setPaymentNotes] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);

  // Quick Create Patient Modal State
  const [isQuickPatientOpen, setIsQuickPatientOpen] = useState<boolean>(false);
  const [quickPatientSubmitting, setQuickPatientSubmitting] = useState<boolean>(false);
  const [quickPatientData, setQuickPatientData] = useState({
    firstName: '',
    fatherLastName: '',
    motherLastName: '',
    phoneCountryCode: '+52',
    phoneNumber: '',
    email: '',
    gender: '',
    notes: '',
  });

  // Reset modal state on open
  useEffect(() => {
    if (!isOpen) return;
    const today = getTodayString();
    const defaultBranch =
      !isTenantAdmin && user?.activeBranchId && clinicBranches.some((b) => b.id === user.activeBranchId)
        ? user.activeBranchId
        : clinicBranches[0]?.id || '';

    setSelectedBranchId(defaultBranch);
    setPatientId('');
    setDoctorId('');
    setIncomeDate(today);
    setNotes('');
    setItemLines([{ rowKey: createRowKey(), inventoryItemId: '', quantity: 1, unitPrice: 0 }]);
    setRecordPaymentNow(true);
    setPaymentDate(today);
    setPaymentDateTouched(false);
    setPaymentMethodId('');
    setPaymentAmount(0);
    setPaymentAmountTouched(false);
    setAdvanceSelections({});
    setAdvancePayments([]);
    setPaymentNotes('');
  }, [isOpen, user?.activeBranchId, clinicBranches]);

  // Fetch Patients, Doctors, Inventory, and Payment Methods
  const fetchCatalogs = useCallback(
    async (branchOverride?: string) => {
      if (!isOpen) return;
      setLoadingCatalogs(true);
      try {
        const effectiveBranch =
          isTenantAdmin && branchOverride ? branchOverride : undefined;

        const [patientsRes, doctorsRes, inventoryRes, methodsList] = await Promise.all([
          api.get('/clinic/patients', {
            params: { limit: 100, status: 'ACTIVE' },
          }),
          api.get('/clinic/appointments/working-hours/doctors', {
            params: effectiveBranch ? { branchId: effectiveBranch } : undefined,
          }),
          api.get('/inventory/items', {
            params: {
              moduleKey: 'CLINIC',
              limit: 500,
              ...(effectiveBranch ? { branchId: effectiveBranch } : {}),
            },
          }),
          paymentMethodService.getAll({
            moduleKey: 'CLINIC',
            activeOnly: true,
            ...(effectiveBranch ? { branchId: effectiveBranch } : {}),
          }),
        ]);

        const patList: PatientOption[] = patientsRes.data?.patients || [];
        setPatients(patList);

        const docList: DoctorOption[] =
          doctorsRes.data?.doctors || (Array.isArray(doctorsRes.data) ? doctorsRes.data : []);
        setDoctors(docList);

        const rawItems = inventoryRes.data?.items || [];
        const availableItems: InventoryProductOption[] = rawItems
          .filter((it: any) => it.status !== 'DISCONTINUED' && Number(it.quantity) > 0)
          .map((it: any) => ({
            id: it.id,
            name: it.name,
            sku: it.sku || '',
            unitPrice: Number(it.unitPrice || 0),
            quantity: Number(it.quantity || 0),
            minQuantity: it.minQuantity !== undefined ? Number(it.minQuantity) : 5,
            status: it.status,
            branchId: it.branchId,
          }));
        setInventoryItems(availableItems);

        const validMethods = (methodsList || []).filter(
          (m) => m.type === 'INCOME' || m.type === 'BOTH',
        );
        setPaymentMethods(validMethods);
        setPaymentMethodId((prev) =>
          prev && validMethods.some((m) => m.id === prev) ? prev : validMethods[0]?.id || '',
        );
      } catch (err) {
        console.error('Failed to load catalogs for Add Inventory Income modal:', err);
      } finally {
        setLoadingCatalogs(false);
      }
    },
    [isOpen, isTenantAdmin],
  );

  useEffect(() => {
    if (isOpen) {
      fetchCatalogs(selectedBranchId);
    }
  }, [isOpen, selectedBranchId, fetchCatalogs]);

  // Fetch Patient General Advance Payments (INVENTORY income accepts general advances only)
  useEffect(() => {
    if (!isOpen || !patientId) {
      setAdvancePayments([]);
      setAdvanceSelections({});
      setLoadingAdvances(false);
      return;
    }

    let cancelled = false;
    const loadAdvances = async () => {
      setLoadingAdvances(true);
      try {
        const res = await clinicAdvancePaymentService.getPatientAdvancePayments(patientId, {
          scope: 'INVENTORY',
          usableOnly: true,
          sortOrder: 'asc',
          limit: 100,
        });
        if (!cancelled) {
          setAdvancePayments(res?.payments || []);
          setAdvanceSelections({});
        }
      } catch {
        if (!cancelled) {
          setAdvancePayments([]);
          setAdvanceSelections({});
        }
      } finally {
        if (!cancelled) {
          setLoadingAdvances(false);
        }
      }
    };
    loadAdvances();

    return () => {
      cancelled = true;
    };
  }, [isOpen, patientId]);

  // Keep paymentDate synced with incomeDate unless user manually changed paymentDate
  useEffect(() => {
    if (!paymentDateTouched && incomeDate) {
      setPaymentDate(incomeDate);
    }
  }, [incomeDate, paymentDateTouched]);

  // Calculate Inventory Grand Total
  const grandTotal = useMemo(() => {
    return itemLines.reduce((sum, row) => {
      if (!row.inventoryItemId) return sum;
      return sum + Math.max(0, Number(row.quantity || 0)) * Math.max(0, Number(row.unitPrice || 0));
    }, 0);
  }, [itemLines]);

  const advanceAllocations = useMemo(() => {
    return Object.entries(advanceSelections)
      .filter(([, amt]) => Number(amt) > 0)
      .map(([advancePaymentId, amountUsed]) => ({
        advancePaymentId,
        amountUsed: Math.round(Number(amountUsed) * 100) / 100,
      }));
  }, [advanceSelections]);

  const totalAdvanceUsed = useMemo(
    () =>
      Math.round(advanceAllocations.reduce((sum, item) => sum + item.amountUsed, 0) * 100) / 100,
    [advanceAllocations],
  );

  // Clamp advance selections if user reduces item quantities/totals
  useEffect(() => {
    setAdvanceSelections((prev) => {
      const keys = Object.keys(prev);
      if (keys.length === 0) return prev;
      const currentSum = keys.reduce((sum, k) => sum + Number(prev[k] || 0), 0);
      if (currentSum <= grandTotal + 0.001) return prev;

      let remaining = Math.max(0, Math.round(grandTotal * 100) / 100);
      const next: Record<string, number> = {};
      for (const adv of advancePayments) {
        if (!Object.prototype.hasOwnProperty.call(prev, adv.id)) continue;
        const curAmt = Number(prev[adv.id] || 0);
        const keep = Math.min(curAmt, remaining);
        if (keep > 0) {
          next[adv.id] = Math.round(keep * 100) / 100;
          remaining = Math.max(0, Math.round((remaining - keep) * 100) / 100);
        }
      }
      return next;
    });
  }, [grandTotal, advancePayments]);

  // Keep paymentAmount synced to (grandTotal - totalAdvanceUsed) unless manually edited
  useEffect(() => {
    if (!recordPaymentNow) return;
    const appliedAdv = Math.min(totalAdvanceUsed, grandTotal);
    if (!paymentAmountTouched) {
      setPaymentAmount(Math.max(0, Number((grandTotal - appliedAdv).toFixed(2))));
    }
  }, [grandTotal, totalAdvanceUsed, recordPaymentNow, paymentAmountTouched]);

  // Memoized Select Options
  const branchOptions: SearchableSelectOption[] = useMemo(() => {
    return clinicBranches.map((b) => ({
      value: b.id,
      label: b.name,
      sublabel: b.code || undefined,
    }));
  }, [clinicBranches]);

  const patientOptions: SearchableSelectOption[] = useMemo(() => {
    return patients.map((p) => {
      const fullName = [p.firstName, p.fatherLastName, p.motherLastName].filter(Boolean).join(' ');
      const phone = p.phoneNumber ? ` • ${p.phoneNumber}` : '';
      return {
        value: p.id,
        label: fullName,
        sublabel: `Exp: ${p.recordNumber || 'N/A'}${phone}`,
      };
    });
  }, [patients]);

  const doctorOptions: SearchableSelectOption[] = useMemo(() => {
    return doctors.map((d) => ({
      value: d.id,
      label: `Dr. ${d.name}`,
      sublabel: d.roleName || d.email,
    }));
  }, [doctors]);

  const paymentMethodOptions: SearchableSelectOption[] = useMemo(() => {
    return paymentMethods.map((m) => ({
      value: m.id,
      label: m.name,
      badge: m.type,
    }));
  }, [paymentMethods]);

  const getProductOptionsForRow = useCallback(
    (currentItemId: string): SearchableSelectOption[] => {
      const selectedElsewhere = new Set(
        itemLines
          .map((l) => l.inventoryItemId)
          .filter((id) => Boolean(id) && id !== currentItemId),
      );
      return inventoryItems.map((prod) => {
        const isLow = prod.quantity <= prod.minQuantity;
        const alreadySelected = selectedElsewhere.has(prod.id);
        return {
          value: prod.id,
          label: `${prod.name} (Stock: ${prod.quantity})`,
          selectedLabel: prod.name,
          sublabel: `SKU: ${prod.sku || 'N/A'} • ${fmtMoney(prod.unitPrice)}`,
          badge: `Stock: ${prod.quantity}`,
          badgeBg: isLow ? 'var(--badge-warning-bg, #fef3c7)' : 'var(--badge-success-bg, #d1fae5)',
          badgeColor: isLow ? 'var(--badge-warning-text, #92400e)' : 'var(--badge-success-text, #065f46)',
          disabled: alreadySelected,
        };
      });
    },
    [inventoryItems, itemLines, fmtMoney],
  );

  // Item Row Handlers
  const handleAddRow = () => {
    setItemLines((prev) => [
      ...prev,
      { rowKey: createRowKey(), inventoryItemId: '', quantity: 1, unitPrice: 0 },
    ]);
  };

  const handleRemoveRow = (rowKey: string) => {
    setItemLines((prev) => (prev.length > 1 ? prev.filter((r) => r.rowKey !== rowKey) : prev));
  };

  const handleSelectRowProduct = (rowKey: string, itemId: string) => {
    const found = inventoryItems.find((it) => it.id === itemId);
    setItemLines((prev) =>
      prev.map((row) => {
        if (row.rowKey !== rowKey) return row;
        const maxQty = found ? found.quantity : 1;
        return {
          ...row,
          inventoryItemId: itemId,
          unitPrice: found ? found.unitPrice : 0,
          quantity: Math.min(Math.max(1, row.quantity), maxQty),
        };
      }),
    );
  };

  const handleChangeRowQuantity = (rowKey: string, rawVal: string) => {
    const parsed = parseInt(rawVal, 10);
    setItemLines((prev) =>
      prev.map((row) => {
        if (row.rowKey !== rowKey) return row;
        const found = inventoryItems.find((it) => it.id === row.inventoryItemId);
        const maxQty = found ? found.quantity : undefined;
        let nextQty = isNaN(parsed) ? 1 : Math.max(1, parsed);
        if (maxQty !== undefined && nextQty > maxQty) {
          nextQty = maxQty;
        }
        return { ...row, quantity: nextQty };
      }),
    );
  };

  const handleChangeRowPrice = (rowKey: string, rawVal: string) => {
    const parsed = parseFloat(rawVal);
    setItemLines((prev) =>
      prev.map((row) =>
        row.rowKey === rowKey
          ? { ...row, unitPrice: isNaN(parsed) ? 0 : Math.max(0, parsed) }
          : row,
      ),
    );
  };

  // Quick Create Patient Handler
  const handleQuickPatientSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickPatientData.firstName.trim()) {
      toastError(t('income.firstNameRequired', 'First name is required'));
      return;
    }

    try {
      setQuickPatientSubmitting(true);
      const res = await api.post('/clinic/patients', {
        firstName: quickPatientData.firstName.trim(),
        fatherLastName: quickPatientData.fatherLastName.trim() || undefined,
        motherLastName: quickPatientData.motherLastName.trim() || undefined,
        phoneCountryCode: quickPatientData.phoneCountryCode || '+52',
        phoneNumber: quickPatientData.phoneNumber.trim() || undefined,
        email: quickPatientData.email.trim() || undefined,
        gender: quickPatientData.gender || undefined,
        notes: quickPatientData.notes.trim() || undefined,
        branchId: selectedBranchId || undefined,
      });

      const created: PatientOption = res.data;
      if (created?.id) {
        setPatients((prev) => [created, ...prev]);
        setPatientId(created.id);
        success(t('income.quickPatientCreated', 'Patient created and selected successfully'));
        setIsQuickPatientOpen(false);
        setQuickPatientData({
          firstName: '',
          fatherLastName: '',
          motherLastName: '',
          phoneCountryCode: '+52',
          phoneNumber: '',
          email: '',
          gender: '',
          notes: '',
        });
      }
    } catch (err: any) {
      toastError(err?.response?.data?.message || 'Error creating patient');
    } finally {
      setQuickPatientSubmitting(false);
    }
  };

  // Main Submit Handler
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!patientId) {
      toastError(t('income.patientRequired', 'Please select a patient'));
      return;
    }
    if (!doctorId) {
      toastError(t('income.doctorRequired', 'Please select a doctor'));
      return;
    }
    if (!incomeDate) {
      toastError(t('income.dateRequired', 'Please select a transaction date'));
      return;
    }

    const validItems = itemLines.filter((l) => l.inventoryItemId && l.quantity >= 1);
    if (validItems.length === 0) {
      toastError(t('income.itemsRequired', 'Please add at least one valid inventory item'));
      return;
    }

    // Stock guard
    for (const line of validItems) {
      const prod = inventoryItems.find((it) => it.id === line.inventoryItemId);
      if (!prod || line.quantity > prod.quantity) {
        toastError(
          isSpanish
            ? `Stock insuficiente para ${prod?.name || 'producto'}`
            : `Insufficient stock for ${prod?.name || 'product'}`,
        );
        return;
      }
    }

    if (recordPaymentNow) {
      const advAmt = totalAdvanceUsed;
      const directAmt = Math.round(Number(paymentAmount || 0) * 100) / 100;
      const totalPay = Math.round((directAmt + advAmt) * 100) / 100;

      if (totalPay <= 0) {
        toastError(
          t('income.paymentAmountRequired', 'Payment amount or advance applied must be greater than zero.'),
        );
        return;
      }
      if (directAmt > 0 && !paymentMethodId) {
        toastError(t('income.paymentMethodRequired', 'Please select a payment method'));
        return;
      }
      if (totalPay > grandTotal + 0.01) {
        toastError(
          t(
            'income.paymentExceedsBalance',
            'Total payment ({{paying}}) cannot exceed the remaining balance due ({{balance}}).',
            {
              paying: fmtMoney(totalPay),
              balance: fmtMoney(grandTotal),
            },
          ),
        );
        return;
      }
    }

    try {
      setSubmitting(true);
      const directAmt = Math.round(Number(paymentAmount || 0) * 100) / 100;
      const payload = {
        patientId,
        doctorId,
        branchId: isTenantAdmin && selectedBranchId ? selectedBranchId : undefined,
        incomeDate,
        notes: notes.trim() || undefined,
        items: validItems.map((l) => ({
          inventoryItemId: l.inventoryItemId,
          quantity: Number(l.quantity),
          unitPrice: Number(l.unitPrice),
        })),
        payment: recordPaymentNow
          ? {
              paymentMethodId: directAmt > 0 ? paymentMethodId : paymentMethodId || undefined,
              amount: directAmt,
              paymentDate: paymentDate || incomeDate,
              advanceAllocations: advanceAllocations.length > 0 ? advanceAllocations : undefined,
              advanceUsed: totalAdvanceUsed,
              notes: paymentNotes.trim() || undefined,
            }
          : undefined,
      };

      const res = await incomeService.createInventoryIncome(payload);
      success(t('income.inventoryIncomeCreated', 'Inventory income recorded successfully'));
      onCreated(res);
      onClose();
    } catch (err: any) {
      const msg =
        err?.response?.data?.message ||
        (isSpanish ? 'Error al registrar ingreso de inventario' : 'Failed to create inventory income');
      toastError(Array.isArray(msg) ? msg.join(', ') : msg);
    } finally {
      setSubmitting(false);
    }
  };

  if (!isOpen) return null;

  const appliedAdvance = totalAdvanceUsed;
  const totalPaymentPreview = recordPaymentNow ? Number(paymentAmount || 0) + appliedAdvance : 0;
  const remainingPreview = Math.max(0, grandTotal - totalPaymentPreview);

  return (
    <>
      <ModalShell
        isOpen={isOpen}
        onClose={onClose}
        title={t('income.addInventoryIncomeTitle', 'Add Inventory Income')}
        subtitle={t(
          'income.addInventoryIncomeSubtitle',
          'Record direct product purchases without linking an appointment',
        )}
        icon={<AppIcon name="inventory_2" size="md" />}
        iconVariant="emerald"
        size="2xl"
        zIndex={1000}
        disableClose={submitting || isQuickPatientOpen}
        footer={
          <div className="flex items-center justify-end gap-3 w-full sm:w-auto">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="ui-btn-secondary flex-1 sm:flex-initial"
            >
              {t('income.cancel', 'Cancel')}
            </button>
            <button
              type="submit"
              form="add-inventory-income-form"
              disabled={submitting || loadingCatalogs}
              className="ui-btn-primary flex-1 sm:flex-initial"
            >
              {submitting ? (
                <AppIcon name="progress_activity" size="sm" className="animate-spin" />
              ) : (
                <AppIcon name="attach_money" size="sm" />
              )}
              <span>
                {submitting
                  ? t('income.savingInventoryIncome', 'Saving...')
                  : t('income.submitInventoryIncome', 'Save Income Record')}
              </span>
            </button>
          </div>
        }
      >
        <form
          id="add-inventory-income-form"
          onSubmit={handleSubmit}
          className="flex flex-col gap-5"
        >
          {/* Section 1: Transaction Details */}
          <div className="p-3.5 sm:p-4 rounded-lg border border-hairline-border bg-light-surface-container-low flex flex-col gap-3.5">
            <div className="flex items-center gap-2 font-label text-label-sm font-bold text-light-on-surface uppercase tracking-wider">
              <AppIcon name="person" size="xs" className="text-light-primary" />
              <span>{t('income.generalDetailsSection', 'Transaction Details')}</span>
            </div>

            {/* Branch Selector for Tenant Admin with multiple branches */}
            {isTenantAdmin && clinicBranches.length > 1 && (
              <div>
                <label className="block font-label text-label-md font-semibold text-light-on-surface-variant mb-1.5">
                  {t('income.selectBranch', 'Clinic Branch')}
                </label>
                <SearchableSelect
                  options={branchOptions}
                  value={selectedBranchId}
                  onChange={(bid) => setSelectedBranchId(bid)}
                  icon={<AppIcon name="apartment" size="xs" />}
                  placeholder={t('income.selectBranch', 'Clinic Branch')}
                />
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {/* Patient Name + Quick Create Patient */}
              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label className="font-label text-label-md font-semibold text-light-on-surface">
                    {t('income.colPatient', 'Patient Name')} *
                  </label>
                  {canCreatePatient && (
                    <button
                      type="button"
                      onClick={() => setIsQuickPatientOpen(true)}
                      className="inline-flex items-center gap-1 border-0 bg-transparent text-light-primary font-label text-[12px] font-semibold cursor-pointer px-1.5 py-0.5 rounded-sm hover:bg-light-primary/10 min-h-[28px]"
                    >
                      <AppIcon name="person_add" size="xs" />
                      <span>{t('income.newPatient', 'New Patient')}</span>
                    </button>
                  )}
                </div>
                <SearchableSelect
                  options={patientOptions}
                  value={patientId}
                  onChange={(val) => setPatientId(val)}
                  placeholder={t('income.selectPatient', 'Select Patient')}
                  searchPlaceholder={t(
                    'income.searchPatientPlaceholder',
                    'Search by patient name or record #...',
                  )}
                  icon={<AppIcon name="person" size="xs" />}
                />
              </div>

              {/* Doctor */}
              <div>
                <label className="block font-label text-label-md font-semibold text-light-on-surface mb-1.5">
                  {t('income.colDoctor', 'Doctor')} *
                </label>
                <SearchableSelect
                  options={doctorOptions}
                  value={doctorId}
                  onChange={(val) => setDoctorId(val)}
                  placeholder={t('income.selectDoctor', 'Select Doctor')}
                  searchPlaceholder={t('income.searchDoctorPlaceholder', 'Search doctor...')}
                  icon={<AppIcon name="stethoscope" size="xs" />}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {/* Date */}
              <div>
                <label className="block font-label text-label-md font-semibold text-light-on-surface mb-1.5">
                  {t('income.transactionDate', 'Transaction Date')} *
                </label>
                <div className="relative">
                  <AppIcon
                    name="calendar_today"
                    size="xs"
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-light-on-surface-variant pointer-events-none"
                  />
                  <input
                    type="date"
                    className="ui-input !pl-9"
                    value={incomeDate}
                    onChange={(e) => setIncomeDate(e.target.value)}
                    required
                  />
                </div>
              </div>

              {/* Notes */}
              <div>
                <label className="block font-label text-label-md font-semibold text-light-on-surface mb-1.5">
                  {t('income.notes', 'Notes / Remarks')}
                </label>
                <input
                  type="text"
                  className="ui-input"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder={t(
                    'income.transactionNotesPlaceholder',
                    'Optional transaction notes or remarks...',
                  )}
                />
              </div>
            </div>
          </div>

          {/* Section 2: Inventory Details (Multi-item builder) */}
          <div className="p-3.5 sm:p-4 rounded-lg border border-hairline-border bg-light-surface flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2.5 flex-wrap">
              <div className="flex items-center gap-2 font-label text-label-sm font-bold text-light-on-surface uppercase tracking-wider">
                <AppIcon name="inventory_2" size="xs" className="text-light-primary" />
                <span>{t('income.inventoryDetailsSection', 'Inventory Details')} *</span>
              </div>

              <button
                type="button"
                onClick={handleAddRow}
                disabled={loadingCatalogs || inventoryItems.length === 0}
                className="ui-btn-secondary !min-h-[38px] !px-3 !text-label-md"
              >
                <AppIcon name="add" size="xs" />
                <span>{t('income.addInventoryItemRow', 'Add Item')}</span>
              </button>
            </div>

            {!loadingCatalogs && inventoryItems.length === 0 && (
              <AlertBanner
                variant="warning"
                message={t(
                  'income.noInventoryItemsAvailable',
                  'No in-stock clinic inventory items available',
                )}
              />
            )}

            <div className="flex flex-col gap-2.5">
              {itemLines.map((row, idx) => {
                const selectedProd = inventoryItems.find((it) => it.id === row.inventoryItemId);
                const lineTotal = row.inventoryItemId
                  ? Math.max(0, row.quantity) * Math.max(0, row.unitPrice)
                  : 0;
                const remainingAfterSale = selectedProd
                  ? selectedProd.quantity - row.quantity
                  : null;
                const showLowStockHint =
                  selectedProd &&
                  remainingAfterSale !== null &&
                  remainingAfterSale <= selectedProd.minQuantity;

                return (
                  <div
                    key={row.rowKey}
                    className="p-3 rounded-lg border border-hairline-border bg-light-surface-container-low flex flex-col gap-2"
                  >
                    <div className="grid grid-cols-2 sm:grid-cols-12 gap-2.5 items-end">
                      {/* Product Selector */}
                      <div className="col-span-2 sm:col-span-5">
                        <label className="block font-label text-[11px] font-semibold text-light-on-surface-variant mb-1 uppercase">
                          {t('income.colProduct', 'Product')} #{idx + 1}
                        </label>
                        <SearchableSelect
                          options={getProductOptionsForRow(row.inventoryItemId)}
                          value={row.inventoryItemId}
                          onChange={(pid) => handleSelectRowProduct(row.rowKey, pid)}
                          placeholder={t(
                            'income.selectProductPlaceholder',
                            'Select inventory product...',
                          )}
                          searchPlaceholder={t(
                            'income.searchProductPlaceholder',
                            'Search by product name or SKU...',
                          )}
                        />
                      </div>

                      {/* Qty */}
                      <div className="col-span-1 sm:col-span-2">
                        <label className="block font-label text-[11px] font-semibold text-light-on-surface-variant mb-1 uppercase">
                          {t('income.colQuantity', 'Qty')}
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={selectedProd ? selectedProd.quantity : undefined}
                          className="ui-input !font-mono sm:!text-center"
                          value={row.quantity}
                          onChange={(e) => handleChangeRowQuantity(row.rowKey, e.target.value)}
                          disabled={!row.inventoryItemId}
                        />
                      </div>

                      {/* Unit Price */}
                      <div className="col-span-1 sm:col-span-2">
                        <label className="block font-label text-[11px] font-semibold text-light-on-surface-variant mb-1 uppercase">
                          {t('income.unitPriceLabel', 'Unit Price ($)')}
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          min={0}
                          className="ui-input !font-mono sm:!text-right"
                          value={row.unitPrice}
                          onChange={(e) => handleChangeRowPrice(row.rowKey, e.target.value)}
                          disabled={!row.inventoryItemId}
                        />
                      </div>

                      {/* Subtotal */}
                      <div className="col-span-1 sm:col-span-2 sm:text-right sm:pb-2">
                        <span className="block font-label text-[10px] font-semibold text-light-on-surface-variant uppercase mb-0.5">
                          {t('income.lineSubtotal', 'Subtotal')}
                        </span>
                        <span className="font-mono font-bold text-body-md text-light-on-surface">
                          {fmtMoney(lineTotal)}
                        </span>
                      </div>

                      {/* Remove Button */}
                      <div className="col-span-1 sm:col-span-1 flex justify-end">
                        <button
                          type="button"
                          onClick={() => handleRemoveRow(row.rowKey)}
                          disabled={itemLines.length <= 1}
                          className={
                            itemLines.length <= 1
                              ? 'ui-action-well-slate !w-10 !h-10 opacity-40 pointer-events-none'
                              : 'ui-action-well-rose !w-10 !h-10'
                          }
                          aria-label={t('income.removeItemRow', 'Remove item')}
                        >
                          <AppIcon name="delete" size="sm" />
                        </button>
                      </div>
                    </div>

                    {/* Stock status notice */}
                    {selectedProd && (
                      <div className="flex items-center justify-between flex-wrap gap-1.5 text-[11.5px]">
                        <span className="text-light-on-surface-variant">
                          {t('income.availableStock', 'Available Stock')}:{' '}
                          <strong className="text-light-on-surface">{selectedProd.quantity}</strong>{' '}
                          • {t('income.minStockThreshold', 'Min. Stock')}:{' '}
                          <strong className="text-light-on-surface">
                            {selectedProd.minQuantity}
                          </strong>
                        </span>
                        {showLowStockHint && remainingAfterSale !== null && (
                          <span
                            className={`font-semibold inline-flex items-center gap-1 ${
                              remainingAfterSale <= 0
                                ? 'text-stage-rose-text'
                                : 'text-stage-amber-text'
                            }`}
                          >
                            <AppIcon name="warning" size="xs" />
                            {remainingAfterSale <= 0
                              ? t(
                                  'income.outOfStockWarningShort',
                                  'This quantity will exhaust stock (0 left)',
                                )
                              : t(
                                  'income.lowStockWarningShort',
                                  'Low stock after sale ({{remaining}} left, min {{min}})',
                                  {
                                    remaining: remainingAfterSale,
                                    min: selectedProd.minQuantity,
                                  },
                                )}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Grand Total Bar */}
            <div className="flex justify-between items-center px-3.5 py-3 rounded-md bg-stage-emerald-bg/60 border border-stage-emerald-border">
              <span className="font-headline text-body-md font-bold text-light-on-surface">
                {t('income.inventoryGrandTotal', 'Inventory Total')} (
                {itemLines.filter((l) => l.inventoryItemId).length}{' '}
                {itemLines.filter((l) => l.inventoryItemId).length === 1
                  ? t('income.productItemSingular', 'item')
                  : t('income.productItemPlural', 'items')}
                )
              </span>
              <span className="font-mono text-headline-md font-extrabold text-stage-emerald-text">
                {fmtMoney(grandTotal)}
              </span>
            </div>
          </div>

          {/* Section 3: Payment Details */}
          <div className="p-3.5 sm:p-4 rounded-lg border border-hairline-border bg-light-surface flex flex-col gap-3.5">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-2 font-label text-label-sm font-bold text-light-on-surface uppercase tracking-wider">
                <AppIcon name="credit_card" size="xs" className="text-light-primary" />
                <span>{t('income.paymentDetailsSection', 'Payment Details')}</span>
              </div>

              <label className="inline-flex items-center gap-2 cursor-pointer font-body text-body-sm font-semibold text-light-on-surface min-h-[36px]">
                <input
                  type="checkbox"
                  checked={recordPaymentNow}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setRecordPaymentNow(checked);
                    if (checked) {
                      setPaymentAmountTouched(false);
                      const advAmt = Math.min(totalAdvanceUsed, grandTotal);
                      setPaymentAmount(Math.max(0, Number((grandTotal - advAmt).toFixed(2))));
                    }
                  }}
                  className="ui-checkbox"
                />
                <span>{t('income.recordPaymentNow', 'Record Payment Now')}</span>
              </label>
            </div>

            {!recordPaymentNow ? (
              <AlertBanner
                variant="warning"
                message={t(
                  'income.saveAsPendingNotice',
                  'Transaction will be saved with Pending status and full balance due. Payment can be recorded later.',
                )}
              />
            ) : (
              <div className="flex flex-col gap-3.5">
                {paymentMethods.length === 0 && !loadingCatalogs && (
                  <AlertBanner
                    variant="danger"
                    message={t(
                      'income.noPaymentMethodsAvailable',
                      'No active income payment methods configured for this branch',
                    )}
                  />
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  {/* Payment Method */}
                  <div>
                    <label className="block font-label text-label-md font-semibold text-light-on-surface-variant mb-1.5 uppercase">
                      {t('income.paymentMethod', 'Payment Method')}{' '}
                      {Number(paymentAmount || 0) > 0 ? '*' : ''}
                    </label>
                    <SearchableSelect
                      options={paymentMethodOptions}
                      value={paymentMethodId}
                      onChange={(mid) => setPaymentMethodId(mid)}
                      placeholder={t('income.selectPaymentMethod', '-- Select Payment Method --')}
                    />
                    {Number(paymentAmount || 0) === 0 && totalAdvanceUsed > 0 && (
                      <div className="text-[11px] text-stage-emerald-text mt-1 font-semibold">
                        {t('income.paymentMethodOptionalForAdvance')}
                      </div>
                    )}
                  </div>

                  {/* Payment Date */}
                  <div>
                    <label className="block font-label text-label-md font-semibold text-light-on-surface-variant mb-1.5 uppercase">
                      {t('income.paymentDate', 'Payment Date')} *
                    </label>
                    <input
                      type="date"
                      className="ui-input"
                      value={paymentDate}
                      onChange={(e) => {
                        setPaymentDateTouched(true);
                        setPaymentDate(e.target.value);
                      }}
                      required={recordPaymentNow}
                    />
                  </div>
                </div>

                {/* General Advance Selector */}
                {patientId && (
                  <AdvancePaymentSelector
                    advances={advancePayments}
                    incomeType="INVENTORY"
                    billRemainingDue={grandTotal}
                    selections={advanceSelections}
                    onChange={(nextSelections) => {
                      setAdvanceSelections(nextSelections);
                      setPaymentAmountTouched(false);
                    }}
                    loading={loadingAdvances}
                  />
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  {/* Payment Amount */}
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="font-label text-label-md font-semibold text-light-on-surface-variant uppercase">
                        {t('income.paymentAmount', 'Payment Amount')} ($) *
                      </label>
                      {paymentAmountTouched && (
                        <button
                          type="button"
                          onClick={() => {
                            setPaymentAmountTouched(false);
                            const advAmt = Math.min(totalAdvanceUsed, grandTotal);
                            setPaymentAmount(
                              Math.max(0, Number((grandTotal - advAmt).toFixed(2))),
                            );
                          }}
                          className="border-0 bg-transparent text-light-primary text-[11px] font-semibold cursor-pointer p-0 underline"
                        >
                          {t('income.fillFullAmount', 'Fill full')}
                        </button>
                      )}
                    </div>
                    <input
                      type="number"
                      step="0.01"
                      min={0}
                      max={Math.max(0, grandTotal - appliedAdvance)}
                      className="ui-input !font-mono !font-bold"
                      value={paymentAmount}
                      onChange={(e) => {
                        setPaymentAmountTouched(true);
                        setPaymentAmount(Math.max(0, parseFloat(e.target.value) || 0));
                      }}
                    />
                    {remainingPreview > 0.01 && grandTotal > 0 && (
                      <div className="text-[11.5px] text-stage-amber-text mt-1 font-semibold">
                        {t('income.remainingBalanceDue', 'Remaining Balance Due')}:{' '}
                        {fmtMoney(remainingPreview)}
                      </div>
                    )}
                  </div>

                  {/* Payment Notes */}
                  <div>
                    <label className="block font-label text-label-md font-semibold text-light-on-surface-variant mb-1.5 uppercase">
                      {t('income.notes', 'Notes / Remarks')}
                    </label>
                    <input
                      type="text"
                      className="ui-input"
                      value={paymentNotes}
                      onChange={(e) => setPaymentNotes(e.target.value)}
                      placeholder={t(
                        'income.paymentNotesPlaceholder',
                        'e.g. Card terminal #1234 or transfer ref',
                      )}
                    />
                  </div>
                </div>
              </div>
            )}
          </div>
        </form>
      </ModalShell>

      {/* NESTED MODAL: QUICK CREATE PATIENT (Rule 6 Compliant) */}
      <ModalShell
        isOpen={isQuickPatientOpen}
        onClose={() => setIsQuickPatientOpen(false)}
        title={t('income.quickPatientTitle', 'Create New Patient')}
        icon={<AppIcon name="person_add" size="md" />}
        iconVariant="blue"
        size="md"
        zIndex={1050}
        disableClose={quickPatientSubmitting}
        footer={
          <div className="flex items-center justify-end gap-3 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => setIsQuickPatientOpen(false)}
              className="ui-btn-secondary flex-1 sm:flex-initial"
              disabled={quickPatientSubmitting}
            >
              {t('income.cancel', 'Cancel')}
            </button>
            <button
              type="submit"
              form="quick-patient-income-form"
              className="ui-btn-primary flex-1 sm:flex-initial"
              disabled={quickPatientSubmitting}
            >
              {quickPatientSubmitting
                ? t('income.savingInventoryIncome', 'Saving...')
                : t('income.quickPatientSave', 'Save & Select')}
            </button>
          </div>
        }
      >
        <form
          id="quick-patient-income-form"
          onSubmit={handleQuickPatientSubmit}
          className="flex flex-col gap-3.5"
        >
          <div>
            <label className="block font-label text-label-md font-semibold text-light-on-surface mb-1.5">
              {t('income.quickPatientFirstName', 'First Name *')}
            </label>
            <input
              type="text"
              className="ui-input"
              value={quickPatientData.firstName}
              onChange={(e) =>
                setQuickPatientData((prev) => ({ ...prev, firstName: e.target.value }))
              }
              required
              placeholder={isSpanish ? 'Ej. Juan' : 'e.g. John'}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-label text-label-md font-semibold text-light-on-surface mb-1.5">
                {t('income.quickPatientFatherLastName', 'Father Last Name')}
              </label>
              <input
                type="text"
                className="ui-input"
                value={quickPatientData.fatherLastName}
                onChange={(e) =>
                  setQuickPatientData((prev) => ({ ...prev, fatherLastName: e.target.value }))
                }
                placeholder={isSpanish ? 'Ej. Pérez' : 'e.g. Doe'}
              />
            </div>
            <div>
              <label className="block font-label text-label-md font-semibold text-light-on-surface mb-1.5">
                {t('income.quickPatientMotherLastName', 'Mother Last Name')}
              </label>
              <input
                type="text"
                className="ui-input"
                value={quickPatientData.motherLastName}
                onChange={(e) =>
                  setQuickPatientData((prev) => ({ ...prev, motherLastName: e.target.value }))
                }
                placeholder={isSpanish ? 'Ej. García' : 'e.g. Smith'}
              />
            </div>
          </div>

          {/* Rule 6: Country code dropdown ONLY code, default +52, compact width 90px */}
          <div>
            <label className="block font-label text-label-md font-semibold text-light-on-surface mb-1.5">
              {t('income.quickPatientPhone', 'Mobile Phone')}
            </label>
            <div className="flex gap-2 items-center">
              <div className="w-[90px] shrink-0">
                <SearchableSelect
                  options={COUNTRY_DIALING_CODES}
                  value={quickPatientData.phoneCountryCode}
                  onChange={(val) =>
                    setQuickPatientData((prev) => ({ ...prev, phoneCountryCode: val }))
                  }
                />
              </div>
              <input
                type="tel"
                className="ui-input flex-1"
                value={quickPatientData.phoneNumber}
                onChange={(e) =>
                  setQuickPatientData((prev) => ({ ...prev, phoneNumber: e.target.value }))
                }
                placeholder={isSpanish ? '10 dígitos...' : 'Phone number...'}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-label text-label-md font-semibold text-light-on-surface mb-1.5">
                {t('income.quickPatientEmail', 'Email Address')}
              </label>
              <input
                type="email"
                className="ui-input"
                value={quickPatientData.email}
                onChange={(e) =>
                  setQuickPatientData((prev) => ({ ...prev, email: e.target.value }))
                }
                placeholder="paciente@ejemplo.com"
              />
            </div>
            <div>
              <label className="block font-label text-label-md font-semibold text-light-on-surface mb-1.5">
                {t('income.quickPatientGender', 'Gender')}
              </label>
              <SearchableSelect
                options={[
                  { value: 'MALE', label: t('income.genderMale', 'Male') },
                  { value: 'FEMALE', label: t('income.genderFemale', 'Female') },
                  { value: 'OTHER', label: t('income.genderOther', 'Other') },
                  {
                    value: 'PREFER_NOT_TO_SAY',
                    label: t('income.genderPreferNotToSay', 'Prefer not to say'),
                  },
                ]}
                value={quickPatientData.gender}
                onChange={(val) => setQuickPatientData((prev) => ({ ...prev, gender: val }))}
                placeholder={t('income.quickPatientGenderPlaceholder', 'Select Gender')}
              />
            </div>
          </div>

          <div>
            <label className="block font-label text-label-md font-semibold text-light-on-surface mb-1.5">
              {t('income.quickPatientNotes', 'Medical Alerts / Notes')}
            </label>
            <textarea
              rows={2}
              className="ui-textarea resize-y"
              value={quickPatientData.notes}
              onChange={(e) =>
                setQuickPatientData((prev) => ({ ...prev, notes: e.target.value }))
              }
              placeholder={
                isSpanish
                  ? 'Alergias o condiciones previas...'
                  : 'Allergies, conditions or notes...'
              }
            />
          </div>
        </form>
      </ModalShell>
    </>
  );
};
