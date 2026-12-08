import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { UserRoleBadge } from '../common/UserRoleBadge';
import { VerificationBadge } from '../common/VerificationBadge';
import { useToast } from '../../core/context/ToastContext';
import { SearchableSelect } from '../common/SearchableSelect';
import { Tooltip } from '../common/Tooltip';
import api from '../../services/api';
import { workOrderService, CreateWorkOrderPayload } from '../../services/workOrderService';
import { doctorService, DoctorListItem } from '../../services/doctor.service';
import { paymentMethodService, PaymentMethodItem } from '../../services/paymentMethodService';
import { formatDateTime, formatCurrency } from '../../core/utils/dateUtils';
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

export interface CreateWorkOrderPaymentItem {
  tempId: string;
  amount: number;
  paymentMethod?: string;
  reference?: string;
  notes?: string;
  status: 'SETTLED';
  createdAt: string;
}

interface ProcessFormItem {
  tempId: string;
  processId?: string;
  processName: string;
  processType: 'PRODUCTION' | 'INTERNAL_VERIFICATION' | 'EXTERNAL_VERIFICATION';
  technicianId?: string;
  doctorId?: string;
  sequence: number;
  isVerification: boolean;
  status: 'NOT_STARTED';
}

interface CreateWorkOrderModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  branchId?: string;
}

