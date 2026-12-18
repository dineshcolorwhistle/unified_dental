import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { UserRoleBadge } from '../common/UserRoleBadge';
import { VerificationBadge } from '../common/VerificationBadge';
import { useToast } from '../../core/context/ToastContext';
import { useAuth } from '../../core/context/AuthContext';
import { SearchableSelect } from '../common/SearchableSelect';
import { Tooltip } from '../common/Tooltip';
import { DeleteConfirmationModal } from '../common/DeleteConfirmationModal';
import api from '../../services/api';
import {
  workOrderService,
  WorkOrderListItem,
  WorkOrderNoteItem,
  WorkOrderPaymentItem,
  UpdateWorkOrderPayload,
} from '../../services/workOrderService';
import { doctorService, DoctorListItem } from '../../services/doctor.service';
import { paymentMethodService, PaymentMethodItem } from '../../services/paymentMethodService';
import { formatDateTime } from '../../core/utils/dateUtils';
import {
  ModalShell,
  BentoCard,
  IconWell,
  SegmentedTabs,
  StageBadge,
  AlertBanner,
  AppIcon,
  type StageVariant,
} from '../ui';

export interface ProcessEditItem {
  id?: string;
  tempId: string;
  processId?: string;
  processName: string;
  processType: 'PRODUCTION' | 'INTERNAL_VERIFICATION' | 'EXTERNAL_VERIFICATION';
  technicianId?: string;
  technicianName?: string;
  doctorId?: string;
  sequence: number;
  isVerification: boolean;
  status: 'NOT_STARTED' | 'IN_PROGRESS' | 'PAUSED' | 'COMPLETED' | 'FAILED' | 'CANCELLED';
  reworkCount?: number;
  reworkActive?: boolean;
}

interface EditWorkOrderModalProps {
  workOrder: WorkOrderListItem | null;
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  initialTab?: 1 | 2 | 3;
  reworkMode?: boolean;
  reworkVerificationProcessId?: string | null;
  reworkProcessStageName?: string;
  initialReworkNotes?: string;
}

