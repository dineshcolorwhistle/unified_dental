import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  X,
  Plus,
  Trash2,
  Pencil,
  ChevronUp,
  ChevronDown,
  Clock,
  Loader2,
  ShieldCheck,
  MessageSquare,
  Send,
  Save,
  AlertCircle,
  CheckCircle2,
  Lock,
  RotateCcw,
  DollarSign,
  PlusCircle,
  PlayCircle,
  XCircle,
  CircleDot,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { UserRoleBadge } from '../common/UserRoleBadge';
import { VerificationBadge } from '../common/VerificationBadge';
import { Wrench } from 'lucide-react';
import { useToast } from '../../core/context/ToastContext';
import { useAuth } from '../../core/context/AuthContext';
import { SearchableSelect } from '../common/SearchableSelect';
import { Tooltip } from '../common/Tooltip';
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
import { formatDateTime, formatCurrency } from '../../core/utils/dateUtils';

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
  let paymentStatusColor = 'var(--text-muted)';
  let paymentStatusBg = 'var(--bg-surface)';
  if (totalReceivedNum >= totalQuoteNum && totalQuoteNum > 0) {
    paymentStatusKey = 'statusPaid';
    paymentStatusColor = '#10b981';
    paymentStatusBg = 'rgba(16, 185, 129, 0.12)';
  } else if (totalReceivedNum > 0) {
    paymentStatusKey = 'statusPartiallyPaid';
    paymentStatusColor = '#f59e0b';
    paymentStatusBg = 'rgba(245, 158, 11, 0.12)';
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
          badgeBg: 'rgba(2, 132, 199, 0.12)',
          badgeColor: '#0284c7',
          icon: <Wrench size={12} style={{ color: '#0284c7', flexShrink: 0 }} />,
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
          badgeBg: 'rgba(79, 70, 229, 0.12)',
          badgeColor: '#4338ca',
          icon: <ShieldCheck size={12} style={{ color: '#4338ca', flexShrink: 0 }} />,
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
    badgeBg: 'rgba(79, 70, 229, 0.12)',
    badgeColor: '#4338ca',
    icon: <ShieldCheck size={12} style={{ color: '#4338ca', flexShrink: 0 }} />,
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
    } catch (err: any) {
      console.error('Failed to delete note', err);
      toast.error(err?.response?.data?.message || t('workOrders.editModal.deleteNoteFailed', 'Failed to delete note.'));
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

  const getStatusBg = (status: string) => {
    switch (status) {
      case 'IN_PROGRESS': return 'rgba(37, 99, 235, 0.1)';
      case 'PAUSED': return 'rgba(245, 158, 11, 0.1)';
      case 'COMPLETED': return 'rgba(16, 185, 129, 0.1)';
      case 'FAILED': return 'rgba(239, 68, 68, 0.1)';
      default: return 'var(--bg-surface)';
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'IN_PROGRESS': return 'var(--primary-600)';
      case 'PAUSED': return '#d97706';
      case 'COMPLETED': return '#10b981';
      case 'FAILED': return 'var(--rose-500)';
      default: return 'var(--text-muted)';
    }
  };

  const getStatusBorder = (status: string) => {
    switch (status) {
      case 'IN_PROGRESS': return 'rgba(37, 99, 235, 0.3)';
      case 'PAUSED': return 'rgba(245, 158, 11, 0.3)';
      case 'COMPLETED': return 'rgba(16, 185, 129, 0.3)';
      case 'FAILED': return 'rgba(239, 68, 68, 0.3)';
      default: return 'var(--border-color)';
    }
  };

  // Helper for Work Order Status Badge in Modal Header (Top-Right)
  const getWorkOrderStatusBadge = (status: string) => {
    switch (status) {
      case 'CREATED':
        return {
          label: t('enums.workOrderStatus.CREATED', 'Created'),
          bg: 'rgba(107, 114, 128, 0.12)',
          color: '#6b7280',
          border: 'rgba(107, 114, 128, 0.3)',
          icon: <CircleDot size={12} />,
        };
      case 'ASSIGNED':
        return {
          label: t('enums.workOrderStatus.ASSIGNED', 'Assigned'),
          bg: 'rgba(59, 130, 246, 0.12)',
          color: '#3b82f6',
          border: 'rgba(59, 130, 246, 0.3)',
          icon: <Clock size={12} />,
        };
      case 'IN_PROGRESS':
        return {
          label: t('enums.workOrderStatus.IN_PROGRESS', 'In Progress'),
          bg: 'rgba(245, 158, 11, 0.12)',
          color: '#f59e0b',
          border: 'rgba(245, 158, 11, 0.3)',
          icon: <PlayCircle size={12} />,
        };
      case 'INTERNAL_VERIFICATION':
        return {
          label: t('enums.workOrderStatus.INTERNAL_VERIFICATION', 'Internal Verification'),
          bg: 'rgba(139, 92, 246, 0.12)',
          color: '#8b5cf6',
          border: 'rgba(139, 92, 246, 0.3)',
          icon: <ShieldCheck size={12} />,
        };
      case 'EXTERNAL_VERIFICATION':
        return {
          label: t('enums.workOrderStatus.EXTERNAL_VERIFICATION', 'External Verification'),
          bg: 'rgba(99, 102, 241, 0.12)',
          color: '#6366f1',
          border: 'rgba(99, 102, 241, 0.3)',
          icon: <ShieldCheck size={12} />,
        };
      case 'COMPLETED':
        return {
          label: t('enums.workOrderStatus.COMPLETED', 'Completed'),
          bg: 'rgba(16, 185, 129, 0.12)',
          color: '#10b981',
          border: 'rgba(16, 185, 129, 0.3)',
          icon: <CheckCircle2 size={12} />,
        };
      case 'FAILED':
        return {
          label: t('enums.workOrderStatus.FAILED', 'Failed'),
          bg: 'rgba(239, 68, 68, 0.12)',
          color: '#ef4444',
          border: 'rgba(239, 68, 68, 0.3)',
          icon: <AlertCircle size={12} />,
        };
      case 'CANCELLED':
        return {
          label: t('enums.workOrderStatus.CANCELLED', 'Cancelled'),
          bg: 'rgba(239, 68, 68, 0.12)',
          color: '#ef4444',
          border: 'rgba(239, 68, 68, 0.3)',
          icon: <XCircle size={12} />,
        };
      default:
        return {
          label: status,
          bg: 'var(--bg-surface)',
          color: 'var(--text-muted)',
          border: 'var(--border-color)',
          icon: <CircleDot size={12} />,
        };
    }
  };

  // Helper for Process Step Status Badge in Tab 2 (View-only for admin, all verification & production non-editable)
  const renderStatusBadge = (status: string) => {
    let icon = <CircleDot size={12} />;
    if (status === 'COMPLETED') icon = <CheckCircle2 size={12} />;
    else if (status === 'IN_PROGRESS') icon = <PlayCircle size={12} />;
    else if (status === 'PAUSED') icon = <Clock size={12} />;
    else if (status === 'FAILED') icon = <AlertCircle size={12} />;
    else if (status === 'CANCELLED') icon = <XCircle size={12} />;

    return (
      <Tooltip
        content={t(
          'workOrders.editModal.processStatusReadOnly',
          'Process status is view-only and managed by technicians/verification workflow'
        )}
      >
        <div
          style={{
            width: '135px',
            flexShrink: 0,
            fontSize: '12px',
            fontWeight: 700,
            color: getStatusColor(status),
            backgroundColor: getStatusBg(status),
            padding: '6px 10px',
            borderRadius: '8px',
            textAlign: 'center',
            border: `1px solid ${getStatusBorder(status)}`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '6px',
            cursor: 'default',
            userSelect: 'none',
          }}
        >
          {icon}
          <span>{t(`enums.processStatus.${status}`, status.replace('_', ' '))}</span>
        </div>
      </Tooltip>
    );
  };

  return (
    <div className="modal-overlay" style={{ zIndex: 1060 }}>
      <div
        className="modal-content"
        style={{
          maxWidth: '820px',
          width: '95%',
          maxHeight: '92vh',
          display: 'flex',
          flexDirection: 'column',
          padding: 0,
          borderRadius: '16px',
          overflow: 'hidden',
          backgroundColor: 'var(--bg-card)',
          border: '1px solid var(--border-color)',
          boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
        }}
      >
        {/* ─── MODAL HEADER ─── */}
        <div
          className="modal-header"
          style={{
            padding: '16px 24px',
            borderBottom: '1px solid var(--border-color)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            backgroundColor: 'var(--bg-surface)',
          }}
        >
          <div>
            <h2 style={{ fontSize: '18px', fontWeight: 800, color: 'var(--text-heading)', margin: 0 }}>
              {t('workOrders.editModal.titleWithFolio', {
                folio: workOrder.folioNumber?.replace(/^#/, '') || '',
                defaultValue: `#${workOrder.folioNumber?.replace(/^#/, '')} – Edit`,
              })}
            </h2>
            <p style={{ margin: '2px 0 0', fontSize: '12px', color: 'var(--text-muted)' }}>
              {t('workOrders.editModal.subtitle', 'Edit existing dental lab work order details')}
            </p>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
            {workOrder.repetitionActive && (
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px',
                  padding: '4px 10px',
                  borderRadius: '999px',
                  fontSize: '11px',
                  fontWeight: 800,
                  backgroundColor: 'rgba(139, 92, 246, 0.12)',
                  color: '#7c3aed',
                  border: '1px solid rgba(139, 92, 246, 0.3)',
                }}
              >
                <RotateCcw size={11} />
                <span>
                  {t('repetition.activeAlertTitle', {
                    count: workOrder.repetitionCount || 1,
                    defaultValue: `Repetition Active (Cycle #${workOrder.repetitionCount || 1})`,
                  })}
                </span>
              </span>
            )}
            {!workOrder.repetitionActive && (workOrder.repetitionCount || 0) > 0 && (
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px',
                  padding: '4px 10px',
                  borderRadius: '999px',
                  fontSize: '11px',
                  fontWeight: 700,
                  backgroundColor: 'rgba(139, 92, 246, 0.1)',
                  color: '#7c3aed',
                  border: '1px solid rgba(139, 92, 246, 0.25)',
                }}
              >
                <RotateCcw size={11} />
                <span>
                  {t('repetition.repeatedBadge', {
                    count: workOrder.repetitionCount,
                    defaultValue: `Repeated (${workOrder.repetitionCount}x)`,
                  })}
                </span>
              </span>
            )}
            {/* WO Status in Top-Right Corner */}
            {(() => {
              const statusCfg = getWorkOrderStatusBadge(workOrder.status);
              return (
                <div
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    padding: '5px 12px',
                    borderRadius: '999px',
                    fontSize: '12px',
                    fontWeight: 700,
                    backgroundColor: statusCfg.bg,
                    color: statusCfg.color,
                    border: `1px solid ${statusCfg.border}`,
                  }}
                  title={t('workOrders.statusCalculatedTooltip', 'Work Order status derived from process workflow')}
                >
                  {statusCfg.icon}
                  <span>{statusCfg.label}</span>
                </div>
              );
            })()}

            <button
              type="button"
              onClick={onClose}
              className="btn-icon"
              style={{
                width: '32px',
                height: '32px',
                borderRadius: '8px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'var(--text-muted)',
                backgroundColor: 'transparent',
                border: 'none',
                cursor: 'pointer',
              }}
            >
              <X size={20} />
            </button>
          </div>
        </div>

        {/* ─── TAB NAVIGATION (Matching Screenshot) ─── */}
        <div
          className="tabs-header-scrollable"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            padding: '0 24px',
            borderBottom: '1px solid var(--border-color)',
            backgroundColor: 'var(--bg-surface)',
          }}
        >
          {/* Tab 1 */}
          <button
            type="button"
            onClick={() => setActiveTab(1)}
            style={{
              padding: '14px 16px',
              fontSize: '13px',
              fontWeight: 700,
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              border: 'none',
              borderBottom: activeTab === 1 ? '2px solid var(--primary-600)' : '2px solid transparent',
              color: activeTab === 1 ? 'var(--primary-600)' : 'var(--text-muted)',
              backgroundColor: 'transparent',
              cursor: 'pointer',
              transition: 'all 0.15s ease',
            }}
          >
            {t('workOrders.tabs.orderDetails', '1. Order Details')}
          </button>

          {/* Tab 2 with Badge */}
          <button
            type="button"
            onClick={() => setActiveTab(2)}
            style={{
              padding: '14px 16px',
              fontSize: '13px',
              fontWeight: 700,
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              border: 'none',
              borderBottom: activeTab === 2 ? '2px solid var(--primary-600)' : '2px solid transparent',
              color: activeTab === 2 ? 'var(--primary-600)' : 'var(--text-muted)',
              backgroundColor: 'transparent',
              cursor: 'pointer',
              transition: 'all 0.15s ease',
            }}
          >
            {t('workOrders.tabs.processSteps', '2. Process Steps')}
            <span
              style={{
                fontSize: '11px',
                fontWeight: 800,
                padding: '2px 7px',
                borderRadius: '999px',
                backgroundColor: activeTab === 2 ? 'rgba(37, 99, 235, 0.12)' : 'var(--badge-neutral-bg)',
                color: activeTab === 2 ? 'var(--primary-600)' : 'var(--text-muted)',
              }}
            >
              {processList.length}
            </span>
          </button>

          {/* Tab 3 */}
          <button
            type="button"
            onClick={() => setActiveTab(3)}
            style={{
              padding: '14px 16px',
              fontSize: '13px',
              fontWeight: 700,
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              border: 'none',
              borderBottom: activeTab === 3 ? '2px solid var(--primary-600)' : '2px solid transparent',
              color: activeTab === 3 ? 'var(--primary-600)' : 'var(--text-muted)',
              backgroundColor: 'transparent',
              cursor: 'pointer',
              transition: 'all 0.15s ease',
            }}
          >
            {t('workOrders.tabs.payments', '3. Payments')}
          </button>
        </div>

        {/* ─── MODAL SCROLLABLE BODY ─── */}
        <div
          ref={modalBodyRef}
          className="modal-body"
          style={{
            padding: '22px 24px',
            overflowY: 'auto',
            minHeight: '440px',
            flex: 1,
            backgroundColor: 'var(--bg-app)',
          }}
        >
          {loadingFresh ? (
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '60px 0',
                gap: '12px',
              }}
            >
              <Loader2 className="spinner" size={32} style={{ color: 'var(--primary-600)' }} />
              <span style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
                {t('common.loading', 'Loading details...')}
              </span>
            </div>
          ) : (
            <>
              {isCompletedOrder && (
                <div
                  style={{
                    padding: '12px 16px',
                    borderRadius: '10px',
                    backgroundColor: 'rgba(239, 68, 68, 0.08)',
                    border: '1px solid rgba(239, 68, 68, 0.25)',
                    color: 'var(--rose-600, #dc2626)',
                    fontSize: '13px',
                    fontWeight: 600,
                    display: 'flex',
                    alignItems: 'center',
                    gap: '10px',
                    marginBottom: '16px',
                  }}
                >
                  <AlertCircle size={18} style={{ flexShrink: 0 }} />
                  <span>
                    {t(
                      'workOrders.editModal.completedViewOnlyNotice',
                      'This Work Order has been completed and is view-only. Modifications are disabled.',
                    )}
                  </span>
                </div>
              )}
              {/* ══════════════════════════════════════════════════════════════
                  TAB 1: ORDER DETAILS & NOTES ACCORDION
              ══════════════════════════════════════════════════════════════ */}
              {activeTab === 1 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                  {/* Doctor & Patient */}
                  <div className="form-grid-2" style={{ gap: '16px' }}>
                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label" style={{ fontWeight: 600, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                        <span>{t('workOrders.form.doctor', 'Doctor')}</span>
                        <span style={{ fontSize: '11px', fontWeight: 500, color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                          <Lock size={11} /> {t('common.readOnly', 'Read-only')}
                        </span>
                      </label>
                      <SearchableSelect
                        options={doctorOptions}
                        value={doctorId}
                        onChange={() => {}}
                        disabled={true}
                        placeholder={t('workOrders.form.selectDoctor', 'Select a doctor')}
                        searchPlaceholder={t('workOrders.form.searchDoctor', 'Search doctor or clinic...')}
                        style={{ cursor: 'not-allowed', opacity: 0.85 }}
                      />
                    </div>

                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label" style={{ fontWeight: 600 }}>
                        {t('workOrders.form.patient', 'Patient')} <span style={{ color: 'var(--rose-500, #ef4444)' }}>*</span>
                      </label>
                      <input
                        type="text"
                        className={`form-input ${errors.patient ? 'has-error' : ''}`}
                        placeholder={t('workOrders.form.patientPlaceholder', 'Enter patient name...')}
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
                        <span className="form-error" style={{ fontSize: '11px', color: 'var(--rose-500)', marginTop: '4px', display: 'block' }}>
                          {errors.patient}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* File Number & Box Number */}
                  <div className="form-grid-2" style={{ gap: '16px' }}>
                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label" style={{ fontWeight: 600 }}>
                        {t('workOrders.form.fileNumber', 'File Number')}
                      </label>
                      <input
                        type="text"
                        className="form-input"
                        placeholder="e.g., EXP-2026-004"
                        value={fileNumber}
                        onChange={(e) => setFileNumber(e.target.value)}
                      />
                    </div>

                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label" style={{ fontWeight: 600 }}>
                        {t('workOrders.form.boxNumber', 'Box Number')}
                      </label>
                      <input
                        type="text"
                        className="form-input"
                        placeholder="e.g., BX-12"
                        value={boxNumber}
                        onChange={(e) => setBoxNumber(e.target.value)}
                      />
                    </div>
                  </div>

                  {/* Delivery Date & Prosthesis Type (Prosthesis Non-editable) */}
                  <div className="form-grid-2" style={{ gap: '16px' }}>
                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label" style={{ fontWeight: 600 }}>
                        {t('workOrders.form.deliveryDate', 'Delivery Date')}
                      </label>
                      <input
                        type="date"
                        className="form-input"
                        value={deliveryDate}
                        onChange={(e) => setDeliveryDate(e.target.value)}
                      />
                    </div>

                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label" style={{ fontWeight: 600, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                        <span>{t('workOrders.form.prosthesisType', 'Prosthesis Type')}</span>
                        <span style={{ fontSize: '11px', fontWeight: 500, color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                          <Lock size={11} /> {t('common.readOnly', 'Read-only')}
                        </span>
                      </label>
                      <SearchableSelect
                        options={prosthesisTypeOptions}
                        value={prosthesisTypeId}
                        onChange={() => {}}
                        disabled={true}
                        placeholder={t('workOrders.form.selectProsthesisType', 'Select prosthesis type...')}
                        searchPlaceholder={t('workOrders.form.searchProsthesis', 'Search prosthesis type...')}
                        style={{ cursor: 'not-allowed', opacity: 0.85 }}
                      />
                    </div>
                  </div>

                  {/* Color / Shade */}
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label" style={{ fontWeight: 600 }}>
                      {t('workOrders.form.color', 'Color / Shade')}{' '}
                      <span style={{ color: 'var(--rose-500)' }}>*</span>
                    </label>
                    <input
                      type="text"
                      className="form-input"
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
                      <p style={{ color: 'var(--rose-500)', fontSize: '12px', margin: '4px 0 0' }}>
                        {errors.color}
                      </p>
                    )}
                  </div>

                  {/* Clinical Specifications */}
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label" style={{ fontWeight: 600 }}>
                      {t('workOrders.form.specification', 'Clinical Specification / Instructions')}{' '}
                      <span style={{ color: 'var(--rose-500)' }}>*</span>
                    </label>
                    <textarea
                      rows={2}
                      className="form-input"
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
                      style={{ resize: 'vertical' }}
                    />
                    {errors.specification && (
                      <p style={{ color: 'var(--rose-500)', fontSize: '12px', margin: '4px 0 0' }}>
                        {errors.specification}
                      </p>
                    )}
                  </div>

                  {/* ─── NOTES HISTORY ACCORDION (Requirement 5) ─── */}
                  <div
                    style={{
                      border: '1px solid var(--border-color)',
                      borderRadius: '12px',
                      backgroundColor: 'var(--bg-card)',
                      overflow: 'hidden',
                      marginTop: '6px',
                    }}
                  >
                    {/* Accordion Header */}
                    <button
                      type="button"
                      onClick={() => setIsNotesAccordionOpen((prev) => !prev)}
                      style={{
                        width: '100%',
                        padding: '14px 18px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        border: 'none',
                        background: 'transparent',
                        cursor: 'pointer',
                        textAlign: 'left',
                        backgroundColor: 'var(--bg-surface)',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                        <div
                          style={{
                            width: '28px',
                            height: '28px',
                            borderRadius: '8px',
                            backgroundColor: 'rgba(37, 99, 235, 0.12)',
                            color: 'var(--primary-600)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                          }}
                        >
                          <MessageSquare size={16} />
                        </div>
                        <span style={{ fontSize: '14px', fontWeight: 700, color: 'var(--text-heading)' }}>
                          {t('workOrders.editModal.notesAccordionTitle', 'Notes & History')}
                        </span>
                        <span
                          style={{
                            fontSize: '11px',
                            fontWeight: 800,
                            padding: '2px 8px',
                            borderRadius: '999px',
                            backgroundColor: 'rgba(37, 99, 235, 0.1)',
                            color: 'var(--primary-600)',
                          }}
                        >
                          {notesList.length}
                        </span>
                      </div>

                      <div style={{ color: 'var(--text-muted)' }}>
                        {isNotesAccordionOpen ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
                      </div>
                    </button>

                    {/* Accordion Content */}
                    {isNotesAccordionOpen && (
                      <div
                        style={{
                          padding: '16px 18px',
                          borderTop: '1px solid var(--border-color)',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '14px',
                          backgroundColor: 'var(--bg-card)',
                        }}
                      >
                        {/* Inline Add Note Form */}
                        <form onSubmit={handlePostNote} style={{ display: 'flex', gap: '10px' }}>
                          <input
                            type="text"
                            className="form-input"
                            placeholder={t('workOrders.editModal.newNotePlaceholder', 'Write a note or clinical update...')}
                            value={newNoteText}
                            onChange={(e) => setNewNoteText(e.target.value)}
                            disabled={addingNote}
                            style={{ flex: 1, fontSize: '13px' }}
                          />
                          <button
                            type="submit"
                            className="btn btn-primary"
                            disabled={addingNote || !newNoteText.trim()}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '6px',
                              fontWeight: 700,
                              fontSize: '13px',
                              whiteSpace: 'nowrap',
                              padding: '8px 14px',
                            }}
                          >
                            {addingNote ? (
                              <Loader2 size={14} className="spinner" />
                            ) : (
                              <Send size={14} />
                            )}
                            <span>{t('workOrders.editModal.addNoteBtn', 'Post Note')}</span>
                          </button>
                        </form>

                        {/* Existing Notes Timeline */}
                        {notesList.length === 0 ? (
                          <p
                            style={{
                              fontSize: '12px',
                              fontStyle: 'italic',
                              color: 'var(--text-muted)',
                              textAlign: 'center',
                              margin: '8px 0',
                            }}
                          >
                            {t('workOrders.editModal.noNotesRecorded', 'No notes recorded yet for this work order.')}
                          </p>
                        ) : (
                          <div
                            style={{
                              display: 'flex',
                              flexDirection: 'column',
                              gap: '10px',
                              maxHeight: '220px',
                              overflowY: 'auto',
                              paddingRight: '4px',
                            }}
                          >
                            {notesList.map((item) => {
                              const isAuthor = item.userId === user?.id || (item.user && item.user.id === user?.id);
                              const canEditOrDelete = isAdmin || isAuthor;
                              const isEditing = editingNoteId === item.id;

                              return (
                                <div
                                  key={item.id}
                                  style={{
                                    padding: '10px 14px',
                                    borderRadius: '8px',
                                    backgroundColor: 'var(--bg-surface)',
                                    border: '1px solid var(--border-color)',
                                    display: 'flex',
                                    flexDirection: 'column',
                                    gap: '6px',
                                  }}
                                >
                                  <div
                                    style={{
                                      display: 'flex',
                                      alignItems: 'center',
                                      justifyContent: 'space-between',
                                    }}
                                  >
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                      <span style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-heading)' }}>
                                        {item.user?.name || t('common.user', 'User')}
                                      </span>
                                      {isAuthor && (
                                        <span
                                          style={{
                                            fontSize: '10px',
                                            fontWeight: 700,
                                            padding: '1px 5px',
                                            borderRadius: '4px',
                                            backgroundColor: 'rgba(37, 99, 235, 0.1)',
                                            color: 'var(--primary-600)',
                                          }}
                                        >
                                          {t('common.you', 'You')}
                                        </span>
                                      )}
                                    </div>

                                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                      <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                                        {formatDateTime(item.createdAt)}
                                      </span>

                                      {/* Role-based Edit & Delete (Admin can edit/delete all; Technician only own notes) */}
                                      {canEditOrDelete && !isEditing && (
                                        <div style={{ display: 'flex', alignItems: 'center', gap: '2px' }}>
                                          <Tooltip content={t('common.edit', 'Edit')}>
                                            <button
                                              type="button"
                                              className="btn-icon"
                                              onClick={() => handleStartEditNote(item)}
                                              style={{
                                                width: '24px',
                                                height: '24px',
                                                borderRadius: '4px',
                                                display: 'flex',
                                                alignItems: 'center',
                                                justifyContent: 'center',
                                                color: 'var(--text-muted)',
                                                backgroundColor: 'transparent',
                                                border: 'none',
                                                cursor: 'pointer',
                                              }}
                                              onMouseEnter={(e) => {
                                                e.currentTarget.style.color = 'var(--primary-600)';
                                                e.currentTarget.style.backgroundColor = 'rgba(37, 99, 235, 0.08)';
                                              }}
                                              onMouseLeave={(e) => {
                                                e.currentTarget.style.color = 'var(--text-muted)';
                                                e.currentTarget.style.backgroundColor = 'transparent';
                                              }}
                                            >
                                              <Pencil size={12} />
                                            </button>
                                          </Tooltip>

                                          <Tooltip content={t('common.delete', 'Delete')}>
                                            <button
                                              type="button"
                                              className="btn-icon"
                                              onClick={() => setNoteToDelete(item)}
                                              style={{
                                                width: '24px',
                                                height: '24px',
                                                borderRadius: '4px',
                                                display: 'flex',
                                                alignItems: 'center',
                                                justifyContent: 'center',
                                                color: 'var(--rose-500)',
                                                backgroundColor: 'transparent',
                                                border: 'none',
                                                cursor: 'pointer',
                                              }}
                                              onMouseEnter={(e) => {
                                                e.currentTarget.style.backgroundColor = 'rgba(239, 68, 68, 0.08)';
                                              }}
                                              onMouseLeave={(e) => {
                                                e.currentTarget.style.backgroundColor = 'transparent';
                                              }}
                                            >
                                              <Trash2 size={12} />
                                            </button>
                                          </Tooltip>
                                        </div>
                                      )}
                                    </div>
                                  </div>

                                  {isEditing ? (
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '2px' }}>
                                      <textarea
                                        rows={2}
                                        className="form-input"
                                        value={editingNoteText}
                                        onChange={(e) => setEditingNoteText(e.target.value)}
                                        disabled={savingNoteId === item.id}
                                        style={{ fontSize: '12px', resize: 'vertical' }}
                                        autoFocus
                                      />
                                      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '6px' }}>
                                        <button
                                          type="button"
                                          className="btn btn-secondary btn-sm"
                                          onClick={handleCancelEditNote}
                                          disabled={savingNoteId === item.id}
                                          style={{ padding: '4px 8px', fontSize: '11px' }}
                                        >
                                          <X size={12} />
                                          <span>{t('common.cancel', 'Cancel')}</span>
                                        </button>
                                        <button
                                          type="button"
                                          className="btn btn-primary btn-sm"
                                          onClick={() => handleSaveEditNote(item.id)}
                                          disabled={savingNoteId === item.id || !editingNoteText.trim()}
                                          style={{ padding: '4px 10px', fontSize: '11px', fontWeight: 700 }}
                                        >
                                          {savingNoteId === item.id ? (
                                            <Loader2 size={12} className="spinner" />
                                          ) : (
                                            <CheckCircle2 size={12} />
                                          )}
                                          <span>{t('common.save', 'Save')}</span>
                                        </button>
                                      </div>
                                    </div>
                                  ) : (
                                    <p
                                      style={{
                                        fontSize: '13px',
                                        color: 'var(--text-main)',
                                        margin: 0,
                                        whiteSpace: 'pre-wrap',
                                        lineHeight: 1.4,
                                      }}
                                    >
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
                  </div>
                </div>
              )}

              {/* ══════════════════════════════════════════════════════════════
                  TAB 2: PROCESS STEPS (Matching Screenshot)
              ══════════════════════════════════════════════════════════════ */}
              {activeTab === 2 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                  {/* Rework Mode Alert Banner */}
                  {reworkMode && (
                    <div
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '10px',
                        padding: '12px 16px',
                        borderRadius: '10px',
                        backgroundColor: 'rgba(239, 68, 68, 0.1)',
                        border: '1px solid rgba(239, 68, 68, 0.25)',
                        color: 'var(--rose-600)',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                        <AlertCircle size={18} style={{ flexShrink: 0 }} />
                        <div style={{ fontSize: '13px', fontWeight: 600 }}>
                          {t('rework.selectStepsInstruction', 'Select the completed production steps that require rework. Technicians will be notified to redo the selected steps.')}
                        </div>
                      </div>
                      <div>
                        <label
                          htmlFor="edit-wo-rework-notes"
                          style={{
                            display: 'block',
                            fontSize: '11px',
                            fontWeight: 700,
                            color: 'var(--rose-600)',
                            marginBottom: '4px',
                          }}
                        >
                          {t('rework.notesLabel', 'Rework Notes (Optional)')}
                        </label>
                        <input
                          id="edit-wo-rework-notes"
                          type="text"
                          className="form-input"
                          value={reworkNotes}
                          onChange={(e) => setReworkNotes(e.target.value)}
                          placeholder={t('rework.notesPlaceholder', 'Specify what needs to be corrected...')}
                          style={{ fontSize: '13px', backgroundColor: 'var(--bg-card)' }}
                        />
                      </div>
                    </div>
                  )}

                  {/* Top Bar: Title & Count & Add Process Button */}
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <h3 style={{ fontSize: '15px', fontWeight: 800, color: 'var(--text-heading)', margin: 0 }}>
                        {t('workOrders.processAssignmentTitle', 'Process Steps Assignment')}
                      </h3>
                      <span
                        style={{
                          fontSize: '12px',
                          fontWeight: 800,
                          padding: '2px 8px',
                          borderRadius: '999px',
                          backgroundColor: 'rgba(37, 99, 235, 0.12)',
                          color: 'var(--primary-600)',
                        }}
                      >
                        {processList.length}
                      </span>
                    </div>

                    {!showAddProcess && !reworkMode && (
                      <button
                        type="button"
                        onClick={handleOpenAddProcess}
                        className="btn btn-secondary btn-sm"
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '6px',
                          fontWeight: 700,
                        }}
                      >
                        <Plus size={14} />
                        <span>{t('workOrders.addProcessBtn', 'Add Process')}</span>
                      </button>
                    )}
                  </div>

                  {/* Process Step Cards List (Rendered at top) */}
                  {processList.length === 0 ? (
                    <div
                      style={{
                        padding: '36px 16px',
                        textAlign: 'center',
                        backgroundColor: 'var(--bg-card)',
                        borderRadius: '12px',
                        border: '1px dashed var(--border-color)',
                      }}
                    >
                      <Clock size={32} style={{ color: 'var(--text-muted)', marginBottom: '8px', opacity: 0.5 }} />
                      <p style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-heading)', margin: '0 0 4px' }}>
                        {t('workOrders.noProcesses', 'No process steps added yet')}
                      </p>
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                      {processList.map((step, idx) => {
                        const isExt = step.processType === 'EXTERNAL_VERIFICATION';
                        const isInt = step.processType === 'INTERNAL_VERIFICATION' || step.isVerification;
                        // Technician dropdown is editable ONLY when status is Not Started
                        const isStepNotStarted = !step.status || step.status === 'NOT_STARTED';
                        const isStepStarted = !isStepNotStarted;
                        const isStarted = isStepStarted;

                        // Highlight currently ongoing / active process step
                        const isCurrentProcess = idx === currentProcessIndex;
                        const isOngoing = step.status === 'IN_PROGRESS';
                        const isPaused = step.status === 'PAUSED';

                          const currentAssigneeName =
                            technicians.find((t) => t.id === step.technicianId)?.name ||
                            labAdmins.find((a) => a.id === step.technicianId)?.name ||
                            step.technicianName;

                          // Filter existing process assignee options based on process type:
                          // - Internal Verification: All Admins
                          // - Production: All Technicians and Admins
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
                              className="process-edit-item-row"
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: '12px',
                                padding: isCurrentProcess ? '12px 14px' : '10px 14px',
                                backgroundColor: isCurrentProcess ? 'rgba(37, 99, 235, 0.06)' : 'var(--bg-card)',
                                border: isCurrentProcess
                                  ? '2px solid var(--primary-600)'
                                  : isExt
                                  ? '1px solid rgba(13, 148, 136, 0.35)'
                                  : isInt
                                  ? '1px solid rgba(245, 158, 11, 0.35)'
                                  : '1px solid var(--border-color)',
                                borderLeft: isCurrentProcess
                                  ? '6px solid var(--primary-600)'
                                  : isExt
                                  ? '4px solid #0d9488'
                                  : isInt
                                  ? '4px solid #f59e0b'
                                  : '1px solid var(--border-color)',
                                borderRadius: '10px',
                                boxShadow: isCurrentProcess
                                  ? '0 4px 18px -2px rgba(37, 99, 235, 0.22), 0 0 0 1px rgba(37, 99, 235, 0.18)'
                                  : 'none',
                                transition: 'all 0.15s ease',
                              }}
                            >
                              {/* Sequence Circle */}
                              <div
                                style={{
                                  width: '28px',
                                  height: '28px',
                                  borderRadius: '50%',
                                  backgroundColor: isCurrentProcess
                                    ? 'var(--primary-600)'
                                    : isExt
                                    ? 'rgba(13, 148, 136, 0.15)'
                                    : isInt
                                    ? 'rgba(245, 158, 11, 0.15)'
                                    : 'rgba(37, 99, 235, 0.15)',
                                  color: isCurrentProcess
                                    ? '#ffffff'
                                    : isExt
                                    ? '#0d9488'
                                    : isInt
                                    ? '#d97706'
                                    : 'var(--primary-600)',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  fontSize: '12px',
                                  fontWeight: 800,
                                  flexShrink: 0,
                                  boxShadow: isCurrentProcess ? '0 0 0 3px rgba(37, 99, 235, 0.28)' : 'none',
                                }}
                              >
                                {idx + 1}
                              </div>

                              {/* Process Name & Badges */}
                              <div style={{ flex: 1, minWidth: 0 }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                                  <div
                                    style={{
                                      fontSize: isCurrentProcess ? '14px' : '13px',
                                      fontWeight: isCurrentProcess ? 800 : 700,
                                      color: isCurrentProcess ? 'var(--primary-600)' : 'var(--text-heading)',
                                      whiteSpace: 'nowrap',
                                      overflow: 'hidden',
                                      textOverflow: 'ellipsis',
                                    }}
                                  >
                                    {step.processName}
                                  </div>

                                  {/* Highlight Badge for Current Process */}
                                  {isCurrentProcess && (
                                    <span
                                      style={{
                                        fontSize: '10px',
                                        fontWeight: 800,
                                        color: isPaused ? '#d97706' : 'var(--primary-600)',
                                        backgroundColor: isPaused ? 'rgba(245, 158, 11, 0.12)' : 'rgba(37, 99, 235, 0.12)',
                                        border: isPaused ? '1px solid rgba(245, 158, 11, 0.35)' : '1px solid rgba(37, 99, 235, 0.35)',
                                        padding: '2px 8px',
                                        borderRadius: '999px',
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        gap: '5px',
                                        letterSpacing: '0.02em',
                                        textTransform: 'uppercase',
                                        flexShrink: 0,
                                        boxShadow: isPaused ? 'none' : '0 1px 3px rgba(37, 99, 235, 0.15)',
                                      }}
                                    >
                                      <span
                                        style={{
                                          width: '6px',
                                          height: '6px',
                                          borderRadius: '50%',
                                          backgroundColor: isPaused ? '#d97706' : 'var(--primary-600)',
                                          boxShadow: isPaused ? 'none' : '0 0 6px var(--primary-600)',
                                        }}
                                      />
                                      <span>
                                        {isOngoing
                                          ? t('workOrders.editModal.currentOngoingProcess', 'In Progress (Current)')
                                          : isPaused
                                          ? t('workOrders.editModal.currentPausedProcess', 'Paused (Current)')
                                          : t('workOrders.editModal.currentProcess', 'Current Process')}
                                      </span>
                                    </span>
                                  )}

                                  {/* Rework Active Badge */}
                                  {step.reworkActive && (
                                    <span
                                      style={{
                                        fontSize: '10px',
                                        fontWeight: 800,
                                        color: '#ef4444',
                                        backgroundColor: 'rgba(239, 68, 68, 0.12)',
                                        border: '1px solid rgba(239, 68, 68, 0.35)',
                                        padding: '2px 8px',
                                        borderRadius: '999px',
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        gap: '4px',
                                        flexShrink: 0,
                                      }}
                                    >
                                      <RotateCcw size={10} />
                                      <span>
                                        {t('rework.activeAlertTitle', {
                                          count: step.reworkCount || 1,
                                          defaultValue: `Rework Active (Cycle #${step.reworkCount || 1})`,
                                        })}
                                      </span>
                                    </span>
                                  )}

                                  {/* Rework History Count Badge */}
                                  {!step.reworkActive && (step.reworkCount || 0) > 0 && (
                                    <span
                                      style={{
                                        fontSize: '10px',
                                        fontWeight: 700,
                                        color: '#d97706',
                                        backgroundColor: 'rgba(245, 158, 11, 0.12)',
                                        border: '1px solid rgba(245, 158, 11, 0.3)',
                                        padding: '2px 7px',
                                        borderRadius: '999px',
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        gap: '4px',
                                        flexShrink: 0,
                                      }}
                                    >
                                      <RotateCcw size={10} />
                                      <span>
                                        {t('rework.repeatedBadge', {
                                          count: step.reworkCount,
                                          defaultValue: `Reworked (${step.reworkCount}x)`,
                                        })}
                                      </span>
                                    </span>
                                  )}

                                  {/* Rework Selection Checkbox (beside process name) */}
                                  {reworkMode && step.status === 'COMPLETED' && !step.isVerification && step.processType === 'PRODUCTION' && (
                                    <label
                                      style={{
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        gap: '5px',
                                        padding: '3px 8px',
                                        borderRadius: '6px',
                                        backgroundColor: reworkSelectedProcessIds.includes(step.id || step.processId || '')
                                          ? 'rgba(239, 68, 68, 0.12)'
                                          : 'var(--bg-surface)',
                                        border: reworkSelectedProcessIds.includes(step.id || step.processId || '')
                                          ? '1.5px solid var(--rose-500)'
                                          : '1px solid var(--border-color)',
                                        color: reworkSelectedProcessIds.includes(step.id || step.processId || '')
                                          ? 'var(--rose-600)'
                                          : 'var(--text-muted)',
                                        fontWeight: 700,
                                        fontSize: '11px',
                                        cursor: 'pointer',
                                        userSelect: 'none',
                                        transition: 'all 0.15s ease',
                                        flexShrink: 0,
                                      }}
                                    >
                                      <input
                                        type="checkbox"
                                        checked={reworkSelectedProcessIds.includes(step.id || step.processId || '')}
                                        onChange={(e) => {
                                          const id = step.id || step.processId || '';
                                          if (e.target.checked) {
                                            setReworkSelectedProcessIds((prev) => [...prev, id]);
                                          } else {
                                            setReworkSelectedProcessIds((prev) => prev.filter((x) => x !== id));
                                          }
                                        }}
                                        style={{ accentColor: 'var(--rose-600)', width: '14px', height: '14px', cursor: 'pointer' }}
                                      />
                                      <span>{t('rework.checkboxLabel', 'Rework')}</span>
                                    </label>
                                  )}
                                </div>
                                <div style={{ marginTop: '3px' }}>
                                  <VerificationBadge type={step.processType} isVerification={step.isVerification} />
                                </div>
                              </div>

                              {/* Assignee Selector:
                                  - External verification: Doctor (read-only)
                                  - Started process: Technician locked (read-only)
                                  - Not Started process: Editable dropdown
                              */}
                              <div className="process-edit-assignee-col" style={{ width: '210px', flexShrink: 0 }}>
                                {isExt ? (
                                  <div style={{ display: 'flex', alignItems: 'center', height: '38px', padding: '0 10px', borderRadius: '8px', backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-color)' }}>
                                    <UserRoleBadge
                                      role="doctor"
                                      name={selectedDoctor ? selectedDoctor.name : t('workOrders.assignedDoctor', 'Assigned Doctor')}
                                    />
                                  </div>
                                ) : isStepStarted ? (
                                  <Tooltip content={t('workOrders.editModal.cannotChangeStartedTech', 'Assigned technician cannot be changed after process has started')}>
                                    <div
                                      style={{
                                        display: 'flex',
                                        alignItems: 'center',
                                        gap: '6px',
                                        padding: '7px 10px',
                                        borderRadius: '8px',
                                        backgroundColor: 'var(--bg-surface)',
                                        border: '1px solid var(--border-color)',
                                        fontSize: '12px',
                                        fontWeight: 600,
                                        color: 'var(--text-main)',
                                        cursor: 'not-allowed',
                                      }}
                                    >
                                      <Lock size={13} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
                                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                        {currentAssigneeName || t('common.unassigned', 'Unassigned')}
                                      </span>
                                    </div>
                                  </Tooltip>
                                ) : isInt ? (
                                  <SearchableSelect
                                    options={stepAssigneeOptions}
                                    value={step.technicianId || ''}
                                    onChange={(val) => updateProcessTechnician(idx, val)}
                                    placeholder={t('workOrders.selectAdmin', 'Select administrator...')}
                                    searchPlaceholder={t('workOrders.searchAdmin', 'Search admin...')}
                                    style={{ fontSize: '12px' }}
                                  />
                                ) : (
                                  <SearchableSelect
                                    options={stepAssigneeOptions}
                                    value={step.technicianId || ''}
                                    onChange={(val) => updateProcessTechnician(idx, val)}
                                    placeholder={t('workOrders.form.selectTechnicianOrAdmin', 'Select technician or admin...')}
                                    searchPlaceholder={t('workOrders.form.searchTechOrAdmin', 'Search technician or admin...')}
                                    style={{ fontSize: '12px' }}
                                  />
                                )}
                              </div>

                              {/* Process Status (View-only for admin across all process types) */}
                              {renderStatusBadge(step.status)}

                              {/* Action Buttons: Up, Down, Delete (Hidden in reworkMode) */}
                              {!reworkMode && (
                            <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexShrink: 0 }}>
                              <Tooltip content={t('common.moveUp', 'Move Up')}>
                                <button
                                  type="button"
                                  className="btn-icon"
                                  disabled={idx === 0 || isStarted}
                                  onClick={() => moveProcess(idx, 'up')}
                                  style={{
                                    width: '26px',
                                    height: '26px',
                                    borderRadius: '6px',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    border: '1px solid var(--border-color)',
                                    backgroundColor: 'var(--bg-surface)',
                                    color: idx === 0 || isStarted ? 'var(--text-disabled)' : 'var(--text-main)',
                                    cursor: idx === 0 || isStarted ? 'not-allowed' : 'pointer',
                                  }}
                                >
                                  <ChevronUp size={14} />
                                </button>
                              </Tooltip>

                              <Tooltip content={t('common.moveDown', 'Move Down')}>
                                <button
                                  type="button"
                                  className="btn-icon"
                                  disabled={idx === processList.length - 1 || isStarted}
                                  onClick={() => moveProcess(idx, 'down')}
                                  style={{
                                    width: '26px',
                                    height: '26px',
                                    borderRadius: '6px',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    border: '1px solid var(--border-color)',
                                    backgroundColor: 'var(--bg-surface)',
                                    color:
                                      idx === processList.length - 1 || isStarted
                                        ? 'var(--text-disabled)'
                                        : 'var(--text-main)',
                                    cursor: idx === processList.length - 1 || isStarted ? 'not-allowed' : 'pointer',
                                  }}
                                >
                                  <ChevronDown size={14} />
                                </button>
                              </Tooltip>

                              {/* Delete Button (Locked once started) */}
                              {isStarted ? (
                                <Tooltip content={t('workOrders.editModal.cannotDeleteStarted', 'Cannot delete a process that has already started')}>
                                  <button
                                    type="button"
                                    disabled
                                    style={{
                                      width: '26px',
                                      height: '26px',
                                      borderRadius: '6px',
                                      display: 'flex',
                                      alignItems: 'center',
                                      justifyContent: 'center',
                                      border: '1px solid var(--border-color)',
                                      backgroundColor: 'var(--bg-surface)',
                                      color: 'var(--text-disabled)',
                                      cursor: 'not-allowed',
                                    }}
                                  >
                                    <Trash2 size={13} />
                                  </button>
                                </Tooltip>
                              ) : (
                                <Tooltip content={t('common.delete', 'Delete')}>
                                  <button
                                    type="button"
                                    className="btn-icon"
                                    onClick={() => removeProcess(idx)}
                                    style={{
                                      width: '26px',
                                      height: '26px',
                                      borderRadius: '6px',
                                      display: 'flex',
                                      alignItems: 'center',
                                      justifyContent: 'center',
                                      border: '1px solid var(--border-color)',
                                      backgroundColor: 'var(--bg-surface)',
                                      color: 'var(--rose-500)',
                                      cursor: 'pointer',
                                    }}
                                  >
                                    <Trash2 size={13} />
                                  </button>
                                </Tooltip>
                              )}
                            </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* ─── ADD PROCESS AT THE END OF THE LIST (Requirements 1 & 2) ─── */}
                  {showAddProcess && (
                    <div
                      ref={addProcessCardRef}
                      style={{
                        padding: '16px',
                        backgroundColor: 'var(--bg-card)',
                        border: '1px solid var(--border-color)',
                        borderRadius: '12px',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '12px',
                        marginTop: '4px',
                        boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.05)',
                      }}
                    >
                      <div className="form-grid-2" style={{ gap: '14px' }}>
                        <div>
                          <label className="form-label" style={{ fontSize: '12px', fontWeight: 600 }}>
                            {t('workOrders.selectProcess', 'Select Process')}
                          </label>
                          <SearchableSelect
                            options={availableProcessOptions}
                            value={newProcessId}
                            onChange={handleSelectNewProcess}
                            placeholder={t('workOrders.chooseProcessPlaceholder', 'Choose process...')}
                            searchPlaceholder={t('workOrders.searchProcesses', 'Search processes...')}
                          />
                        </div>

                        <div>
                          <label className="form-label" style={{ fontSize: '12px', fontWeight: 600 }}>
                            {t('workOrders.assignTechnician', 'Assign Technician / Admin')}
                          </label>
                          {(() => {
                            const selectedProc = availableProcesses.find((p) => p.id === newProcessId);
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
                                  className="form-input"
                                  value={selectedDoctor ? selectedDoctor.name : t('workOrders.assignedDoctor', 'Assigned Doctor')}
                                  style={{
                                    backgroundColor: 'var(--bg-surface)',
                                    cursor: 'default',
                                    fontWeight: 600,
                                    fontSize: '12px',
                                  }}
                                />
                              );
                            }

                            if (isInt) {
                              return (
                                <SearchableSelect
                                  options={internalVerificationOptions}
                                  value={newProcessTechnicianId}
                                  onChange={(val) => setNewProcessTechnicianId(val)}
                                  placeholder={t('workOrders.selectAdmin', 'Select administrator...')}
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
                                  placeholder={t('workOrders.form.selectTechnicianOrAdmin', 'Select technician or admin...')}
                                  searchPlaceholder={t('workOrders.form.searchTechOrAdmin', 'Search technician or admin...')}
                                  style={{ fontSize: '12px' }}
                                />
                              );
                            }

                            // Initially before a process is selected: display all technicians and admins (Requirement 2)
                            return (
                              <SearchableSelect
                                options={allAssigneeOptions}
                                value={newProcessTechnicianId}
                                onChange={(val) => setNewProcessTechnicianId(val)}
                                placeholder={t('workOrders.form.selectTechnicianOrAdmin', 'Select technician or admin...')}
                                searchPlaceholder={t('workOrders.form.searchTechOrAdmin', 'Search technician or admin...')}
                                style={{ fontSize: '12px' }}
                              />
                            );
                          })()}
                        </div>
                      </div>

                      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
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
                          className="btn btn-primary btn-sm"
                          onClick={handleAddProcess}
                          style={{ fontWeight: 700 }}
                        >
                          {t('workOrders.addStep', 'Add Step')}
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Optional Bottom "+ Add Process" Button when list has items */}
                  {!showAddProcess && processList.length > 0 && (
                    <button
                      type="button"
                      onClick={handleOpenAddProcess}
                      className="btn btn-secondary btn-sm"
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '6px',
                        fontWeight: 700,
                        padding: '10px 16px',
                        borderRadius: '10px',
                        border: '1px dashed var(--border-color)',
                        backgroundColor: 'var(--bg-surface)',
                        width: '100%',
                        marginTop: '4px',
                      }}
                    >
                      <Plus size={15} />
                      <span>{t('workOrders.addProcessBtn', 'Add Process')}</span>
                    </button>
                  )}
                </div>
              )}

              {/* ══════════════════════════════════════════════════════════════
                  TAB 3: PAYMENTS
              ══════════════════════════════════════════════════════════════ */}
              {activeTab === 3 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
                  {/* Financial Summary Card */}
                  <div
                    style={{
                      padding: '20px',
                      backgroundColor: 'var(--bg-card)',
                      border: '1px solid var(--border-color)',
                      borderRadius: '12px',
                    }}
                  >
                    <h3 style={{ fontSize: '14px', fontWeight: 800, color: 'var(--text-heading)', margin: '0 0 16px' }}>
                      {t('workOrders.viewModal.financials', 'Financial Summary')}
                    </h3>

                    <div className="form-grid-4" style={{ gap: '16px', alignItems: 'start' }}>
                      {/* 1. Total Quote */}
                      <div>
                        <label
                          style={{
                            display: 'block',
                            fontSize: '12px',
                            fontWeight: 700,
                            color: 'var(--text-muted)',
                            textTransform: 'uppercase',
                            letterSpacing: '0.04em',
                            marginBottom: '8px',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {t('workOrders.form.totalQuote', 'Total Quote ($)')}
                        </label>
                        <div style={{ position: 'relative' }}>
                          <span style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', fontWeight: 700 }}>
                            $
                          </span>
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            className="form-input"
                            value={totalQuote}
                            onChange={(e) => setTotalQuote(e.target.value)}
                            placeholder="0.00"
                            style={{ paddingLeft: '28px', height: '42px', fontWeight: 700, fontSize: '15px' }}
                          />
                        </div>
                      </div>

                      {/* 2. Total Received */}
                      <div>
                        <label
                          style={{
                            display: 'block',
                            fontSize: '12px',
                            fontWeight: 700,
                            color: 'var(--text-muted)',
                            textTransform: 'uppercase',
                            letterSpacing: '0.04em',
                            marginBottom: '8px',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {t('workOrders.viewModal.paymentTab.receivedAmount', 'Total Received')}
                        </label>
                        <div
                          style={{
                            height: '42px',
                            padding: '0 14px',
                            backgroundColor: 'var(--bg-surface)',
                            border: '1px solid var(--border-color)',
                            borderRadius: '8px',
                            fontWeight: 800,
                            color: '#10b981',
                            fontSize: '15px',
                            display: 'flex',
                            alignItems: 'center',
                          }}
                        >
                          ${totalReceivedNum.toFixed(2)}
                        </div>
                      </div>

                      {/* 3. Balance Due */}
                      <div>
                        <label
                          style={{
                            display: 'block',
                            fontSize: '12px',
                            fontWeight: 700,
                            color: 'var(--text-muted)',
                            textTransform: 'uppercase',
                            letterSpacing: '0.04em',
                            marginBottom: '8px',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {t('workOrders.form.balanceDue', 'Balance Due')}
                        </label>
                        <div
                          style={{
                            height: '42px',
                            padding: '0 14px',
                            backgroundColor: 'var(--bg-surface)',
                            border: '1px solid var(--border-color)',
                            borderRadius: '8px',
                            fontWeight: 800,
                            color: balanceDue > 0 ? 'var(--rose-500)' : '#10b981',
                            fontSize: '15px',
                            display: 'flex',
                            alignItems: 'center',
                          }}
                        >
                          ${balanceDue.toFixed(2)}
                        </div>
                      </div>

                      {/* 4. Payment Status */}
                      <div>
                        <label
                          style={{
                            display: 'block',
                            fontSize: '12px',
                            fontWeight: 700,
                            color: 'var(--text-muted)',
                            textTransform: 'uppercase',
                            letterSpacing: '0.04em',
                            marginBottom: '8px',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {t('workOrders.viewModal.paymentTab.paymentStatus', 'Payment Status')}
                        </label>
                        <div
                          style={{
                            height: '42px',
                            padding: '0 12px',
                            backgroundColor: 'var(--bg-surface)',
                            border: '1px solid var(--border-color)',
                            borderRadius: '8px',
                            display: 'flex',
                            alignItems: 'center',
                          }}
                        >
                          <span
                            style={{
                              display: 'inline-block',
                              fontSize: '12px',
                              fontWeight: 800,
                              padding: '4px 12px',
                              borderRadius: '999px',
                              backgroundColor: paymentStatusBg,
                              color: paymentStatusColor,
                            }}
                          >
                            {t(`workOrders.viewModal.paymentTab.${paymentStatusKey}`)}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Payment Transactions Section (Add Payment similar to View WO) */}
                  <div>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        marginBottom: '10px',
                      }}
                    >
                      <span
                        style={{
                          fontSize: '12px',
                          fontWeight: 800,
                          color: 'var(--text-muted)',
                          textTransform: 'uppercase',
                          letterSpacing: '0.04em',
                        }}
                      >
                        {t('workOrders.viewModal.paymentTab.paymentTransactions', 'PAYMENT TRANSACTIONS')}
                      </span>

                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        onClick={() => setIsRecordPaymentOpen(true)}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '6px',
                          fontWeight: 700,
                          padding: '6px 14px',
                        }}
                      >
                        <PlusCircle size={14} />
                        <span>{t('workOrders.viewModal.paymentTab.recordPaymentBtn', 'Record Payment')}</span>
                      </button>
                    </div>

                    <div
                      className="table-responsive"
                      style={{
                        borderRadius: '12px',
                        backgroundColor: 'var(--bg-card)',
                        border: '1px solid var(--border-color)',
                      }}
                    >
                      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
                        <thead>
                          <tr
                            style={{
                              backgroundColor: 'var(--bg-surface)',
                              borderBottom: '1px solid var(--border-color)',
                              textAlign: 'left',
                            }}
                          >
                            <th style={{ padding: '12px 16px', fontWeight: 700, color: 'var(--text-muted)' }}>
                              {t('workOrders.viewModal.paymentTab.paymentDate', 'Payment Date')}
                            </th>
                            <th style={{ padding: '12px 16px', fontWeight: 700, color: 'var(--text-muted)' }}>
                              {t('workOrders.viewModal.paymentTab.receivedAmount', 'Received Amount')}
                            </th>
                            <th style={{ padding: '12px 16px', fontWeight: 700, color: 'var(--text-muted)' }}>
                              {t('labPaymentMethods.fieldMethod', 'Payment Method')}
                            </th>
                            <th style={{ padding: '12px 16px', fontWeight: 700, color: 'var(--text-muted)' }}>
                              {t('workOrders.viewModal.paymentTab.reference', 'Reference')}
                            </th>
                            <th style={{ padding: '12px 16px', fontWeight: 700, color: 'var(--text-muted)' }}>
                              {t('workOrders.viewModal.paymentTab.notes', 'Notes')}
                            </th>
                            <th style={{ padding: '12px 16px', fontWeight: 700, color: 'var(--text-muted)', textAlign: 'right' }}>
                              {t('workOrders.viewModal.generalTab.status', 'Status')}
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {paymentsList.length === 0 ? (
                            <tr>
                              <td colSpan={6} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                                {t('workOrders.viewModal.paymentTab.noTransactions', 'No payment transactions recorded yet.')}
                              </td>
                            </tr>
                          ) : (
                            paymentsList.map((item, idx) => (
                              <tr
                                key={item.id || idx}
                                style={{
                                  borderBottom: '1px solid var(--border-color)',
                                  transition: 'background-color 0.15s ease',
                                }}
                              >
                                <td style={{ padding: '14px 16px', color: 'var(--text-main)' }}>
                                  {formatDateTime(item.createdAt)}
                                </td>
                                <td style={{ padding: '14px 16px', fontWeight: 700, color: '#10b981' }}>
                                  ${Number(item.amount || 0).toFixed(2)}
                                </td>
                                <td style={{ padding: '14px 16px', color: 'var(--text-main)' }}>
                                  {item.paymentMethod ? (
                                    <span
                                      style={{
                                        display: 'inline-block',
                                        fontSize: '11px',
                                        fontWeight: 700,
                                        padding: '2px 8px',
                                        borderRadius: '6px',
                                        backgroundColor: 'rgba(99, 102, 241, 0.1)',
                                        color: 'var(--primary-600)',
                                        border: '1px solid rgba(99, 102, 241, 0.25)',
                                      }}
                                    >
                                      {item.paymentMethod}
                                    </span>
                                  ) : (
                                    '—'
                                  )}
                                </td>
                                <td style={{ padding: '14px 16px', color: 'var(--text-muted)', fontSize: '12px' }}>
                                  {item.reference || '—'}
                                </td>
                                <td style={{ padding: '14px 16px', color: 'var(--text-muted)', fontSize: '12px', maxWidth: '200px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                  {item.notes || '—'}
                                </td>
                                <td style={{ padding: '14px 16px', textAlign: 'right' }}>
                                  <span
                                    style={{
                                      display: 'inline-block',
                                      fontSize: '11px',
                                      fontWeight: 700,
                                      padding: '3px 10px',
                                      borderRadius: '999px',
                                      backgroundColor: 'rgba(16, 185, 129, 0.12)',
                                      color: '#10b981',
                                      border: '1px solid rgba(16, 185, 129, 0.3)',
                                    }}
                                  >
                                    {item.status || 'SETTLED'}
                                  </span>
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Payment Reference Numbers */}
                  <div
                    style={{
                      padding: '20px',
                      backgroundColor: 'var(--bg-card)',
                      border: '1px solid var(--border-color)',
                      borderRadius: '12px',
                    }}
                  >
                    <label className="form-label" style={{ fontWeight: 600, marginBottom: '8px' }}>
                      {t('workOrders.form.paymentReferences', 'Payment Reference Numbers')}
                    </label>

                    <form onSubmit={handleAddReference} style={{ display: 'flex', gap: '10px', marginBottom: '12px' }}>
                      <input
                        type="text"
                        className="form-input"
                        placeholder="e.g. REC-9921, SPEI-002"
                        value={refInput}
                        onChange={(e) => setRefInput(e.target.value)}
                        style={{ flex: 1 }}
                      />
                      <button
                        type="submit"
                        className="btn btn-secondary"
                        disabled={!refInput.trim()}
                        style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontWeight: 700 }}
                      >
                        <Plus size={15} />
                        <span>{t('workOrders.form.addReference', 'Add')}</span>
                      </button>
                    </form>

                    {paymentReferences.length === 0 ? (
                      <p style={{ fontSize: '12px', fontStyle: 'italic', color: 'var(--text-muted)', margin: 0 }}>
                        {t('workOrders.form.noReferencesAdded', 'No reference numbers added')}
                      </p>
                    ) : (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                        {paymentReferences.map((ref) => (
                          <span
                            key={ref}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '6px',
                              padding: '4px 10px',
                              borderRadius: '6px',
                              backgroundColor: 'var(--bg-surface)',
                              border: '1px solid var(--border-color)',
                              fontSize: '12px',
                              fontWeight: 600,
                              color: 'var(--text-main)',
                            }}
                          >
                            <span>{ref}</span>
                            <button
                              type="button"
                              onClick={() => handleRemoveReference(ref)}
                              style={{
                                background: 'none',
                                border: 'none',
                                color: 'var(--text-muted)',
                                cursor: 'pointer',
                                padding: 0,
                                display: 'flex',
                              }}
                            >
                              <X size={13} />
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* ─── MODAL FOOTER (Matching Requirements 4 & Screenshot) ─── */}
        <div
          className="modal-footer"
          style={{
            padding: '16px 24px',
            borderTop: '1px solid var(--border-color)',
            backgroundColor: 'var(--bg-surface)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          {/* Back Button (matching screenshot left side) */}
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              if (activeTab > 1) {
                setActiveTab((prev) => (prev - 1) as 1 | 2);
              } else {
                onClose();
              }
            }}
            disabled={submitting}
            style={{ fontWeight: 600, minWidth: '85px' }}
          >
            {activeTab > 1 ? t('workOrders.editModal.backBtn', 'Back') : t('common.cancel', 'Cancel')}
          </button>

          {/* Action Buttons (Save or Save & Save and Assign) */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            {/* If reworkMode: show Initiate Rework button */}
            {reworkMode ? (
              <button
                type="button"
                onClick={handleInitiateRework}
                className="btn"
                disabled={submitting || reworkSelectedProcessIds.length === 0}
                style={{
                  fontWeight: 700,
                  minWidth: '140px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  backgroundColor: 'var(--rose-600)',
                  borderColor: 'var(--rose-600)',
                  color: '#ffffff',
                }}
              >
                {submitting ? (
                  <Loader2 size={16} className="spinner" />
                ) : (
                  <>
                    <RotateCcw size={16} />
                    <span>
                      {t('rework.initiateBtn', 'Initiate Rework')} ({reworkSelectedProcessIds.length})
                    </span>
                  </>
                )}
              </button>
            ) : isCreatedStatus ? (
              <>
                <button
                  type="button"
                  onClick={() => handleSubmit('save')}
                  className="btn btn-secondary"
                  disabled={submitting || isCompletedOrder}
                  style={{ fontWeight: 700, minWidth: '90px' }}
                >
                  {submitting && submittingAction === 'save' ? (
                    <Loader2 size={16} className="spinner" />
                  ) : (
                    t('workOrders.editModal.save', 'Save')
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => handleSubmit('saveAndAssign')}
                  className="btn btn-primary"
                  disabled={submitting || isCompletedOrder}
                  style={{
                    fontWeight: 700,
                    minWidth: '130px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                  }}
                >
                  {submitting && submittingAction === 'saveAndAssign' ? (
                    <Loader2 size={16} className="spinner" />
                  ) : (
                    <>
                      <ShieldCheck size={16} />
                      <span>{t('workOrders.editModal.saveAndAssign', 'Save & Assign')}</span>
                    </>
                  )}
                </button>
              </>
            ) : (
              /* Except CREATED: only Save button available */
              <button
                type="button"
                onClick={() => handleSubmit('save')}
                className="btn btn-primary"
                disabled={submitting || isCompletedOrder}
                style={{
                  fontWeight: 700,
                  minWidth: '110px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                }}
              >
                {submitting ? (
                  <Loader2 size={16} className="spinner" />
                ) : (
                  <>
                    <Save size={16} />
                    <span>{t('workOrders.editModal.saveChanges', 'Save Changes')}</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* ─── CONFIRM ASSIGNMENT MODAL ─── */}
      {showConfirmAssignModal && (
        <div
          className="modal-overlay"
          style={{
            zIndex: 1100,
            backgroundColor: 'rgba(0, 0, 0, 0.5)',
            backdropFilter: 'blur(2px)',
          }}
        >
          <div
            className="modal-content"
            style={{
              maxWidth: '460px',
              width: '92%',
              padding: 0,
              borderRadius: '16px',
              overflow: 'hidden',
              backgroundColor: 'var(--bg-card)',
              border: '1px solid var(--border-color)',
              boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.2)',
            }}
          >
            {/* Header */}
            <div
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                justifyContent: 'space-between',
                padding: '20px 24px 16px',
                borderBottom: '1px solid var(--border-color)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div
                  style={{
                    width: '34px',
                    height: '34px',
                    borderRadius: '8px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: 'rgba(2, 132, 199, 0.12)',
                    color: '#0284c7',
                  }}
                >
                  <ShieldCheck size={22} />
                </div>
                <div>
                  <h3 style={{ fontSize: '17px', fontWeight: 800, color: 'var(--text-heading)', margin: 0 }}>
                    {t('workOrders.confirmAssignment.title', 'Confirm Assignment')}
                  </h3>
                  <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '2px 0 0' }}>
                    {t('workOrders.confirmAssignment.subtitle', 'Activate workflow and lock structure')}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => !submitting && setShowConfirmAssignModal(false)}
                className="btn-icon"
                style={{
                  width: '28px',
                  height: '28px',
                  borderRadius: '6px',
                  border: 'none',
                  background: 'transparent',
                  color: 'var(--text-muted)',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <X size={18} />
              </button>
            </div>

            {/* Content */}
            <div style={{ padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <p style={{ fontSize: '14px', color: 'var(--text-main)', margin: 0, lineHeight: 1.5 }}>
                {t(
                  'workOrders.confirmAssignment.message',
                  'Are you sure you want to assign these processes and activate this Work Order?'
                )}
              </p>

              <div
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: '10px',
                  padding: '12px 14px',
                  borderRadius: '10px',
                  backgroundColor: 'rgba(245, 158, 11, 0.1)',
                  border: '1px solid rgba(245, 158, 11, 0.25)',
                }}
              >
                <AlertCircle size={18} style={{ color: '#d97706', flexShrink: 0, marginTop: '2px' }} />
                <div style={{ fontSize: '12px', color: 'var(--text-main)', lineHeight: 1.4 }}>
                  <strong style={{ color: '#d97706' }}>
                    {t('workOrders.confirmAssignment.warningTitle', 'Warning:')}{' '}
                  </strong>
                  {t(
                    'workOrders.confirmAssignment.warningText',
                    'Activating this Work Order locks the process sequence structure. The first technician in the sequence will receive an instant notification.'
                  )}
                </div>
              </div>
            </div>

            {/* Actions */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'flex-end',
                gap: '10px',
                padding: '16px 24px',
                backgroundColor: 'var(--bg-surface)',
                borderTop: '1px solid var(--border-color)',
              }}
            >
              <button
                type="button"
                className="btn btn-secondary"
                disabled={submitting}
                onClick={() => setShowConfirmAssignModal(false)}
                style={{ fontWeight: 600 }}
              >
                {t('common.cancel', 'Cancel')}
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={submitting}
                onClick={() => executeSubmit('saveAndAssign')}
                style={{
                  fontWeight: 700,
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  backgroundColor: '#0284c7',
                  borderColor: '#0284c7',
                }}
              >
                {submitting ? (
                  <>
                    <Loader2 size={16} className="spinner" />
                    <span>{t('common.saving', 'Saving...')}</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 size={16} />
                    <span>{t('workOrders.confirmAssignment.confirmBtn', 'Confirm & Activate')}</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─── RECORD PAYMENT POPUP MODAL ─── */}
      {isRecordPaymentOpen && (
        <div className="modal-overlay" style={{ zIndex: 1080 }}>
          <div
            className="modal-content"
            style={{
              maxWidth: '440px',
              padding: '24px',
              backgroundColor: 'var(--bg-card)',
              borderRadius: '16px',
              border: '1px solid var(--border-color)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <div>
                <h3 style={{ fontSize: '17px', fontWeight: 800, color: 'var(--text-heading)', margin: 0 }}>
                  {t('workOrders.viewModal.paymentTab.modalTitle', 'Record Payment')}
                </h3>
                <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '2px 0 0' }}>
                  {t('workOrders.viewModal.paymentTab.modalSubtitle', 'Register a payment transaction for this work order')}
                </p>
              </div>
              <button
                type="button"
                className="btn-icon"
                onClick={() => setIsRecordPaymentOpen(false)}
                style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: 'var(--text-muted)' }}
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleRecordPayment} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div>
                <label style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-main)', display: 'block', marginBottom: '6px' }}>
                  {t('workOrders.viewModal.paymentTab.amount', 'Received Amount')} *
                </label>
                <div style={{ position: 'relative' }}>
                  <span style={{ position: 'absolute', left: '12px', top: '10px', color: 'var(--text-muted)', fontWeight: 700 }}>
                    $
                  </span>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    className="form-input"
                    value={recordPaymentAmount}
                    onChange={(e) => setRecordPaymentAmount(e.target.value)}
                    placeholder="0.00"
                    style={{ paddingLeft: '28px', fontSize: '15px', fontWeight: 700 }}
                    autoFocus
                  />
                </div>
              </div>

              <div>
                <label style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-main)', display: 'block', marginBottom: '6px' }}>
                  {t('labPaymentMethods.fieldMethod', 'Payment Method')}
                </label>
                <select
                  className="form-input"
                  value={recordPaymentMethod}
                  onChange={(e) => setRecordPaymentMethod(e.target.value)}
                  style={{ fontSize: '13px' }}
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
                <label style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-main)', display: 'block', marginBottom: '6px' }}>
                  {t('workOrders.viewModal.paymentTab.reference', 'Reference / Receipt Folio (Optional)')}
                </label>
                <input
                  type="text"
                  className="form-input"
                  value={recordPaymentReference}
                  onChange={(e) => setRecordPaymentReference(e.target.value)}
                  placeholder="e.g. REC-10293 or Card Ref"
                />
              </div>

              <div>
                <label style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-main)', display: 'block', marginBottom: '6px' }}>
                  {t('workOrders.viewModal.paymentTab.notes', 'Notes')}
                </label>
                <textarea
                  rows={2}
                  className="form-input"
                  value={recordPaymentNotes}
                  onChange={(e) => setRecordPaymentNotes(e.target.value)}
                  placeholder={t('workOrders.viewModal.paymentTab.notesPlaceholder', 'Enter notes or transaction details...')}
                  style={{ resize: 'vertical', fontSize: '13px' }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '6px' }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setIsRecordPaymentOpen(false)}
                  disabled={submittingRecordPayment}
                >
                  {t('common.cancel', 'Cancel')}
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={submittingRecordPayment || !recordPaymentAmount}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontWeight: 700 }}
                >
                  {submittingRecordPayment ? <Loader2 size={15} className="spinner" /> : <PlusCircle size={15} />}
                  <span>{t('workOrders.viewModal.paymentTab.recordPaymentBtn', 'Record Payment')}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ─── DELETE NOTE CONFIRMATION MODAL ─── */}
      {noteToDelete && (
        <div className="modal-overlay" style={{ zIndex: 1080 }}>
          <div
            className="modal-content"
            style={{
              maxWidth: '400px',
              padding: '24px',
              textAlign: 'center',
              backgroundColor: 'var(--bg-card)',
              borderRadius: '16px',
              border: '1px solid var(--border-color)',
            }}
          >
            <div
              style={{
                width: '48px',
                height: '48px',
                borderRadius: '12px',
                backgroundColor: 'rgba(239, 68, 68, 0.12)',
                color: 'var(--rose-500)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                marginBottom: '14px',
              }}
            >
              <Trash2 size={22} />
            </div>
            <h3 style={{ fontSize: '16px', fontWeight: 800, color: 'var(--text-heading)', margin: '0 0 6px' }}>
              {t('workOrders.editModal.deleteNoteConfirmTitle', 'Delete Note')}
            </h3>
            <p style={{ fontSize: '13px', color: 'var(--text-muted)', margin: '0 0 20px', lineHeight: 1.5 }}>
              {t(
                'workOrders.editModal.deleteNoteConfirmMsg',
                'Are you sure you want to delete this note? This action cannot be undone.'
              )}
            </p>
            <div style={{ display: 'flex', justifyContent: 'center', gap: '10px' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setNoteToDelete(null)}
                disabled={deletingNote}
                style={{ fontWeight: 600 }}
              >
                {t('common.cancel', 'Cancel')}
              </button>
              <button
                type="button"
                className="btn btn-danger"
                onClick={handleConfirmDeleteNote}
                disabled={deletingNote}
                style={{ fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '6px' }}
              >
                {deletingNote ? <Loader2 size={14} className="spinner" /> : <Trash2 size={14} />}
                <span>{t('common.delete', 'Delete')}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
