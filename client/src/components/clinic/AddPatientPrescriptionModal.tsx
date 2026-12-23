import React, { useState, useEffect, useLayoutEffect, useMemo, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Check } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import api from '../../services/api';
import { useAuth } from '../../core/context/AuthContext';
import { useToast } from '../../core/context/ToastContext';
import { SearchableSelect, SearchableSelectOption } from '../common/SearchableSelect';
import { Pagination } from '../common/Pagination';
import { Tooltip } from '../common/Tooltip';
import { DeleteConfirmationModal } from '../common/DeleteConfirmationModal';
import { formatDate, getTodayDateString } from '../../core/utils/dateUtils';
import {
  clinicMedicineService,
  ClinicMedicineItem,
  MEDICINE_CATEGORIES,
  MEDICINE_DOSAGE_FORMS,
  MEDICINE_FREQUENCIES,
  MEDICINE_DURATIONS,
} from '../../services/clinicMedicineService';
import {
  clinicPrescriptionService,
  PatientPrescriptionRecord,
  PrescriptionItemInput,
} from '../../services/clinicPrescriptionService';
import { PrescriptionPrintModal } from './PrescriptionPrintModal';
import {
  ModalShell,
  SegmentedTabs,
  StageBadge,
  AlertBanner,
  EmptyState,
  AppIcon,
} from '../ui';

export interface PrescriptionPatientOption {
  id: string;
  recordNumber: string;
  firstName: string;
  fatherLastName?: string | null;
  motherLastName?: string | null;
  phoneCountryCode?: string | null;
  phoneNumber?: string | null;
  allergies?: string | null;
  branchId?: string | null;
}

interface DoctorOption {
  id: string;
  name: string;
  email?: string | null;
}

interface AddPatientPrescriptionModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  initialPatientId?: string | null;
  initialEditingPrescription?: PatientPrescriptionRecord | null;
  initialCopyPrescription?: PatientPrescriptionRecord | null;
  patientsList?: PrescriptionPatientOption[];
}

const DEFAULT_PATIENTS_LIST: PrescriptionPatientOption[] = [];

const createEmptyItem = (): PrescriptionItemInput => ({
  medicineId: null,
  medicineName: '',
  category: '',
  dosageForm: '',
  dosage: '',
  frequency: '',
  duration: '',
  quantity: '',
  instructions: '',
  description: '',
});

const mapRecordItemToInput = (item: any): PrescriptionItemInput => ({
  medicineId: item.medicineId || null,
  medicineName: item.medicineName || '',
  category: item.category || '',
  dosageForm: item.dosageForm || '',
  dosage: item.dosage || '',
  frequency: item.frequency || '',
  duration: item.duration || '',
  quantity: item.quantity || '',
  instructions: item.instructions || '',
  description: item.description || '',
});

interface MedicineNameComboboxProps {
  value: string;
  linkedCatalogId?: string | null;
  medicines: ClinicMedicineItem[];
  loading?: boolean;
  hasError?: boolean;
  placeholder: string;
  emptyHint: string;
  autoFocusTrigger?: boolean;
  onChangeText: (val: string) => void;
  onSelectCatalogMedicine: (med: ClinicMedicineItem) => void;
}