export const EditWorkOrderModal: React.FC<EditWorkOrderModalProps> = ({
  workOrder,
  isOpen,
  onClose,
  onSuccess,
  initialTab,
  reworkMode = false,
  reworkVerificationProcessId,
  reworkProcessStageName,
  initialReworkNotes = '',
}) => {
  const { t } = useTranslation();
  const { toast } = useToast();
  const { user, isTenantAdmin, isLabAdmin } = useAuth();
  const isAdmin = Boolean(isTenantAdmin || isLabAdmin || user?.isSuperAdmin);

  // Active Tab: 1 (Order Details), 2 (Process Steps), 3 (Payments)
  const [activeTab, setActiveTab] = useState<1 | 2 | 3>(reworkMode ? 2 : (initialTab || 1));
  const [reworkSelectedProcessIds, setReworkSelectedProcessIds] = useState<string[]>([]);
  const [reworkNotes, setReworkNotes] = useState<string>(initialReworkNotes);

  // Fresh data & Reference data
  const [loadingFresh, setLoadingFresh] = useState(false);
  const [loadingRefs, setLoadingRefs] = useState(false);
  const [doctors, setDoctors] = useState<DoctorListItem[]>([]);
  const [prosthesisTypes, setProsthesisTypes] = useState<any[]>([]);
  const [technicians, setTechnicians] = useState<Array<{ id: string; name: string; designation?: string }>>([]);
  const [labAdmins, setLabAdmins] = useState<Array<{ id: string; name: string; designation?: string }>>([]);
  const [availableProcesses, setAvailableProcesses] = useState<any[]>([]);

  // Tab 1: Order Details
  const [doctorId, setDoctorId] = useState('');
  const [patient, setPatient] = useState('');
  const [fileNumber, setFileNumber] = useState('');
  const [boxNumber, setBoxNumber] = useState('');
  const [deliveryDate, setDeliveryDate] = useState('');
  const [prosthesisTypeId, setProsthesisTypeId] = useState('');
  const [specification, setSpecification] = useState('');
  const [color, setColor] = useState('');

  // Tab 1: Notes History & Add Note Accordion
  const [notesList, setNotesList] = useState<WorkOrderNoteItem[]>([]);
  const [isNotesAccordionOpen, setIsNotesAccordionOpen] = useState(true);
  const [newNoteText, setNewNoteText] = useState('');
  const [addingNote, setAddingNote] = useState(false);
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [editingNoteText, setEditingNoteText] = useState('');
  const [savingNoteId, setSavingNoteId] = useState<string | null>(null);
  const [noteToDelete, setNoteToDelete] = useState<WorkOrderNoteItem | null>(null);
  const [deletingNote, setDeletingNote] = useState(false);

  // Tab 2: Process Steps
  const [processList, setProcessList] = useState<ProcessEditItem[]>([]);
  const [showAddProcess, setShowAddProcess] = useState(false);
  const [newProcessId, setNewProcessId] = useState('');
  const [newProcessTechnicianId, setNewProcessTechnicianId] = useState('');

  // Tab 3: Payments
  const [totalQuote, setTotalQuote] = useState('0');
  const [paymentsList, setPaymentsList] = useState<WorkOrderPaymentItem[]>([]);
  const [availablePaymentMethods, setAvailablePaymentMethods] = useState<PaymentMethodItem[]>([]);
  const [paymentReferences, setPaymentReferences] = useState<string[]>([]);
  const [refInput, setRefInput] = useState('');

  // Tab 3: Add Payment popup modal
  const [isRecordPaymentOpen, setIsRecordPaymentOpen] = useState(false);
  const [recordPaymentAmount, setRecordPaymentAmount] = useState('');
  const [recordPaymentMethod, setRecordPaymentMethod] = useState('');
  const [recordPaymentNotes, setRecordPaymentNotes] = useState('');
  const [recordPaymentReference, setRecordPaymentReference] = useState('');
  const [submittingRecordPayment, setSubmittingRecordPayment] = useState(false);

  // Refs for scrolling to Add Process card
  const addProcessCardRef = useRef<HTMLDivElement>(null);
  const modalBodyRef = useRef<HTMLDivElement>(null);

  // Submission & Confirmation modal
  const [submitting, setSubmitting] = useState(false);
  const [submittingAction, setSubmittingAction] = useState<'save' | 'saveAndAssign' | null>(null);
  const [showConfirmAssignModal, setShowConfirmAssignModal] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  // Determine current active / ongoing process index in the sequential workflow:
  // 1. Any process explicitly IN_PROGRESS
  // 2. Any process explicitly PAUSED (if none IN_PROGRESS)
  // 3. The first incomplete process (NOT_STARTED / awaiting execution)
  const currentProcessIndex = useMemo(() => {
    if (workOrder?.status === 'COMPLETED' || workOrder?.status === 'CANCELLED') {
      return -1;
    }
    const inProgressIdx = processList.findIndex((p) => p.status === 'IN_PROGRESS');
    if (inProgressIdx !== -1) return inProgressIdx;

    const pausedIdx = processList.findIndex((p) => p.status === 'PAUSED');
    if (pausedIdx !== -1) return pausedIdx;

    const incompleteIdx = processList.findIndex(
      (p) => !p.status || (p.status !== 'COMPLETED' && p.status !== 'FAILED' && p.status !== 'CANCELLED')
    );
    return incompleteIdx;
  }, [processList, workOrder?.status]);

  // Fetch fresh Work Order data and reference data when modal opens
  useEffect(() => {
    if (isOpen && workOrder) {
      setActiveTab(reworkMode ? 2 : (initialTab || 1));
      setReworkSelectedProcessIds([]);
      setReworkNotes(initialReworkNotes || '');
      setErrors({});
      setShowAddProcess(false);
      setNewProcessId('');
      setNewProcessTechnicianId('');
      setNewNoteText('');
      setIsRecordPaymentOpen(false);
      setRecordPaymentAmount('');
      setRecordPaymentMethod('');
      setRecordPaymentNotes('');
      setRecordPaymentReference('');
      loadInitialData(workOrder);
    }
  }, [isOpen, workOrder?.id, reworkMode, initialTab]);

  const loadInitialData = async (wo: WorkOrderListItem) => {
    // Populate immediately with provided workOrder prop
    populateForm(wo);

    try {
      setLoadingFresh(true);
      const [freshWo, doctorsRes, ptRes, techRes, adminRes, procRes, pmRes] = await Promise.all([
        workOrderService.getById(wo.id).catch(() => wo),
        doctorService.getAll({ branchId: wo.branchId || undefined }).catch(() => []),
        api.get('/lab/prosthesis-types', { params: wo.branchId ? { branchId: wo.branchId } : undefined }).catch(() => ({ data: [] })),
        api.get('/lab/users/technicians', { params: wo.branchId ? { branchId: wo.branchId } : undefined }).catch(() => ({ data: [] })),
        api.get('/lab/users/admin', { params: wo.branchId ? { branchId: wo.branchId } : undefined }).catch(() => ({ data: [] })),
        api.get('/lab/processes', { params: wo.branchId ? { branchId: wo.branchId } : undefined }).catch(() => ({ data: [] })),
        paymentMethodService.getAll({ branchId: wo.branchId || undefined, activeOnly: true }).catch(() => []),
      ]);

      const activeDocs = Array.isArray(doctorsRes) ? doctorsRes.filter((d) => d.isActive) : [];
      setDoctors(activeDocs);

      const rawPt = Array.isArray(ptRes.data) ? ptRes.data : (ptRes.data as any)?.data || [];
      setProsthesisTypes(rawPt);

      const rawTechs = Array.isArray(techRes.data) ? techRes.data : (techRes.data as any)?.data || [];
      setTechnicians(
        rawTechs.map((tech: any) => ({
          id: tech.user?.id || tech.id,
          name: tech.user?.name || tech.name || 'Technician',
          designation: tech.roles?.[0] || tech.role || tech.designation || undefined,
        }))
      );

      const rawAdmins = Array.isArray(adminRes.data) ? adminRes.data : (adminRes.data as any)?.data || [];
      const parsedAdmins = rawAdmins.map((admin: any) => ({
        id: admin.user?.id || admin.id,
        name: admin.user?.name || admin.name || 'Lab Admin',
        designation: admin.role || admin.roles?.[0] || admin.designation || undefined,
      }));
      setLabAdmins(parsedAdmins);

      populateForm(freshWo, parsedAdmins);
      setPaymentsList((freshWo.payments as WorkOrderPaymentItem[]) || []);
      setAvailablePaymentMethods(Array.isArray(pmRes) ? pmRes : []);

      const rawProcs = Array.isArray(procRes.data) ? procRes.data : (procRes.data as any)?.data || [];
      setAvailableProcesses(rawProcs);
    } catch (err) {
      console.error('Failed to load work order details or references', err);
    } finally {
      setLoadingFresh(false);
    }
  };

  const populateForm = (wo: WorkOrderListItem, adminsList?: Array<{ id: string; name: string }>) => {
    const effectiveAdmins = adminsList && adminsList.length > 0 ? adminsList : labAdmins;
    setDoctorId(wo.doctorId || '');
    setPatient(wo.patient || '');
    setFileNumber(wo.fileNumber || '');
    setBoxNumber(wo.boxNumber || '');
    setDeliveryDate(wo.deliveryDate ? wo.deliveryDate.split('T')[0] : '');
    setProsthesisTypeId(wo.prosthesisTypeId || '');
    setSpecification(wo.specification || '');
    setColor(wo.color || '');

    setTotalQuote(
      wo.totalQuote !== null && wo.totalQuote !== undefined ? String(wo.totalQuote) : '0'
    );
    setPaymentsList((wo.payments as WorkOrderPaymentItem[]) || []);
    setPaymentReferences(Array.isArray(wo.paymentReferenceNumbers) ? [...wo.paymentReferenceNumbers] : []);

    // Notes
    setNotesList((wo.notesHistory as WorkOrderNoteItem[]) || []);

    // Processes
    if (Array.isArray(wo.processes)) {
      const mapped: ProcessEditItem[] = wo.processes.map((p: any, idx: number) => {
        const isExt =
          p.processType === 'EXTERNAL_VERIFICATION' ||
          p.processName?.toLowerCase().includes('external') ||
          p.processName?.toLowerCase().includes('doctor');
        const isInt =
          p.processType === 'INTERNAL_VERIFICATION' ||
          p.processName?.toLowerCase().includes('internal');

        let techId = p.technicianId || undefined;
        let docId = p.doctorId || undefined;
        if (isExt && !docId) {
          docId = wo.doctorId || doctorId || undefined;
        } else if (isInt && !techId && effectiveAdmins.length > 0) {
          techId = effectiveAdmins[0].id;
        }

        return {
          id: p.id,
          tempId: p.id || `proc-${idx}-${Date.now()}`,
          processId: p.processId || undefined,
          processName: p.processName || '',
          processType: p.processType || (isExt ? 'EXTERNAL_VERIFICATION' : isInt ? 'INTERNAL_VERIFICATION' : 'PRODUCTION'),
          technicianId: techId,
          technicianName: p.technician?.name || undefined,
          doctorId: docId,
          sequence: p.sequence !== undefined ? p.sequence : idx,
          isVerification: Boolean(p.isVerification || isExt || isInt),
          status: p.status || 'NOT_STARTED',
          reworkCount: p.reworkCount || 0,
          reworkActive: Boolean(p.reworkActive),
        };
      });
      mapped.sort((a, b) => a.sequence - b.sequence);
      setProcessList(mapped);
    } else {
      setProcessList([]);
    }
  };

  if (!isOpen || !workOrder) return null;

  const isCompletedOrder = workOrder?.status === 'COMPLETED';

  // Balance & Received calculation
  const totalQuoteNum = parseFloat(totalQuote) || 0;
  const totalReceivedNum = paymentsList.length > 0
    ? paymentsList.filter((p) => p.status === 'SETTLED').reduce((sum, p) => sum + Number(p.amount || 0), 0)
    : (Number(workOrder?.initialPayment) || 0);
  const balanceDue = Math.max(0, totalQuoteNum - totalReceivedNum);

  // Payment Status
  let paymentStatusKey = 'statusPending';
  let paymentStatusVariant: StageVariant = 'slate';
  if (totalReceivedNum >= totalQuoteNum && totalQuoteNum > 0) {
    paymentStatusKey = 'statusPaid';
    paymentStatusVariant = 'emerald';
  } else if (totalReceivedNum > 0) {
    paymentStatusKey = 'statusPartiallyPaid';
    paymentStatusVariant = 'amber';
  }

  // Options
  const doctorOptions = doctors.map((d) => ({
    value: d.id,
    label: d.clinicName ? `${d.name} (${d.clinicName})` : d.name,
    badge: d.type === 'LOCAL' ? t('labDoctors.typeLocal', 'Local') : t('labDoctors.typeIntegrated', 'Integrated'),
  }));

  const prosthesisTypeOptions = prosthesisTypes.map((pt) => ({
    value: pt.id,
    label: pt.name,
    description: pt.price ? `$${Number(pt.price).toFixed(2)}` : undefined,
  }));

  const paymentMethodSelectOptions = availablePaymentMethods.map((m) => ({
    value: m.name,
    label: m.name,
  }));

  // Options for Production steps: All Technicians + All Lab Admins (with visual role identities)
  const productionOptions = (() => {
    const list: any[] = [];
    const seen = new Set<string>();

    technicians.forEach((tech) => {
      if (!seen.has(tech.id)) {
        seen.add(tech.id);
        list.push({
          value: tech.id,
          label: tech.name,
          group: t('roles.groups.technicians', 'Technicians'),
          badge: t('roles.technician', 'Technician'),
          badgeBg: 'rgba(37, 99, 235, 0.12)',
          badgeColor: '#2563eb',
          icon: <AppIcon name="build" size="sm" className="text-light-primary shrink-0" />,
        });
      }
    });

    labAdmins.forEach((admin) => {
      if (!seen.has(admin.id)) {
        seen.add(admin.id);
        list.push({
          value: admin.id,
          label: admin.name,
          group: t('roles.groups.administrators', 'Lab Administrators'),
          badge: t('roles.labAdmin', 'Lab Admin'),
          badgeBg: 'rgba(124, 58, 237, 0.12)',
          badgeColor: '#7c3aed',
          icon: <AppIcon name="verified_user" size="sm" className="text-light-secondary shrink-0" />,
        });
      }
    });

    return list;
  })();

  // Options for Internal Verification steps: All Lab Admins only
  const internalVerificationOptions = labAdmins.map((admin) => ({
    value: admin.id,
    label: admin.name,
    group: t('roles.groups.administrators', 'Lab Administrators'),
    badge: t('roles.labAdmin', 'Lab Admin'),
    badgeBg: 'rgba(124, 58, 237, 0.12)',
    badgeColor: '#7c3aed',
    icon: <AppIcon name="verified_user" size="sm" className="text-light-secondary shrink-0" />,
  }));

  // Combined options (Technicians + Lab Admins) for initial Add Step state
  const allAssigneeOptions = productionOptions;

  const availableProcessOptions = availableProcesses.map((p) => ({
    value: p.id,
    label: p.name,
    badge:
      p.type === 'EXTERNAL_VERIFICATION'
        ? t('labProcesses.types.EXTERNAL_VERIFICATION', 'External Verification')
        : p.type === 'INTERNAL_VERIFICATION'
        ? t('labProcesses.types.INTERNAL_VERIFICATION', 'Internal Verification')
        : t('labProcesses.types.PRODUCTION', 'Production'),
  }));

  const selectedDoctor = doctors.find((d) => d.id === doctorId);

  // Tab validation
  const validateTab1 = (): boolean => {
    const errs: Record<string, string> = {};
    if (!patient.trim()) errs.patient = t('workOrders.validation.patientRequired', 'Patient name is required');
    if (!specification.trim()) errs.specification = t('workOrders.validation.specRequired', 'Clinical specification is required');
    if (!color.trim()) errs.color = t('workOrders.validation.colorRequired', 'Color / shade is required');
    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  // Process steps mutations - technician dropdown is editable ONLY when status is Not Started
  const updateProcessTechnician = (index: number, techId: string) => {
    setProcessList((prev) => {
      const copy = [...prev];
      const step = copy[index];
      const isNotStarted = !step?.status || step.status === 'NOT_STARTED';
      if (!isNotStarted) {
        return prev;
      }
      copy[index] = { ...step, technicianId: techId || undefined };
      return copy;
    });
  };

  const updateProcessStatus = (index: number, newStatus: ProcessEditItem['status']) => {
    if (isCreatedStatus) {
      toast.error(t('workOrders.editModal.statusLockedInCreated', 'Process status cannot be changed when Work Order is in Created status'));
      return;
    }
    if (index > 0) {
      const prevStep = processList[index - 1];
      if (prevStep.status !== 'COMPLETED' && prevStep.status !== 'FAILED') {
        toast.error(t('workOrders.editModal.statusLockedPrevIncomplete', 'Previous process must be Completed or Failed before changing status'));
        return;
      }
    }
    setProcessList((prev) => {
      const copy = [...prev];
      copy[index] = { ...copy[index], status: newStatus };
      return copy;
    });
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!workOrder) return;
    const amountVal = parseFloat(recordPaymentAmount);
    if (isNaN(amountVal) || amountVal <= 0) {
      toast.error(t('workOrders.viewModal.paymentTab.invalidAmount', { defaultValue: 'Please enter a valid positive payment amount.' }));
      return;
    }

    setSubmittingRecordPayment(true);
    try {
      const updated = await workOrderService.recordPayment(workOrder.id, {
        amount: amountVal,
        paymentMethod: recordPaymentMethod.trim() || undefined,
        notes: recordPaymentNotes.trim() || undefined,
        reference: recordPaymentReference.trim() || undefined,
      });
      setPaymentsList((updated.payments as WorkOrderPaymentItem[]) || []);
      if (recordPaymentReference.trim() && !paymentReferences.includes(recordPaymentReference.trim())) {
        setPaymentReferences((prev) => [...prev, recordPaymentReference.trim()]);
      }
      setIsRecordPaymentOpen(false);
      setRecordPaymentAmount('');
      setRecordPaymentMethod('');
      setRecordPaymentNotes('');
      setRecordPaymentReference('');
      toast.success(t('workOrders.viewModal.paymentTab.recordSuccess', 'Payment recorded successfully.'));
    } catch (err: any) {
      toast.error(err?.response?.data?.message || t('workOrders.viewModal.paymentTab.recordFailed', 'Failed to record payment.'));
    } finally {
      setSubmittingRecordPayment(false);
    }
  };

  const removeProcess = (index: number) => {
    const step = processList[index];
    if (step.status && step.status !== 'NOT_STARTED') {
      toast.error(t('workOrders.editModal.cannotDeleteStarted', 'Cannot delete a process that has already started'));
      return;
    }
    setProcessList((prev) => {
      const copy = prev.filter((_, i) => i !== index);
      return copy.map((p, idx) => ({ ...p, sequence: idx }));
    });
  };

  const moveProcess = (index: number, direction: 'up' | 'down') => {
    const targetIdx = direction === 'up' ? index - 1 : index + 1;
    if (targetIdx < 0 || targetIdx >= processList.length) return;

    // Both steps should be NOT_STARTED to reorder
    if (
      (processList[index].status && processList[index].status !== 'NOT_STARTED') ||
      (processList[targetIdx].status && processList[targetIdx].status !== 'NOT_STARTED')
    ) {
      toast.error(t('workOrders.editModal.cannotReorderStarted', 'Cannot reorder steps that have already started'));
      return;
    }

    setProcessList((prev) => {
      const copy = [...prev];
      const temp = copy[index];
      copy[index] = copy[targetIdx];
      copy[targetIdx] = temp;
      return copy.map((p, idx) => ({ ...p, sequence: idx }));
    });
  };

  const handleOpenAddProcess = () => {
    setShowAddProcess(true);
    setTimeout(() => {
      addProcessCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }, 60);
  };

  const handleSelectNewProcess = (procId: string) => {
    setNewProcessId(procId);
    if (!procId) {
      setNewProcessTechnicianId('');
      return;
    }

    const proc = availableProcesses.find((p) => p.id === procId);
    if (!proc) return;

    const isExt = proc.type === 'EXTERNAL_VERIFICATION' || proc.name?.toLowerCase().includes('external');
    const isInt = proc.type === 'INTERNAL_VERIFICATION' || proc.name?.toLowerCase().includes('internal');

    if (isExt) {
      setNewProcessTechnicianId('');
    } else if (isInt) {
      if (proc.defaultTechnicianId && labAdmins.some((a) => a.id === proc.defaultTechnicianId)) {
        setNewProcessTechnicianId(proc.defaultTechnicianId);
      } else if (labAdmins.length > 0) {
        setNewProcessTechnicianId(labAdmins[0].id);
      } else {
        setNewProcessTechnicianId('');
      }
    } else {
      if (
        proc.defaultTechnicianId &&
        (technicians.some((t) => t.id === proc.defaultTechnicianId) ||
          labAdmins.some((a) => a.id === proc.defaultTechnicianId))
      ) {
        setNewProcessTechnicianId(proc.defaultTechnicianId);
      } else {
        setNewProcessTechnicianId('');
      }
    }
  };

  const handleAddProcess = () => {
    if (!newProcessId) {
      toast.error(t('workOrders.validation.selectProcessToAdd', 'Please select a process to add'));
      return;
    }

    const template = availableProcesses.find((p) => p.id === newProcessId);
    if (!template) return;

    const isExt = template.type === 'EXTERNAL_VERIFICATION' || template.name?.toLowerCase().includes('external');
    const isInt = template.type === 'INTERNAL_VERIFICATION' || template.name?.toLowerCase().includes('internal');

    const newItem: ProcessEditItem = {
      tempId: `new-${Date.now()}`,
      processId: template.id,
      processName: template.name,
      processType: isExt ? 'EXTERNAL_VERIFICATION' : isInt ? 'INTERNAL_VERIFICATION' : 'PRODUCTION',
      technicianId: isExt ? undefined : (newProcessTechnicianId || undefined),
      doctorId: isExt ? (doctorId || undefined) : undefined,
      sequence: processList.length,
      isVerification: isExt || isInt,
      status: 'NOT_STARTED',
    };

    setProcessList((prev) => [...prev, newItem]);
    setNewProcessId('');
    setNewProcessTechnicianId('');
    setShowAddProcess(false);
    setTimeout(() => {
      modalBodyRef.current?.scrollTo({ top: modalBodyRef.current.scrollHeight, behavior: 'smooth' });
    }, 80);
  };

  // Payment Reference Numbers
  const handleAddReference = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const val = refInput.trim();
    if (!val) return;
    if (paymentReferences.includes(val)) {
      toast.error(t('workOrders.paymentRefExists', 'Reference already added'));
      return;
    }
    setPaymentReferences((prev) => [...prev, val]);
    setRefInput('');
  };

  const handleRemoveReference = (ref: string) => {
    setPaymentReferences((prev) => prev.filter((r) => r !== ref));
  };

  // Note posting in Accordion
  const handlePostNote = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = newNoteText.trim();
    if (!text) return;

    setAddingNote(true);
    try {
      const created = await workOrderService.addNote(workOrder.id, text);
      setNotesList((prev) => [created, ...prev]);
      setNewNoteText('');
      toast.success(t('workOrders.editModal.addNoteSuccess', 'Note added successfully.'));
    } catch (err: any) {
      console.error('Failed to add note', err);
      toast.error(err?.response?.data?.message || t('workOrders.editModal.addNoteFailed', 'Failed to add note.'));
    } finally {
      setAddingNote(false);
    }
  };

  // Note editing & deleting handlers
  const handleStartEditNote = (item: WorkOrderNoteItem) => {
    setEditingNoteId(item.id);
    setEditingNoteText(item.note);
  };

  const handleCancelEditNote = () => {
    setEditingNoteId(null);
    setEditingNoteText('');
  };

  const handleSaveEditNote = async (noteId: string) => {
    const text = editingNoteText.trim();
    if (!text) return;

    setSavingNoteId(noteId);
    try {
      const updated = await workOrderService.updateNote(workOrder.id, noteId, text);
      setNotesList((prev) =>
        prev.map((n) => (n.id === noteId ? { ...n, note: updated.note } : n))
      );
      setEditingNoteId(null);
      setEditingNoteText('');
      toast.success(t('workOrders.editModal.updateNoteSuccess', 'Note updated successfully.'));
    } catch (err: any) {
      console.error('Failed to update note', err);
      toast.error(err?.response?.data?.message || t('workOrders.editModal.updateNoteFailed', 'Failed to update note.'));
    } finally {
      setSavingNoteId(null);
    }
  };

  const handleConfirmDeleteNote = async () => {
    if (!noteToDelete) return;
    setDeletingNote(true);
    try {
      await workOrderService.deleteNote(workOrder.id, noteToDelete.id);
      setNotesList((prev) => prev.filter((n) => n.id !== noteToDelete.id));
      setNoteToDelete(null);
      toast.success(t('workOrders.editModal.deleteNoteSuccess', 'Note deleted successfully.'));
    } finally {
      setDeletingNote(false);
    }
  };

  // Rework submission handler
  const handleInitiateRework = async () => {
    if (reworkSelectedProcessIds.length === 0) {
      toast.error(t('rework.selectAtLeastOne', 'Please select at least one step for rework.'));
      return;
    }
    setSubmitting(true);
    try {
      await workOrderService.initiateRework(workOrder.id, {
        processIds: reworkSelectedProcessIds,
        verificationProcessId: reworkVerificationProcessId || undefined,
        notes: reworkNotes.trim() || undefined,
      });
      toast.success(t('rework.initiateSuccess', 'Rework initiated successfully.'));
      onSuccess();
      onClose();
    } catch (err: any) {
      console.error('Failed to initiate rework', err);
      toast.error(err?.response?.data?.message || t('rework.initiateFailed', 'Failed to initiate rework.'));
    } finally {
      setSubmitting(false);
    }
  };

  // Submission handler
  const handleSubmit = async (action: 'save' | 'saveAndAssign') => {
    if (isCompletedOrder) {
      toast.error(t('workOrders.editModal.cannotEditCompleted', 'Completed Work Orders cannot be edited (view only).'));
      return;
    }

    if (!validateTab1()) {
      setActiveTab(1);
      return;
    }

    if (processList.length === 0) {
      toast.error(t('workOrders.validation.atLeastOneProcess', 'At least one process step is required'));
      setActiveTab(2);
      return;
    }

    if (action === 'saveAndAssign') {
      const unassignedStep = processList.find((step) => {
        const isExt =
          step.processType === 'EXTERNAL_VERIFICATION' ||
          step.processName?.toLowerCase().includes('external');
        if (isExt) {
          return !step.doctorId && !doctorId && !workOrder?.doctorId;
        }
        return !step.technicianId;
      });

      if (unassignedStep) {
        toast.error(
          t(
            'workOrders.validation.allStepsMustHaveAssignee',
            'All process steps must have an assigned technician or administrator before activating the Work Order.',
          ),
        );
        setActiveTab(2);
        return;
      }

      setShowConfirmAssignModal(true);
      return;
    }

    await executeSubmit('save');
  };

  const executeSubmit = async (action: 'save' | 'saveAndAssign') => {
    setSubmitting(true);
    setSubmittingAction(action);

    try {
      const payload: UpdateWorkOrderPayload = {
        doctorId,
        patient: patient.trim() || undefined,
        fileNumber: fileNumber.trim() || undefined,
        boxNumber: boxNumber.trim() || undefined,
        deliveryDate: deliveryDate || undefined,
        prosthesisTypeId,
        specification: specification.trim(),
        color: color.trim(),
        totalQuote: totalQuote !== '' && !isNaN(Number(totalQuote)) ? Number(totalQuote) : 0,
        initialPayment: totalReceivedNum,
        paymentReferenceNumbers: paymentReferences,
        action,
        processes: processList.map((p, idx) => ({
          id: p.id,
          processName: p.processName,
          processId: p.processId,
          processType: p.processType,
          technicianId: p.processType === 'EXTERNAL_VERIFICATION' ? undefined : (p.technicianId || undefined),
          doctorId: p.processType === 'EXTERNAL_VERIFICATION' ? (doctorId || undefined) : undefined,
          sequence: idx,
          isVerification: p.isVerification,
          status: p.status,
        })),
      };

      await workOrderService.update(workOrder.id, payload);
      toast.success(
        action === 'saveAndAssign'
          ? t('workOrders.editModal.updateAndAssignSuccess', { folio: workOrder.folioNumber })
          : t('workOrders.editModal.updateSuccess', { folio: workOrder.folioNumber })
      );
      setShowConfirmAssignModal(false);
      onSuccess();
      onClose();
    } catch (err: any) {
      console.error('Failed to update work order', err);
      const msg = err?.response?.data?.message || t('workOrders.editModal.updateFailed', 'Failed to update work order.');
      toast.error(msg);
    } finally {
      setSubmitting(false);
      setSubmittingAction(null);
    }
  };

  const isCreatedStatus = workOrder?.status === 'CREATED';

  const getProcessStageVariant = (status: string): StageVariant => {
    switch (status) {
      case 'IN_PROGRESS':
        return 'blue';
      case 'PAUSED':
        return 'amber';
      case 'COMPLETED':
        return 'emerald';
      case 'FAILED':
      case 'CANCELLED':
        return 'rose';
      default:
        return 'slate';
    }
  };

  const getWorkOrderStatusMeta = (
    status: string,
  ): { label: string; variant: StageVariant } => {
    switch (status) {
      case 'CREATED':
        return { label: t('enums.workOrderStatus.CREATED', 'Created'), variant: 'slate' };
      case 'ASSIGNED':
        return { label: t('enums.workOrderStatus.ASSIGNED', 'Assigned'), variant: 'blue' };
      case 'IN_PROGRESS':
        return { label: t('enums.workOrderStatus.IN_PROGRESS', 'In Progress'), variant: 'amber' };
      case 'INTERNAL_VERIFICATION':
        return {
          label: t('enums.workOrderStatus.INTERNAL_VERIFICATION', 'Internal Verification'),
          variant: 'violet',
        };
      case 'EXTERNAL_VERIFICATION':
        return {
          label: t('enums.workOrderStatus.EXTERNAL_VERIFICATION', 'External Verification'),
          variant: 'violet',
        };
      case 'COMPLETED':
        return { label: t('enums.workOrderStatus.COMPLETED', 'Completed'), variant: 'emerald' };
      case 'FAILED':
        return { label: t('enums.workOrderStatus.FAILED', 'Failed'), variant: 'rose' };
      case 'CANCELLED':
        return { label: t('enums.workOrderStatus.CANCELLED', 'Cancelled'), variant: 'rose' };
      default:
        return { label: status, variant: 'slate' };
    }
  };

  const renderStatusBadge = (status: string) => (
    <Tooltip
      content={t(
        'workOrders.editModal.processStatusReadOnly',
        'Process status is view-only and managed by technicians/verification workflow',
      )}
    >
      <div className="shrink-0">
        <StageBadge variant={getProcessStageVariant(status)} showDot size="sm">
          {t(`enums.processStatus.${status}`, status.replace('_', ' '))}
        </StageBadge>
      </div>
    </Tooltip>
  );

  const woStatusMeta = getWorkOrderStatusMeta(workOrder.status);

  return (
    <>
      <ModalShell
        isOpen={isOpen}
        onClose={onClose}
        title={t('workOrders.editModal.titleWithFolio', {
          folio: workOrder.folioNumber?.replace(/^#/, '') || '',
          defaultValue: `#${workOrder.folioNumber?.replace(/^#/, '')} – Edit`,
        })}
        subtitle={t('workOrders.editModal.subtitle', 'Edit existing dental lab work order details')}
        icon="edit_note"
        iconVariant="blue"
        size="2xl"
        zIndex={1060}
        disableClose={submitting}
        headerBadge={
          <div className="flex flex-wrap items-center gap-1.5">
            {workOrder.repetitionActive && (
              <StageBadge variant="violet" size="sm">
                <span className="inline-flex items-center gap-1">
                  <AppIcon name="repeat" size="sm" />
                  {t('repetition.activeAlertTitle', {
                    count: workOrder.repetitionCount || 1,
                    defaultValue: `Repetition Active (Cycle #${workOrder.repetitionCount || 1})`,
                  })}
                </span>
              </StageBadge>
            )}
            {!workOrder.repetitionActive && (workOrder.repetitionCount || 0) > 0 && (
              <StageBadge variant="violet" size="sm">
                <span className="inline-flex items-center gap-1">
                  <AppIcon name="repeat" size="sm" />
                  {t('repetition.repeatedBadge', {
                    count: workOrder.repetitionCount,
                    defaultValue: `Repeated (${workOrder.repetitionCount}x)`,
                  })}
                </span>
              </StageBadge>
            )}
            <Tooltip
              content={t(
                'workOrders.statusCalculatedTooltip',
                'Work Order status derived from process workflow',
              )}
            >
              <span className="inline-block">
                <StageBadge variant={woStatusMeta.variant} showDot size="sm">
                  {woStatusMeta.label}
                </StageBadge>
              </span>
            </Tooltip>
          </div>
        }
        bodyClassName="!p-0 !overflow-hidden flex flex-col min-h-0"
        footer={
          <div className="w-full flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2.5">
            <button
              type="button"
              className="ui-btn-secondary w-full sm:w-auto !min-h-[42px] sm:!min-h-[38px]"
              onClick={() => {
                if (activeTab > 1) {
                  setActiveTab((prev) => (prev - 1) as 1 | 2);
                } else {
                  onClose();
                }
              }}
              disabled={submitting}
            >
              {activeTab > 1
                ? t('workOrders.editModal.backBtn', 'Back')
                : t('common.cancel', 'Cancel')}
            </button>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full sm:w-auto">
              {reworkMode ? (
                <button
                  type="button"
                  onClick={handleInitiateRework}
                  disabled={submitting || reworkSelectedProcessIds.length === 0}
                  className="inline-flex items-center justify-center gap-2 min-h-[42px] sm:min-h-[38px] px-4 py-2 rounded-md bg-light-error text-white font-label text-label-lg font-semibold hover:opacity-90 disabled:opacity-50 transition-opacity w-full sm:w-auto"
                >
                  <AppIcon
                    name={submitting ? 'progress_activity' : 'rotate_left'}
                    size="md"
                    className={submitting ? 'animate-spin' : ''}
                  />
                  <span>
                    {t('rework.initiateBtn', 'Initiate Rework')} (
                    {reworkSelectedProcessIds.length})
                  </span>
                </button>
              ) : isCreatedStatus ? (
                <>
                  <button
                    type="button"
                    onClick={() => handleSubmit('save')}
                    className="ui-btn-secondary w-full sm:w-auto !min-h-[42px] sm:!min-h-[38px]"
                    disabled={submitting || isCompletedOrder}
                  >
                    {submitting && submittingAction === 'save' ? (
                      <AppIcon name="progress_activity" size="md" className="animate-spin" />
                    ) : (
                      <span>{t('workOrders.editModal.save', 'Save')}</span>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => handleSubmit('saveAndAssign')}
                    className="ui-btn-primary w-full sm:w-auto !min-h-[42px] sm:!min-h-[38px]"
                    disabled={submitting || isCompletedOrder}
                  >
                    {submitting && submittingAction === 'saveAndAssign' ? (
                      <AppIcon name="progress_activity" size="md" className="animate-spin" />
                    ) : (
                      <>
                        <AppIcon name="verified_user" size="md" />
                        <span>{t('workOrders.editModal.saveAndAssign', 'Save & Assign')}</span>
                      </>
                    )}
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => handleSubmit('save')}
                  className="ui-btn-primary w-full sm:w-auto !min-h-[42px] sm:!min-h-[38px]"
                  disabled={submitting || isCompletedOrder}
                >
                  {submitting ? (
                    <AppIcon name="progress_activity" size="md" className="animate-spin" />
                  ) : (
                    <>
                      <AppIcon name="save" size="md" />
                      <span>{t('workOrders.editModal.saveChanges', 'Save Changes')}</span>
                    </>
                  )}
                </button>
              )}
            </div>
          </div>
        }
      >
        {/* Tab Navigation */}
        <div className="px-4 sm:px-6 py-2.5 border-b border-hairline-border bg-light-surface-container-low shrink-0">
          <SegmentedTabs<'1' | '2' | '3'>
            value={String(activeTab) as '1' | '2' | '3'}
            onChange={(next) => setActiveTab(Number(next) as 1 | 2 | 3)}
            ariaLabel={t('workOrders.tabs.orderDetails', '1. Order Details')}
            items={[
              {
                key: '1',
                label: t('workOrders.tabs.orderDetails', '1. Order Details'),
              },
              {
                key: '2',
                label: t('workOrders.tabs.processSteps', '2. Process Steps'),
                count: processList.length,
                countVariant: 'blue',
              },
              {
                key: '3',
                label: t('workOrders.tabs.payments', '3. Payments'),
              },
            ]}
          />
        </div>

        {/* Modal Scrollable Inner Body */}
        <div
          ref={modalBodyRef}
          className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-6 py-5 bg-light-background/70 dark:bg-[#091020]/60 bento-thin-scroll flex flex-col gap-5"
        >
          {loadingFresh ? (
            <div className="flex flex-col items-center justify-center py-14 gap-3 text-light-on-surface-variant">
              <AppIcon
                name="progress_activity"
                size="xl"
                className="animate-spin text-light-primary"
              />
              <span className="font-body text-body-sm">
                {t('common.loading', 'Loading details...')}
              </span>
            </div>
          ) : (
            <>
              {isCompletedOrder && (
                <AlertBanner
                  variant="danger"
                  icon="error"
                  description={t(
                    'workOrders.editModal.completedViewOnlyNotice',
                    'This Work Order has been completed and is view-only. Modifications are disabled.',
                  )}
                />
              )}

              {/* TAB 1: ORDER DETAILS & NOTES ACCORDION */}
              {activeTab === 1 && (
                <div className="flex flex-col gap-5">
                  {/* Card 1: Order Information & Scheduling */}
                  <BentoCard padding="md" className="flex flex-col gap-4">
                    <div className="flex items-center gap-2.5 pb-3 border-b border-hairline-border">
                      <IconWell icon="assignment" variant="blue" size="sm" />
                      <h3 className="font-display text-title-md font-bold text-light-on-surface m-0">
                        {t('workOrders.viewModal.orderInfo', 'Order Information')}
                      </h3>
                    </div>

                    {/* Doctor & Patient */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className="flex items-center justify-between font-label text-label-md font-semibold text-light-on-surface mb-1.5">
                          <span>{t('workOrders.form.doctor', 'Doctor')}</span>
                          <span className="text-label-sm font-medium text-light-on-surface-variant inline-flex items-center gap-1">
                            <AppIcon name="lock" size="sm" />
                            {t('common.readOnly', 'Read-only')}
                          </span>
                        </label>
                        <SearchableSelect
                          options={doctorOptions}
                          value={doctorId}
                          onChange={() => {}}
                          disabled={true}
                          placeholder={t('workOrders.form.selectDoctor', 'Select a doctor')}
                          searchPlaceholder={t(
                            'workOrders.form.searchDoctor',
                            'Search doctor or clinic...',
                          )}
                          style={{ cursor: 'not-allowed', opacity: 0.85 }}
                        />
                      </div>

                      <div>
                        <label className="block font-label text-label-md font-semibold text-light-on-surface mb-1.5">
                          {t('workOrders.form.patient', 'Patient')}{' '}
                          <span className="text-light-error">*</span>
                        </label>
                        <input
                          type="text"
                          className={`ui-input ${errors.patient ? '!border-light-error' : ''}`}
                          placeholder={t(
                            'workOrders.form.patientPlaceholder',
                            'Enter patient name...',
                          )}
                          value={patient}
                          disabled={isCompletedOrder}
                          onChange={(e) => {
                            setPatient(e.target.value);
                            if (errors.patient) {
                              setErrors((prev) => {
                                const copy = { ...prev };
                                delete copy.patient;
                                return copy;
                              });
                            }
                          }}
                        />
                        {errors.patient && (
                          <span className="text-label-md text-light-error mt-1 block">
                            {errors.patient}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* File Number, Box Number & Delivery Date */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                      <div>
                        <label className="block font-label text-label-md font-semibold text-light-on-surface mb-1.5">
                          {t('workOrders.form.fileNumber', 'File Number')}
                        </label>
                        <input
                          type="text"
                          className="ui-input"
                          placeholder="e.g., EXP-2026-004"
                          value={fileNumber}
                          onChange={(e) => setFileNumber(e.target.value)}
                        />
                      </div>

                      <div>
                        <label className="block font-label text-label-md font-semibold text-light-on-surface mb-1.5">
                          {t('workOrders.form.boxNumber', 'Box Number')}
                        </label>
                        <input
                          type="text"
                          className="ui-input"
                          placeholder="e.g., BX-12"
                          value={boxNumber}
                          onChange={(e) => setBoxNumber(e.target.value)}
                        />
                      </div>

                      <div>
                        <label className="block font-label text-label-md font-semibold text-light-on-surface mb-1.5">
                          {t('workOrders.form.deliveryDate', 'Delivery Date')}
                        </label>
                        <input
                          type="date"
                          className="ui-input"
                          value={deliveryDate}
                          onChange={(e) => setDeliveryDate(e.target.value)}
                        />
                      </div>
                    </div>
                  </BentoCard>

                  {/* Card 2: Clinical Specifications */}
                  <BentoCard padding="md" className="flex flex-col gap-4">
                    <div className="flex items-center gap-2.5 pb-3 border-b border-hairline-border">
                      <IconWell icon="biotech" variant="violet" size="sm" />
                      <h3 className="font-display text-title-md font-bold text-light-on-surface m-0">
                        {t(
                          'workOrders.modal.clinicalSpecsTitle',
                          'Clinical Specifications & Notes',
                        )}
                      </h3>
                    </div>

                    {/* Prosthesis Type & Color / Shade */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className="flex items-center justify-between font-label text-label-md font-semibold text-light-on-surface mb-1.5">
                          <span>{t('workOrders.form.prosthesisType', 'Prosthesis Type')}</span>
                          <span className="text-label-sm font-medium text-light-on-surface-variant inline-flex items-center gap-1">
                            <AppIcon name="lock" size="sm" />
                            {t('common.readOnly', 'Read-only')}
                          </span>
                        </label>
                        <SearchableSelect
                          options={prosthesisTypeOptions}
                          value={prosthesisTypeId}
                          onChange={() => {}}
                          disabled={true}
                          placeholder={t(
                            'workOrders.form.selectProsthesisType',
                            'Select prosthesis type...',
                          )}
                          searchPlaceholder={t(
                            'workOrders.form.searchProsthesis',
                            'Search prosthesis type...',
                          )}
                          style={{ cursor: 'not-allowed', opacity: 0.85 }}
                        />
                      </div>

                      <div>
                        <label className="block font-label text-label-md font-semibold text-light-on-surface mb-1.5">
                          {t('workOrders.form.color', 'Color / Shade')}{' '}
                          <span className="text-light-error">*</span>
                        </label>
                        <input
                          type="text"
                          className={`ui-input ${errors.color ? '!border-light-error' : ''}`}
                          placeholder="e.g., A1, 2M2, Bleach"
                          value={color}
                          onChange={(e) => {
                            setColor(e.target.value);
                            setErrors((prev) => {
                              const copy = { ...prev };
                              delete copy.color;
                              return copy;
                            });
                          }}
                        />
                        {errors.color && (
                          <p className="text-light-error text-label-md mt-1 m-0">{errors.color}</p>
                        )}
                      </div>
                    </div>

                    {/* Clinical Specifications */}
                    <div>
                      <label className="block font-label text-label-md font-semibold text-light-on-surface mb-1.5">
                        {t('workOrders.form.specification', 'Clinical Specification / Instructions')}{' '}
                        <span className="text-light-error">*</span>
                      </label>
                      <textarea
                        rows={2}
                        className={`ui-textarea resize-y ${
                          errors.specification ? '!border-light-error' : ''
                        }`}
                        placeholder="e.g., Translucent incisal edge, high polish finish..."
                        value={specification}
                        onChange={(e) => {
                          setSpecification(e.target.value);
                          setErrors((prev) => {
                            const copy = { ...prev };
                            delete copy.specification;
                            return copy;
                          });
                        }}
                      />
                      {errors.specification && (
                        <p className="text-light-error text-label-md mt-1 m-0">
                          {errors.specification}
                        </p>
                      )}
                    </div>
                  </BentoCard>

                  {/* Card 3: Notes History Accordion */}
                  <BentoCard padding="none" className="overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setIsNotesAccordionOpen((prev) => !prev)}
                      className="w-full px-4 py-3.5 flex items-center justify-between bg-light-surface-container-low hover:bg-slate-well transition-colors text-left"
                    >
                      <div className="flex items-center gap-2.5">
                        <IconWell icon="speaker_notes" variant="blue" size="sm" />
                        <span className="font-display text-title-md font-bold text-light-on-surface">
                          {t('workOrders.editModal.notesAccordionTitle', 'Notes & History')}
                        </span>
                        <StageBadge variant="blue" size="sm" mono>
                          {notesList.length}
                        </StageBadge>
                      </div>

                      <AppIcon
                        name={isNotesAccordionOpen ? 'expand_less' : 'expand_more'}
                        size="lg"
                        className="text-light-on-surface-variant"
                      />
                    </button>

                    {isNotesAccordionOpen && (
                      <div className="p-4 border-t border-hairline-border flex flex-col gap-3.5 bg-light-surface">
                        <form onSubmit={handlePostNote} className="flex flex-col sm:flex-row gap-2.5">
                          <input
                            type="text"
                            className="ui-input flex-1"
                            placeholder={t(
                              'workOrders.editModal.newNotePlaceholder',
                              'Write a note or clinical update...',
                            )}
                            value={newNoteText}
                            onChange={(e) => setNewNoteText(e.target.value)}
                            disabled={addingNote}
                          />
                          <button
                            type="submit"
                            className="ui-btn-primary shrink-0 !min-h-[40px]"
                            disabled={addingNote || !newNoteText.trim()}
                          >
                            <AppIcon
                              name={addingNote ? 'progress_activity' : 'send'}
                              size="md"
                              className={addingNote ? 'animate-spin' : ''}
                            />
                            <span>{t('workOrders.editModal.addNoteBtn', 'Post Note')}</span>
                          </button>
                        </form>

                        {notesList.length === 0 ? (
                          <p className="font-body text-label-md italic text-light-on-surface-variant text-center my-2">
                            {t(
                              'workOrders.editModal.noNotesRecorded',
                              'No notes recorded yet for this work order.',
                            )}
                          </p>
                        ) : (
                          <div className="flex flex-col gap-2.5 max-h-56 overflow-y-auto bento-thin-scroll pr-1">
                            {notesList.map((item) => {
                              const isAuthor = Boolean(
                                user?.id &&
                                  (item.userId === user.id || (item.user && item.user.id === user.id)),
                              );
                              const canEditOrDelete = isAdmin || isAuthor;
                              const isEditing = editingNoteId === item.id;

                              return (
                                <div
                                  key={item.id}
                                  className="p-3 rounded-md bg-light-surface-container-low border border-hairline-border flex flex-col gap-1.5"
                                >
                                  <div className="flex items-center justify-between gap-2 flex-wrap">
                                    <div className="flex items-center gap-1.5">
                                      <span className="font-body text-label-md font-bold text-light-on-surface">
                                        {item.doctor?.name || item.user?.name || t('common.user', 'User')}
                                      </span>
                                      {item.doctor && (
                                        <StageBadge variant="blue" size="sm">
                                          {t('workOrders.createdByDoctorBadge', 'Doctor')}
                                        </StageBadge>
                                      )}
                                      {isAuthor && (
                                        <StageBadge variant="blue" size="sm">
                                          {t('common.you', 'You')}
                                        </StageBadge>
                                      )}
                                    </div>

                                    <div className="flex items-center gap-2">
                                      <span className="font-mono text-label-sm text-light-on-surface-variant tabular-nums">
                                        {formatDateTime(item.createdAt)}
                                      </span>

                                      {canEditOrDelete && !isEditing && (
                                        <div className="flex items-center gap-1">
                                          <Tooltip content={t('common.edit', 'Edit')}>
                                            <button
                                              type="button"
                                              onClick={() => handleStartEditNote(item)}
                                              className="ui-action-well-blue min-h-[36px] min-w-[36px] sm:min-h-[28px] sm:min-w-[28px]"
                                            >
                                              <AppIcon name="edit" size="sm" />
                                            </button>
                                          </Tooltip>

                                          <Tooltip content={t('common.delete', 'Delete')}>
                                            <button
                                              type="button"
                                              onClick={() => setNoteToDelete(item)}
                                              className="ui-action-well-rose min-h-[36px] min-w-[36px] sm:min-h-[28px] sm:min-w-[28px]"
                                            >
                                              <AppIcon name="delete" size="sm" />
                                            </button>
                                          </Tooltip>
                                        </div>
                                      )}
                                    </div>
                                  </div>

                                  {isEditing ? (
                                    <div className="flex flex-col gap-2 mt-1">
                                      <textarea
                                        rows={2}
                                        className="ui-textarea text-body-sm resize-y"
                                        value={editingNoteText}
                                        onChange={(e) => setEditingNoteText(e.target.value)}
                                        disabled={savingNoteId === item.id}
                                        autoFocus
                                      />
                                      <div className="flex justify-end gap-2">
                                        <button
                                          type="button"
                                          className="ui-btn-secondary !min-h-[38px] sm:!min-h-[32px] px-2.5 py-1 text-label-md"
                                          onClick={handleCancelEditNote}
                                          disabled={savingNoteId === item.id}
                                        >
                                          <AppIcon name="close" size="sm" />
                                          <span>{t('common.cancel', 'Cancel')}</span>
                                        </button>
                                        <button
                                          type="button"
                                          className="ui-btn-primary !min-h-[38px] sm:!min-h-[32px] px-3 py-1 text-label-md"
                                          onClick={() => handleSaveEditNote(item.id)}
                                          disabled={savingNoteId === item.id || !editingNoteText.trim()}
                                        >
                                          <AppIcon
                                            name={
                                              savingNoteId === item.id ? 'progress_activity' : 'check'
                                            }
                                            size="sm"
                                            className={
                                              savingNoteId === item.id ? 'animate-spin' : ''
                                            }
                                          />
                                          <span>{t('common.save', 'Save')}</span>
                                        </button>
                                      </div>
                                    </div>
                                  ) : (
                                    <p className="font-body text-body-sm text-light-on-surface m-0 whitespace-pre-wrap leading-relaxed">
                                      {item.note}
                                    </p>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}
                  </BentoCard>
                </div>
              )}

              {/* TAB 2: PROCESS STEPS */}
              {activeTab === 2 && (
                <div className="flex flex-col gap-3.5">
                  {/* Rework Mode Alert Banner */}
                  {reworkMode && (
                    <div className="p-3.5 rounded-lg bg-stage-rose-bg border border-stage-rose-border text-stage-rose-text flex flex-col gap-2.5">
                      <div className="flex items-start gap-2.5">
                        <AppIcon name="error" size="lg" className="shrink-0 mt-0.5" />
                        <div className="font-body text-body-sm font-semibold">
                          {t(
                            'rework.selectStepsInstruction',
                            'Select the completed production steps that require rework. Technicians will be notified to redo the selected steps.',
                          )}
                        </div>
                      </div>
                      <div>
                        <label
                          htmlFor="edit-wo-rework-notes"
                          className="block font-label text-label-sm font-bold uppercase tracking-wider mb-1"
                        >
                          {t('rework.notesLabel', 'Rework Notes (Optional)')}
                        </label>
                        <input
                          id="edit-wo-rework-notes"
                          type="text"
                          className="ui-input"
                          value={reworkNotes}
                          onChange={(e) => setReworkNotes(e.target.value)}
                          placeholder={t(
                            'rework.notesPlaceholder',
                            'Specify what needs to be corrected...',
                          )}
                        />
                      </div>
                    </div>
                  )}

                  {/* Top Bar */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <h3 className="font-display text-title-md font-bold text-light-on-surface m-0">
                        {t('workOrders.processAssignmentTitle', 'Process Steps Assignment')}
                      </h3>
                      <StageBadge variant="blue" size="sm" mono>
                        {processList.length}
                      </StageBadge>
                    </div>

                    {!showAddProcess && !reworkMode && (
                      <button
                        type="button"
                        onClick={handleOpenAddProcess}
                        className="ui-btn-secondary !min-h-[38px] sm:!min-h-[36px] px-3 py-1.5 text-label-md"
                      >
                        <AppIcon name="add" size="md" />
                        <span>{t('workOrders.addProcessBtn', 'Add Process')}</span>
                      </button>
                    )}
                  </div>

                  {processList.length === 0 ? (
                    <BentoCard padding="lg" className="text-center border-dashed flex flex-col items-center gap-2">
                      <AppIcon
                        name="schedule"
                        size="xl"
                        className="text-light-on-surface-variant opacity-60"
                      />
                      <p className="font-display text-title-md font-semibold text-light-on-surface m-0">
                        {t('workOrders.noProcesses', 'No process steps added yet')}
                      </p>
                    </BentoCard>
                  ) : (
                    <div className="flex flex-col gap-2.5">
                      {processList.map((step, idx) => {
                        const isExt = step.processType === 'EXTERNAL_VERIFICATION';
                        const isInt =
                          step.processType === 'INTERNAL_VERIFICATION' || step.isVerification;
                        const isStepNotStarted = !step.status || step.status === 'NOT_STARTED';
                        const isStepStarted = !isStepNotStarted;
                        const isStarted = isStepStarted;

                        const isCurrentProcess = idx === currentProcessIndex;
                        const isOngoing = step.status === 'IN_PROGRESS';
                        const isPaused = step.status === 'PAUSED';

                        const currentAssigneeName =
                          technicians.find((tItem) => tItem.id === step.technicianId)?.name ||
                          labAdmins.find((a) => a.id === step.technicianId)?.name ||
                          step.technicianName;

                        const stepAssigneeOptions = isInt
                          ? internalVerificationOptions.some((o) => o.value === step.technicianId)
                            ? internalVerificationOptions
                            : step.technicianId
                            ? [
                                ...internalVerificationOptions,
                                {
                                  value: step.technicianId,
                                  label: currentAssigneeName || step.technicianId,
                                  badge: t('labUsers.labAdmin', 'Lab Admin'),
                                },
                              ]
                            : internalVerificationOptions
                          : productionOptions.some((o) => o.value === step.technicianId)
                          ? productionOptions
                          : step.technicianId
                          ? [
                              ...productionOptions,
                              {
                                value: step.technicianId,
                                label: currentAssigneeName || step.technicianId,
                                badge: t('labUsers.technician', 'Technician'),
                              },
                            ]
                          : productionOptions;

                        return (
                          <div
                            key={step.tempId}
                            className={`flex flex-col sm:flex-row sm:items-center gap-3 rounded-lg transition-all ${
                              isCurrentProcess
                                ? 'p-3.5 bg-light-surface border-2 border-light-primary border-l-[6px] shadow-bento'
                                : isExt
                                ? 'p-3.5 bg-light-surface border border-teal-500/40 border-l-4 border-l-teal-500 shadow-bento'
                                : isInt
                                ? 'p-3.5 bg-light-surface border border-warning/40 border-l-4 border-l-warning shadow-bento'
                                : 'p-3.5 bg-light-surface border border-hairline-border shadow-bento'
                            }`}
                          >
                            <div className="flex items-center gap-3 min-w-0 flex-1">
                              <div
                                className={`w-7 h-7 rounded-full flex items-center justify-center font-mono text-label-md font-bold shrink-0 ${
                                  isCurrentProcess
                                    ? 'bg-light-primary text-white ring-4 ring-light-primary/20'
                                    : isExt
                                    ? 'bg-teal-500/15 text-teal-600'
                                    : isInt
                                    ? 'bg-stage-amber-bg text-stage-amber-text'
                                    : 'bg-stage-blue-bg text-stage-blue-text'
                                }`}
                              >
                                {idx + 1}
                              </div>

                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span
                                    className={`font-body truncate ${
                                      isCurrentProcess
                                        ? 'text-body-md font-bold text-light-primary'
                                        : 'text-body-md font-semibold text-light-on-surface'
                                    }`}
                                  >
                                    {step.processName}
                                  </span>

                                  {isCurrentProcess && (
                                    <StageBadge
                                      variant={isPaused ? 'amber' : 'blue'}
                                      showDot
                                      size="sm"
                                    >
                                      {isOngoing
                                        ? t(
                                            'workOrders.editModal.currentOngoingProcess',
                                            'In Progress (Current)',
                                          )
                                        : isPaused
                                        ? t(
                                            'workOrders.editModal.currentPausedProcess',
                                            'Paused (Current)',
                                          )
                                        : t(
                                            'workOrders.editModal.currentProcess',
                                            'Current Process',
                                          )}
                                    </StageBadge>
                                  )}

                                  {step.reworkActive && (
                                    <StageBadge variant="rose" size="sm">
                                      <span className="inline-flex items-center gap-1">
                                        <AppIcon name="rotate_left" size="sm" />
                                        {t('rework.activeAlertTitle', {
                                          count: step.reworkCount || 1,
                                          defaultValue: `Rework Active (Cycle #${
                                            step.reworkCount || 1
                                          })`,
                                        })}
                                      </span>
                                    </StageBadge>
                                  )}

                                  {!step.reworkActive && (step.reworkCount || 0) > 0 && (
                                    <StageBadge variant="amber" size="sm">
                                      <span className="inline-flex items-center gap-1">
                                        <AppIcon name="rotate_left" size="sm" />
                                        {t('rework.repeatedBadge', {
                                          count: step.reworkCount,
                                          defaultValue: `Reworked (${step.reworkCount}x)`,
                                        })}
                                      </span>
                                    </StageBadge>
                                  )}

                                  {reworkMode &&
                                    step.status === 'COMPLETED' &&
                                    !step.isVerification &&
                                    step.processType === 'PRODUCTION' && (
                                      <label
                                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-sm font-label text-label-md font-bold cursor-pointer select-none border transition-colors ${
                                          reworkSelectedProcessIds.includes(
                                            step.id || step.processId || '',
                                          )
                                            ? 'bg-stage-rose-bg border-light-error text-stage-rose-text'
                                            : 'bg-slate-well border-hairline-border text-light-on-surface-variant'
                                        }`}
                                      >
                                        <input
                                          type="checkbox"
                                          checked={reworkSelectedProcessIds.includes(
                                            step.id || step.processId || '',
                                          )}
                                          onChange={(e) => {
                                            const id = step.id || step.processId || '';
                                            if (e.target.checked) {
                                              setReworkSelectedProcessIds((prev) => [...prev, id]);
                                            } else {
                                              setReworkSelectedProcessIds((prev) =>
                                                prev.filter((x) => x !== id),
                                              );
                                            }
                                          }}
                                          className="ui-checkbox"
                                        />
                                        <span>{t('rework.checkboxLabel', 'Rework')}</span>
                                      </label>
                                    )}
                                </div>
                                <div className="mt-0.5">
                                  <VerificationBadge
                                    type={step.processType}
                                    isVerification={step.isVerification}
                                  />
                                </div>
                              </div>
                            </div>

                            {/* Assignee Selector */}
                            <div className="w-full sm:w-[215px] shrink-0">
                              {isExt ? (
                                <div className="flex items-center min-h-[38px] px-2.5 rounded-sm bg-light-surface-container-low border border-hairline-border">
                                  <UserRoleBadge
                                    role="doctor"
                                    name={
                                      selectedDoctor
                                        ? selectedDoctor.name
                                        : t('workOrders.assignedDoctor', 'Assigned Doctor')
                                    }
                                  />
                                </div>
                              ) : isStepStarted ? (
                                <Tooltip
                                  content={t(
                                    'workOrders.editModal.cannotChangeStartedTech',
                                    'Assigned technician cannot be changed after process has started',
                                  )}
                                >
                                  <div className="flex items-center gap-1.5 px-2.5 min-h-[38px] rounded-sm bg-light-surface-container-low border border-hairline-border text-label-md font-semibold text-light-on-surface cursor-not-allowed">
                                    <AppIcon
                                      name="lock"
                                      size="sm"
                                      className="text-light-on-surface-variant shrink-0"
                                    />
                                    <span className="truncate">
                                      {currentAssigneeName || t('common.unassigned', 'Unassigned')}
                                    </span>
                                  </div>
                                </Tooltip>
                              ) : isInt ? (
                                <SearchableSelect
                                  options={stepAssigneeOptions}
                                  value={step.technicianId || ''}
                                  onChange={(val) => updateProcessTechnician(idx, val)}
                                  placeholder={t(
                                    'workOrders.selectAdmin',
                                    'Select administrator...',
                                  )}
                                  searchPlaceholder={t('workOrders.searchAdmin', 'Search admin...')}
                                  style={{ fontSize: '12px' }}
                                />
                              ) : (
                                <SearchableSelect
                                  options={stepAssigneeOptions}
                                  value={step.technicianId || ''}
                                  onChange={(val) => updateProcessTechnician(idx, val)}
                                  placeholder={t(
                                    'workOrders.form.selectTechnicianOrAdmin',
                                    'Select technician or admin...',
                                  )}
                                  searchPlaceholder={t(
                                    'workOrders.form.searchTechOrAdmin',
                                    'Search technician or admin...',
                                  )}
                                  style={{ fontSize: '12px' }}
                                />
                              )}
                            </div>

                            <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
                              {renderStatusBadge(step.status)}

                              {!reworkMode && (
                                <div className="flex items-center gap-1 shrink-0">
                                  <Tooltip content={t('common.moveUp', 'Move Up')}>
                                    <button
                                      type="button"
                                      disabled={idx === 0 || isStarted}
                                      onClick={() => moveProcess(idx, 'up')}
                                      className={`ui-action-well-slate min-h-[36px] min-w-[36px] sm:min-h-[30px] sm:min-w-[30px] ${
                                        idx === 0 || isStarted ? 'opacity-40 cursor-not-allowed' : ''
                                      }`}
                                    >
                                      <AppIcon name="keyboard_arrow_up" size="md" />
                                    </button>
                                  </Tooltip>

                                  <Tooltip content={t('common.moveDown', 'Move Down')}>
                                    <button
                                      type="button"
                                      disabled={idx === processList.length - 1 || isStarted}
                                      onClick={() => moveProcess(idx, 'down')}
                                      className={`ui-action-well-slate min-h-[36px] min-w-[36px] sm:min-h-[30px] sm:min-w-[30px] ${
                                        idx === processList.length - 1 || isStarted
                                          ? 'opacity-40 cursor-not-allowed'
                                          : ''
                                      }`}
                                    >
                                      <AppIcon name="keyboard_arrow_down" size="md" />
                                    </button>
                                  </Tooltip>

                                  {isStarted ? (
                                    <Tooltip
                                      content={t(
                                        'workOrders.editModal.cannotDeleteStarted',
                                        'Cannot delete a process that has already started',
                                      )}
                                    >
                                      <button
                                        type="button"
                                        disabled
                                        className="ui-action-well-slate min-h-[36px] min-w-[36px] sm:min-h-[30px] sm:min-w-[30px] opacity-40 cursor-not-allowed"
                                      >
                                        <AppIcon name="delete" size="sm" />
                                      </button>
                                    </Tooltip>
                                  ) : (
                                    <Tooltip content={t('common.delete', 'Delete')}>
                                      <button
                                        type="button"
                                        onClick={() => removeProcess(idx)}
                                        className="ui-action-well-rose min-h-[36px] min-w-[36px] sm:min-h-[30px] sm:min-w-[30px]"
                                      >
                                        <AppIcon name="delete" size="sm" />
                                      </button>
                                    </Tooltip>
                                  )}
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Add Process Inline Form */}
                  {showAddProcess && (
                    <BentoCard ref={addProcessCardRef} padding="md" className="mt-1 space-y-3">
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                        <div>
                          <label className="block font-label text-label-md font-semibold text-light-on-surface mb-1.5">
                            {t('workOrders.selectProcess', 'Select Process')}
                          </label>
                          <SearchableSelect
                            options={availableProcessOptions}
                            value={newProcessId}
                            onChange={handleSelectNewProcess}
                            placeholder={t('workOrders.chooseProcessPlaceholder', 'Choose process...')}
                            searchPlaceholder={t(
                              'workOrders.searchProcesses',
                              'Search processes...',
                            )}
                          />
                        </div>

                        <div>
                          <label className="block font-label text-label-md font-semibold text-light-on-surface mb-1.5">
                            {t('workOrders.assignTechnician', 'Assign Technician / Admin')}
                          </label>
                          {(() => {
                            const selectedProc = availableProcesses.find(
                              (p) => p.id === newProcessId,
                            );
                            const isExt =
                              selectedProc?.type === 'EXTERNAL_VERIFICATION' ||
                              selectedProc?.name?.toLowerCase().includes('external');
                            const isInt =
                              selectedProc?.type === 'INTERNAL_VERIFICATION' ||
                              selectedProc?.name?.toLowerCase().includes('internal');

                            if (isExt) {
                              return (
                                <input
                                  type="text"
                                  readOnly
                                  className="ui-input !bg-light-surface-container-low cursor-default font-semibold text-body-sm"
                                  value={
                                    selectedDoctor
                                      ? selectedDoctor.name
                                      : t('workOrders.assignedDoctor', 'Assigned Doctor')
                                  }
                                />
                              );
                            }

                            if (isInt) {
                              return (
                                <SearchableSelect
                                  options={internalVerificationOptions}
                                  value={newProcessTechnicianId}
                                  onChange={(val) => setNewProcessTechnicianId(val)}
                                  placeholder={t(
                                    'workOrders.selectAdmin',
                                    'Select administrator...',
                                  )}
                                  searchPlaceholder={t('workOrders.searchAdmin', 'Search admin...')}
                                  style={{ fontSize: '12px' }}
                                />
                              );
                            }

                            if (selectedProc?.type === 'PRODUCTION') {
                              return (
                                <SearchableSelect
                                  options={productionOptions}
                                  value={newProcessTechnicianId}
                                  onChange={(val) => setNewProcessTechnicianId(val)}
                                  placeholder={t(
                                    'workOrders.form.selectTechnicianOrAdmin',
                                    'Select technician or admin...',
                                  )}
                                  searchPlaceholder={t(
                                    'workOrders.form.searchTechOrAdmin',
                                    'Search technician or admin...',
                                  )}
                                  style={{ fontSize: '12px' }}
                                />
                              );
                            }

                            return (
                              <SearchableSelect
                                options={allAssigneeOptions}
                                value={newProcessTechnicianId}
                                onChange={(val) => setNewProcessTechnicianId(val)}
                                placeholder={t(
                                  'workOrders.form.selectTechnicianOrAdmin',
                                  'Select technician or admin...',
                                )}
                                searchPlaceholder={t(
                                  'workOrders.form.searchTechOrAdmin',
                                  'Search technician or admin...',
                                )}
                                style={{ fontSize: '12px' }}
                              />
                            );
                          })()}
                        </div>
                      </div>

                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          className="ui-btn-secondary"
                          onClick={() => {
                            setShowAddProcess(false);
                            setNewProcessId('');
                            setNewProcessTechnicianId('');
                          }}
                        >
                          {t('common.cancel', 'Cancel')}
                        </button>
                        <button
                          type="button"
                          className="ui-btn-primary"
                          onClick={handleAddProcess}
                        >
                          {t('workOrders.addStep', 'Add Step')}
                        </button>
                      </div>
                    </BentoCard>
                  )}

                  {!showAddProcess && processList.length > 0 && !reworkMode && (
                    <button
                      type="button"
                      onClick={handleOpenAddProcess}
                      className="w-full flex items-center justify-center gap-2 min-h-[42px] px-4 py-2 rounded-lg border border-dashed border-hairline-border bg-light-surface hover:border-light-primary text-light-on-surface font-label text-label-md font-semibold transition-colors mt-1"
                    >
                      <AppIcon name="add" size="md" />
                      <span>{t('workOrders.addProcessBtn', 'Add Process')}</span>
                    </button>
                  )}
                </div>
              )}

              {/* TAB 3: PAYMENTS */}
              {activeTab === 3 && (
                <div className="flex flex-col gap-5">
                  <BentoCard padding="md" className="flex flex-col gap-3.5">
                    <div className="flex items-center gap-2.5 pb-3 border-b border-hairline-border">
                      <IconWell icon="payments" variant="emerald" size="sm" />
                      <h3 className="font-display text-title-md font-bold text-light-on-surface m-0">
                        {t('workOrders.viewModal.financials', 'Financial Summary')}
                      </h3>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 items-start">
                      <div>
                        <label className="block font-label text-label-sm font-bold uppercase tracking-wider text-light-on-surface-variant mb-1.5">
                          {t('workOrders.form.totalQuote', 'Total Quote ($)')}
                        </label>
                        <div className="relative">
                          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-light-on-surface-variant font-mono font-bold pointer-events-none">
                            $
                          </span>
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            className="ui-input pl-7 font-mono font-bold text-body-md"
                            value={totalQuote}
                            onChange={(e) => setTotalQuote(e.target.value)}
                            placeholder="0.00"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block font-label text-label-sm font-bold uppercase tracking-wider text-light-on-surface-variant mb-1.5">
                          {t('workOrders.viewModal.paymentTab.receivedAmount', 'Total Received')}
                        </label>
                        <div className="min-h-[40px] px-3.5 bg-light-surface-container-low border border-hairline-border rounded-md font-mono font-bold text-stage-emerald-text text-body-md flex items-center tabular-nums">
                          ${totalReceivedNum.toFixed(2)}
                        </div>
                      </div>

                      <div>
                        <label className="block font-label text-label-sm font-bold uppercase tracking-wider text-light-on-surface-variant mb-1.5">
                          {t('workOrders.form.balanceDue', 'Balance Due')}
                        </label>
                        <div
                          className={`min-h-[40px] px-3.5 bg-light-surface-container-low border border-hairline-border rounded-md font-mono font-bold text-body-md flex items-center tabular-nums ${
                            balanceDue > 0 ? 'text-light-error' : 'text-stage-emerald-text'
                          }`}
                        >
                          ${balanceDue.toFixed(2)}
                        </div>
                      </div>

                      <div>
                        <label className="block font-label text-label-sm font-bold uppercase tracking-wider text-light-on-surface-variant mb-1.5">
                          {t('workOrders.viewModal.paymentTab.paymentStatus', 'Payment Status')}
                        </label>
                        <div className="min-h-[40px] px-3 bg-light-surface-container-low border border-hairline-border rounded-md flex items-center">
                          <StageBadge variant={paymentStatusVariant} showDot>
                            {t(`workOrders.viewModal.paymentTab.${paymentStatusKey}`)}
                          </StageBadge>
                        </div>
                      </div>
                    </div>
                  </BentoCard>

                  {/* Payment Transactions Section */}
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                      <span className="font-label text-label-sm font-bold uppercase tracking-wider text-light-on-surface-variant">
                        {t(
                          'workOrders.viewModal.paymentTab.paymentTransactions',
                          'PAYMENT TRANSACTIONS',
                        )}
                      </span>

                      <button
                        type="button"
                        className="ui-btn-secondary min-h-[36px] px-3 py-1.5 text-label-md"
                        onClick={() => setIsRecordPaymentOpen(true)}
                      >
                        <AppIcon name="add_circle" size="md" className="text-light-primary" />
                        <span>
                          {t('workOrders.viewModal.paymentTab.recordPaymentBtn', 'Record Payment')}
                        </span>
                      </button>
                    </div>

                    <div className="rounded-md bg-light-surface border border-hairline-border overflow-hidden">
                      <div className="hidden md:block overflow-x-auto">
                        <table className="w-full min-w-[640px] border-collapse text-left">
                          <thead>
                            <tr className="bg-slate-well border-b border-hairline-border">
                              <th className="px-4 py-2.5 font-label text-label-sm uppercase font-semibold text-light-on-surface-variant">
                                {t('workOrders.viewModal.paymentTab.paymentDate', 'Payment Date')}
                              </th>
                              <th className="px-4 py-2.5 font-label text-label-sm uppercase font-semibold text-light-on-surface-variant">
                                {t(
                                  'workOrders.viewModal.paymentTab.receivedAmount',
                                  'Received Amount',
                                )}
                              </th>
                              <th className="px-4 py-2.5 font-label text-label-sm uppercase font-semibold text-light-on-surface-variant">
                                {t('labPaymentMethods.fieldMethod', 'Payment Method')}
                              </th>
                              <th className="px-4 py-2.5 font-label text-label-sm uppercase font-semibold text-light-on-surface-variant">
                                {t('workOrders.viewModal.paymentTab.reference', 'Reference')}
                              </th>
                              <th className="px-4 py-2.5 font-label text-label-sm uppercase font-semibold text-light-on-surface-variant">
                                {t('workOrders.viewModal.paymentTab.notes', 'Notes')}
                              </th>
                              <th className="px-4 py-2.5 font-label text-label-sm uppercase font-semibold text-light-on-surface-variant text-right">
                                {t('workOrders.viewModal.generalTab.status', 'Status')}
                              </th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-hairline-border">
                            {paymentsList.length === 0 ? (
                              <tr>
                                <td
                                  colSpan={6}
                                  className="text-center py-9 px-4 font-body text-body-sm text-light-on-surface-variant"
                                >
                                  {t(
                                    'workOrders.viewModal.paymentTab.noTransactions',
                                    'No payment transactions recorded yet.',
                                  )}
                                </td>
                              </tr>
                            ) : (
                              paymentsList.map((item, idx) => (
                                <tr
                                  key={item.id || idx}
                                  className="hover:bg-slate-well/60 transition-colors"
                                >
                                  <td className="px-4 py-3 font-mono text-label-md text-light-on-surface tabular-nums">
                                    {formatDateTime(item.createdAt)}
                                  </td>
                                  <td className="px-4 py-3 font-mono font-bold text-stage-emerald-text tabular-nums">
                                    ${Number(item.amount || 0).toFixed(2)}
                                  </td>
                                  <td className="px-4 py-3">
                                    {item.paymentMethod ? (
                                      <StageBadge variant="blue" size="sm">
                                        {item.paymentMethod}
                                      </StageBadge>
                                    ) : (
                                      <span className="text-light-on-surface-variant">—</span>
                                    )}
                                  </td>
                                  <td className="px-4 py-3 font-mono text-label-md text-light-on-surface-variant">
                                    {item.reference || '—'}
                                  </td>
                                  <td className="px-4 py-3 text-label-md text-light-on-surface-variant max-w-[200px] truncate">
                                    {item.notes || '—'}
                                  </td>
                                  <td className="px-4 py-3 text-right">
                                    <StageBadge variant="emerald" size="sm">
                                      {item.status || 'SETTLED'}
                                    </StageBadge>
                                  </td>
                                </tr>
                              ))
                            )}
                          </tbody>
                        </table>
                      </div>

                      <div className="md:hidden divide-y divide-hairline-border">
                        {paymentsList.length === 0 ? (
                          <div className="p-6 text-center font-body text-body-sm text-light-on-surface-variant">
                            {t(
                              'workOrders.viewModal.paymentTab.noTransactions',
                              'No payment transactions recorded yet.',
                            )}
                          </div>
                        ) : (
                          paymentsList.map((item, idx) => (
                            <div key={item.id || idx} className="p-3.5 space-y-1.5">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-mono font-bold text-stage-emerald-text tabular-nums">
                                  ${Number(item.amount || 0).toFixed(2)}
                                </span>
                                <StageBadge variant="emerald" size="sm">
                                  {item.status || 'SETTLED'}
                                </StageBadge>
                              </div>
                              <div className="flex flex-wrap items-center gap-2 text-label-sm text-light-on-surface-variant font-mono">
                                <span>{formatDateTime(item.createdAt)}</span>
                                {item.paymentMethod && (
                                  <StageBadge variant="blue" size="sm">
                                    {item.paymentMethod}
                                  </StageBadge>
                                )}
                                {item.reference && <span>· Ref: {item.reference}</span>}
                              </div>
                              {item.notes && (
                                <div className="font-body text-label-md text-light-on-surface-variant">
                                  {item.notes}
                                </div>
                              )}
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Payment Reference Numbers */}
                  <BentoCard padding="md">
                    <label className="block font-label text-label-md font-semibold text-light-on-surface mb-2">
                      {t('workOrders.form.paymentReferences', 'Payment Reference Numbers')}
                    </label>

                    <form
                      onSubmit={handleAddReference}
                      className="flex flex-col sm:flex-row gap-2.5 mb-3"
                    >
                      <input
                        type="text"
                        className="ui-input flex-1"
                        placeholder="e.g. REC-9921, SPEI-002"
                        value={refInput}
                        onChange={(e) => setRefInput(e.target.value)}
                      />
                      <button
                        type="submit"
                        className="ui-btn-secondary shrink-0"
                        disabled={!refInput.trim()}
                      >
                        <AppIcon name="add" size="md" />
                        <span>{t('workOrders.form.addReference', 'Add')}</span>
                      </button>
                    </form>

                    {paymentReferences.length === 0 ? (
                      <p className="font-body text-label-md italic text-light-on-surface-variant m-0">
                        {t('workOrders.form.noReferencesAdded', 'No reference numbers added')}
                      </p>
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        {paymentReferences.map((ref) => (
                          <span
                            key={ref}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-sm bg-slate-well border border-hairline-border font-mono text-label-md font-semibold text-light-on-surface"
                          >
                            <span>{ref}</span>
                            <button
                              type="button"
                              onClick={() => handleRemoveReference(ref)}
                              className="text-light-on-surface-variant hover:text-light-error flex items-center"
                            >
                              <AppIcon name="close" size="sm" />
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                  </BentoCard>
                </div>
              )}
            </>
          )}
        </div>
      </ModalShell>

      {/* Confirm Assignment Modal */}
      <ModalShell
        isOpen={showConfirmAssignModal}
        onClose={() => !submitting && setShowConfirmAssignModal(false)}
        title={t('workOrders.confirmAssignment.title', 'Confirm Assignment')}
        subtitle={t(
          'workOrders.confirmAssignment.subtitle',
          'Activate workflow and lock structure',
        )}
        icon="verified_user"
        iconVariant="blue"
        size="sm"
        zIndex={1100}
        disableClose={submitting}
        footer={
          <div className="w-full flex justify-end gap-2.5">
            <button
              type="button"
              className="ui-btn-secondary"
              disabled={submitting}
              onClick={() => setShowConfirmAssignModal(false)}
            >
              {t('common.cancel', 'Cancel')}
            </button>
            <button
              type="button"
              className="ui-btn-primary"
              disabled={submitting}
              onClick={() => executeSubmit('saveAndAssign')}
            >
              {submitting ? (
                <>
                  <AppIcon name="progress_activity" size="md" className="animate-spin" />
                  <span>{t('common.saving', 'Saving...')}</span>
                </>
              ) : (
                <>
                  <AppIcon name="check_circle" size="md" />
                  <span>
                    {t('workOrders.confirmAssignment.confirmBtn', 'Confirm & Activate')}
                  </span>
                </>
              )}
            </button>
          </div>
        }
      >
        <div className="space-y-4">
          <p className="font-body text-body-sm text-light-on-surface m-0 leading-relaxed">
            {t(
              'workOrders.confirmAssignment.message',
              'Are you sure you want to assign these processes and activate this Work Order?',
            )}
          </p>

          <AlertBanner
            variant="warning"
            title={t('workOrders.confirmAssignment.warningTitle', 'Warning:')}
            description={t(
              'workOrders.confirmAssignment.warningText',
              'Activating this Work Order locks the process sequence structure. The first technician in the sequence will receive an instant notification.',
            )}
          />
        </div>
      </ModalShell>

      {/* Record Payment Nested Modal */}
      <ModalShell
        isOpen={isRecordPaymentOpen}
        onClose={() => setIsRecordPaymentOpen(false)}
        title={t('workOrders.viewModal.paymentTab.modalTitle', 'Record Payment')}
        subtitle={t(
          'workOrders.viewModal.paymentTab.modalSubtitle',
          'Register a payment transaction for this work order',
        )}
        icon="payments"
        iconVariant="emerald"
        size="sm"
        zIndex={1100}
      >
        <form onSubmit={handleRecordPayment} className="flex flex-col gap-3.5">
          <div>
            <label className="block font-label text-label-md font-semibold text-light-on-surface mb-1.5">
              {t('workOrders.viewModal.paymentTab.amount', 'Received Amount')} *
            </label>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-light-on-surface-variant font-mono font-bold pointer-events-none">
                $
              </span>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                className="ui-input pl-7 font-mono font-bold text-body-md"
                value={recordPaymentAmount}
                onChange={(e) => setRecordPaymentAmount(e.target.value)}
                placeholder="0.00"
                autoFocus
              />
            </div>
          </div>

          <div>
            <label className="block font-label text-label-md font-semibold text-light-on-surface mb-1.5">
              {t('labPaymentMethods.fieldMethod', 'Payment Method')}
            </label>
            <select
              className="ui-select w-full"
              value={recordPaymentMethod}
              onChange={(e) => setRecordPaymentMethod(e.target.value)}
            >
              <option value="">{t('common.select', 'Select payment method...')}</option>
              {paymentMethodSelectOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block font-label text-label-md font-semibold text-light-on-surface mb-1.5">
              {t(
                'workOrders.viewModal.paymentTab.reference',
                'Reference / Receipt Folio (Optional)',
              )}
            </label>
            <input
              type="text"
              className="ui-input"
              value={recordPaymentReference}
              onChange={(e) => setRecordPaymentReference(e.target.value)}
              placeholder="e.g. REC-10293 or Card Ref"
            />
          </div>

          <div>
            <label className="block font-label text-label-md font-semibold text-light-on-surface mb-1.5">
              {t('workOrders.viewModal.paymentTab.notes', 'Notes')}
            </label>
            <textarea
              rows={2}
              className="ui-textarea resize-y"
              value={recordPaymentNotes}
              onChange={(e) => setRecordPaymentNotes(e.target.value)}
              placeholder={t(
                'workOrders.viewModal.paymentTab.notesPlaceholder',
                'Enter notes or transaction details...',
              )}
            />
          </div>

          <div className="flex justify-end gap-2.5 pt-2">
            <button
              type="button"
              className="ui-btn-secondary"
              onClick={() => setIsRecordPaymentOpen(false)}
              disabled={submittingRecordPayment}
            >
              {t('common.cancel', 'Cancel')}
            </button>
            <button
              type="submit"
              className="ui-btn-primary"
              disabled={submittingRecordPayment || !recordPaymentAmount}
            >
              <AppIcon
                name={submittingRecordPayment ? 'progress_activity' : 'add_circle'}
                size="md"
                className={submittingRecordPayment ? 'animate-spin' : ''}
              />
              <span>
                {t('workOrders.viewModal.paymentTab.recordPaymentBtn', 'Record Payment')}
              </span>
            </button>
          </div>
        </form>
      </ModalShell>

      <DeleteConfirmationModal
        isOpen={Boolean(noteToDelete)}
        onClose={() => !deletingNote && setNoteToDelete(null)}
        onConfirm={handleConfirmDeleteNote}
        title={t('workOrders.editModal.deleteNoteConfirmTitle', 'Delete Note')}
        entityName={noteToDelete?.note}
        message={t(
          'workOrders.editModal.deleteNoteConfirmMsg',
          'Are you sure you want to delete this note? This action cannot be undone.',
        )}
        confirmText={t('common.delete', 'Delete')}
        loading={deletingNote}
        zIndex={1250}
      />
    </>
  );
};
