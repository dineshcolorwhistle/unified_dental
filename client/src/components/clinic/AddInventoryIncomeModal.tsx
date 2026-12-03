import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import {
  X,
  Plus,
  Trash2,
  User,
  UserPlus,
  Calendar,
  Package,
  CreditCard,
  Wallet,
  AlertTriangle,
  Stethoscope,
  Building2,
  DollarSign,
} from 'lucide-react';
import api from '../../services/api';
import { useAuth } from '../../core/context/AuthContext';
import { useToast } from '../../core/context/ToastContext';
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

  // Tenant Admin without operational clinic role cannot create patients directly
  const canCreatePatient = !isTenantAdmin || Boolean(user?.isSuperAdmin);

  const clinicBranches = useMemo(() => {
    const all = user?.availableBranches || [];
    return all.filter((b) => (b.moduleKey || 'CLINIC').toUpperCase() === 'CLINIC');
  }, [user?.availableBranches]);

  const [isMobile, setIsMobile] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 640 : false,
  );

  useEffect(() => {
    const handleResize = () => setIsMobile(window.innerWidth < 640);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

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
  const [useAdvance, setUseAdvance] = useState<boolean>(false);
  const [advancePaymentId, setAdvancePaymentId] = useState<string>('');
  const [advanceUsed, setAdvanceUsed] = useState<number>(0);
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
      user?.activeBranchId && clinicBranches.some((b) => b.id === user.activeBranchId)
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
    setUseAdvance(false);
    setAdvancePaymentId('');
    setAdvanceUsed(0);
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

  // Fetch Patient Advance Payments when patient changes
  useEffect(() => {
    if (!isOpen || !patientId) {
      setAdvancePayments([]);
      setUseAdvance(false);
      setAdvancePaymentId('');
      setAdvanceUsed(0);
      return;
    }

    let cancelled = false;
    const loadAdvances = async () => {
      try {
        const res = await clinicAdvancePaymentService.getPatientAdvancePayments(patientId, {
          status: 'AVAILABLE',
          limit: 20,
        });
        if (!cancelled) {
          const list = res?.payments || [];
          setAdvancePayments(list);
          setAdvancePaymentId(list[0]?.id || '');
          setUseAdvance(false);
          setAdvanceUsed(0);
        }
      } catch {
        if (!cancelled) {
          setAdvancePayments([]);
          setAdvancePaymentId('');
          setUseAdvance(false);
          setAdvanceUsed(0);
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

  const selectedAdvanceBalance = useMemo(() => {
    if (!advancePaymentId) return 0;
    const found = advancePayments.find((a) => a.id === advancePaymentId);
    return found ? Number(found.balanceRemaining || 0) : 0;
  }, [advancePayments, advancePaymentId]);

  // Keep paymentAmount synced to (grandTotal - advanceUsed) unless manually edited
  useEffect(() => {
    if (!recordPaymentNow) return;
    const appliedAdv = useAdvance ? Math.min(advanceUsed, grandTotal) : 0;
    if (useAdvance && advanceUsed > grandTotal) {
      setAdvanceUsed(Number(grandTotal.toFixed(2)));
    }
    if (!paymentAmountTouched) {
      setPaymentAmount(Math.max(0, Number((grandTotal - appliedAdv).toFixed(2))));
    }
  }, [grandTotal, useAdvance, advanceUsed, recordPaymentNow, paymentAmountTouched]);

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

  const advanceReceiptOptions: SearchableSelectOption[] = useMemo(() => {
    return advancePayments.map((adv) => ({
      value: adv.id,
      label: adv.receiptNumber,
      sublabel: `$${Number(adv.balanceRemaining).toFixed(2)}`,
    }));
  }, [advancePayments]);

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
          sublabel: `SKU: ${prod.sku || 'N/A'} • $${prod.unitPrice.toFixed(2)}`,
          badge: `Stock: ${prod.quantity}`,
          badgeBg: isLow ? 'var(--badge-warning-bg, #fef3c7)' : 'var(--badge-success-bg, #d1fae5)',
          badgeColor: isLow ? 'var(--badge-warning-text, #92400e)' : 'var(--badge-success-text, #065f46)',
          disabled: alreadySelected,
        };
      });
    },
    [inventoryItems, itemLines],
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
      if (!paymentMethodId) {
        toastError(t('income.paymentMethodRequired', 'Please select a payment method'));
        return;
      }
      const advAmt = useAdvance ? Number(advanceUsed || 0) : 0;
      const directAmt = Number(paymentAmount || 0);
      const totalPay = directAmt + advAmt;

      if (totalPay <= 0) {
        toastError(
          t('income.paymentAmountRequired', 'Payment amount or advance applied must be greater than zero.'),
        );
        return;
      }
      if (totalPay > grandTotal + 0.01) {
        toastError(
          t(
            'income.paymentExceedsBalance',
            'Total payment ({{paying}}) cannot exceed the remaining balance due ({{balance}}).',
            {
              paying: `$${totalPay.toFixed(2)}`,
              balance: `$${grandTotal.toFixed(2)}`,
            },
          ),
        );
        return;
      }
    }

    try {
      setSubmitting(true);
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
              paymentMethodId,
              amount: Number(paymentAmount || 0),
              paymentDate: paymentDate || incomeDate,
              advancePaymentId: useAdvance && advanceUsed > 0 ? advancePaymentId : undefined,
              advanceUsed: useAdvance ? Number(advanceUsed || 0) : 0,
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

  const appliedAdvance = useAdvance ? Number(advanceUsed || 0) : 0;
  const totalPaymentPreview = recordPaymentNow ? Number(paymentAmount || 0) + appliedAdvance : 0;
  const remainingPreview = Math.max(0, grandTotal - totalPaymentPreview);

  return (
    <>
      <div className="modal-backdrop" style={{ zIndex: 1000 }}>
        <div
          className="modal-content modal-lg-fluid"
          style={{ display: 'flex', flexDirection: 'column', maxHeight: '92vh' }}
        >
          {/* Modal Header */}
          <div className="modal-header" style={{ padding: isMobile ? '14px 16px' : '18px 24px', flexShrink: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
              <div
                style={{
                  width: '36px',
                  height: '36px',
                  borderRadius: '10px',
                  backgroundColor: 'rgba(16, 185, 129, 0.12)',
                  color: '#059669',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <Package size={19} />
              </div>
              <div style={{ minWidth: 0 }}>
                <h2
                  style={{
                    margin: 0,
                    fontSize: isMobile ? '16px' : '18px',
                    fontWeight: 700,
                    color: 'var(--text-heading)',
                  }}
                >
                  {t('income.addInventoryIncomeTitle', 'Add Inventory Income')}
                </h2>
                <p style={{ margin: '2px 0 0', fontSize: '12px', color: 'var(--text-muted)' }}>
                  {t(
                    'income.addInventoryIncomeSubtitle',
                    'Record direct product purchases without linking an appointment',
                  )}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="btn-icon"
              style={{
                border: 'none',
                background: 'none',
                cursor: 'pointer',
                minWidth: '40px',
                minHeight: '40px',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
              aria-label={t('income.closeAlert', 'Close')}
            >
              <X size={18} />
            </button>
          </div>

          {/* Modal Form Body */}
          <form
            onSubmit={handleSubmit}
            style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}
          >
            <div
              className="modal-body"
              style={{
                padding: isMobile ? '16px' : '20px 24px',
                display: 'flex',
                flexDirection: 'column',
                gap: '20px',
                overflowY: 'auto',
                flex: 1,
              }}
            >
              {/* Section 1: Transaction Details */}
              <div
                style={{
                  padding: isMobile ? '14px' : '16px',
                  borderRadius: '10px',
                  border: '1px solid var(--border-color)',
                  backgroundColor: 'var(--bg-secondary)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '14px',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    fontSize: '13px',
                    fontWeight: 700,
                    color: 'var(--text-heading)',
                    textTransform: 'uppercase',
                    letterSpacing: '0.4px',
                  }}
                >
                  <User size={15} style={{ color: 'var(--primary-600)' }} />
                  <span>{t('income.generalDetailsSection', 'Transaction Details')}</span>
                </div>

                {/* Branch Selector for Tenant Admin with multiple branches */}
                {isTenantAdmin && clinicBranches.length > 1 && (
                  <div>
                    <label
                      style={{
                        display: 'block',
                        fontSize: '12px',
                        fontWeight: 600,
                        color: 'var(--text-muted)',
                        marginBottom: '6px',
                      }}
                    >
                      {t('income.selectBranch', 'Clinic Branch')}
                    </label>
                    <SearchableSelect
                      options={branchOptions}
                      value={selectedBranchId}
                      onChange={(bid) => setSelectedBranchId(bid)}
                      icon={<Building2 size={14} />}
                      placeholder={t('income.selectBranch', 'Clinic Branch')}
                    />
                  </div>
                )}

                <div className="rg-2" style={{ gap: '14px' }}>
                  {/* Patient Name + Quick Create Patient */}
                  <div>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '8px',
                        marginBottom: '6px',
                      }}
                    >
                      <label style={{ fontSize: '12.5px', fontWeight: 600, color: 'var(--text-heading)' }}>
                        {t('income.colPatient', 'Patient Name')} *
                      </label>
                      {canCreatePatient && (
                        <button
                          type="button"
                          onClick={() => setIsQuickPatientOpen(true)}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                            border: 'none',
                            background: 'none',
                            color: 'var(--primary-600)',
                            fontSize: '12px',
                            fontWeight: 600,
                            cursor: 'pointer',
                            padding: '2px 6px',
                            borderRadius: '4px',
                            minHeight: '28px',
                          }}
                        >
                          <UserPlus size={13} />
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
                      icon={<User size={14} />}
                    />
                  </div>

                  {/* Doctor */}
                  <div>
                    <label
                      style={{
                        display: 'block',
                        fontSize: '12.5px',
                        fontWeight: 600,
                        color: 'var(--text-heading)',
                        marginBottom: '6px',
                      }}
                    >
                      {t('income.colDoctor', 'Doctor')} *
                    </label>
                    <SearchableSelect
                      options={doctorOptions}
                      value={doctorId}
                      onChange={(val) => setDoctorId(val)}
                      placeholder={t('income.selectDoctor', 'Select Doctor')}
                      searchPlaceholder={t('income.searchDoctorPlaceholder', 'Search doctor...')}
                      icon={<Stethoscope size={14} />}
                    />
                  </div>
                </div>

                <div className="rg-2" style={{ gap: '14px' }}>
                  {/* Date */}
                  <div>
                    <label
                      style={{
                        display: 'block',
                        fontSize: '12.5px',
                        fontWeight: 600,
                        color: 'var(--text-heading)',
                        marginBottom: '6px',
                      }}
                    >
                      {t('income.transactionDate', 'Transaction Date')} *
                    </label>
                    <div style={{ position: 'relative' }}>
                      <Calendar
                        size={14}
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
                        type="date"
                        className="input"
                        value={incomeDate}
                        onChange={(e) => setIncomeDate(e.target.value)}
                        required
                        style={{ width: '100%', paddingLeft: '36px', minHeight: '42px', fontSize: '13px' }}
                      />
                    </div>
                  </div>

                  {/* Notes */}
                  <div>
                    <label
                      style={{
                        display: 'block',
                        fontSize: '12.5px',
                        fontWeight: 600,
                        color: 'var(--text-heading)',
                        marginBottom: '6px',
                      }}
                    >
                      {t('income.notes', 'Notes / Remarks')}
                    </label>
                    <input
                      type="text"
                      className="input"
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder={t(
                        'income.transactionNotesPlaceholder',
                        'Optional transaction notes or remarks...',
                      )}
                      style={{ width: '100%', minHeight: '42px', fontSize: '13px' }}
                    />
                  </div>
                </div>
              </div>

              {/* Section 2: Inventory Details (Multi-item builder) */}
              <div
                style={{
                  padding: isMobile ? '14px' : '16px',
                  borderRadius: '10px',
                  border: '1px solid var(--border-color)',
                  backgroundColor: 'var(--bg-card)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '12px',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '10px',
                    flexWrap: 'wrap',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      fontSize: '13px',
                      fontWeight: 700,
                      color: 'var(--text-heading)',
                      textTransform: 'uppercase',
                      letterSpacing: '0.4px',
                    }}
                  >
                    <Package size={15} style={{ color: 'var(--primary-600)' }} />
                    <span>{t('income.inventoryDetailsSection', 'Inventory Details')} *</span>
                  </div>

                  <button
                    type="button"
                    onClick={handleAddRow}
                    disabled={loadingCatalogs || inventoryItems.length === 0}
                    className="btn btn-secondary btn-sm"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                      minHeight: '38px',
                      fontSize: '12.5px',
                      fontWeight: 600,
                    }}
                  >
                    <Plus size={14} />
                    <span>{t('income.addInventoryItemRow', 'Add Item')}</span>
                  </button>
                </div>

                {!loadingCatalogs && inventoryItems.length === 0 && (
                  <div
                    style={{
                      padding: '12px 14px',
                      borderRadius: '8px',
                      backgroundColor: 'rgba(245, 158, 11, 0.1)',
                      border: '1px solid rgba(245, 158, 11, 0.35)',
                      color: '#b45309',
                      fontSize: '13px',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                    }}
                  >
                    <AlertTriangle size={16} style={{ flexShrink: 0 }} />
                    <span>
                      {t('income.noInventoryItemsAvailable', 'No in-stock clinic inventory items available')}
                    </span>
                  </div>
                )}

                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  {itemLines.map((row, idx) => {
                    const selectedProd = inventoryItems.find((it) => it.id === row.inventoryItemId);
                    const lineTotal =
                      row.inventoryItemId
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
                        style={{
                          padding: '12px',
                          borderRadius: '8px',
                          border: '1px solid var(--border-color)',
                          backgroundColor: 'var(--bg-secondary)',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '8px',
                        }}
                      >
                        <div
                          style={{
                            display: 'grid',
                            gridTemplateColumns: isMobile
                              ? '1fr'
                              : 'minmax(220px, 2.2fr) minmax(84px, 0.75fr) minmax(105px, 0.9fr) minmax(90px, 0.8fr) 40px',
                            gap: '10px',
                            alignItems: isMobile ? 'stretch' : 'end',
                          }}
                        >
                          {/* Product Selector */}
                          <div>
                            <label
                              style={{
                                display: 'block',
                                fontSize: '11px',
                                fontWeight: 600,
                                color: 'var(--text-muted)',
                                marginBottom: '4px',
                                textTransform: 'uppercase',
                              }}
                            >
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

                          {/* Qty & Price row on mobile, inline columns on desktop */}
                          {isMobile ? (
                            <div className="rg-2" style={{ gap: '10px' }}>
                              <div>
                                <label
                                  style={{
                                    display: 'block',
                                    fontSize: '11px',
                                    fontWeight: 600,
                                    color: 'var(--text-muted)',
                                    marginBottom: '4px',
                                    textTransform: 'uppercase',
                                  }}
                                >
                                  {t('income.colQuantity', 'Qty')}
                                </label>
                                <input
                                  type="number"
                                  min={1}
                                  max={selectedProd ? selectedProd.quantity : undefined}
                                  className="input"
                                  value={row.quantity}
                                  onChange={(e) => handleChangeRowQuantity(row.rowKey, e.target.value)}
                                  disabled={!row.inventoryItemId}
                                  style={{ width: '100%', minHeight: '42px', fontFamily: 'monospace' }}
                                />
                              </div>
                              <div>
                                <label
                                  style={{
                                    display: 'block',
                                    fontSize: '11px',
                                    fontWeight: 600,
                                    color: 'var(--text-muted)',
                                    marginBottom: '4px',
                                    textTransform: 'uppercase',
                                  }}
                                >
                                  {t('income.unitPriceLabel', 'Unit Price ($)')}
                                </label>
                                <input
                                  type="number"
                                  step="0.01"
                                  min={0}
                                  className="input"
                                  value={row.unitPrice}
                                  onChange={(e) => handleChangeRowPrice(row.rowKey, e.target.value)}
                                  disabled={!row.inventoryItemId}
                                  style={{ width: '100%', minHeight: '42px', fontFamily: 'monospace' }}
                                />
                              </div>
                            </div>
                          ) : (
                            <>
                              <div>
                                <label
                                  style={{
                                    display: 'block',
                                    fontSize: '11px',
                                    fontWeight: 600,
                                    color: 'var(--text-muted)',
                                    marginBottom: '4px',
                                    textTransform: 'uppercase',
                                  }}
                                >
                                  {t('income.colQuantity', 'Qty')}
                                </label>
                                <input
                                  type="number"
                                  min={1}
                                  max={selectedProd ? selectedProd.quantity : undefined}
                                  className="input"
                                  value={row.quantity}
                                  onChange={(e) => handleChangeRowQuantity(row.rowKey, e.target.value)}
                                  disabled={!row.inventoryItemId}
                                  style={{ width: '100%', minHeight: '42px', fontFamily: 'monospace', textAlign: 'center' }}
                                />
                              </div>
                              <div>
                                <label
                                  style={{
                                    display: 'block',
                                    fontSize: '11px',
                                    fontWeight: 600,
                                    color: 'var(--text-muted)',
                                    marginBottom: '4px',
                                    textTransform: 'uppercase',
                                  }}
                                >
                                  {t('income.unitPriceLabel', 'Unit Price ($)')}
                                </label>
                                <input
                                  type="number"
                                  step="0.01"
                                  min={0}
                                  className="input"
                                  value={row.unitPrice}
                                  onChange={(e) => handleChangeRowPrice(row.rowKey, e.target.value)}
                                  disabled={!row.inventoryItemId}
                                  style={{ width: '100%', minHeight: '42px', fontFamily: 'monospace', textAlign: 'right' }}
                                />
                              </div>
                            </>
                          )}

                          {/* Subtotal + Remove button */}
                          {isMobile ? (
                            <div
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                paddingTop: '4px',
                              }}
                            >
                              <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text-heading)' }}>
                                {t('income.lineSubtotal', 'Subtotal')}:{' '}
                                <span style={{ fontFamily: 'monospace' }}>${lineTotal.toFixed(2)}</span>
                              </div>
                              <button
                                type="button"
                                onClick={() => handleRemoveRow(row.rowKey)}
                                disabled={itemLines.length <= 1}
                                className="btn-icon btn-icon-danger"
                                style={{
                                  minWidth: '40px',
                                  minHeight: '40px',
                                  border: '1px solid var(--border-color)',
                                  borderRadius: '8px',
                                  background: 'var(--bg-card)',
                                  cursor: itemLines.length <= 1 ? 'not-allowed' : 'pointer',
                                  opacity: itemLines.length <= 1 ? 0.4 : 1,
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                }}
                                aria-label={t('income.removeItemRow', 'Remove item')}
                              >
                                <Trash2 size={15} />
                              </button>
                            </div>
                          ) : (
                            <>
                              <div style={{ textAlign: 'right', paddingBottom: '10px' }}>
                                <span
                                  style={{
                                    display: 'block',
                                    fontSize: '10px',
                                    fontWeight: 600,
                                    color: 'var(--text-muted)',
                                    textTransform: 'uppercase',
                                    marginBottom: '4px',
                                  }}
                                >
                                  {t('income.lineSubtotal', 'Subtotal')}
                                </span>
                                <span
                                  style={{
                                    fontFamily: 'monospace',
                                    fontWeight: 700,
                                    fontSize: '13.5px',
                                    color: 'var(--text-heading)',
                                  }}
                                >
                                  ${lineTotal.toFixed(2)}
                                </span>
                              </div>

                              <button
                                type="button"
                                onClick={() => handleRemoveRow(row.rowKey)}
                                disabled={itemLines.length <= 1}
                                className="btn-icon btn-icon-danger"
                                style={{
                                  width: '40px',
                                  height: '42px',
                                  border: '1px solid var(--border-color)',
                                  borderRadius: '8px',
                                  background: 'var(--bg-card)',
                                  cursor: itemLines.length <= 1 ? 'not-allowed' : 'pointer',
                                  opacity: itemLines.length <= 1 ? 0.4 : 1,
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                }}
                                aria-label={t('income.removeItemRow', 'Remove item')}
                              >
                                <Trash2 size={15} />
                              </button>
                            </>
                          )}
                        </div>

                        {/* Stock status notice for selected product */}
                        {selectedProd && (
                          <div
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              flexWrap: 'wrap',
                              gap: '6px',
                              fontSize: '11.5px',
                            }}
                          >
                            <span style={{ color: 'var(--text-muted)' }}>
                              {t('income.availableStock', 'Available Stock')}:{' '}
                              <strong>{selectedProd.quantity}</strong> •{' '}
                              {t('income.minStockThreshold', 'Min. Stock')}:{' '}
                              <strong>{selectedProd.minQuantity}</strong>
                            </span>
                            {showLowStockHint && remainingAfterSale !== null && (
                              <span
                                style={{
                                  color: remainingAfterSale <= 0 ? '#dc2626' : '#d97706',
                                  fontWeight: 600,
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '4px',
                                }}
                              >
                                <AlertTriangle size={12} />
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
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '12px 14px',
                    borderRadius: '8px',
                    backgroundColor: 'rgba(16, 185, 129, 0.08)',
                    border: '1px solid rgba(16, 185, 129, 0.25)',
                  }}
                >
                  <span style={{ fontSize: '13.5px', fontWeight: 700, color: 'var(--text-heading)' }}>
                    {t('income.inventoryGrandTotal', 'Inventory Total')} (
                    {itemLines.filter((l) => l.inventoryItemId).length}{' '}
                    {itemLines.filter((l) => l.inventoryItemId).length === 1
                      ? t('income.productItemSingular', 'item')
                      : t('income.productItemPlural', 'items')}
                    )
                  </span>
                  <span
                    style={{
                      fontSize: '18px',
                      fontWeight: 800,
                      fontFamily: 'monospace',
                      color: '#059669',
                    }}
                  >
                    ${grandTotal.toFixed(2)}
                  </span>
                </div>
              </div>

              {/* Section 3: Payment Details */}
              <div
                style={{
                  padding: isMobile ? '14px' : '16px',
                  borderRadius: '10px',
                  border: '1px solid var(--border-color)',
                  backgroundColor: 'var(--bg-card)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '14px',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '12px',
                    flexWrap: 'wrap',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      fontSize: '13px',
                      fontWeight: 700,
                      color: 'var(--text-heading)',
                      textTransform: 'uppercase',
                      letterSpacing: '0.4px',
                    }}
                  >
                    <CreditCard size={15} style={{ color: 'var(--primary-600)' }} />
                    <span>{t('income.paymentDetailsSection', 'Payment Details')}</span>
                  </div>

                  <label
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '8px',
                      cursor: 'pointer',
                      fontSize: '13px',
                      fontWeight: 600,
                      color: 'var(--text-heading)',
                      minHeight: '36px',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={recordPaymentNow}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setRecordPaymentNow(checked);
                        if (checked) {
                          setPaymentAmountTouched(false);
                          const advAmt = useAdvance ? Math.min(advanceUsed, grandTotal) : 0;
                          setPaymentAmount(Math.max(0, Number((grandTotal - advAmt).toFixed(2))));
                        }
                      }}
                    />
                    <span>{t('income.recordPaymentNow', 'Record Payment Now')}</span>
                  </label>
                </div>

                {!recordPaymentNow ? (
                  <div
                    style={{
                      padding: '12px 14px',
                      borderRadius: '8px',
                      backgroundColor: 'rgba(245, 158, 11, 0.08)',
                      border: '1px solid rgba(245, 158, 11, 0.3)',
                      color: '#b45309',
                      fontSize: '12.5px',
                    }}
                  >
                    {t(
                      'income.saveAsPendingNotice',
                      'Transaction will be saved with Pending status and full balance due. Payment can be recorded later.',
                    )}
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                    {paymentMethods.length === 0 && !loadingCatalogs && (
                      <div
                        style={{
                          padding: '10px 12px',
                          borderRadius: '8px',
                          backgroundColor: 'rgba(239, 68, 68, 0.08)',
                          border: '1px solid rgba(239, 68, 68, 0.3)',
                          color: '#dc2626',
                          fontSize: '12.5px',
                        }}
                      >
                        {t(
                          'income.noPaymentMethodsAvailable',
                          'No active income payment methods configured for this branch',
                        )}
                      </div>
                    )}

                    <div className="rg-2" style={{ gap: '14px' }}>
                      {/* Payment Method */}
                      <div>
                        <label
                          style={{
                            display: 'block',
                            fontSize: '12px',
                            fontWeight: 600,
                            color: 'var(--text-muted)',
                            marginBottom: '6px',
                            textTransform: 'uppercase',
                          }}
                        >
                          {t('income.paymentMethod', 'Payment Method')} *
                        </label>
                        <SearchableSelect
                          options={paymentMethodOptions}
                          value={paymentMethodId}
                          onChange={(mid) => setPaymentMethodId(mid)}
                          placeholder={t('income.selectPaymentMethod', '-- Select Payment Method --')}
                        />
                      </div>

                      {/* Payment Date */}
                      <div>
                        <label
                          style={{
                            display: 'block',
                            fontSize: '12px',
                            fontWeight: 600,
                            color: 'var(--text-muted)',
                            marginBottom: '6px',
                            textTransform: 'uppercase',
                          }}
                        >
                          {t('income.paymentDate', 'Payment Date')} *
                        </label>
                        <input
                          type="date"
                          className="input"
                          value={paymentDate}
                          onChange={(e) => {
                            setPaymentDateTouched(true);
                            setPaymentDate(e.target.value);
                          }}
                          required={recordPaymentNow}
                          style={{ width: '100%', minHeight: '42px', fontSize: '13px' }}
                        />
                      </div>
                    </div>

                    {/* Patient Advance Balance (if patient has available credit) */}
                    {advancePayments.length > 0 && (
                      <div
                        style={{
                          padding: '12px 14px',
                          borderRadius: '8px',
                          border: '1px solid var(--border-color)',
                          backgroundColor: 'var(--bg-secondary)',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '10px',
                        }}
                      >
                        <label
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '8px',
                            cursor: 'pointer',
                            fontSize: '12.5px',
                            fontWeight: 700,
                            color: 'var(--text-heading)',
                          }}
                        >
                          <input
                            type="checkbox"
                            checked={useAdvance}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              setUseAdvance(checked);
                              const advToUse = checked
                                ? Math.min(grandTotal, selectedAdvanceBalance)
                                : 0;
                              setAdvanceUsed(Number(advToUse.toFixed(2)));
                              setPaymentAmountTouched(false);
                              setPaymentAmount(
                                Math.max(0, Number((grandTotal - advToUse).toFixed(2))),
                              );
                            }}
                          />
                          <Wallet size={15} style={{ color: 'var(--primary-600)' }} />
                          <span>{t('income.useAdvance', 'Apply Patient Advance Balance')}</span>
                        </label>

                        {useAdvance && (
                          <div className="rg-2" style={{ gap: '12px' }}>
                            <div>
                              <span
                                style={{
                                  display: 'block',
                                  fontSize: '11px',
                                  color: 'var(--text-muted)',
                                  marginBottom: '4px',
                                }}
                              >
                                {t('income.receiptLabel', 'Receipt')}
                              </span>
                              <SearchableSelect
                                options={advanceReceiptOptions}
                                value={advancePaymentId}
                                onChange={(aid) => {
                                  const found = advancePayments.find((a) => a.id === aid);
                                  const bal = found ? Number(found.balanceRemaining || 0) : 0;
                                  const advToUse = Math.min(grandTotal, bal);
                                  setAdvancePaymentId(aid);
                                  setAdvanceUsed(Number(advToUse.toFixed(2)));
                                  setPaymentAmountTouched(false);
                                  setPaymentAmount(
                                    Math.max(0, Number((grandTotal - advToUse).toFixed(2))),
                                  );
                                }}
                              />
                            </div>
                            <div>
                              <span
                                style={{
                                  display: 'block',
                                  fontSize: '11px',
                                  color: 'var(--text-muted)',
                                  marginBottom: '4px',
                                }}
                              >
                                {t('income.advanceToApply', 'Advance Amount to Apply')}
                              </span>
                              <input
                                type="number"
                                step="0.01"
                                min={0}
                                max={Math.min(selectedAdvanceBalance, grandTotal)}
                                className="input"
                                value={advanceUsed}
                                onChange={(e) => {
                                  const val = Math.max(0, parseFloat(e.target.value) || 0);
                                  const capped = Math.min(selectedAdvanceBalance, grandTotal, val);
                                  setAdvanceUsed(Number(capped.toFixed(2)));
                                  setPaymentAmountTouched(false);
                                  setPaymentAmount(
                                    Math.max(0, Number((grandTotal - capped).toFixed(2))),
                                  );
                                }}
                                style={{ width: '100%', minHeight: '40px', fontFamily: 'monospace' }}
                              />
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    <div className="rg-2" style={{ gap: '14px' }}>
                      {/* Payment Amount */}
                      <div>
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            marginBottom: '6px',
                          }}
                        >
                          <label
                            style={{
                              fontSize: '12px',
                              fontWeight: 600,
                              color: 'var(--text-muted)',
                              textTransform: 'uppercase',
                            }}
                          >
                            {t('income.paymentAmount', 'Payment Amount')} ($) *
                          </label>
                          {paymentAmountTouched && (
                            <button
                              type="button"
                              onClick={() => {
                                setPaymentAmountTouched(false);
                                const advAmt = useAdvance ? Math.min(advanceUsed, grandTotal) : 0;
                                setPaymentAmount(
                                  Math.max(0, Number((grandTotal - advAmt).toFixed(2))),
                                );
                              }}
                              style={{
                                border: 'none',
                                background: 'none',
                                color: 'var(--primary-600)',
                                fontSize: '11px',
                                fontWeight: 600,
                                cursor: 'pointer',
                                padding: 0,
                              }}
                            >
                              {isSpanish ? 'Usar total' : 'Fill full'}
                            </button>
                          )}
                        </div>
                        <input
                          type="number"
                          step="0.01"
                          min={0}
                          max={Math.max(0, grandTotal - appliedAdvance)}
                          className="input"
                          value={paymentAmount}
                          onChange={(e) => {
                            setPaymentAmountTouched(true);
                            setPaymentAmount(Math.max(0, parseFloat(e.target.value) || 0));
                          }}
                          style={{
                            width: '100%',
                            minHeight: '42px',
                            fontFamily: 'monospace',
                            fontWeight: 700,
                            fontSize: '14px',
                          }}
                        />
                        {remainingPreview > 0.01 && grandTotal > 0 && (
                          <div style={{ fontSize: '11.5px', color: '#d97706', marginTop: '4px', fontWeight: 600 }}>
                            {t('income.remainingBalanceDue', 'Remaining Balance Due')}: $
                            {remainingPreview.toFixed(2)}
                          </div>
                        )}
                      </div>

                      {/* Payment Notes */}
                      <div>
                        <label
                          style={{
                            display: 'block',
                            fontSize: '12px',
                            fontWeight: 600,
                            color: 'var(--text-muted)',
                            marginBottom: '6px',
                            textTransform: 'uppercase',
                          }}
                        >
                          {t('income.notes', 'Notes / Remarks')}
                        </label>
                        <input
                          type="text"
                          className="input"
                          value={paymentNotes}
                          onChange={(e) => setPaymentNotes(e.target.value)}
                          placeholder={t(
                            'income.paymentNotesPlaceholder',
                            'e.g. Card terminal #1234 or transfer ref',
                          )}
                          style={{ width: '100%', minHeight: '42px', fontSize: '13px' }}
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Modal Footer */}
            <div
              className="modal-footer"
              style={{
                padding: isMobile ? '12px 16px' : '14px 24px',
                display: 'flex',
                justifyContent: 'flex-end',
                gap: '10px',
                flexWrap: 'wrap',
                flexShrink: 0,
              }}
            >
              <button
                type="button"
                onClick={onClose}
                disabled={submitting}
                className="btn btn-secondary"
                style={{ minHeight: '42px' }}
              >
                {t('income.cancel', 'Cancel')}
              </button>
              <button
                type="submit"
                disabled={submitting || loadingCatalogs}
                className="btn btn-primary"
                style={{
                  minHeight: '42px',
                  backgroundColor: '#059669',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '8px',
                }}
              >
                <DollarSign size={16} />
                <span>
                  {submitting
                    ? t('income.savingInventoryIncome', 'Saving...')
                    : t('income.submitInventoryIncome', 'Save Income Record')}
                </span>
              </button>
            </div>
          </form>
        </div>
      </div>

      {/* NESTED MODAL: QUICK CREATE PATIENT (Rule 6 Compliant) */}
      {isQuickPatientOpen && (
        <div className="modal-backdrop" style={{ zIndex: 1050 }}>
          <div className="modal-content" style={{ maxWidth: '520px', width: '95%' }}>
            <div className="modal-header" style={{ padding: '16px 20px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <UserPlus size={18} style={{ color: 'var(--primary-600)' }} />
                <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 700 }}>
                  {t('income.quickPatientTitle', 'Create New Patient')}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsQuickPatientOpen(false)}
                className="btn-icon"
                style={{
                  border: 'none',
                  background: 'none',
                  cursor: 'pointer',
                  minWidth: '40px',
                  minHeight: '40px',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleQuickPatientSubmit}>
              <div
                className="modal-body"
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '14px',
                  maxHeight: '70vh',
                  overflowY: 'auto',
                  padding: '16px 20px',
                }}
              >
                <div>
                  <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 600, marginBottom: '6px' }}>
                    {t('income.quickPatientFirstName', 'First Name *')}
                  </label>
                  <input
                    type="text"
                    className="input"
                    value={quickPatientData.firstName}
                    onChange={(e) =>
                      setQuickPatientData((prev) => ({ ...prev, firstName: e.target.value }))
                    }
                    required
                    placeholder={isSpanish ? 'Ej. Juan' : 'e.g. John'}
                    style={{ width: '100%', minHeight: '42px', fontSize: '13px' }}
                  />
                </div>

                <div className="rg-2" style={{ gap: '12px' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 600, marginBottom: '6px' }}>
                      {t('income.quickPatientFatherLastName', 'Father Last Name')}
                    </label>
                    <input
                      type="text"
                      className="input"
                      value={quickPatientData.fatherLastName}
                      onChange={(e) =>
                        setQuickPatientData((prev) => ({ ...prev, fatherLastName: e.target.value }))
                      }
                      placeholder={isSpanish ? 'Ej. Pérez' : 'e.g. Doe'}
                      style={{ width: '100%', minHeight: '42px', fontSize: '13px' }}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 600, marginBottom: '6px' }}>
                      {t('income.quickPatientMotherLastName', 'Mother Last Name')}
                    </label>
                    <input
                      type="text"
                      className="input"
                      value={quickPatientData.motherLastName}
                      onChange={(e) =>
                        setQuickPatientData((prev) => ({ ...prev, motherLastName: e.target.value }))
                      }
                      placeholder={isSpanish ? 'Ej. García' : 'e.g. Smith'}
                      style={{ width: '100%', minHeight: '42px', fontSize: '13px' }}
                    />
                  </div>
                </div>

                {/* Rule 6: Country code dropdown ONLY code, default +52, compact width 90px */}
                <div>
                  <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 600, marginBottom: '6px' }}>
                    {t('income.quickPatientPhone', 'Mobile Phone')}
                  </label>
                  <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                    <div style={{ width: '90px', flexShrink: 0 }}>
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
                      className="input"
                      value={quickPatientData.phoneNumber}
                      onChange={(e) =>
                        setQuickPatientData((prev) => ({ ...prev, phoneNumber: e.target.value }))
                      }
                      placeholder={isSpanish ? '10 dígitos...' : 'Phone number...'}
                      style={{ flex: 1, minHeight: '42px', fontSize: '13px' }}
                    />
                  </div>
                </div>

                <div className="rg-2" style={{ gap: '12px' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 600, marginBottom: '6px' }}>
                      {t('income.quickPatientEmail', 'Email Address')}
                    </label>
                    <input
                      type="email"
                      className="input"
                      value={quickPatientData.email}
                      onChange={(e) =>
                        setQuickPatientData((prev) => ({ ...prev, email: e.target.value }))
                      }
                      placeholder="paciente@ejemplo.com"
                      style={{ width: '100%', minHeight: '42px', fontSize: '13px' }}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 600, marginBottom: '6px' }}>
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
                  <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 600, marginBottom: '6px' }}>
                    {t('income.quickPatientNotes', 'Medical Alerts / Notes')}
                  </label>
                  <textarea
                    rows={2}
                    className="input"
                    value={quickPatientData.notes}
                    onChange={(e) =>
                      setQuickPatientData((prev) => ({ ...prev, notes: e.target.value }))
                    }
                    placeholder={
                      isSpanish ? 'Alergias o condiciones previas...' : 'Allergies, conditions or notes...'
                    }
                    style={{ width: '100%', padding: '8px 10px', fontSize: '13px', resize: 'vertical' }}
                  />
                </div>
              </div>

              <div
                className="modal-footer"
                style={{
                  padding: '14px 20px',
                  display: 'flex',
                  justifyContent: 'flex-end',
                  gap: '10px',
                }}
              >
                <button
                  type="button"
                  onClick={() => setIsQuickPatientOpen(false)}
                  className="btn btn-secondary"
                  disabled={quickPatientSubmitting}
                  style={{ minHeight: '40px' }}
                >
                  {t('income.cancel', 'Cancel')}
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={quickPatientSubmitting}
                  style={{ minHeight: '40px' }}
                >
                  {quickPatientSubmitting
                    ? t('income.savingInventoryIncome', 'Saving...')
                    : t('income.quickPatientSave', 'Save & Select')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
};