const MedicineNameCombobox: React.FC<MedicineNameComboboxProps> = ({
  value,
  linkedCatalogId,
  medicines,
  loading = false,
  hasError = false,
  placeholder,
  emptyHint,
  autoFocusTrigger = false,
  onChangeText,
  onSelectCatalogMedicine,
}) => {
  const { t } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);
  const [filterByInput, setFilterByInput] = useState(false);
  const [isPositioned, setIsPositioned] = useState(false);
  const [coords, setCoords] = useState<{
    top?: number;
    bottom?: number;
    left: number;
    minWidth: number;
    maxWidth: number;
    listMaxHeight: number;
  }>({
    left: 0,
    minWidth: 240,
    maxWidth: 420,
    listMaxHeight: 220,
  });

  const wrapperRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (autoFocusTrigger && inputRef.current) {
      const timer = window.setTimeout(() => {
        inputRef.current?.focus({ preventScroll: true });
      }, 30);
      return () => window.clearTimeout(timer);
    }
  }, [autoFocusTrigger]);

  const filteredMedicines = useMemo(() => {
    if (!filterByInput || !value.trim()) return medicines;
    const term = value.toLowerCase().trim();
    return medicines.filter(
      (m) =>
        m.name.toLowerCase().includes(term) ||
        (m.dosage && m.dosage.toLowerCase().includes(term)) ||
        (m.dosageForm && m.dosageForm.toLowerCase().includes(term)) ||
        (m.category && m.category.toLowerCase().includes(term)),
    );
  }, [medicines, filterByInput, value]);

  const calculatePosition = useCallback(() => {
    if (!wrapperRef.current) return;
    const rect = wrapperRef.current.getBoundingClientRect();

    if (
      rect.bottom < 0 ||
      rect.top > window.innerHeight ||
      rect.right < 0 ||
      rect.left > window.innerWidth
    ) {
      setIsOpen(false);
      setIsPositioned(false);
      return;
    }

    const spaceBelow = Math.max(0, window.innerHeight - rect.bottom - 10);
    const spaceAbove = Math.max(0, rect.top - 10);
    const shouldDropUp = spaceBelow < 210 && spaceAbove > spaceBelow;
    const availableHeight = shouldDropUp ? spaceAbove : spaceBelow;
    const listMaxHeight = Math.max(110, Math.min(240, availableHeight - 20));

    const maxWidth = Math.min(400, Math.max(220, window.innerWidth - 16));
    const minWidth = Math.min(Math.max(rect.width, 260), maxWidth);

    let left = rect.left;
    if (left + minWidth > window.innerWidth - 8) {
      left = rect.right - minWidth;
    }
    left = Math.max(8, Math.min(left, window.innerWidth - minWidth - 8));

    setCoords({
      top: shouldDropUp ? undefined : rect.bottom + 4,
      bottom: shouldDropUp ? window.innerHeight - rect.top + 4 : undefined,
      left,
      minWidth,
      maxWidth,
      listMaxHeight,
    });
    setIsPositioned(true);
  }, []);

  useLayoutEffect(() => {
    if (isOpen) {
      calculatePosition();
    } else {
      setIsPositioned(false);
    }
  }, [isOpen, filteredMedicines.length, calculatePosition]);

  useEffect(() => {
    if (!isOpen) return;
    const handleScroll = (e: Event) => {
      if (dropdownRef.current && dropdownRef.current.contains(e.target as Node)) return;
      calculatePosition();
    };
    window.addEventListener('scroll', handleScroll, true);
    window.addEventListener('resize', calculatePosition);
    return () => {
      window.removeEventListener('scroll', handleScroll, true);
      window.removeEventListener('resize', calculatePosition);
    };
  }, [isOpen, calculatePosition]);

  useEffect(() => {
    if (!isOpen) return;
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        wrapperRef.current &&
        !wrapperRef.current.contains(target) &&
        (!dropdownRef.current || !dropdownRef.current.contains(target))
      ) {
        setIsOpen(false);
        setIsPositioned(false);
        setFilterByInput(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
        setIsPositioned(false);
        setFilterByInput(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEscape);
    };
  }, [isOpen]);

  return (
    <div ref={wrapperRef} className="relative w-full">
      <input
        ref={inputRef}
        type="text"
        className={`ui-input !min-h-[40px] !pr-8 !text-body-sm ${
          hasError ? '!border-red-500' : ''
        }`}
        value={value}
        placeholder={placeholder}
        onFocus={() => {
          setFilterByInput(false);
          setIsOpen(true);
        }}
        onChange={(e) => {
          setFilterByInput(true);
          if (!isOpen) setIsOpen(true);
          onChangeText(e.target.value);
        }}
      />
      <button
        type="button"
        tabIndex={-1}
        aria-label={t('clinicPatients.addPrescriptionModal.catalogSearchOrCustom', 'Select or type medicine...')}
        onMouseDown={(e) => {
          e.preventDefault();
          if (isOpen) {
            setIsOpen(false);
            setIsPositioned(false);
          } else {
            setFilterByInput(false);
            setIsOpen(true);
            inputRef.current?.focus({ preventScroll: true });
          }
        }}
        className="absolute right-1.5 top-1/2 -translate-y-1/2 w-6 h-7 flex items-center justify-center rounded text-light-on-surface-variant hover:text-light-on-surface hover:bg-slate-well transition-colors cursor-pointer bg-transparent border-0"
      >
        <ChevronDown
          size={14}
          className={`transition-transform duration-150 ${isOpen ? 'rotate-180' : ''}`}
        />
      </button>

      {isOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={dropdownRef}
            className="bg-light-surface border border-hairline-border rounded-lg shadow-bento-lg overflow-hidden"
            style={{
              position: 'fixed',
              zIndex: 1150,
              top: coords.top !== undefined ? `${coords.top}px` : undefined,
              bottom: coords.bottom !== undefined ? `${coords.bottom}px` : undefined,
              left: `${coords.left}px`,
              width: `${coords.minWidth}px`,
              maxWidth: `${coords.maxWidth}px`,
              visibility: isPositioned ? 'visible' : 'hidden',
            }}
          >
            <div
              className="p-1 overflow-y-auto bento-thin-scroll"
              style={{ maxHeight: `${coords.listMaxHeight}px` }}
            >
              {loading ? (
                <div className="px-3 py-3 text-center text-label-sm text-light-on-surface-variant">
                  {t('common.loading', 'Loading...')}
                </div>
              ) : filteredMedicines.length === 0 ? (
                <div className="px-3 py-2.5 text-label-sm text-light-on-surface-variant">
                  {emptyHint}
                </div>
              ) : (
                filteredMedicines.map((med) => {
                  const isSelected = Boolean(linkedCatalogId && linkedCatalogId === med.id);
                  const metaText = [med.dosageForm, med.category, med.defaultFrequency, med.defaultDuration]
                    .filter(Boolean)
                    .join(' • ');
                  return (
                    <button
                      key={med.id}
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        onSelectCatalogMedicine(med);
                        setIsOpen(false);
                        setIsPositioned(false);
                        setFilterByInput(false);
                      }}
                      className={`w-full text-left px-2.5 py-2 rounded-md flex items-center justify-between gap-2 transition-colors cursor-pointer border-0 ${
                        isSelected
                          ? 'bg-light-primary-container text-light-on-primary-container'
                          : 'bg-transparent text-light-on-surface hover:bg-slate-well'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          {isSelected && <Check size={13} className="text-light-primary shrink-0" />}
                          <span className="text-body-sm font-semibold truncate">{med.name}</span>
                        </div>
                        {metaText && (
                          <div className="text-[11px] text-light-on-surface-variant truncate mt-0.5">
                            {metaText}
                          </div>
                        )}
                      </div>
                      {med.dosage && (
                        <span className="px-1.5 py-0.5 rounded bg-light-surface-container-low border border-hairline-border font-mono text-[10.5px] font-bold text-light-primary shrink-0">
                          {med.dosage}
                        </span>
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
};

export const AddPatientPrescriptionModal: React.FC<AddPatientPrescriptionModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  initialPatientId,
  initialEditingPrescription = null,
  initialCopyPrescription = null,
  patientsList = DEFAULT_PATIENTS_LIST,
}) => {
  const { t } = useTranslation();
  const { isTenantAdmin, isClinicAdmin } = useAuth();
  const { success, error } = useToast();

  // Strict role enforcement:
  // Clinic Admin only -> Create, Edit, Update, View
  // Tenant Admin only -> View, Delete
  const canWritePrescription = Boolean(isClinicAdmin && !isTenantAdmin);
  const canDeletePrescription = Boolean(isTenantAdmin);

  const [allPatients, setAllPatients] = useState<PrescriptionPatientOption[]>(patientsList);
  const [loadingPatients, setLoadingPatients] = useState<boolean>(false);
  const [doctors, setDoctors] = useState<DoctorOption[]>([]);
  const [medicinesCatalog, setMedicinesCatalog] = useState<ClinicMedicineItem[]>([]);
  const [loadingCatalog, setLoadingCatalog] = useState<boolean>(false);

  // Form states
  const [editingRx, setEditingRx] = useState<PatientPrescriptionRecord | null>(null);
  const [patientId, setPatientId] = useState<string>(initialPatientId || '');
  const [prescriptionDate, setPrescriptionDate] = useState<string>(getTodayDateString());
  const [doctorId, setDoctorId] = useState<string>('');
  const [diagnosis, setDiagnosis] = useState<string>('');
  const [notes, setNotes] = useState<string>('');
  const [items, setItems] = useState<PrescriptionItemInput[]>([createEmptyItem()]);
  const [expandedExtra, setExpandedExtra] = useState<Record<number, boolean>>({});
  const [autoFocusRowIdx, setAutoFocusRowIdx] = useState<number | null>(null);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [validationErrors, setValidationErrors] = useState<Record<string, string>>({});

  // Previous Prescriptions History states (Right Pane)
  const [previousPrescriptions, setPreviousPrescriptions] = useState<PatientPrescriptionRecord[]>([]);
  const [loadingHistory, setLoadingHistory] = useState<boolean>(false);
  const [historySearch, setHistorySearch] = useState<string>('');
  const [historyPage, setHistoryPage] = useState<number>(1);
  const [historyLimit, setHistoryLimit] = useState<number>(5);
  const [historyTotal, setHistoryTotal] = useState<number>(0);
  const [historyTotalPages, setHistoryTotalPages] = useState<number>(1);
  const [copiedRxId, setCopiedRxId] = useState<string | null>(null);

  // Separate unpaginated snapshot of recent Rx items for duplicate/overlap cross-check
  const [recentHistoryForCheck, setRecentHistoryForCheck] = useState<PatientPrescriptionRecord[]>([]);

  // Print & Delete sub-modals
  const [printTarget, setPrintTarget] = useState<PatientPrescriptionRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<PatientPrescriptionRecord | null>(null);
  const [isDeleting, setIsDeleting] = useState<boolean>(false);

  const [activeMobileTab, setActiveMobileTab] = useState<'form' | 'history'>(
    canWritePrescription ? 'form' : 'history',
  );

  const fetchPreviousPrescriptions = useCallback(
    async (pId: string, pageNum: number, pageSize: number, searchKeyword: string) => {
      if (!pId) {
        setPreviousPrescriptions([]);
        setHistoryTotal(0);
        setHistoryTotalPages(1);
        setRecentHistoryForCheck([]);
        return;
      }
      setLoadingHistory(true);
      try {
        const res = await clinicPrescriptionService.getPatientPrescriptions(pId, {
          page: pageNum,
          limit: pageSize,
          search: searchKeyword,
        });
        setPreviousPrescriptions(res.prescriptions || []);
        setHistoryTotal(res.total || 0);
        setHistoryTotalPages(res.totalPages || 1);

        if (!searchKeyword.trim() && pageNum === 1) {
          setRecentHistoryForCheck(res.prescriptions || []);
        }
      } catch (err) {
        console.warn('Failed to fetch patient previous prescriptions:', err);
        setPreviousPrescriptions([]);
        setHistoryTotal(0);
        setHistoryTotalPages(1);
      } finally {
        setLoadingHistory(false);
      }
    },
    [],
  );

  // Fetch recent history specifically for duplicate medicine cross-check whenever patientId changes
  const fetchCheckSnapshot = useCallback(async (pId: string) => {
    if (!pId) {
      setRecentHistoryForCheck([]);
      return;
    }
    try {
      const res = await clinicPrescriptionService.getPatientPrescriptions(pId, {
        page: 1,
        limit: 25,
      });
      setRecentHistoryForCheck(res.prescriptions || []);
    } catch {
      setRecentHistoryForCheck([]);
    }
  }, []);

  useEffect(() => {
    if (isOpen && patientId) {
      fetchPreviousPrescriptions(patientId, historyPage, historyLimit, historySearch);
    } else if (!patientId) {
      setPreviousPrescriptions([]);
      setHistoryTotal(0);
      setHistoryTotalPages(1);
      setRecentHistoryForCheck([]);
    }
  }, [isOpen, patientId, historyPage, historyLimit, fetchPreviousPrescriptions]);

  useEffect(() => {
    if (isOpen && patientId) {
      fetchCheckSnapshot(patientId);
    }
  }, [isOpen, patientId, fetchCheckSnapshot]);

  const searchTimeoutRef = useRef<any>(null);
  const handleHistorySearchChange = (val: string) => {
    setHistorySearch(val);
    if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);
    searchTimeoutRef.current = setTimeout(() => {
      setHistoryPage(1);
      if (patientId) {
        fetchPreviousPrescriptions(patientId, 1, historyLimit, val);
      }
    }, 320);
  };

  // Load doctors & active medicines catalog when modal opens
  useEffect(() => {
    if (!isOpen) {
      if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);
      return;
    }

    const activeId =
      initialEditingPrescription?.patientId ||
      initialCopyPrescription?.patientId ||
      initialPatientId ||
      '';

    setPatientId(activeId);
    setValidationErrors({});
    setHistorySearch('');
    setHistoryPage(1);
    setCopiedRxId(null);
    setExpandedExtra({});
    setAutoFocusRowIdx(null);
    setActiveMobileTab(canWritePrescription ? 'form' : 'history');

    if (initialEditingPrescription) {
      setEditingRx(initialEditingPrescription);
      setPrescriptionDate(
        initialEditingPrescription.prescriptionDate
          ? initialEditingPrescription.prescriptionDate.substring(0, 10)
          : getTodayDateString(),
      );
      setDoctorId(initialEditingPrescription.doctorId || '');
      setDiagnosis(initialEditingPrescription.diagnosis || '');
      setNotes(initialEditingPrescription.notes || '');
      setItems(
        initialEditingPrescription.items && initialEditingPrescription.items.length > 0
          ? initialEditingPrescription.items.map(mapRecordItemToInput)
          : [createEmptyItem()],
      );
    } else if (initialCopyPrescription) {
      setEditingRx(null);
      setPrescriptionDate(getTodayDateString());
      setDoctorId(initialCopyPrescription.doctorId || '');
      setDiagnosis(initialCopyPrescription.diagnosis || '');
      setNotes(initialCopyPrescription.notes || '');
      setItems(
        initialCopyPrescription.items && initialCopyPrescription.items.length > 0
          ? initialCopyPrescription.items.map(mapRecordItemToInput)
          : [createEmptyItem()],
      );
    } else {
      setEditingRx(null);
      setPrescriptionDate(getTodayDateString());
      setDoctorId('');
      setDiagnosis('');
      setNotes('');
      setItems([createEmptyItem()]);
    }

    if (patientsList && patientsList.length > 0) {
      setAllPatients(patientsList);
    } else if (allPatients.length === 0) {
      setLoadingPatients(true);
      api
        .get('/clinic/patients?limit=100&status=ACTIVE')
        .then((res) => setAllPatients(res.data?.patients || []))
        .catch(() => {})
        .finally(() => setLoadingPatients(false));
    }

    api
      .get('/clinic/appointments/working-hours/doctors')
      .then((res) => {
        const list = res.data?.doctors || (Array.isArray(res.data) ? res.data : []);
        setDoctors(list);
      })
      .catch(() => setDoctors([]));

    setLoadingCatalog(true);
    clinicMedicineService
      .getActiveOptions()
      .then((list) => setMedicinesCatalog(list))
      .catch(() => setMedicinesCatalog([]))
      .finally(() => setLoadingCatalog(false));
  }, [
    isOpen,
    initialPatientId,
    initialEditingPrescription,
    initialCopyPrescription,
    canWritePrescription,
  ]);

  const selectedPatient = useMemo(() => {
    if (!patientId) return null;
    return allPatients.find((p) => p.id === patientId) || null;
  }, [allPatients, patientId]);

  const patientSelectOptions: SearchableSelectOption[] = useMemo(() => {
    return allPatients.map((p) => {
      const fullName = [p.firstName, p.fatherLastName, p.motherLastName].filter(Boolean).join(' ').trim();
      const phone = p.phoneNumber ? `${p.phoneCountryCode || '+52'}${p.phoneNumber}` : '';
      return {
        value: p.id,
        label: phone ? `${fullName} - ${phone}` : fullName,
        sublabel: p.recordNumber,
      };
    });
  }, [allPatients]);

  const doctorSelectOptions: SearchableSelectOption[] = useMemo(() => {
    return [
      { value: '', label: t('clinicPatients.addPrescriptionModal.noDoctorSelected', 'No specific doctor') },
      ...doctors.map((d) => ({
        value: d.id,
        label: `Dr. ${d.name}`,
        sublabel: d.email || undefined,
      })),
    ];
  }, [doctors, t]);

  // Live duplicate / previous prescription cross-check
  const previousMatches = useMemo(() => {
    if (!recentHistoryForCheck.length || !items.length) return [];
    const matches: Array<{
      medicineName: string;
      prescriptionNumber: string;
      prescriptionDate: string;
    }> = [];
    const seen = new Set<string>();

    for (const draftItem of items) {
      const draftName = draftItem.medicineName.trim().toLowerCase();
      if (!draftName && !draftItem.medicineId) continue;

      for (const rx of recentHistoryForCheck) {
        if (editingRx && rx.id === editingRx.id) continue;
        for (const prevItem of rx.items || []) {
          const prevName = (prevItem.medicineName || '').trim().toLowerCase();
          const isSameId =
            Boolean(draftItem.medicineId && prevItem.medicineId && draftItem.medicineId === prevItem.medicineId);
          const isSameName = Boolean(draftName && prevName && draftName === prevName);

          if (isSameId || isSameName) {
            const key = `${draftItem.medicineName.toLowerCase()}__${rx.id}`;
            if (!seen.has(key)) {
              seen.add(key);
              matches.push({
                medicineName: draftItem.medicineName || prevItem.medicineName,
                prescriptionNumber: rx.prescriptionNumber,
                prescriptionDate: rx.prescriptionDate,
              });
            }
          }
        }
      }
    }
    return matches;
  }, [items, recentHistoryForCheck, editingRx]);

  const handleSelectMedicineForRow = (idx: number, med: ClinicMedicineItem) => {
    setItems((prev) =>
      prev.map((row, i) =>
        i === idx
          ? {
              ...row,
              medicineId: med.id,
              medicineName: med.name || '',
              category: med.category || '',
              dosageForm: med.dosageForm || '',
              dosage: med.dosage || '',
              frequency: med.defaultFrequency || '',
              duration: med.defaultDuration || '',
              instructions: med.instructions || '',
              description: med.description || '',
            }
          : row,
      ),
    );
    setValidationErrors((prev) => ({
      ...prev,
      items: '',
      [`item_${idx}_name`]: '',
    }));
  };

  const handleChangeRowMedicineText = (idx: number, val: string) => {
    setItems((prev) =>
      prev.map((item, i) => {
        if (i !== idx) return item;
        const linkedMed = item.medicineId
          ? medicinesCatalog.find((m) => m.id === item.medicineId)
          : null;
        const keepLinked = linkedMed && linkedMed.name === val;
        return {
          ...item,
          medicineName: val,
          medicineId: keepLinked ? item.medicineId : null,
        };
      }),
    );
    if (validationErrors[`item_${idx}_name`]) {
      setValidationErrors((prev) => ({ ...prev, [`item_${idx}_name`]: '' }));
    }
  };

  const handleUpdateItem = (
    idx: number,
    field: keyof PrescriptionItemInput,
    val: string,
  ) => {
    setItems((prev) =>
      prev.map((item, i) => (i === idx ? { ...item, [field]: val } : item)),
    );
    if (validationErrors[`item_${idx}_name`]) {
      setValidationErrors((prev) => ({ ...prev, [`item_${idx}_name`]: '' }));
    }
  };

  const handleAddEmptyItem = () => {
    const nextIdx = items.length;
    setItems((prev) => [...prev, createEmptyItem()]);
    setAutoFocusRowIdx(nextIdx);
    if (validationErrors.items) {
      setValidationErrors((prev) => ({ ...prev, items: '' }));
    }
  };

  const handleRemoveItem = (idx: number) => {
    if (items.length <= 1) return;
    setItems((prev) => prev.filter((_, i) => i !== idx));
    setAutoFocusRowIdx(null);
    setExpandedExtra((prev) => {
      const next: Record<number, boolean> = {};
      Object.entries(prev).forEach(([k, v]) => {
        const num = Number(k);
        if (num < idx) next[num] = v;
        else if (num > idx) next[num - 1] = v;
      });
      return next;
    });
  };

  const toggleItemExtra = (idx: number) => {
    setExpandedExtra((prev) => ({ ...prev, [idx]: !prev[idx] }));
  };

  const handleCopyPrescriptionToForm = (rx: PatientPrescriptionRecord) => {
    if (!canWritePrescription) return;
    setEditingRx(null);
    setPrescriptionDate(getTodayDateString());
    setDoctorId(rx.doctorId || '');
    setDiagnosis(rx.diagnosis || '');
    setNotes(rx.notes || '');
    setItems(
      rx.items && rx.items.length > 0
        ? rx.items.map(mapRecordItemToInput)
        : [createEmptyItem()],
    );
    setValidationErrors({});
    setCopiedRxId(rx.id);
    setTimeout(() => setCopiedRxId(null), 2000);
    setExpandedExtra({});
    setAutoFocusRowIdx(null);
    success(
      t(
        'clinicPatients.addPrescriptionModal.copiedToForm',
        'Previous prescription copied into editor.',
      ),
    );
    setActiveMobileTab('form');
  };

  const handleLoadForEdit = (rx: PatientPrescriptionRecord) => {
    if (!canWritePrescription) return;
    setEditingRx(rx);
    setPrescriptionDate(
      rx.prescriptionDate ? rx.prescriptionDate.substring(0, 10) : getTodayDateString(),
    );
    setDoctorId(rx.doctorId || '');
    setDiagnosis(rx.diagnosis || '');
    setNotes(rx.notes || '');
    setItems(
      rx.items && rx.items.length > 0
        ? rx.items.map(mapRecordItemToInput)
        : [createEmptyItem()],
    );
    setValidationErrors({});
    setExpandedExtra({});
    setAutoFocusRowIdx(null);
    setActiveMobileTab('form');
  };

  const handleCancelEditMode = () => {
    setEditingRx(null);
    setPrescriptionDate(getTodayDateString());
    setDoctorId('');
    setDiagnosis('');
    setNotes('');
    setItems([createEmptyItem()]);
    setValidationErrors({});
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canWritePrescription) return;

    const errors: Record<string, string> = {};
    if (!patientId) {
      errors.patientId = t(
        'clinicPatients.addPrescriptionModal.patientRequired',
        'Patient is required.',
      );
    }
    if (!prescriptionDate) {
      errors.prescriptionDate = t(
        'clinicPatients.addPrescriptionModal.dateRequired',
        'Prescription date is required.',
      );
    }
    if (!items || items.length === 0) {
      errors.items = t(
        'clinicPatients.addPrescriptionModal.itemsRequired',
        'Add at least one medicine.',
      );
    } else {
      items.forEach((it, idx) => {
        if (!it.medicineName.trim()) {
          errors[`item_${idx}_name`] = t(
            'clinicPatients.addPrescriptionModal.medicineNameRequired',
            'Medicine name is required.',
          );
        }
      });
    }

    if (Object.keys(errors).length > 0) {
      setValidationErrors(errors);
      return;
    }

    setIsSubmitting(true);
    try {
      const cleanedItems: PrescriptionItemInput[] = items.map((it, idx) => ({
        medicineId: it.medicineId || undefined,
        medicineName: it.medicineName.trim(),
        category: it.category?.trim() || undefined,
        dosageForm: it.dosageForm?.trim() || undefined,
        dosage: it.dosage?.trim() || undefined,
        frequency: it.frequency?.trim() || undefined,
        duration: it.duration?.trim() || undefined,
        quantity: it.quantity?.trim() || undefined,
        instructions: it.instructions?.trim() || undefined,
        description: it.description?.trim() || undefined,
        sortOrder: idx,
      }));

      if (editingRx) {
        await clinicPrescriptionService.updatePrescription(patientId, editingRx.id, {
          prescriptionDate,
          doctorId: doctorId || null,
          diagnosis: diagnosis.trim() || undefined,
          notes: notes.trim() || undefined,
          items: cleanedItems,
        });
        success(
          t(
            'clinicPatients.addPrescriptionModal.updateSuccess',
            'Prescription updated successfully.',
          ),
        );
      } else {
        await clinicPrescriptionService.createForPatient(patientId, {
          patientId,
          prescriptionDate,
          doctorId: doctorId || undefined,
          diagnosis: diagnosis.trim() || undefined,
          notes: notes.trim() || undefined,
          items: cleanedItems,
        });
        success(
          t(
            'clinicPatients.addPrescriptionModal.createSuccess',
            'Prescription saved successfully.',
          ),
        );
      }

      onSuccess();
      onClose();
    } catch (err: any) {
      error(
        err?.response?.data?.message ||
          t(
            'clinicPatients.addPrescriptionModal.saveFailed',
            'Failed to save prescription.',
          ),
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget || !patientId || !canDeletePrescription) return;
    setIsDeleting(true);
    try {
      await clinicPrescriptionService.deletePrescription(patientId, deleteTarget.id);
      success(
        t(
          'clinicPatients.profile.prescriptions.deleteSuccess',
          'Prescription deleted successfully.',
        ),
      );
      setDeleteTarget(null);
      fetchPreviousPrescriptions(patientId, historyPage, historyLimit, historySearch);
      fetchCheckSnapshot(patientId);
      onSuccess();
    } catch (err: any) {
      error(
        err?.response?.data?.message ||
          t(
            'clinicPatients.profile.prescriptions.deleteFailed',
            'Failed to delete prescription.',
          ),
      );
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <>
      <ModalShell
        isOpen={isOpen}
        onClose={onClose}
        title={
          editingRx
            ? t('clinicPatients.addPrescriptionModal.editTitle', 'Edit Prescription')
            : !canWritePrescription
              ? t('clinicPatients.addPrescriptionModal.viewTitle', 'Patient Prescriptions')
              : t('clinicPatients.addPrescriptionModal.title', 'Add Prescription')
        }
        subtitle={
          editingRx
            ? `${editingRx.prescriptionNumber} · ${t(
                'clinicPatients.addPrescriptionModal.editSubtitle',
                'Update prescribed medicines, dosages, or instructions.',
              )}`
            : t(
                'clinicPatients.addPrescriptionModal.subtitle',
                'Prescribe medications with full dosage details and review previous prescriptions.',
              )
        }
        icon={<AppIcon name="prescriptions" size="md" />}
        iconVariant="violet"
        headerBadge={
          selectedPatient ? (
            <StageBadge variant="blue" size="sm">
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
                label: editingRx
                  ? t('clinicPatients.addPrescriptionModal.tabEditForm', 'Edit Rx')
                  : t('clinicPatients.addPrescriptionModal.tabForm', 'New Rx'),
                icon: <AppIcon name="prescriptions" size="sm" />,
              },
              {
                key: 'history',
                label: t(
                  'clinicPatients.addPrescriptionModal.tabHistory',
                  'Previous Prescriptions',
                ),
                icon: <AppIcon name="history" size="sm" />,
                count: historyTotal > 0 ? historyTotal : undefined,
                countVariant: 'violet',
              },
            ]}
          />
        </div>

        {/* Main Split Body */}
        <div className="flex flex-col md:flex-row flex-1 min-h-0 overflow-hidden">
          {/* LEFT PANE: PRESCRIPTION FORM */}
          <div
            className={`${
              activeMobileTab === 'form' ? 'flex' : 'hidden md:flex'
            } w-full md:w-[58%] md:border-r border-hairline-border flex-col min-h-0 overflow-y-auto bento-thin-scroll bg-light-surface`}
          >
            {!canWritePrescription ? (
              <div className="p-6 space-y-4">
                <AlertBanner
                  variant="info"
                  title={t(
                    'clinicPatients.addPrescriptionModal.readOnlyTitle',
                    'Tenant Administrator Read-Only Mode',
                  )}
                  message={t(
                    'clinicPatients.addPrescriptionModal.readOnlyDesc',
                    'Only Clinic Administrators can create, edit, or update patient prescriptions. You can inspect, print, or delete previous prescriptions in the history panel.',
                  )}
                />
                <div className="md:hidden">
                  <button
                    type="button"
                    onClick={() => setActiveMobileTab('history')}
                    className="ui-btn-primary w-full !min-h-[42px]"
                  >
                    <AppIcon name="history" size="sm" />
                    <span>
                      {t(
                        'clinicPatients.addPrescriptionModal.tabHistory',
                        'Previous Prescriptions',
                      )}{' '}
                      ({historyTotal})
                    </span>
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="flex flex-col flex-1 justify-between">
                <div className="p-4 sm:p-5 flex flex-col gap-4">
                  {editingRx && (
                    <AlertBanner
                      variant="amber"
                      title={t(
                        'clinicPatients.addPrescriptionModal.editingBannerTitle',
                        'Editing Prescription {{rxNumber}}',
                        { rxNumber: editingRx.prescriptionNumber },
                      )}
                      message={t(
                        'clinicPatients.addPrescriptionModal.editingBannerDesc',
                        'Saving changes will update this prescription record.',
                      )}
                      actions={
                        <button
                          type="button"
                          onClick={handleCancelEditMode}
                          className="ui-btn-secondary !min-h-[32px] px-2.5 text-label-sm"
                        >
                          {t('clinicPatients.addPrescriptionModal.switchToNew', 'New Instead')}
                        </button>
                      }
                    />
                  )}

                  {/* Patient Allergy Safety Alert */}
                  {selectedPatient?.allergies && selectedPatient.allergies.trim().length > 0 && (
                    <AlertBanner
                      variant="danger"
                      title={t('clinicPatients.modal.allergiesWarning', 'Critical Medical Alert')}
                      message={`${t('clinicPatients.modal.allergies', 'Known Allergies')}: ${
                        selectedPatient.allergies
                      }`}
                    />
                  )}

                  {/* Previous Prescription Overlap Cross-Check Warning */}
                  {previousMatches.length > 0 && (
                    <AlertBanner
                      variant="warning"
                      title={t(
                        'clinicPatients.addPrescriptionModal.overlapTitle',
                        'Previous Prescription Match Detected',
                      )}
                      message={previousMatches
                        .map((m) =>
                          t('clinicPatients.addPrescriptionModal.overlapItem', {
                            medicine: m.medicineName,
                            rx: m.prescriptionNumber,
                            date: formatDate(m.prescriptionDate),
                            defaultValue: `${m.medicineName} was previously prescribed in ${m.prescriptionNumber} (${formatDate(
                              m.prescriptionDate,
                            )})`,
                          }),
                        )
                        .join(' • ')}
                    />
                  )}

                  {/* Top Row: Patient & Prescription Date */}
                  <div className="grid grid-cols-1 sm:grid-cols-[1.2fr_0.8fr] gap-3">
                    <div>
                      <label className="block text-label-md font-semibold text-light-on-surface mb-1">
                        {t('clinicPatients.addNoteModal.patient', 'Patient')}{' '}
                        <span className="text-red-500">*</span>
                      </label>
                      <SearchableSelect
                        options={patientSelectOptions}
                        value={patientId}
                        disabled={Boolean(editingRx)}
                        onChange={(val) => {
                          setPatientId(val);
                          setHistoryPage(1);
                          setHistorySearch('');
                          if (validationErrors.patientId) {
                            setValidationErrors((prev) => ({ ...prev, patientId: '' }));
                          }
                        }}
                        placeholder={
                          loadingPatients
                            ? t('common.loading', 'Loading...')
                            : t('clinicPatients.addNoteModal.patientPlaceholder', 'Select patient...')
                        }
                        searchPlaceholder={t(
                          'clinicPatients.searchPlaceholder',
                          'Search by patient name, record #, phone...',
                        )}
                      />
                      {validationErrors.patientId && (
                        <span className="block text-label-sm text-red-500 mt-1 font-medium">
                          {validationErrors.patientId}
                        </span>
                      )}
                    </div>

                    <div>
                      <label className="block text-label-md font-semibold text-light-on-surface mb-1">
                        {t('clinicPatients.addPrescriptionModal.date', 'Prescription Date')}{' '}
                        <span className="text-red-500">*</span>
                      </label>
                      <input
                        type="date"
                        className={`ui-input !min-h-[40px] ${
                          validationErrors.prescriptionDate ? '!border-red-500' : ''
                        }`}
                        value={prescriptionDate}
                        onChange={(e) => {
                          setPrescriptionDate(e.target.value);
                          if (validationErrors.prescriptionDate) {
                            setValidationErrors((prev) => ({ ...prev, prescriptionDate: '' }));
                          }
                        }}
                      />
                      {validationErrors.prescriptionDate && (
                        <span className="block text-label-sm text-red-500 mt-1 font-medium">
                          {validationErrors.prescriptionDate}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Doctor & Diagnosis */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-label-md font-semibold text-light-on-surface mb-1">
                        {t('clinicPatients.addPrescriptionModal.doctor', 'Attending Doctor')}
                      </label>
                      <SearchableSelect
                        options={doctorSelectOptions}
                        value={doctorId}
                        onChange={setDoctorId}
                        placeholder={t(
                          'clinicPatients.addPrescriptionModal.doctorPlaceholder',
                          'Select doctor (optional)...',
                        )}
                      />
                    </div>

                    <div>
                      <label className="block text-label-md font-semibold text-light-on-surface mb-1">
                        {t(
                          'clinicPatients.addPrescriptionModal.diagnosis',
                          'Diagnosis / Clinical Indication',
                        )}
                      </label>
                      <input
                        type="text"
                        className="ui-input !min-h-[40px]"
                        placeholder={t(
                          'clinicPatients.addPrescriptionModal.diagnosisPlaceholder',
                          'e.g., Post-extraction pain & prophylaxis',
                        )}
                        value={diagnosis}
                        onChange={(e) => setDiagnosis(e.target.value)}
                        maxLength={255}
                      />
                    </div>
                  </div>

                  {/* Prescribed Medicines List */}
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-2">
                        <AppIcon name="medication" size="sm" className="text-violet-600" />
                        <span className="text-label-md font-bold text-light-on-surface">
                          {t(
                            'clinicPatients.addPrescriptionModal.medicinesSection',
                            'Prescribed Medicines',
                          )}{' '}
                          ({items.length})
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        {historyTotal > 0 && (
                          <button
                            type="button"
                            onClick={() => setActiveMobileTab('history')}
                            className="md:hidden inline-flex items-center gap-1 text-label-sm font-semibold text-violet-600 cursor-pointer bg-transparent border-0 p-0"
                          >
                            <AppIcon name="history" size="xs" />
                            <span>
                              {t(
                                'clinicPatients.addPrescriptionModal.tabHistory',
                                'Previous Prescriptions',
                              )}{' '}
                              ({historyTotal})
                            </span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={handleAddEmptyItem}
                          className="ui-btn-secondary !min-h-[36px] px-3 text-label-sm font-semibold"
                        >
                          <AppIcon name="add" size="xs" />
                          <span>
                            {t(
                              'clinicPatients.addPrescriptionModal.addMedicine',
                              'Add Medicine',
                            )}
                          </span>
                        </button>
                      </div>
                    </div>

                    {validationErrors.items && (
                      <p className="text-label-sm text-red-500 font-medium m-0">
                        {validationErrors.items}
                      </p>
                    )}

                    {/* Datalists for fast autocomplete while permitting custom edits */}
                    <datalist id="rx-category-presets">
                      {MEDICINE_CATEGORIES.map((c) => (
                        <option key={c.value} value={t(c.labelKey, c.value)} />
                      ))}
                    </datalist>
                    <datalist id="rx-form-presets">
                      {MEDICINE_DOSAGE_FORMS.map((f) => (
                        <option key={f.value} value={t(f.labelKey, f.value)} />
                      ))}
                    </datalist>
                    <datalist id="rx-frequency-presets">
                      {MEDICINE_FREQUENCIES.map((fr) => (
                        <option key={fr.value} value={t(fr.labelKey, fr.value)} />
                      ))}
                    </datalist>
                    <datalist id="rx-duration-presets">
                      {MEDICINE_DURATIONS.map((du) => (
                        <option key={du.value} value={t(du.labelKey, du.value)} />
                      ))}
                    </datalist>

                    {items.map((item, idx) => {
                      const hasSecondaryDetails = Boolean(
                        item.dosageForm ||
                          item.category ||
                          item.quantity ||
                          item.instructions ||
                          item.description,
                      );
                      const isExpanded = Boolean(expandedExtra[idx]);

                      return (
                        <div
                          key={idx}
                          className="px-3 py-2.5 rounded-xl border border-hairline-border bg-light-surface-container-low space-y-2"
                        >
                          {/* Primary Row: Medicine Name, Dosage, Interval, How Many Days + Delete */}
                          <div
                            className={`grid grid-cols-2 ${
                              items.length > 1
                                ? 'sm:grid-cols-[1.85fr_0.9fr_1.15fr_0.95fr_auto]'
                                : 'sm:grid-cols-[1.85fr_0.9fr_1.15fr_0.95fr]'
                            } gap-2 items-end`}
                          >
                            <div className="col-span-2 sm:col-span-1">
                              <label className="block text-label-sm font-semibold text-light-on-surface mb-1 truncate">
                                {t('clinicMedicines.fields.name', 'Medicine Name')}{' '}
                                <span className="text-red-500">*</span>
                              </label>
                              <MedicineNameCombobox
                                value={item.medicineName}
                                linkedCatalogId={item.medicineId}
                                medicines={medicinesCatalog}
                                loading={loadingCatalog}
                                hasError={Boolean(validationErrors[`item_${idx}_name`])}
                                autoFocusTrigger={autoFocusRowIdx === idx}
                                placeholder={t(
                                  'clinicPatients.addPrescriptionModal.catalogSearchOrCustom',
                                  'Select or type medicine...',
                                )}
                                emptyHint={t(
                                  'clinicPatients.addPrescriptionModal.noCatalogMatchCustom',
                                  'No catalog match — using custom medicine name',
                                )}
                                onChangeText={(val) => handleChangeRowMedicineText(idx, val)}
                                onSelectCatalogMedicine={(med) =>
                                  handleSelectMedicineForRow(idx, med)
                                }
                              />
                            </div>

                            <div>
                              <label className="block text-label-sm font-semibold text-light-on-surface mb-1 truncate">
                                {t('clinicPatients.addPrescriptionModal.dosage', 'Dosage')}
                              </label>
                              <input
                                type="text"
                                className="ui-input !min-h-[40px] !px-2.5 !text-body-sm"
                                value={item.dosage || ''}
                                onChange={(e) => handleUpdateItem(idx, 'dosage', e.target.value)}
                                placeholder={t(
                                  'clinicPatients.addPrescriptionModal.dosagePlaceholder',
                                  'e.g., 500 mg',
                                )}
                              />
                            </div>

                            <div>
                              <label className="block text-label-sm font-semibold text-light-on-surface mb-1 truncate">
                                {t('clinicPatients.addPrescriptionModal.interval', 'Interval')}
                              </label>
                              <input
                                type="text"
                                list="rx-frequency-presets"
                                className="ui-input !min-h-[40px] !px-2.5 !text-body-sm"
                                value={item.frequency || ''}
                                onChange={(e) =>
                                  handleUpdateItem(idx, 'frequency', e.target.value)
                                }
                                placeholder={t(
                                  'clinicPatients.addPrescriptionModal.intervalPlaceholder',
                                  'e.g., Every 8 hrs',
                                )}
                              />
                            </div>

                            <div
                              className={
                                items.length > 1 ? 'col-span-1' : 'col-span-2 sm:col-span-1'
                              }
                            >
                              <label className="block text-label-sm font-semibold text-light-on-surface mb-1 truncate">
                                {t(
                                  'clinicPatients.addPrescriptionModal.howManyDays',
                                  'How Many Days',
                                )}
                              </label>
                              <input
                                type="text"
                                list="rx-duration-presets"
                                className="ui-input !min-h-[40px] !px-2.5 !text-body-sm"
                                value={item.duration || ''}
                                onChange={(e) => handleUpdateItem(idx, 'duration', e.target.value)}
                                placeholder={t(
                                  'clinicPatients.addPrescriptionModal.howManyDaysPlaceholder',
                                  'e.g., 7 days',
                                )}
                              />
                            </div>

                            {items.length > 1 && (
                              <div className="col-span-1 flex justify-end sm:block">
                                <button
                                  type="button"
                                  onClick={() => handleRemoveItem(idx)}
                                  aria-label={t('common.delete', 'Remove')}
                                  className="ui-action-well-rose !w-[40px] !h-[40px]"
                                >
                                  <AppIcon name="delete" size="xs" />
                                </button>
                              </div>
                            )}
                          </div>

                          {validationErrors[`item_${idx}_name`] && (
                            <p className="text-[11px] text-red-500 font-medium m-0">
                              {validationErrors[`item_${idx}_name`]}
                            </p>
                          )}

                          {/* Auto-populated secondary details as small text */}
                          <div className="flex items-start justify-between gap-2 pt-1.5 border-t border-hairline-border/70 text-[11px] leading-relaxed text-light-on-surface-variant">
                            <div className="flex-1 min-w-0 space-y-0.5">
                              {hasSecondaryDetails ? (
                                <>
                                  {(item.dosageForm || item.category || item.quantity) && (
                                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                      {item.dosageForm && (
                                        <span className="font-semibold text-violet-700">
                                          {item.dosageForm}
                                        </span>
                                      )}
                                      {item.category && <span>• {item.category}</span>}
                                      {item.quantity && (
                                        <span>
                                          •{' '}
                                          {t(
                                            'clinicPatients.addPrescriptionModal.qtyShort',
                                            'Qty',
                                          )}
                                          : {item.quantity}
                                        </span>
                                      )}
                                    </div>
                                  )}
                                  {item.instructions && (
                                    <div className="text-light-on-surface break-words">
                                      <span className="font-semibold text-light-on-surface-variant">
                                        {t(
                                          'clinicMedicines.fields.instructions',
                                          'Usage Instructions',
                                        )}
                                        :
                                      </span>{' '}
                                      {item.instructions}
                                    </div>
                                  )}
                                  {item.description && (
                                    <div className="break-words">{item.description}</div>
                                  )}
                                </>
                              ) : (
                                <span className="text-light-on-surface-variant/80">
                                  {t(
                                    'clinicPatients.addPrescriptionModal.smallDetailsEmptyHint',
                                    'Pick a medicine from catalog to auto-fill form, category & usage instructions.',
                                  )}
                                </span>
                              )}
                            </div>

                            <button
                              type="button"
                              onClick={() => toggleItemExtra(idx)}
                              className="shrink-0 text-[11px] font-semibold text-light-primary hover:underline bg-transparent border-0 p-0 cursor-pointer whitespace-nowrap"
                            >
                              {isExpanded
                                ? t('clinicPatients.addPrescriptionModal.hideDetails', 'Hide details')
                                : hasSecondaryDetails
                                  ? t(
                                      'clinicPatients.addPrescriptionModal.editDetails',
                                      'Edit details',
                                    )
                                  : t(
                                      'clinicPatients.addPrescriptionModal.addDetails',
                                      '+ Details',
                                    )}
                            </button>
                          </div>

                          {/* Optional Inline Extra Fields Editor (toggled on demand) */}
                          {isExpanded && (
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-hairline-border/70">
                              <div>
                                <label className="block text-[11px] font-semibold text-light-on-surface-variant mb-1">
                                  {t('clinicMedicines.fields.category', 'Therapeutic Category')}
                                </label>
                                <input
                                  type="text"
                                  list="rx-category-presets"
                                  className="ui-input !min-h-[34px] !text-[12px]"
                                  value={item.category || ''}
                                  onChange={(e) =>
                                    handleUpdateItem(idx, 'category', e.target.value)
                                  }
                                  placeholder={t(
                                    'clinicMedicines.fields.categoryPlaceholder',
                                    'Category...',
                                  )}
                                />
                              </div>

                              <div>
                                <label className="block text-[11px] font-semibold text-light-on-surface-variant mb-1">
                                  {t('clinicMedicines.fields.dosageForm', 'Dosage Form')}
                                </label>
                                <input
                                  type="text"
                                  list="rx-form-presets"
                                  className="ui-input !min-h-[34px] !text-[12px]"
                                  value={item.dosageForm || ''}
                                  onChange={(e) =>
                                    handleUpdateItem(idx, 'dosageForm', e.target.value)
                                  }
                                  placeholder={t(
                                    'clinicMedicines.fields.dosageFormPlaceholder',
                                    'e.g., Capsule',
                                  )}
                                />
                              </div>

                              <div>
                                <label className="block text-[11px] font-semibold text-light-on-surface-variant mb-1">
                                  {t('clinicPatients.addPrescriptionModal.quantity', 'Quantity')}
                                </label>
                                <input
                                  type="text"
                                  className="ui-input !min-h-[34px] !text-[12px]"
                                  value={item.quantity || ''}
                                  onChange={(e) =>
                                    handleUpdateItem(idx, 'quantity', e.target.value)
                                  }
                                  placeholder={t(
                                    'clinicPatients.addPrescriptionModal.quantityPlaceholder',
                                    'e.g., 21 capsules',
                                  )}
                                />
                              </div>

                              <div className="sm:col-span-3">
                                <label className="block text-[11px] font-semibold text-light-on-surface-variant mb-1">
                                  {t('clinicMedicines.fields.instructions', 'Usage Instructions')}
                                </label>
                                <input
                                  type="text"
                                  className="ui-input !min-h-[34px] !text-[12px]"
                                  value={item.instructions || ''}
                                  onChange={(e) =>
                                    handleUpdateItem(idx, 'instructions', e.target.value)
                                  }
                                  placeholder={t(
                                    'clinicMedicines.fields.instructionsPlaceholder',
                                    'Take after meals...',
                                  )}
                                />
                              </div>

                              <div className="sm:col-span-3">
                                <label className="block text-[11px] font-semibold text-light-on-surface-variant mb-1">
                                  {t('clinicMedicines.fields.description', 'Description / Notes')}
                                </label>
                                <input
                                  type="text"
                                  className="ui-input !min-h-[34px] !text-[12px]"
                                  value={item.description || ''}
                                  onChange={(e) =>
                                    handleUpdateItem(idx, 'description', e.target.value)
                                  }
                                  placeholder={t(
                                    'clinicMedicines.fields.descPlaceholder',
                                    'Optional clinical notes for this medicine...',
                                  )}
                                />
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* Additional Notes */}
                  <div>
                    <label className="block text-label-md font-semibold text-light-on-surface mb-1">
                      {t('clinicPatients.addPrescriptionModal.notes', 'Additional Clinical Notes')}
                    </label>
                    <textarea
                      className="ui-textarea min-h-[80px]"
                      rows={3}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder={t(
                        'clinicPatients.addPrescriptionModal.notesPlaceholder',
                        'Add follow-up instructions, dietary precautions, or general remarks...',
                      )}
                    />
                  </div>

                  <AlertBanner
                    variant="info"
                    message={t(
                      'clinicPatients.addPrescriptionModal.auditNotice',
                      'Every prescription records the prescriber, timestamp, and full medication snapshot for clinical audit.',
                    )}
                  />
                </div>

                {/* Sticky Footer */}
                <div className="px-4 sm:px-5 py-3.5 border-t border-hairline-border bg-light-surface-container-low flex items-center justify-end gap-3 shrink-0">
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
                    className="ui-btn-primary !min-h-[42px]"
                    disabled={isSubmitting}
                  >
                    {isSubmitting ? (
                      <>
                        <AppIcon name="progress_activity" size="sm" className="animate-spin" />
                        <span>{t('common.saving', 'Saving...')}</span>
                      </>
                    ) : (
                      <>
                        <AppIcon name="save" size="sm" />
                        <span>
                          {editingRx
                            ? t(
                                'clinicPatients.addPrescriptionModal.updateBtn',
                                'Update Prescription',
                              )
                            : t(
                                'clinicPatients.addPrescriptionModal.saveBtn',
                                'Save Prescription',
                              )}
                        </span>
                      </>
                    )}
                  </button>
                </div>
              </form>
            )}
          </div>

          {/* RIGHT PANE: PREVIOUS PRESCRIPTIONS HISTORY */}
          <div
            className={`${
              activeMobileTab === 'history' ? 'flex' : 'hidden md:flex'
            } w-full md:w-[42%] flex-col min-h-0 bg-light-surface-container-low overflow-hidden`}
          >
            {/* History Pane Header */}
            <div className="px-4 py-3.5 border-b border-hairline-border bg-light-surface flex flex-col gap-2.5 shrink-0">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <AppIcon name="history" size="sm" className="text-violet-600" />
                  <h3 className="text-body-md font-bold m-0 text-light-on-surface">
                    {t(
                      'clinicPatients.addPrescriptionModal.historyTitle',
                      'Previous Prescriptions',
                    )}
                  </h3>
                  {patientId && (
                    <StageBadge variant="violet" size="sm">
                      {t('clinicPatients.addPrescriptionModal.rxCount', {
                        count: historyTotal,
                        defaultValue: `${historyTotal} Rx`,
                      })}
                    </StageBadge>
                  )}
                </div>

                {patientId && (
                  <Tooltip
                    content={t(
                      'clinicPatients.addPrescriptionModal.refreshHistory',
                      'Refresh prescriptions',
                    )}
                  >
                    <button
                      type="button"
                      className="ui-btn-icon !w-8 !h-8"
                      onClick={() =>
                        fetchPreviousPrescriptions(
                          patientId,
                          historyPage,
                          historyLimit,
                          historySearch,
                        )
                      }
                      aria-label={t(
                        'clinicPatients.addPrescriptionModal.refreshHistory',
                        'Refresh prescriptions',
                      )}
                    >
                      <AppIcon
                        name="refresh"
                        size="xs"
                        className={loadingHistory ? 'animate-spin' : ''}
                      />
                    </button>
                  </Tooltip>
                )}
              </div>

              {patientId && (
                <div className="relative">
                  <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-light-on-surface-variant flex items-center">
                    <AppIcon name="search" size="xs" />
                  </span>
                  <input
                    type="text"
                    className="ui-input !pl-8 !min-h-[38px] !text-body-sm"
                    placeholder={t(
                      'clinicPatients.addPrescriptionModal.searchPlaceholder',
                      'Search past prescriptions by medicine, diagnosis, Rx #...',
                    )}
                    value={historySearch}
                    onChange={(e) => handleHistorySearchChange(e.target.value)}
                  />
                  {historySearch && (
                    <button
                      type="button"
                      onClick={() => {
                        setHistorySearch('');
                        setHistoryPage(1);
                        fetchPreviousPrescriptions(patientId, 1, historyLimit, '');
                      }}
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-light-on-surface-variant hover:text-light-on-surface cursor-pointer bg-transparent border-0"
                      aria-label={t('common.clear', 'Clear')}
                    >
                      <AppIcon name="close" size="xs" />
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* History Cards Scrollable Area */}
            <div className="p-4 overflow-y-auto flex-1 bento-thin-scroll flex flex-col gap-3">
              {!patientId ? (
                <EmptyState
                  icon={<AppIcon name="person_search" size="lg" />}
                  title={t(
                    'clinicPatients.addPrescriptionModal.noPatientSelected',
                    'Select a patient to check their previous prescriptions.',
                  )}
                />
              ) : loadingHistory ? (
                <div className="py-12 flex flex-col items-center justify-center gap-2 text-light-on-surface-variant m-auto">
                  <AppIcon name="progress_activity" size="lg" className="animate-spin text-violet-600" />
                  <p className="text-body-sm m-0">
                    {t(
                      'clinicPatients.addPrescriptionModal.loadingHistory',
                      'Loading previous prescriptions...',
                    )}
                  </p>
                </div>
              ) : previousPrescriptions.length === 0 ? (
                <EmptyState
                  icon={<AppIcon name="prescriptions" size="lg" />}
                  title={
                    historySearch
                      ? t(
                          'clinicPatients.addPrescriptionModal.noSearchMatch',
                          'No prescriptions match your search.',
                        )
                      : t(
                          'clinicPatients.addPrescriptionModal.noHistoryFound',
                          'No previous prescriptions recorded for this patient.',
                        )
                  }
                  description={
                    historySearch
                      ? t('common.tryAnotherSearch', 'Try a different keyword or clear search.')
                      : t(
                          'clinicPatients.addPrescriptionModal.noHistoryHelp',
                          'This will be the first prescription added to this patient record.',
                        )
                  }
                />
              ) : (
                previousPrescriptions.map((rx) => {
                  const isCopied = copiedRxId === rx.id;
                  const isEditingThis = editingRx?.id === rx.id;
                  return (
                    <div
                      key={rx.id}
                      className={`bg-light-surface border rounded-xl p-3.5 shadow-xs flex flex-col gap-2.5 ${
                        isEditingThis ? 'border-amber-500 ring-1 ring-amber-500/30' : 'border-hairline-border'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <StageBadge variant="violet" size="sm" mono>
                            {rx.prescriptionNumber}
                          </StageBadge>
                          <StageBadge variant="blue" size="sm">
                            <AppIcon name="calendar_today" size="xs" />
                            <span>{formatDate(rx.prescriptionDate)}</span>
                          </StageBadge>
                          {rx.diagnosis && (
                            <StageBadge variant="emerald" size="sm">
                              <span>{rx.diagnosis}</span>
                            </StageBadge>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <Tooltip
                            content={t(
                              'clinicPatients.prescriptionPrint.previewTitle',
                              'Preview / Print',
                            )}
                          >
                            <button
                              type="button"
                              onClick={() => setPrintTarget(rx)}
                              className="ui-btn-icon !w-8 !h-8"
                              aria-label={t(
                                'clinicPatients.prescriptionPrint.previewTitle',
                                'Preview / Print',
                              )}
                            >
                              <AppIcon name="print" size="xs" />
                            </button>
                          </Tooltip>

                          {canWritePrescription && (
                            <>
                              <Tooltip content={t('common.edit', 'Edit')}>
                                <button
                                  type="button"
                                  onClick={() => handleLoadForEdit(rx)}
                                  className="ui-action-well-amber !w-8 !h-8"
                                  aria-label={t('common.edit', 'Edit')}
                                >
                                  <AppIcon name="edit" size="xs" />
                                </button>
                              </Tooltip>

                              <button
                                type="button"
                                onClick={() => handleCopyPrescriptionToForm(rx)}
                                className={`inline-flex items-center gap-1 px-2.5 min-h-[32px] rounded-lg text-label-sm font-semibold transition-colors cursor-pointer border ${
                                  isCopied
                                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                                    : 'bg-sky-500/10 border-sky-500/20 text-sky-700 dark:text-sky-300 hover:bg-sky-500/15'
                                }`}
                              >
                                <AppIcon name={isCopied ? 'check' : 'content_copy'} size="xs" />
                                <span>
                                  {isCopied
                                    ? t('common.copied', 'Copied')
                                    : t(
                                        'clinicPatients.addPrescriptionModal.copyBtn',
                                        'Copy',
                                      )}
                                </span>
                              </button>
                            </>
                          )}

                          {canDeletePrescription && (
                            <Tooltip content={t('common.delete', 'Delete')}>
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(rx)}
                                className="ui-action-well-rose !w-8 !h-8"
                                aria-label={t('common.delete', 'Delete')}
                              >
                                <AppIcon name="delete" size="xs" />
                              </button>
                            </Tooltip>
                          )}
                        </div>
                      </div>

                      {/* Prescribed Items List */}
                      <div className="space-y-1.5">
                        {(rx.items || []).map((item, i) => (
                          <div
                            key={item.id || i}
                            className="bg-light-surface-container-low px-3 py-2 rounded-lg border border-hairline-border text-body-sm space-y-1"
                          >
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                              <span className="font-bold text-light-on-surface">
                                {item.medicineName}
                              </span>
                              <div className="flex items-center gap-1 flex-wrap">
                                {item.dosage && (
                                  <StageBadge variant="blue" size="sm" mono>
                                    {item.dosage}
                                  </StageBadge>
                                )}
                                {item.dosageForm && (
                                  <StageBadge variant="slate" size="sm">
                                    {item.dosageForm}
                                  </StageBadge>
                                )}
                              </div>
                            </div>

                            <div className="text-label-sm text-light-on-surface-variant flex flex-wrap gap-x-2 gap-y-0.5">
                              {item.category && <span>{item.category}</span>}
                              {item.frequency && <span>• {item.frequency}</span>}
                              {item.duration && <span>• {item.duration}</span>}
                              {item.quantity && <span>• Qty: {item.quantity}</span>}
                            </div>

                            {item.instructions && (
                              <div className="text-label-sm text-light-on-surface">
                                <strong>
                                  {t('clinicMedicines.fields.instructions', 'Instructions')}:
                                </strong>{' '}
                                {item.instructions}
                              </div>
                            )}
                            {item.description && (
                              <div className="text-label-sm text-light-on-surface-variant">
                                {item.description}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>

                      {rx.notes && (
                        <div className="text-label-sm text-light-on-surface-variant bg-light-surface-container-low px-2.5 py-1.5 rounded border border-hairline-border whitespace-pre-wrap">
                          {rx.notes}
                        </div>
                      )}

                      <div className="flex items-center justify-between flex-wrap gap-1.5 text-label-sm text-light-on-surface-variant">
                        <span className="inline-flex items-center gap-1">
                          <AppIcon name="person" size="xs" />
                          <span>
                            {rx.doctor?.name
                              ? `Dr. ${rx.doctor.name}`
                              : rx.createdBy?.name || 'Admin'}
                          </span>
                        </span>

                        <span className="inline-flex items-center gap-1 tabular-nums">
                          <AppIcon name="schedule" size="xs" />
                          <span>
                            {t('clinicPatients.addNoteModal.createdOn', 'Created on')}{' '}
                            {formatDate(rx.createdAt)}
                          </span>
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* History Pane Footer: Rule 11 Pagination */}
            {historyTotal > 0 && (
              <div className="px-3.5 py-2 border-t border-hairline-border bg-light-surface shrink-0">
                <Pagination
                  currentPage={historyPage}
                  totalPages={historyTotalPages}
                  totalItems={historyTotal}
                  pageSize={historyLimit}
                  pageSizeOptions={[5, 10, 25, 50]}
                  onPageChange={(p) => setHistoryPage(p)}
                  onPageSizeChange={(sz) => {
                    setHistoryLimit(sz);
                    setHistoryPage(1);
                  }}
                />
              </div>
            )}
          </div>
        </div>
      </ModalShell>

      <PrescriptionPrintModal
        isOpen={Boolean(printTarget)}
        onClose={() => setPrintTarget(null)}
        prescription={printTarget}
        patient={selectedPatient}
      />

      {canDeletePrescription && (
        <DeleteConfirmationModal
          isOpen={Boolean(deleteTarget)}
          onClose={() => !isDeleting && setDeleteTarget(null)}
          onConfirm={handleDeleteConfirm}
          title={t(
            'clinicPatients.profile.prescriptions.deleteTitle',
            'Delete Prescription',
          )}
          entityName={deleteTarget?.prescriptionNumber}
          message={t(
            'clinicPatients.profile.prescriptions.deleteConfirm',
            'Are you sure you want to delete prescription {{rxNumber}}? This action cannot be undone.',
            { rxNumber: deleteTarget?.prescriptionNumber || '' },
          )}
          confirmText={t('common.delete', 'Delete')}
          cancelText={t('common.cancel', 'Cancel')}
          loading={isDeleting}
          zIndex={1300}
        />
      )}
    </>
  );
};