export const CreateWorkOrderModal: React.FC<CreateWorkOrderModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  branchId,
}) => {
  const { t } = useTranslation();
  const { toast } = useToast();

  // Active Tab: 1 (Order Details), 2 (Process Steps), 3 (Payments)
  const [activeTab, setActiveTab] = useState<1 | 2 | 3>(1);

  // Reference data
  const [doctors, setDoctors] = useState<DoctorListItem[]>([]);
  const [prosthesisTypes, setProsthesisTypes] = useState<any[]>([]);
  const [technicians, setTechnicians] = useState<Array<{ id: string; name: string; designation?: string }>>([]);
  const [labAdmins, setLabAdmins] = useState<Array<{ id: string; name: string; designation?: string }>>([]);
  const [availableProcesses, setAvailableProcesses] = useState<any[]>([]);
  const [folioPreview, setFolioPreview] = useState<string>('---');
  const [loadingRefs, setLoadingRefs] = useState(false);
  const [showConfirmAssignModal, setShowConfirmAssignModal] = useState(false);

  // Tab 1: Form Fields
  const [doctorId, setDoctorId] = useState('');
  const [patient, setPatient] = useState('');
  const [fileNumber, setFileNumber] = useState('');
  const [boxNumber, setBoxNumber] = useState('');
  const [deliveryDate, setDeliveryDate] = useState('');
  const [prosthesisTypeId, setProsthesisTypeId] = useState('');
  const [specification, setSpecification] = useState('');
  const [color, setColor] = useState('');
  const [notes, setNotes] = useState('');

  // Tab 2: Process Steps
  const [processList, setProcessList] = useState<ProcessFormItem[]>([]);
  const [showAddProcess, setShowAddProcess] = useState(false);
  const [newProcessId, setNewProcessId] = useState('');
  const [newProcessTechnicianId, setNewProcessTechnicianId] = useState('');

  // Tab 3: Payments
  const [totalQuote, setTotalQuote] = useState('0');
  const [paymentsList, setPaymentsList] = useState<CreateWorkOrderPaymentItem[]>([]);
  const [availablePaymentMethods, setAvailablePaymentMethods] = useState<PaymentMethodItem[]>([]);
  const [paymentReferences, setPaymentReferences] = useState<string[]>([]);
  const [refInput, setRefInput] = useState('');

  // Tab 3: Add Payment popup modal
  const [isRecordPaymentOpen, setIsRecordPaymentOpen] = useState(false);
  const [recordPaymentAmount, setRecordPaymentAmount] = useState('');
  const [recordPaymentMethod, setRecordPaymentMethod] = useState('');
  const [recordPaymentNotes, setRecordPaymentNotes] = useState('');
  const [recordPaymentReference, setRecordPaymentReference] = useState('');

  // Validation & Submission
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [submittingAction, setSubmittingAction] = useState<'create' | 'createAndAssign' | null>(null);

  // Reset form when modal opens
  useEffect(() => {
    if (isOpen) {
      setActiveTab(1);
      setDoctorId('');
      setPatient('');
      setFileNumber('');
      setBoxNumber('');
      setDeliveryDate('');
      setProsthesisTypeId('');
      setSpecification('');
      setColor('');
      setNotes('');
      setProcessList([]);
      setShowAddProcess(false);
      setNewProcessId('');
      setNewProcessTechnicianId('');
      setTotalQuote('0');
      setPaymentsList([]);
      setPaymentReferences([]);
      setRefInput('');
      setIsRecordPaymentOpen(false);
      setRecordPaymentAmount('');
      setRecordPaymentMethod('');
      setRecordPaymentNotes('');
      setRecordPaymentReference('');
      setErrors({});
      loadReferenceData();
    }
  }, [isOpen, branchId]);

  const loadReferenceData = useCallback(async () => {
    try {
      setLoadingRefs(true);
      const [doctorsRes, ptRes, techRes, adminRes, procRes, folioRes, pmRes] = await Promise.all([
        doctorService.getAll({ branchId }),
        api.get('/lab/prosthesis-types', { params: branchId ? { branchId } : undefined }).catch(() => ({ data: [] })),
        api.get('/lab/users/technicians', { params: branchId ? { branchId } : undefined }).catch(() => ({ data: [] })),
        api.get('/lab/users/admin', { params: branchId ? { branchId } : undefined }).catch(() => ({ data: [] })),
        api.get('/lab/processes', { params: branchId ? { branchId } : undefined }).catch(() => ({ data: [] })),
        workOrderService.getNextFolio(branchId).catch(() => ({ folioNumber: '---' })),
        paymentMethodService.getAll({ branchId, activeOnly: true }).catch(() => []),
      ]);

      const activeDocs = Array.isArray(doctorsRes) ? doctorsRes.filter((d) => d.isActive) : [];
      setDoctors(activeDocs);
      setAvailablePaymentMethods(Array.isArray(pmRes) ? pmRes : []);

      const rawPt = Array.isArray(ptRes.data) ? ptRes.data : (ptRes.data as any)?.data || [];
      setProsthesisTypes(rawPt);

      const rawTechs = Array.isArray(techRes.data) ? techRes.data : (techRes.data as any)?.data || [];
      const parsedTechs = rawTechs.map((tech: any) => ({
        id: tech.user?.id || tech.id,
        name: tech.user?.name || tech.name || 'Technician',
        designation: tech.roles?.[0] || tech.role || tech.designation || undefined,
      }));
      setTechnicians(parsedTechs);

      const rawAdmins = Array.isArray(adminRes.data) ? adminRes.data : (adminRes.data as any)?.data || [];
      const parsedAdmins = rawAdmins.map((admin: any) => ({
        id: admin.user?.id || admin.id,
        name: admin.user?.name || admin.name || 'Lab Admin',
        designation: admin.role || admin.roles?.[0] || admin.designation || undefined,
      }));
      setLabAdmins(parsedAdmins);

      const rawProcs = Array.isArray(procRes.data) ? procRes.data : (procRes.data as any)?.data || [];
      setAvailableProcesses(rawProcs);

      if (folioRes?.folioNumber) {
        setFolioPreview(folioRes.folioNumber);
      }
    } catch (err) {
      console.error('Failed to load reference data for work order modal', err);
      toast.error(t('workOrders.alerts.loadRefsFailed', 'Failed to load reference data'));
    } finally {
      setLoadingRefs(false);
    }
  }, [branchId, t, toast]);

  // Selected doctor record
  const selectedDoctor = useMemo(() => {
    return doctors.find((d) => d.id === doctorId);
  }, [doctors, doctorId]);

  // Handle Prosthesis Type selection
  const handleProsthesisTypeChange = (ptId: string) => {
    setProsthesisTypeId(ptId);
    setErrors((prev) => {
      const copy = { ...prev };
      delete copy.prosthesisTypeId;
      return copy;
    });

    const pt = prosthesisTypes.find((p) => p.id === ptId);
    if (pt) {
      if (pt.price !== undefined && pt.price !== null) {
        setTotalQuote(String(pt.price));
      }
      // Auto-populate default process sequence from recipe
      if (Array.isArray(pt.processAssignments) && pt.processAssignments.length > 0) {
        const sorted = [...pt.processAssignments].sort(
          (a, b) => (a.sequence ?? 0) - (b.sequence ?? 0),
        );
        const steps: ProcessFormItem[] = sorted.map((item, idx) => {
          const proc = item.process || item;
          const isExt = proc.type === 'EXTERNAL_VERIFICATION' || proc.name?.toLowerCase().includes('external');
          const isInt = proc.type === 'INTERNAL_VERIFICATION' || proc.name?.toLowerCase().includes('internal');
          const isVer = isExt || isInt || proc.name?.toLowerCase().includes('verif');
          const pType: 'PRODUCTION' | 'INTERNAL_VERIFICATION' | 'EXTERNAL_VERIFICATION' = isExt
            ? 'EXTERNAL_VERIFICATION'
            : isInt
            ? 'INTERNAL_VERIFICATION'
            : 'PRODUCTION';

          let preselectedAssignee: string | undefined = undefined;
          if (isExt) {
            preselectedAssignee = undefined;
          } else if (isInt) {
            // Internal verification: display all admins not technician with preselect
            if (proc.defaultTechnicianId && labAdmins.some((a) => a.id === proc.defaultTechnicianId)) {
              preselectedAssignee = proc.defaultTechnicianId;
            } else if (labAdmins.length > 0) {
              preselectedAssignee = labAdmins[0].id;
            }
          } else {
            // Production: display all technician and admin in the dropdown, only preselect active assignee
            if (
              proc.defaultTechnicianId &&
              (technicians.some((t) => t.id === proc.defaultTechnicianId) ||
                labAdmins.some((a) => a.id === proc.defaultTechnicianId))
            ) {
              preselectedAssignee = proc.defaultTechnicianId;
            }
          }

          return {
            tempId: `step-${idx}-${Date.now()}`,
            processId: proc.id,
            processName: proc.name || '',
            processType: pType,
            technicianId: isExt ? undefined : preselectedAssignee,
            doctorId: isExt ? (doctorId || undefined) : undefined,
            sequence: idx,
            isVerification: isVer,
            status: 'NOT_STARTED',
          };
        });
        setProcessList(steps);
      } else {
        setProcessList([]);
      }
    }
  };

  // Strictly validate Tab 1 mandatory fields
  const validateTab1 = (): boolean => {
    const errs: Record<string, string> = {};
    if (!doctorId) {
      errs.doctorId = t('workOrders.validation.doctorRequired', 'Doctor is required');
    }
    if (!prosthesisTypeId) {
      errs.prosthesisTypeId = t('workOrders.validation.prosthesisRequired', 'Prosthesis type is required');
    }
    if (!specification.trim()) {
      errs.specification = t('workOrders.validation.specificationRequired', 'Specification is required');
    }
    if (!color.trim()) {
      errs.color = t('workOrders.validation.colorRequired', 'Color is required');
    }

    setErrors(errs);
    if (Object.keys(errs).length > 0) {
      toast.error(t('workOrders.validation.fillMandatoryFirst', 'Please fill all mandatory fields in Order Details'));
      return false;
    }
    return true;
  };

  // Tab navigation guard
  const handleTabClick = (tab: 1 | 2 | 3) => {
    if (tab === 1) {
      setActiveTab(1);
      return;
    }
    if (validateTab1()) {
      setActiveTab(tab);
    }
  };

  // Process list reordering
  const moveProcess = (index: number, direction: 'up' | 'down') => {
    const list = [...processList];
    const targetIdx = direction === 'up' ? index - 1 : index + 1;
    if (targetIdx < 0 || targetIdx >= list.length) return;
    [list[index], list[targetIdx]] = [list[targetIdx], list[index]];
    setProcessList(list.map((p, i) => ({ ...p, sequence: i })));
  };

  const removeProcess = (index: number) => {
    const list = processList.filter((_, i) => i !== index);
    setProcessList(list.map((p, i) => ({ ...p, sequence: i })));
  };

  const updateProcessTechnician = (index: number, techId: string) => {
    setProcessList((prev) =>
      prev.map((p, i) => (i === index ? { ...p, technicianId: techId } : p)),
    );
  };

  // Handle adding new process step
  const handleSelectNewProcess = (procId: string) => {
    setNewProcessId(procId);
    const proc = availableProcesses.find((p) => p.id === procId);
    if (!proc) return;

    const isExt = proc.type === 'EXTERNAL_VERIFICATION' || proc.name?.toLowerCase().includes('external');
    const isInt = proc.type === 'INTERNAL_VERIFICATION' || proc.name?.toLowerCase().includes('internal');

    if (isExt) {
      setNewProcessTechnicianId('');
    } else if (isInt) {
      // Internal verification: preselect default admin or first admin
      if (proc.defaultTechnicianId && labAdmins.some((a) => a.id === proc.defaultTechnicianId)) {
        setNewProcessTechnicianId(proc.defaultTechnicianId);
      } else if (labAdmins.length > 0) {
        setNewProcessTechnicianId(labAdmins[0].id);
      } else {
        setNewProcessTechnicianId('');
      }
    } else {
      // Production: preselect active default technician/admin if set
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

  const handleConfirmAddProcess = () => {
    if (!newProcessId) {
      toast.error(t('workOrders.validation.selectProcess', 'Please select a process'));
      return;
    }
    const proc = availableProcesses.find((p) => p.id === newProcessId);
    if (!proc) return;

    const isExt = proc.type === 'EXTERNAL_VERIFICATION' || proc.name?.toLowerCase().includes('external');
    const isInt = proc.type === 'INTERNAL_VERIFICATION' || proc.name?.toLowerCase().includes('internal');
    const isVer = isExt || isInt || proc.name?.toLowerCase().includes('verif');
    const pType: 'PRODUCTION' | 'INTERNAL_VERIFICATION' | 'EXTERNAL_VERIFICATION' = isExt
      ? 'EXTERNAL_VERIFICATION'
      : isInt
      ? 'INTERNAL_VERIFICATION'
      : 'PRODUCTION';

    const newItem: ProcessFormItem = {
      tempId: `step-${Date.now()}`,
      processId: proc.id,
      processName: proc.name,
      processType: pType,
      technicianId: isExt ? undefined : (newProcessTechnicianId || undefined),
      doctorId: isExt ? (doctorId || undefined) : undefined,
      sequence: processList.length,
      isVerification: isVer,
      status: 'NOT_STARTED',
    };

    setProcessList((prev) => [...prev, newItem]);
    setNewProcessId('');
    setNewProcessTechnicianId('');
    setShowAddProcess(false);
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

  // Submission handler
  const handleSubmit = async (action: 'create' | 'createAndAssign') => {
    if (!validateTab1()) {
      setActiveTab(1);
      return;
    }

    if (processList.length === 0) {
      toast.error(t('workOrders.validation.atLeastOneProcess', 'At least one process step is required'));
      setActiveTab(2);
      return;
    }

    if (action === 'createAndAssign') {
      const unassignedStep = processList.find((step) => {
        const isExt =
          step.processType === 'EXTERNAL_VERIFICATION' ||
          step.processName?.toLowerCase().includes('external');
        if (isExt) {
          return !step.doctorId && !doctorId;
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

    await executeCreate('create');
  };

  const executeCreate = async (action: 'create' | 'createAndAssign') => {
    setSubmitting(true);
    setSubmittingAction(action);

    try {
      const payload: CreateWorkOrderPayload = {
        doctorId,
        patient: patient.trim() || undefined,
        fileNumber: fileNumber.trim() || undefined,
        boxNumber: boxNumber.trim() || undefined,
        deliveryDate: deliveryDate || undefined,
        prosthesisTypeId,
        specification: specification.trim(),
        color: color.trim(),
        notes: notes.trim() || undefined,
        branchId: branchId || undefined,
        totalQuote: totalQuote !== '' && !isNaN(Number(totalQuote)) ? Number(totalQuote) : 0,
        initialPayment: totalReceivedNum,
        payments: paymentsList.map((p) => ({
          amount: p.amount,
          paymentMethod: p.paymentMethod,
          notes: p.notes,
          reference: p.reference,
        })),
        paymentReferenceNumbers: paymentReferences,
        action,
        processes: processList.map((p, idx) => ({
          processName: p.processName,
          processId: p.processId,
          processType: p.processType,
          technicianId: p.processType === 'EXTERNAL_VERIFICATION' ? undefined : (p.technicianId || undefined),
          doctorId: p.processType === 'EXTERNAL_VERIFICATION' ? (doctorId || undefined) : undefined,
          sequence: idx,
          isVerification: p.isVerification,
          status: 'NOT_STARTED',
        })),
      };

      const result = await workOrderService.create(payload);
      toast.success(
        action === 'createAndAssign'
          ? t('workOrders.alerts.createAndAssignSuccess', { folio: result.folioNumber })
          : t('workOrders.alerts.createSuccess', { folio: result.folioNumber }),
      );
      setShowConfirmAssignModal(false);
      onSuccess();
      onClose();
    } catch (err: any) {
      console.error('Failed to create work order', err);
      const msg = err?.response?.data?.message || t('workOrders.alerts.createFailed', 'Failed to create work order');
      toast.error(msg);
    } finally {
      setSubmitting(false);
      setSubmittingAction(null);
    }
  };

  // Options for Doctor Select
  const doctorOptions = useMemo(() => {
    return doctors.map((d) => ({
      value: d.id,
      label: d.clinicName ? `${d.name} (${d.clinicName})` : d.name,
      badge: d.type === 'LOCAL' ? t('labDoctors.typeLocal') : t('labDoctors.typeIntegrated'),
    }));
  }, [doctors, t]);

  // Options for Prosthesis Select
  const prosthesisOptions = useMemo(() => {
    return prosthesisTypes.map((pt) => ({
      value: pt.id,
      label: pt.name,
      badge: pt.price !== undefined && pt.price !== null ? formatCurrency(Number(pt.price)) : undefined,
    }));
  }, [prosthesisTypes]);

  // Options for Production steps: All Technicians + All Lab Admins (with visual role identities)
  const productionOptions = useMemo(() => {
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
  }, [technicians, labAdmins, t]);

  // Options for Internal Verification steps: All Lab Admins only
  const internalVerificationOptions = useMemo(() => {
    return labAdmins.map((admin) => ({
      value: admin.id,
      label: admin.name,
      group: t('roles.groups.administrators', 'Lab Administrators'),
      badge: t('roles.labAdmin', 'Lab Admin'),
      badgeBg: 'rgba(124, 58, 237, 0.12)',
      badgeColor: '#7c3aed',
      icon: <AppIcon name="verified_user" size="sm" className="text-light-secondary shrink-0" />,
    }));
  }, [labAdmins, t]);

  // Options for Add Process: Display ALL processes, but verification processes are clearly notified with badges and icons
  const availableProcessOptions = useMemo(() => {
    return availableProcesses.map((proc) => {
      const isExt =
        proc.type === 'EXTERNAL_VERIFICATION' ||
        proc.name?.toLowerCase().includes('external');
      const isInt =
        proc.type === 'INTERNAL_VERIFICATION' ||
        proc.isVerification === true ||
        proc.name?.toLowerCase().includes('verif');

      let badge: string | undefined = undefined;
      let icon: React.ReactNode | undefined = undefined;

      if (isExt) {
        badge = t('labProcesses.types.EXTERNAL_VERIFICATION', 'External Verification');
        icon = <AppIcon name="stethoscope" size="sm" className="text-teal-600 shrink-0" />;
      } else if (isInt) {
        badge = t('labProcesses.types.INTERNAL_VERIFICATION', 'Internal Verification');
        icon = <AppIcon name="verified_user" size="sm" className="text-warning shrink-0" />;
      }

      return {
        value: proc.id,
        label: proc.name,
        badge,
        icon,
      };
    });
  }, [availableProcesses, t]);

  // Payment methods options (strictly from DB)
  const paymentMethodSelectOptions = useMemo(() => {
    return availablePaymentMethods.map((m) => ({
      value: m.name,
      label: m.name,
    }));
  }, [availablePaymentMethods]);

  // Balance & Received calculation
  const totalQuoteNum = parseFloat(totalQuote) || 0;
  const totalReceivedNum = paymentsList.reduce((sum, p) => sum + Number(p.amount || 0), 0);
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

  const handleRecordPayment = (e: React.FormEvent) => {
    e.preventDefault();
    const amountVal = parseFloat(recordPaymentAmount);
    if (isNaN(amountVal) || amountVal <= 0) {
      toast.error(t('workOrders.viewModal.paymentTab.invalidAmount', 'Please enter a valid positive payment amount.'));
      return;
    }

    const newPayment: CreateWorkOrderPaymentItem = {
      tempId: `pay-${Date.now()}`,
      amount: amountVal,
      paymentMethod: recordPaymentMethod.trim() || undefined,
      notes: recordPaymentNotes.trim() || undefined,
      reference: recordPaymentReference.trim() || undefined,
      status: 'SETTLED',
      createdAt: new Date().toISOString(),
    };

    setPaymentsList((prev) => [...prev, newPayment]);
    if (recordPaymentReference.trim() && !paymentReferences.includes(recordPaymentReference.trim())) {
      setPaymentReferences((prev) => [...prev, recordPaymentReference.trim()]);
    }
    setIsRecordPaymentOpen(false);
    setRecordPaymentAmount('');
    setRecordPaymentMethod('');
    setRecordPaymentNotes('');
    setRecordPaymentReference('');
    toast.success(t('workOrders.viewModal.paymentTab.recordSuccess', 'Payment recorded successfully.'));
  };

  const handleRemovePayment = (tempId: string) => {
    setPaymentsList((prev) => prev.filter((p) => p.tempId !== tempId));
  };

  if (!isOpen) return null;

  return (
    <>
      <ModalShell
        isOpen={isOpen}
        onClose={onClose}
        title={t('workOrders.modal.newOrderTitle', 'New Work Order')}
        subtitle={t('workOrders.modal.newOrderSubtitle', 'Create a new dental lab work order')}
        icon="note_add"
        iconVariant="blue"
        size="2xl"
        zIndex={1050}
        disableClose={submitting}
        headerBadge={
          folioPreview && folioPreview !== '---' ? (
            <StageBadge variant="blue" size="sm" mono>
              {folioPreview}
            </StageBadge>
          ) : undefined
        }
        bodyClassName="!p-0 !overflow-hidden flex flex-col min-h-0"
        footer={
          <div className="w-full flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2.5">
            {activeTab > 1 ? (
              <button
                type="button"
                onClick={() => setActiveTab((prev) => (prev > 1 ? ((prev - 1) as 1 | 2) : 1))}
                className="ui-btn-secondary w-full sm:w-auto !min-h-[42px] sm:!min-h-[38px]"
                disabled={submitting}
              >
                {t('common.back', 'Back')}
              </button>
            ) : (
              <button
                type="button"
                onClick={onClose}
                className="ui-btn-secondary w-full sm:w-auto !min-h-[42px] sm:!min-h-[38px]"
                disabled={submitting}
              >
                {t('common.cancel', 'Cancel')}
              </button>
            )}

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full sm:w-auto">
              <button
                type="button"
                onClick={() => handleSubmit('create')}
                className="ui-btn-secondary w-full sm:w-auto !min-h-[42px] sm:!min-h-[38px]"
                disabled={submitting}
              >
                {submitting && submittingAction === 'create' ? (
                  <AppIcon name="progress_activity" size="md" className="animate-spin" />
                ) : (
                  <span>{t('common.save', 'Save')}</span>
                )}
              </button>

              <button
                type="button"
                onClick={() => handleSubmit('createAndAssign')}
                className="ui-btn-primary w-full sm:w-auto !min-h-[42px] sm:!min-h-[38px]"
                disabled={submitting}
              >
                {submitting && submittingAction === 'createAndAssign' ? (
                  <AppIcon name="progress_activity" size="md" className="animate-spin" />
                ) : (
                  <span>{t('workOrders.saveAndAssignBtn', 'Save & Assign')}</span>
                )}
              </button>
            </div>
          </div>
        }
      >
        {/* Tab Navigation */}
        <div className="px-4 sm:px-6 py-2.5 border-b border-hairline-border bg-light-surface-container-low shrink-0">
          <SegmentedTabs<'1' | '2' | '3'>
            value={String(activeTab) as '1' | '2' | '3'}
            onChange={(next) => handleTabClick(Number(next) as 1 | 2 | 3)}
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

        {/* Scrollable Inner Tab Content */}
        <div className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-6 py-5 bg-light-background/70 dark:bg-[#091020]/60 bento-thin-scroll flex flex-col gap-5">
          {loadingRefs ? (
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
              {/* TAB 1: ORDER DETAILS */}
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

                    {/* Row 1: Doctor & Patient */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className="block font-label text-label-md font-semibold text-light-on-surface mb-1.5">
                          {t('workOrders.form.doctor', 'Doctor')}{' '}
                          <span className="text-light-error">*</span>
                        </label>
                        <SearchableSelect
                          options={doctorOptions}
                          value={doctorId}
                          onChange={(val) => {
                            setDoctorId(val);
                            setErrors((prev) => {
                              const copy = { ...prev };
                              delete copy.doctorId;
                              return copy;
                            });
                          }}
                          placeholder={t('workOrders.form.selectDoctor', 'Select a doctor')}
                          searchPlaceholder={t(
                            'workOrders.form.searchDoctor',
                            'Search doctor or clinic...',
                          )}
                        />
                        {errors.doctorId && (
                          <p className="text-light-error text-label-md mt-1 m-0">{errors.doctorId}</p>
                        )}
                      </div>

                      <div>
                        <label className="block font-label text-label-md font-semibold text-light-on-surface mb-1.5">
                          {t('workOrders.form.patient', 'Patient')}
                        </label>
                        <input
                          type="text"
                          className="ui-input"
                          placeholder={t('workOrders.form.patientPlaceholder', 'e.g., John Doe')}
                          value={patient}
                          onChange={(e) => setPatient(e.target.value)}
                        />
                      </div>
                    </div>

                    {/* Row 2: Folio Number | File Number | Box Number | Delivery Date */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                      <div>
                        <label className="block font-label text-label-md font-semibold text-light-on-surface mb-1.5">
                          {t('workOrders.form.folioNumber', 'Folio Number')}
                        </label>
                        <input
                          type="text"
                          readOnly
                          className="ui-input !bg-light-surface-container-low font-mono font-bold italic text-light-primary cursor-default"
                          value={folioPreview}
                        />
                      </div>

                      <div>
                        <label className="block font-label text-label-md font-semibold text-light-on-surface mb-1.5">
                          {t('workOrders.form.fileNumber', 'File Number')}
                        </label>
                        <input
                          type="text"
                          className="ui-input"
                          placeholder="e.g., FILE-101"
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
                          placeholder="e.g., BOX-42"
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

                  {/* Card 2: Clinical Specifications & Notes */}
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
                        <label className="block font-label text-label-md font-semibold text-light-on-surface mb-1.5">
                          {t('workOrders.form.prosthesisType', 'Prosthesis Type')}{' '}
                          <span className="text-light-error">*</span>
                        </label>
                        <SearchableSelect
                          options={prosthesisOptions}
                          value={prosthesisTypeId}
                          onChange={handleProsthesisTypeChange}
                          placeholder={t(
                            'workOrders.form.selectProsthesis',
                            'Select prosthesis type',
                          )}
                          searchPlaceholder={t(
                            'workOrders.form.searchProsthesis',
                            'Search prosthesis types...',
                          )}
                        />
                        {errors.prosthesisTypeId && (
                          <p className="text-light-error text-label-md mt-1 m-0">
                            {errors.prosthesisTypeId}
                          </p>
                        )}
                      </div>

                      <div>
                        <label className="block font-label text-label-md font-semibold text-light-on-surface mb-1.5">
                          {t('workOrders.form.color', 'Color')}{' '}
                          <span className="text-light-error">*</span>
                        </label>
                        <input
                          type="text"
                          className={`ui-input ${errors.color ? '!border-light-error' : ''}`}
                          placeholder="e.g., A1, A2, B1..."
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

                    {/* Specification */}
                    <div>
                      <label className="block font-label text-label-md font-semibold text-light-on-surface mb-1.5">
                        {t('workOrders.form.specification', 'Specification')}{' '}
                        <span className="text-light-error">*</span>
                      </label>
                      <textarea
                        rows={3}
                        className={`ui-textarea resize-y ${
                          errors.specification ? '!border-light-error' : ''
                        }`}
                        placeholder={t(
                          'workOrders.form.specificationPlaceholder',
                          'Color, shade, units, material details...',
                        )}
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

                    {/* Notes */}
                    <div>
                      <label className="block font-label text-label-md font-semibold text-light-on-surface mb-1.5">
                        {t('workOrders.form.notes', 'Notes')}
                      </label>
                      <textarea
                        rows={2}
                        className="ui-textarea resize-y"
                        placeholder={t(
                          'workOrders.form.notesPlaceholder',
                          'General instructions, notes for technicians...',
                        )}
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                      />
                    </div>
                  </BentoCard>
                </div>
              )}

              {/* TAB 2: PROCESS STEPS */}
              {activeTab === 2 && (
                <div className="flex flex-col gap-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <h3 className="font-display text-title-md font-bold text-light-on-surface m-0">
                        {t('workOrders.processAssignmentTitle', 'Process Steps Assignment')}
                      </h3>
                      <StageBadge variant="blue" size="sm" mono>
                        {processList.length}
                      </StageBadge>
                    </div>

                    {!showAddProcess && (
                      <button
                        type="button"
                        onClick={() => setShowAddProcess(true)}
                        className="ui-btn-secondary !min-h-[38px] sm:!min-h-[36px] px-3 py-1.5 text-label-md"
                      >
                        <AppIcon name="add" size="md" />
                        <span>{t('workOrders.addProcessBtn', 'Add Process')}</span>
                      </button>
                    )}
                  </div>

                  {processList.length === 0 ? (
                    <BentoCard padding="lg" className="text-center border-dashed flex flex-col items-center gap-2">
                      <AppIcon name="schedule" size="xl" className="text-light-on-surface-variant" />
                      <p className="font-display text-title-md font-semibold text-light-on-surface m-0">
                        {t('workOrders.noProcesses', 'No process steps added yet')}
                      </p>
                      <p className="font-body text-body-sm text-light-on-surface-variant m-0">
                        {t(
                          'workOrders.noProcessesDesc',
                          'Select a prosthesis type with a default recipe or click Add Process',
                        )}
                      </p>
                    </BentoCard>
                  ) : (
                    <div className="flex flex-col gap-2.5">
                      {processList.map((step, idx) => {
                        const isExt = step.processType === 'EXTERNAL_VERIFICATION';
                        const isInt =
                          step.processType === 'INTERNAL_VERIFICATION' || step.isVerification;
                        return (
                          <div
                            key={step.tempId}
                            className={`flex flex-col sm:flex-row sm:items-center gap-3 p-3.5 rounded-lg bg-light-surface border shadow-bento transition-colors ${
                              isExt
                                ? 'border-teal-500/40 border-l-4 border-l-teal-500'
                                : isInt
                                ? 'border-warning/40 border-l-4 border-l-warning'
                                : 'border-hairline-border'
                            }`}
                          >
                            <div className="flex items-center gap-3 min-w-0 flex-1">
                              <div
                                className={`w-7 h-7 rounded-full flex items-center justify-center font-mono text-label-md font-bold shrink-0 ${
                                  isExt
                                    ? 'bg-teal-500/15 text-teal-600'
                                    : isInt
                                    ? 'bg-stage-amber-bg text-stage-amber-text'
                                    : 'bg-stage-blue-bg text-stage-blue-text'
                                }`}
                              >
                                {idx + 1}
                              </div>

                              <div className="min-w-0 flex-1">
                                <div className="font-body text-body-md font-semibold text-light-on-surface truncate">
                                  {step.processName}
                                </div>
                                <div className="mt-0.5">
                                  <VerificationBadge
                                    type={step.processType}
                                    isVerification={step.isVerification}
                                  />
                                </div>
                              </div>
                            </div>

                            <div className="w-full sm:w-[215px] shrink-0">
                              {step.processType === 'EXTERNAL_VERIFICATION' ? (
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
                              ) : step.processType === 'INTERNAL_VERIFICATION' ? (
                                <SearchableSelect
                                  options={internalVerificationOptions}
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
                                  options={productionOptions}
                                  value={step.technicianId || ''}
                                  onChange={(val) => updateProcessTechnician(idx, val)}
                                  placeholder={t(
                                    'workOrders.selectTechnician',
                                    'Select technician...',
                                  )}
                                  searchPlaceholder={t('workOrders.searchTech', 'Search...')}
                                  style={{ fontSize: '12px' }}
                                />
                              )}
                            </div>

                            <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
                              <StageBadge variant="slate" size="sm">
                                {t('workOrders.statusNotStarted', 'Not Started')}
                              </StageBadge>

                              <div className="flex items-center gap-1">
                                <Tooltip content={t('common.moveUp', 'Move Up')}>
                                  <button
                                    type="button"
                                    disabled={idx === 0}
                                    onClick={() => moveProcess(idx, 'up')}
                                    className={`ui-action-well-slate min-h-[36px] min-w-[36px] sm:min-h-[30px] sm:min-w-[30px] ${
                                      idx === 0 ? 'opacity-40 cursor-not-allowed' : ''
                                    }`}
                                    aria-label={t('common.moveUp', 'Move Up')}
                                  >
                                    <AppIcon name="keyboard_arrow_up" size="md" />
                                  </button>
                                </Tooltip>

                                <Tooltip content={t('common.moveDown', 'Move Down')}>
                                  <button
                                    type="button"
                                    disabled={idx === processList.length - 1}
                                    onClick={() => moveProcess(idx, 'down')}
                                    className={`ui-action-well-slate min-h-[36px] min-w-[36px] sm:min-h-[30px] sm:min-w-[30px] ${
                                      idx === processList.length - 1
                                        ? 'opacity-40 cursor-not-allowed'
                                        : ''
                                    }`}
                                    aria-label={t('common.moveDown', 'Move Down')}
                                  >
                                    <AppIcon name="keyboard_arrow_down" size="md" />
                                  </button>
                                </Tooltip>

                                <Tooltip content={t('common.delete', 'Delete')}>
                                  <button
                                    type="button"
                                    onClick={() => removeProcess(idx)}
                                    className="ui-action-well-rose min-h-[36px] min-w-[36px] sm:min-h-[30px] sm:min-w-[30px]"
                                    aria-label={t('common.delete', 'Delete')}
                                  >
                                    <AppIcon name="delete" size="sm" />
                                  </button>
                                </Tooltip>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Inline Add Process Card */}
                  {showAddProcess ? (
                    <BentoCard padding="md" className="mt-1 space-y-3">
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                        <div>
                          <label className="block font-label text-label-md font-semibold text-light-on-surface mb-1.5">
                            {t('workOrders.selectProcess', 'Select Process')}
                          </label>
                          <SearchableSelect
                            options={availableProcessOptions}
                            value={newProcessId}
                            onChange={handleSelectNewProcess}
                            placeholder={t('workOrders.form.selectProcess', 'Select process...')}
                            searchPlaceholder={t(
                              'workOrders.form.searchProcess',
                              'Search processes...',
                            )}
                          />
                        </div>

                        <div>
                          <label className="block font-label text-label-md font-semibold text-light-on-surface mb-1.5">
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
                                  placeholder={t('workOrders.selectAdmin', 'Select administrator...')}
                                  searchPlaceholder={t('workOrders.searchAdmin', 'Search admin...')}
                                  style={{ fontSize: '12px' }}
                                />
                              );
                            }
                            return (
                              <SearchableSelect
                                options={productionOptions}
                                value={newProcessTechnicianId}
                                onChange={(val) => setNewProcessTechnicianId(val)}
                                placeholder={t('workOrders.selectTechnician', 'Select technician...')}
                                searchPlaceholder={t(
                                  'workOrders.searchTech',
                                  'Search technician...',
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
                          onClick={() => {
                            setShowAddProcess(false);
                            setNewProcessId('');
                            setNewProcessTechnicianId('');
                          }}
                          className="ui-btn-secondary"
                        >
                          {t('common.cancel', 'Cancel')}
                        </button>
                        <button
                          type="button"
                          onClick={handleConfirmAddProcess}
                          className="ui-btn-primary"
                        >
                          {t('workOrders.addStep', 'Add Step')}
                        </button>
                      </div>
                    </BentoCard>
                  ) : (
                    processList.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setShowAddProcess(true)}
                        className="w-full flex items-center justify-center gap-2 min-h-[42px] px-4 py-2 rounded-lg border border-dashed border-hairline-border bg-light-surface hover:border-light-primary text-light-on-surface font-label text-label-md font-semibold transition-colors mt-1"
                      >
                        <AppIcon name="add" size="md" />
                        <span>{t('workOrders.addProcessBtn', 'Add Process')}</span>
                      </button>
                    )
                  )}
                </div>
              )}

              {/* TAB 3: PAYMENTS */}
              {activeTab === 3 && (
                <div className="flex flex-col gap-5">
                  {/* Financial Summary */}
                  <BentoCard padding="md" className="flex flex-col gap-3.5">
                    <div className="flex items-center gap-2.5 pb-3 border-b border-hairline-border">
                      <IconWell icon="payments" variant="emerald" size="sm" />
                      <h3 className="font-display text-title-md font-bold text-light-on-surface m-0">
                        {t('workOrders.viewModal.financials', 'Financial Summary')}
                      </h3>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 items-start">
                      {/* 1. Total Quote */}
                      <div>
                        <label className="block font-label text-label-sm font-bold uppercase tracking-wider text-light-on-surface-variant mb-1.5">
                          {t('workOrders.form.totalQuote', 'Total Quote ($)')}{' '}
                          <span className="text-light-error">*</span>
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
                        {prosthesisTypeId && (
                          <div
                            className="font-body text-label-sm text-light-on-surface-variant mt-1 truncate"
                            title={t(
                              'workOrders.form.autoFilledFromProsthesis',
                              'Auto-populated from selected prosthesis',
                            )}
                          >
                            {t(
                              'workOrders.form.autoFilledFromProsthesis',
                              'Auto-populated from prosthesis',
                            )}
                          </div>
                        )}
                      </div>

                      {/* 2. Total Received */}
                      <div>
                        <label className="block font-label text-label-sm font-bold uppercase tracking-wider text-light-on-surface-variant mb-1.5">
                          {t('workOrders.viewModal.paymentTab.receivedAmount', 'Total Received')}
                        </label>
                        <div className="min-h-[40px] px-3.5 bg-light-surface-container-low border border-hairline-border rounded-md font-mono font-bold text-stage-emerald-text text-body-md flex items-center tabular-nums">
                          ${totalReceivedNum.toFixed(2)}
                        </div>
                      </div>

                      {/* 3. Balance Due */}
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

                      {/* 4. Payment Status */}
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
                        <table className="w-full min-w-[680px] border-collapse text-left">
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
                              <th className="px-4 py-2.5 font-label text-label-sm uppercase font-semibold text-light-on-surface-variant">
                                {t('workOrders.viewModal.generalTab.status', 'Status')}
                              </th>
                              <th className="px-4 py-2.5 font-label text-label-sm uppercase font-semibold text-light-on-surface-variant text-right">
                                {t('common.actions', 'Actions')}
                              </th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-hairline-border">
                            {paymentsList.length === 0 ? (
                              <tr>
                                <td
                                  colSpan={7}
                                  className="text-center py-9 px-4 font-body text-body-sm text-light-on-surface-variant"
                                >
                                  {t(
                                    'workOrders.viewModal.paymentTab.noTransactions',
                                    'No payment transactions recorded yet. Click "+ Record Payment" to add a payment.',
                                  )}
                                </td>
                              </tr>
                            ) : (
                              paymentsList.map((item, idx) => (
                                <tr
                                  key={item.tempId || idx}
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
                                  <td className="px-4 py-3 text-label-md text-light-on-surface-variant max-w-[180px] truncate">
                                    {item.notes || '—'}
                                  </td>
                                  <td className="px-4 py-3">
                                    <StageBadge variant="emerald" size="sm">
                                      {item.status || 'SETTLED'}
                                    </StageBadge>
                                  </td>
                                  <td className="px-4 py-3 text-right">
                                    <button
                                      type="button"
                                      onClick={() => handleRemovePayment(item.tempId)}
                                      className="ui-action-well-rose min-h-[28px] min-w-[28px]"
                                      title={t('common.delete', 'Delete')}
                                      aria-label={t('common.delete', 'Delete')}
                                    >
                                      <AppIcon name="delete" size="sm" />
                                    </button>
                                  </td>
                                </tr>
                              ))
                            )}
                          </tbody>
                        </table>
                      </div>

                      {/* Mobile payment cards */}
                      <div className="md:hidden divide-y divide-hairline-border">
                        {paymentsList.length === 0 ? (
                          <div className="p-6 text-center font-body text-body-sm text-light-on-surface-variant">
                            {t(
                              'workOrders.viewModal.paymentTab.noTransactions',
                              'No payment transactions recorded yet. Click "+ Record Payment" to add a payment.',
                            )}
                          </div>
                        ) : (
                          paymentsList.map((item, idx) => (
                            <div key={item.tempId || idx} className="p-3.5 space-y-1.5">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-mono font-bold text-stage-emerald-text tabular-nums">
                                  ${Number(item.amount || 0).toFixed(2)}
                                </span>
                                <div className="flex items-center gap-2">
                                  {item.paymentMethod && (
                                    <StageBadge variant="blue" size="sm">
                                      {item.paymentMethod}
                                    </StageBadge>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => handleRemovePayment(item.tempId)}
                                    className="ui-action-well-rose min-h-[30px] min-w-[30px]"
                                  >
                                    <AppIcon name="delete" size="sm" />
                                  </button>
                                </div>
                              </div>
                              <div className="font-mono text-label-sm text-light-on-surface-variant">
                                {formatDateTime(item.createdAt)}
                                {item.reference ? ` · Ref: ${item.reference}` : ''}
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
              disabled={submitting}
              onClick={() => setShowConfirmAssignModal(false)}
              className="ui-btn-secondary"
            >
              {t('common.cancel', 'Cancel')}
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => executeCreate('createAndAssign')}
              className="ui-btn-primary"
            >
              {submitting && submittingAction === 'createAndAssign' ? (
                <>
                  <AppIcon name="progress_activity" size="md" className="animate-spin" />
                  <span>{t('common.loading', 'Loading...')}</span>
                </>
              ) : (
                <span>
                  {t('workOrders.confirmAssignment.confirmBtn', 'Confirm & Activate')}
                </span>
              )}
            </button>
          </div>
        }
      >
        <div className="space-y-4">
          <p className="font-body text-body-sm text-light-on-surface m-0 leading-relaxed font-medium">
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
              'Activating this Work Order locks the process sequence structure. You will not be able to add, delete, or reorder steps afterwards. The first technician in the sequence will receive an instant notification.',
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
              {t('workOrders.viewModal.paymentTab.reference', 'Reference / Receipt Folio (Optional)')}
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
            >
              {t('common.cancel', 'Cancel')}
            </button>
            <button type="submit" className="ui-btn-primary">
              {t('workOrders.viewModal.paymentTab.recordBtn', 'Add Payment')}
            </button>
          </div>
        </form>
      </ModalShell>
    </>
  );
};
