import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../core/context/AuthContext';
import { useModule } from '../../core/context/ModuleContext';
import { useToast } from '../../core/context/ToastContext';
import { useNotifications } from '../../core/context/NotificationContext';
import { useRealtimeSync } from '../../hooks/useRealtimeSync';
import { formatCurrency } from '../../core/utils/dateUtils';
import api from '../../services/api';
import {
  incomeService,
  IncomeRecordDetail,
  IncomeServiceLineItem,
  IncomeProductLineItem,
  IncomePaymentItem,
  IncomeVarianceData,
  IncomeAuditItem,
} from '../../services/incomeService';
import { clinicServiceService, ClinicServiceItem } from '../../services/clinicServiceService';
import { paymentMethodService, PaymentMethodItem } from '../../services/paymentMethodService';
import {
  clinicAdvancePaymentService,
  PatientAdvancePaymentItem,
} from '../../services/clinicAdvancePaymentService';
import { SearchableSelect, SearchableSelectOption } from '../../components/common/SearchableSelect';
import { AdvancePaymentSelector } from '../../components/clinic/AdvancePaymentSelector';
import { Pagination } from '../../components/common/Pagination';
import { DeleteConfirmationModal } from '../../components/common/DeleteConfirmationModal';
import { Tooltip } from '../../components/common/Tooltip';
import {
  ViewInventoryItemModal,
  type InventoryItem,
} from '../../components/inventory/ViewInventoryItemModal';
import {
  PageHeader,
  BentoCard,
  CountSummaryPill,
  IconWell,
  StageBadge,
  ActionWellButton,
  SegmentedTabs,
  AlertBanner,
  EmptyState,
  ModalShell,
  AppIcon,
} from '../../components/ui';
import type { StageVariant } from '../../components/ui';

export const AppointmentIncomePage: React.FC = () => {
  const { appointmentId, incomeId } = useParams<{ appointmentId?: string; incomeId?: string }>();
  const navigate = useNavigate();
  const { t, i18n } = useTranslation();
  const isSpanish = i18n.language?.startsWith('es');
  const { user, isClinicDoctor, isClinicAdmin } = useAuth();
  const { hasClinicFeature } = useModule();
  const { success, error: toastError, info: toastInfo } = useToast();
  const { socket, isSocketConnected } = useNotifications();

  const currency = user?.activeTenant?.settings?.currency || 'MXN';
  const currencyLocale = i18n.language?.startsWith('en') ? 'en' : 'es-MX';
  const fmtMoney = useCallback(
    (val: number | string | null | undefined) => formatCurrency(val, currency, currencyLocale),
    [currency, currencyLocale],
  );
  const fmtAllocation = useCallback(
    (alloc?: string) => {
      if (alloc === 'SERVICES') return t('income.allocBadgeServices', 'Services');
      if (alloc === 'PRODUCTS') return t('income.allocBadgeProducts', 'Products');
      return t('income.allocBadgeBoth', 'Both');
    },
    [t],
  );

  // Primary Data State
  const [record, setRecord] = useState<IncomeRecordDetail | null>(null);
  const [variance, setVariance] = useState<IncomeVarianceData | null>(null);
  const [auditLogs, setAuditLogs] = useState<IncomeAuditItem[]>([]);
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditPage, setAuditPage] = useState(1);
  const [auditLimit, setAuditLimit] = useState(10);
  const [auditTotal, setAuditTotal] = useState(0);
  const [auditTotalPages, setAuditTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [liveSyncPulse, setLiveSyncPulse] = useState(false);
  const [concurrentBalanceNotice, setConcurrentBalanceNotice] = useState(false);
  const [activeTab, setActiveTab] = useState<'income' | 'audit'>('income');
  const [productsExpanded, setProductsExpanded] = useState<boolean>(true);
  const [servicesPage, setServicesPage] = useState<number>(1);
  const [servicesPageSize, setServicesPageSize] = useState<number>(10);
  const [productsPage, setProductsPage] = useState<number>(1);
  const [productsPageSize, setProductsPageSize] = useState<number>(10);
  const [paymentsPage, setPaymentsPage] = useState<number>(1);
  const [paymentsPageSize, setPaymentsPageSize] = useState<number>(10);
  const [patientAdvanceBalance, setPatientAdvanceBalance] = useState<number>(0);

  useEffect(() => {
    setServicesPage(1);
    setProductsPage(1);
    setPaymentsPage(1);
  }, [appointmentId, incomeId]);

  // Modals & Action States
  const [showAddServiceModal, setShowAddServiceModal] = useState(false);
  const [showAddProductModal, setShowAddProductModal] = useState(false);
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [showEndModal, setShowEndModal] = useState(false);

  // Edit Modals
  const [editingServiceLine, setEditingServiceLine] = useState<IncomeServiceLineItem | null>(null);
  const [editServiceForm, setEditServiceForm] = useState({
    quantity: 1,
    unitPrice: 0,
    discountType: 'PERCENTAGE' as 'PERCENTAGE' | 'FIXED',
    discountValue: 0,
  });

  const [editingProductLine, setEditingProductLine] = useState<IncomeProductLineItem | null>(null);
  const [editProductForm, setEditProductForm] = useState({
    quantity: 1,
  });

  // Confirm Completion Modal (Irreversible action)
  const [confirmCompleteServiceLine, setConfirmCompleteServiceLine] = useState<IncomeServiceLineItem | null>(null);

  // Deleting Lines (Validation)
  const [deletingServiceLine, setDeletingServiceLine] = useState<IncomeServiceLineItem | null>(null);
  const [deletingProductLine, setDeletingProductLine] = useState<IncomeProductLineItem | null>(null);

  // Inventory Item Details Modal (Read-Only)
  const [viewingInventoryItem, setViewingInventoryItem] = useState<InventoryItem | null>(null);
  const [loadingInventoryItemId, setLoadingInventoryItemId] = useState<string | null>(null);

  // Submitting States
  const [submittingService, setSubmittingService] = useState(false);
  const [submittingProduct, setSubmittingProduct] = useState(false);
  const [submittingPayment, setSubmittingPayment] = useState(false);
  const [endingAppointment, setEndingAppointment] = useState(false);
  const [togglingLineId, setTogglingLineId] = useState<string | null>(null);

  // Catalogs
  const [availableServices, setAvailableServices] = useState<ClinicServiceItem[]>([]);
  const [availableProducts, setAvailableProducts] = useState<
    Array<{ id: string; name: string; sku: string; unitPrice: number; quantity: number; minQuantity?: number; unit?: string }>
  >([]);

  // Stock Alerts & Error Dialogs
  const [stockAlertData, setStockAlertData] = useState<{
    productName: string;
    quantityAdded: number;
    remainingStock: number;
    minQuantity: number;
    isOutOfStock: boolean;
  } | null>(null);

  const [errorAlertData, setErrorAlertData] = useState<{
    title: string;
    message: string;
    details?: Array<{ label: string; value: string | number }>;
  } | null>(null);
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethodItem[]>([]);
  const [advancePayments, setAdvancePayments] = useState<PatientAdvancePaymentItem[]>([]);
  const [loadingAdvances, setLoadingAdvances] = useState(false);
  const [advanceSelections, setAdvanceSelections] = useState<Record<string, number>>({});

  // Add Service Form
  const [serviceForm, setServiceForm] = useState({
    serviceId: '',
    quantity: 1,
    unitPrice: 0,
    discountType: 'PERCENTAGE' as 'PERCENTAGE' | 'FIXED',
    discountValue: 0,
  });

  // Add Product Form
  const [productForm, setProductForm] = useState({
    inventoryItemId: '',
    quantity: 1,
    unitPrice: 0,
  });

  // Payment Form
  const [paymentForm, setPaymentForm] = useState({
    paymentDate: new Date().toISOString().split('T')[0],
    paymentMethodId: '',
    amount: 0,
    allocation: 'BOTH' as 'SERVICES' | 'PRODUCTS' | 'BOTH',
    notes: '',
  });

  // Refs for latest-wins concurrency control & real-time state preservation
  const recordRef = useRef<IncomeRecordDetail | null>(null);
  recordRef.current = record;
  const auditPageRef = useRef<number>(auditPage);
  auditPageRef.current = auditPage;
  const loadRequestSeqRef = useRef<number>(0);
  const localDeletingLineRef = useRef<string | null>(null);
  const paymentModalInitialBalanceRef = useRef<number | null>(null);
  const liveSyncPulseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (liveSyncPulseTimerRef.current) {
        clearTimeout(liveSyncPulseTimerRef.current);
      }
    };
  }, []);

  // Load paginated audit logs
  const fetchAuditLogs = useCallback(
    async (incomeRecordId: string, page = 1, limit = auditLimit) => {
      try {
        setAuditLoading(true);
        const res = await incomeService.getAudit(incomeRecordId, { page, limit });
        setAuditLogs(res.records || []);
        setAuditTotal(res.total || 0);
        setAuditTotalPages(res.totalPages || 1);
        setAuditPage(page);
      } catch (err) {
        console.error('Failed to load audit logs', err);
      } finally {
        setAuditLoading(false);
      }
    },
    [auditLimit]
  );

  // Load Record & Associated Metadata (with latest-wins sequence guard & preserved audit page on silent sync)
  const loadIncomeDetails = useCallback(async (silent = false) => {
    if (!appointmentId && !incomeId) return;
    const reqSeq = ++loadRequestSeqRef.current;
    try {
      if (!silent) setLoading(true);
      else setRefreshing(true);
      const detail = incomeId
        ? await incomeService.getDetails(incomeId)
        : await incomeService.getByAppointment(appointmentId!);
      if (reqSeq !== loadRequestSeqRef.current) return;
      setRecord(detail);

      const isDirectInventory = detail?.incomeType === 'INVENTORY' || !detail?.appointmentId;
      const targetAuditPage = silent ? auditPageRef.current : 1;
      if (detail?.id) {
        const [varData, auditData] = await Promise.allSettled([
          isDirectInventory ? Promise.resolve(null) : incomeService.getVariance(detail.id),
          incomeService.getAudit(detail.id, { page: targetAuditPage, limit: auditLimit }),
        ]);
        if (reqSeq !== loadRequestSeqRef.current) return;
        if (varData.status === 'fulfilled') setVariance(varData.value);
        if (auditData.status === 'fulfilled') {
          const res = auditData.value;
          setAuditLogs(res.records || []);
          setAuditTotal(res.total || 0);
          setAuditTotalPages(res.totalPages || 1);
          setAuditPage(Math.min(targetAuditPage, res.totalPages || 1));
        }
      }

      // Fetch scoped patient available advance balance (Doctor advances for APPOINTMENT, General for INVENTORY)
      if (detail?.patient?.id) {
        try {
          const advRes = await clinicAdvancePaymentService.getPatientAdvancePayments(detail.patient.id, {
            scope: isDirectInventory ? 'INVENTORY' : 'APPOINTMENT',
            ...(isDirectInventory ? {} : detail?.doctor?.id ? { doctorId: detail.doctor.id } : {}),
            usableOnly: true,
            sortOrder: 'asc',
            limit: 100,
          });
          if (reqSeq !== loadRequestSeqRef.current) return;
          setPatientAdvanceBalance(Number(advRes?.totalAvailableBalance || 0));
          setAdvancePayments(advRes?.payments || []);
        } catch (e) {
          console.warn('Could not load patient advance payments', e);
        }
      }
    } catch (err: any) {
      if (reqSeq !== loadRequestSeqRef.current) return;
      console.error('Failed to load income details', err);
      if (!silent) {
        toastError(
          err?.response?.data?.message ||
            (isSpanish ? 'Error al cargar detalles de ingresos' : 'Failed to load income details')
        );
      }
    } finally {
      if (reqSeq === loadRequestSeqRef.current) {
        if (!silent) setLoading(false);
        else setRefreshing(false);
      }
    }
  }, [appointmentId, incomeId, isSpanish, toastError, auditLimit]);

  useEffect(() => {
    loadIncomeDetails();
  }, [loadIncomeDetails]);

  // Real-time WebSocket synchronization between Clinic Doctor and Clinic Admin
  useRealtimeSync({
    socket,
    events: ['clinic:income_updated', 'clinic:dashboard_updated'],
    enabled: Boolean(appointmentId || incomeId),
    shouldHandle: (payload, eventName) => {
      if (eventName === 'socket:reconnect' || eventName === 'visibility:visible') {
        return true;
      }
      const currentRecordId = recordRef.current?.id;
      const currentAppointmentId = appointmentId || recordRef.current?.appointmentId;
      const matchesRecord = Boolean(
        payload?.incomeRecordId && currentRecordId && payload.incomeRecordId === currentRecordId,
      );
      const matchesAppointment = Boolean(
        payload?.appointmentId && currentAppointmentId && payload.appointmentId === currentAppointmentId,
      );
      return matchesRecord || matchesAppointment;
    },
    onSync: async (payload) => {
      await loadIncomeDetails(true);
      if (payload?.actorId && user?.id && payload.actorId !== user.id) {
        setLiveSyncPulse(true);
        if (liveSyncPulseTimerRef.current) clearTimeout(liveSyncPulseTimerRef.current);
        liveSyncPulseTimerRef.current = setTimeout(() => setLiveSyncPulse(false), 2500);
      }
    },
  });

  // Guard concurrently open modals if line items or balances are updated in another session
  useEffect(() => {
    if (!record) return;

    if (editingServiceLine && !submittingService) {
      const latest = record.serviceLines?.find((s) => s.id === editingServiceLine.id);
      if (!latest || latest.isCompleted || latest.paymentStatus === 'PAID') {
        setEditingServiceLine(null);
        toastInfo(t('income.concurrentItemUnavailable'));
      }
    }
    if (confirmCompleteServiceLine && togglingLineId !== confirmCompleteServiceLine.id) {
      const latest = record.serviceLines?.find((s) => s.id === confirmCompleteServiceLine.id);
      if (!latest || latest.isCompleted) {
        setConfirmCompleteServiceLine(null);
        toastInfo(t('income.concurrentItemUnavailable'));
      }
    }
    if (deletingServiceLine && localDeletingLineRef.current !== deletingServiceLine.id) {
      const latest = record.serviceLines?.find((s) => s.id === deletingServiceLine.id);
      if (!latest || latest.isCompleted || latest.paymentStatus === 'PAID') {
        setDeletingServiceLine(null);
        toastInfo(t('income.concurrentItemUnavailable'));
      }
    }
    if (editingProductLine && !submittingProduct) {
      const latest = record.productLines?.find((p) => p.id === editingProductLine.id);
      if (!latest || latest.paymentStatus === 'PAID') {
        setEditingProductLine(null);
        toastInfo(t('income.concurrentItemUnavailable'));
      }
    }
    if (deletingProductLine && localDeletingLineRef.current !== deletingProductLine.id) {
      const latest = record.productLines?.find((p) => p.id === deletingProductLine.id);
      if (!latest || latest.paymentStatus === 'PAID') {
        setDeletingProductLine(null);
        toastInfo(t('income.concurrentItemUnavailable'));
      }
    }
    if (showPaymentModal && !submittingPayment) {
      const nextBal = Math.max(0, Number(record.balanceDue || 0));
      if (
        paymentModalInitialBalanceRef.current !== null &&
        Math.abs(nextBal - paymentModalInitialBalanceRef.current) > 0.01
      ) {
        paymentModalInitialBalanceRef.current = nextBal;
        setConcurrentBalanceNotice(true);
      }
    }
  }, [
    record,
    editingServiceLine,
    confirmCompleteServiceLine,
    deletingServiceLine,
    editingProductLine,
    deletingProductLine,
    showPaymentModal,
    submittingService,
    submittingProduct,
    submittingPayment,
    togglingLineId,
    toastInfo,
    t,
  ]);

  // Load Doctor Services when Service Modal opens
  const handleOpenAddService = async () => {
    if (!record || !canManageServices) return;
    try {
      const docId = record.doctor.id;
      const res = await clinicServiceService.getByDoctor(docId);
      const activeSvcs = (res || []).filter((s: ClinicServiceItem) => !s.status || s.status === 'ACTIVE');
      setAvailableServices(activeSvcs);
      if (activeSvcs.length > 0) {
        setServiceForm({
          serviceId: activeSvcs[0].id,
          quantity: 1,
          unitPrice: Number(activeSvcs[0].price || 0),
          discountType: 'PERCENTAGE',
          discountValue: 0,
        });
      }
      setShowAddServiceModal(true);
    } catch (err) {
      console.error('Failed to load doctor services', err);
      toastError(isSpanish ? 'Error al cargar servicios del doctor' : 'Failed to load doctor services');
    }
  };

  // Load Inventory Products when Product Modal opens
  const handleOpenAddProduct = async () => {
    if (!record || !canManageProducts) return;
    try {
      const res = await api.get('/inventory/items', { params: { moduleKey: 'CLINIC', limit: 500 } });
      const items = res.data?.items || [];
      const activeItems = items
        .filter((it: any) => it.status !== 'DISCONTINUED' && Number(it.quantity) > 0)
        .map((it: any) => ({
          id: it.id,
          name: it.name,
          sku: it.sku,
          unitPrice: Number(it.unitPrice || 0),
          quantity: Number(it.quantity || 0),
          minQuantity: it.minQuantity !== undefined ? Number(it.minQuantity) : 5,
          unit: it.unit || '',
        }));
      setAvailableProducts(activeItems);
      if (activeItems.length > 0) {
        setProductForm({
          inventoryItemId: activeItems[0].id,
          quantity: 1,
          unitPrice: Number(activeItems[0].unitPrice || 0),
        });
      }
      setShowAddProductModal(true);
    } catch (err: any) {
      console.error('Failed to load inventory items', err);
      setErrorAlertData({
        title: isSpanish ? 'Error al Cargar Inventario' : 'Failed to Load Inventory',
        message:
          err?.response?.data?.message ||
          (isSpanish ? 'No se pudieron cargar los productos de inventario.' : 'Failed to load inventory products.'),
      });
    }
  };

  // Load Payment Methods and Advances when Payment Modal opens
  const handleOpenPayment = async () => {
    if (!record || !canRecordPayments) return;
    try {
      const methods = await paymentMethodService.getAll({
        moduleKey: 'CLINIC',
        activeOnly: true,
      });
      const validMethods = methods.filter((m) => m.type === 'INCOME' || m.type === 'BOTH');
      setPaymentMethods(validMethods);

      const isDirectInventory = record.incomeType === 'INVENTORY' || !record.appointmentId;
      let advances: PatientAdvancePaymentItem[] = [];
      setLoadingAdvances(true);
      try {
        const advRes = await clinicAdvancePaymentService.getPatientAdvancePayments(record.patient.id, {
          scope: isDirectInventory ? 'INVENTORY' : 'APPOINTMENT',
          ...(isDirectInventory ? {} : record.doctor?.id ? { doctorId: record.doctor.id } : {}),
          usableOnly: true,
          sortOrder: 'asc',
          limit: 100,
        });
        advances = advRes.payments || [];
        setPatientAdvanceBalance(Number(advRes?.totalAvailableBalance || 0));
      } catch (e) {
        console.warn('No advance balance found or error fetching advances', e);
      } finally {
        setLoadingAdvances(false);
      }
      setAdvancePayments(advances);
      setAdvanceSelections({});

      const rawBalanceDue = Math.max(0, Number(record.balanceDue || 0));
      const balDue = rawBalanceDue > 0 ? rawBalanceDue : totalPendingAmount;
      paymentModalInitialBalanceRef.current = rawBalanceDue;
      setConcurrentBalanceNotice(false);
      setPaymentForm({
        paymentDate: new Date().toISOString().split('T')[0],
        paymentMethodId: validMethods[0]?.id || '',
        amount: balDue,
        allocation: isDirectInventory ? 'PRODUCTS' : 'BOTH',
        notes: '',
      });
      setShowPaymentModal(true);
    } catch (err) {
      console.error('Failed to prepare payment dialog', err);
      toastError(isSpanish ? 'Error al abrir diálogo de pago' : 'Failed to open payment modal');
    }
  };

  // Add Service Line Submit
  const handleAddServiceSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!record || !serviceForm.serviceId || !canManageServices) return;
    try {
      setSubmittingService(true);
      await incomeService.addServiceLine(record.id, {
        serviceId: serviceForm.serviceId,
        doctorId: record.doctor.id,
        quantity: Number(serviceForm.quantity),
        unitPrice: Number(serviceForm.unitPrice),
        discountType: serviceForm.discountType,
        discountValue: Number(serviceForm.discountValue),
      });
      success(isSpanish ? 'Servicio agregado exitosamente' : 'Service added successfully');
      setShowAddServiceModal(false);
      await loadIncomeDetails(true);
    } catch (err: any) {
      console.error('Failed to add service', err);
      toastError(err?.response?.data?.message || (isSpanish ? 'Error al agregar servicio' : 'Failed to add service'));
    } finally {
      setSubmittingService(false);
    }
  };

  // Open Edit Service Modal
  const handleOpenEditService = (line: IncomeServiceLineItem) => {
    if (!canManageServices) return;
    setEditingServiceLine(line);
    setEditServiceForm({
      quantity: Number(line.quantity || 1),
      unitPrice: Number(line.unitPrice || 0),
      discountType: line.discountType || 'PERCENTAGE',
      discountValue: Number(line.discountValue || 0),
    });
  };

  // Submit Edit Service Line
  const handleEditServiceSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!record || !editingServiceLine || !canManageServices) return;
    try {
      setSubmittingService(true);
      await incomeService.updateServiceLine(record.id, editingServiceLine.id, {
        quantity: Number(editServiceForm.quantity),
        unitPrice: Number(editServiceForm.unitPrice),
        discountType: editServiceForm.discountType,
        discountValue: Number(editServiceForm.discountValue),
      });
      success(isSpanish ? 'Servicio actualizado exitosamente' : 'Service updated successfully');
      setEditingServiceLine(null);
      await loadIncomeDetails(true);
    } catch (err: any) {
      console.error('Failed to update service', err);
      toastError(err?.response?.data?.message || (isSpanish ? 'Error al actualizar servicio' : 'Failed to update service'));
    } finally {
      setSubmittingService(false);
    }
  };

  // Open Edit Product Modal
  const handleOpenEditProduct = (prod: IncomeProductLineItem) => {
    if (!canManageProducts) return;
    setEditingProductLine(prod);
    setEditProductForm({
      quantity: Number(prod.quantity || 1),
    });
  };

  // Submit Edit Product Line
  const handleEditProductSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!record || !editingProductLine || !canManageProducts) return;
    try {
      setSubmittingProduct(true);
      await incomeService.updateProductLine(record.id, editingProductLine.id, {
        quantity: Number(editProductForm.quantity),
      });
      success(
        isSpanish
          ? 'Cantidad de producto actualizada y stock sincronizado'
          : 'Product quantity updated and stock synchronized'
      );
      setEditingProductLine(null);
      await loadIncomeDetails(true);
    } catch (err: any) {
      console.error('Failed to update product quantity', err);
      toastError(
        err?.response?.data?.message ||
          (isSpanish ? 'Error al actualizar cantidad del producto' : 'Failed to update product quantity')
      );
    } finally {
      setSubmittingProduct(false);
    }
  };

  // Selected Product Helper
  const selectedProduct = useMemo(
    () => availableProducts.find((p) => p.id === productForm.inventoryItemId),
    [availableProducts, productForm.inventoryItemId]
  );

  // Add Product Line Submit
  const handleAddProductSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!record || !productForm.inventoryItemId || !canManageProducts) return;

    const prod = selectedProduct;
    const requestedQty = Number(productForm.quantity);
    const availableStock = prod ? Number(prod.quantity) : 0;

    // Quantity Validation: cannot add greater than available stock
    if (requestedQty > availableStock) {
      setErrorAlertData({
        title: t('income.stockValidationTitle', 'Stock Validation Error'),
        message: isSpanish
          ? `La cantidad solicitada (${requestedQty}) supera el stock disponible (${availableStock}). No es posible agregar más unidades de las disponibles.`
          : `The requested quantity (${requestedQty}) exceeds the available stock (${availableStock}). You cannot add more units than currently available.`,
        details: [
          { label: t('income.productLabel', 'Product'), value: prod?.name || 'N/A' },
          { label: t('income.currentStock', 'Current Stock'), value: availableStock },
          { label: isSpanish ? 'Cantidad solicitada' : 'Requested Quantity', value: requestedQty },
        ],
      });
      return;
    }

    const remainingStock = availableStock - requestedQty;
    const minThreshold = prod?.minQuantity ?? 5;
    const isAtOrBelowMin = remainingStock <= minThreshold;

    try {
      setSubmittingProduct(true);
      await incomeService.addProductLine(record.id, {
        inventoryItemId: productForm.inventoryItemId,
        quantity: requestedQty,
        unitPrice: Number(productForm.unitPrice),
      });
      success(
        isSpanish
          ? 'Producto agregado y stock de inventario actualizado'
          : 'Product added and inventory stock updated'
      );
      setShowAddProductModal(false);
      setProductsExpanded(true);
      await loadIncomeDetails(true);

      // Minimum Stock Alert: If remaining stock falls below or reaches minimum stock level, show alert popup
      if (isAtOrBelowMin && prod) {
        setStockAlertData({
          productName: prod.name,
          quantityAdded: requestedQty,
          remainingStock,
          minQuantity: minThreshold,
          isOutOfStock: remainingStock <= 0,
        });
      }
    } catch (err: any) {
      console.error('Failed to add product', err);
      const errMsg =
        err?.response?.data?.message || (isSpanish ? 'Error al agregar producto' : 'Failed to add product');
      // Stock/validation error popup instead of standard toast notification
      setErrorAlertData({
        title: isSpanish ? 'Error al Agregar Producto' : 'Error Adding Product',
        message: errMsg,
        details: prod
          ? [
              { label: t('income.productLabel', 'Product'), value: prod.name },
              { label: t('income.currentStock', 'Current Stock'), value: availableStock },
              { label: isSpanish ? 'Cantidad solicitada' : 'Requested Quantity', value: requestedQty },
            ]
          : undefined,
      });
    } finally {
      setSubmittingProduct(false);
    }
  };

  // View Read-Only Inventory Details Modal
  const handleViewInventoryDetails = async (prod: IncomeProductLineItem) => {
    const itemId = prod.inventoryItemId || prod.inventoryItem?.id;
    if (!itemId) return;
    try {
      setLoadingInventoryItemId(prod.id);
      const res = await api.get(`/inventory/items/${itemId}`);
      if (res.data) {
        setViewingInventoryItem(res.data as InventoryItem);
        return;
      }
    } catch {
      // Fallback to populated productLine.inventoryItem metadata
    } finally {
      setLoadingInventoryItemId(null);
    }

    if (prod.inventoryItem) {
      setViewingInventoryItem({
        id: prod.inventoryItem.id,
        name: prod.inventoryItem.name || prod.productName,
        sku: prod.inventoryItem.sku || 'N/A',
        status: prod.inventoryItem.status || 'IN_STOCK',
        quantity: Number(prod.inventoryItem.quantity || 0),
        minQuantity: Number(prod.inventoryItem.minQuantity ?? 5),
        unitPrice: prod.inventoryItem.unitPrice ?? prod.unitPrice,
        brand: prod.inventoryItem.brand || undefined,
        supplier: prod.inventoryItem.supplier || undefined,
        expiryDate: prod.inventoryItem.expiryDate || undefined,
        description: prod.inventoryItem.description || undefined,
        branchId: prod.inventoryItem.branchId || '',
        categoryId: prod.inventoryItem.category?.id || '',
        moduleKey: prod.inventoryItem.moduleKey || 'CLINIC',
        category: prod.inventoryItem.category || undefined,
      });
    }
  };

  // Confirm and Mark Service as Completed (Irreversible)
  const handleConfirmCompleteService = async () => {
    if (!record || !confirmCompleteServiceLine || !canManageServices) return;
    try {
      setTogglingLineId(confirmCompleteServiceLine.id);
      await incomeService.toggleServiceComplete(record.id, confirmCompleteServiceLine.id);
      success(isSpanish ? 'Servicio marcado como Completado' : 'Service marked as Completed');
      setConfirmCompleteServiceLine(null);
      await loadIncomeDetails(true);
    } catch (err: any) {
      console.error('Failed to complete service', err);
      toastError(
        err?.response?.data?.message ||
          (isSpanish ? 'Error al completar el servicio' : 'Failed to complete service')
      );
    } finally {
      setTogglingLineId(null);
    }
  };

  // Delete Service Line
  const handleDeleteServiceConfirm = async () => {
    if (!record || !deletingServiceLine || !canManageServices) return;
    localDeletingLineRef.current = deletingServiceLine.id;
    try {
      await incomeService.removeServiceLine(record.id, deletingServiceLine.id);
      success(isSpanish ? 'Servicio eliminado exitosamente' : 'Service deleted successfully');
      setDeletingServiceLine(null);
      await loadIncomeDetails(true);
    } finally {
      localDeletingLineRef.current = null;
    }
  };

  // Delete Product Line
  const handleDeleteProductConfirm = async () => {
    if (!record || !deletingProductLine || !canManageProducts) return;
    localDeletingLineRef.current = deletingProductLine.id;
    try {
      await incomeService.removeProductLine(record.id, deletingProductLine.id);
      success(
        isSpanish
          ? 'Producto eliminado y stock restaurado en inventario'
          : 'Product removed and stock restored in inventory'
      );
      setDeletingProductLine(null);
      await loadIncomeDetails(true);
    } finally {
      localDeletingLineRef.current = null;
    }
  };

  // Multi-Advance Allocation Helpers
  const advanceAllocations = useMemo(
    () =>
      Object.entries(advanceSelections)
        .filter(([, amt]) => Number(amt) > 0)
        .map(([advancePaymentId, amountUsed]) => ({
          advancePaymentId,
          amountUsed: Math.round(Number(amountUsed) * 100) / 100,
        })),
    [advanceSelections],
  );

  const totalAdvanceUsed = useMemo(
    () =>
      Math.round(advanceAllocations.reduce((sum, item) => sum + item.amountUsed, 0) * 100) / 100,
    [advanceAllocations],
  );

  // Submit Payment
  const handlePaymentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!record || !canRecordPayments) return;

    const payAmount = Math.round(Number(paymentForm.amount || 0) * 100) / 100;
    const advAmount = totalAdvanceUsed;
    const totalPay = Math.round((payAmount + advAmount) * 100) / 100;
    const currentBalanceDue = Math.max(0, Number(record.balanceDue || 0));

    if (currentBalanceDue <= 0) {
      toastError(t('income.noRemainingBalance', 'There is no remaining balance due on this appointment.'));
      return;
    }

    if (totalPay <= 0) {
      toastError(t('income.paymentAmountRequired', 'Payment amount or advance applied must be greater than zero.'));
      return;
    }

    if (payAmount > 0 && !paymentForm.paymentMethodId) {
      toastError(isSpanish ? 'Seleccione un método de pago' : 'Please select a payment method');
      return;
    }

    if (totalPay > currentBalanceDue + 0.01) {
      toastError(
        t(
          'income.paymentExceedsBalance',
          'Total payment ({{paying}}) cannot exceed the remaining balance due ({{balance}}).',
          {
            paying: fmtMoney(totalPay),
            balance: fmtMoney(currentBalanceDue),
          },
        ),
      );
      return;
    }
    try {
      setSubmittingPayment(true);
      await incomeService.addPayment(record.id, {
        paymentDate: paymentForm.paymentDate,
        paymentMethodId: payAmount > 0 ? paymentForm.paymentMethodId : paymentForm.paymentMethodId || undefined,
        amount: payAmount,
        advanceAllocations: advanceAllocations.length > 0 ? advanceAllocations : undefined,
        advanceUsed: totalAdvanceUsed,
        allocation: paymentForm.allocation,
        notes: paymentForm.notes.trim() || undefined,
      });
      success(t('income.paymentRecordedSuccess', 'Payment recorded successfully'));
      setShowPaymentModal(false);
      await loadIncomeDetails(true);
    } catch (err: any) {
      console.error('Failed to record payment', err);
      toastError(err?.response?.data?.message || (isSpanish ? 'Error al registrar el pago' : 'Failed to record payment'));
    } finally {
      setSubmittingPayment(false);
    }
  };

  // End Appointment
  const handleEndAppointment = async () => {
    if (!appointmentId || !canEndAppointment) return;
    try {
      setEndingAppointment(true);
      await api.patch(`/clinic/appointments/${appointmentId}/status`, { status: 'COMPLETED' });
      success(isSpanish ? 'Cita finalizada exitosamente (Completada)' : 'Appointment ended successfully (Completed)');
      setShowEndModal(false);
      await loadIncomeDetails(true);
    } catch (err: any) {
      console.error('Failed to end appointment', err);
      toastError(err?.response?.data?.message || (isSpanish ? 'Error al finalizar la cita' : 'Failed to end appointment'));
    } finally {
      setEndingAppointment(false);
    }
  };

  // Dropdown options for Add Service modal
  const serviceOptions: SearchableSelectOption[] = useMemo(() => {
    return availableServices.map((svc) => ({
      value: svc.id,
      label: svc.name,
      sublabel: fmtMoney(svc.price),
    }));
  }, [availableServices, fmtMoney]);

  // Dropdown options for Add Product modal
  const productOptions: SearchableSelectOption[] = useMemo(() => {
    return availableProducts.map((prod) => {
      const minStock = prod.minQuantity ?? 5;
      const isLow = prod.quantity <= minStock;
      const stockBadge = `${isSpanish ? 'Stock' : 'Stock'}: ${prod.quantity}`;
      return {
        value: prod.id,
        label: `${prod.name} (Stock: ${prod.quantity})`,
        selectedLabel: `${prod.name} (Stock: ${prod.quantity})`,
        sublabel: `SKU: ${prod.sku || 'N/A'} • ${isSpanish ? 'Stock disponible' : 'Available Stock'}: ${prod.quantity} ${prod.unit || ''} • ${fmtMoney(prod.unitPrice)}`,
        badge: stockBadge,
        badgeBg: isLow ? 'var(--badge-warning-bg, #fef3c7)' : 'var(--badge-success-bg, #d1fae5)',
        badgeColor: isLow ? 'var(--badge-warning-text, #92400e)' : 'var(--badge-success-text, #065f46)',
      };
    });
  }, [availableProducts, isSpanish, fmtMoney]);

  // Dropdown options for Payment Method modal
  const paymentMethodOptions: SearchableSelectOption[] = useMemo(() => {
    return paymentMethods.map((m) => ({
      value: m.id,
      label: m.name,
      badge: m.type,
    }));
  }, [paymentMethods]);

  // Calculated Pending vs Completed Amounts for Financial Summary
  // NOTE: Only COMPLETED services that are UNPAID are considered pending services!
  const pendingServicesAmount = useMemo(() => {
    if (!record?.serviceLines) return 0;
    return record.serviceLines
      .filter((line) => line.isCompleted && line.paymentStatus !== 'PAID')
      .reduce((sum, line) => sum + Number(line.lineTotal || 0), 0);
  }, [record]);

  const pendingProductsAmount = useMemo(() => {
    if (!record?.productLines) return 0;
    return record.productLines
      .filter((line) => line.paymentStatus !== 'PAID')
      .reduce((sum, line) => sum + Number(line.lineTotal || 0), 0);
  }, [record]);

  const settledServicesAmount = useMemo(() => {
    if (!record?.serviceLines) return 0;
    return record.serviceLines
      .filter((line) => line.paymentStatus === 'PAID')
      .reduce((sum, line) => sum + Number(line.lineTotal || 0), 0);
  }, [record]);

  const completedProductsAmount = useMemo(() => {
    if (!record?.productLines) return 0;
    return record.productLines
      .filter((line) => line.paymentStatus === 'PAID')
      .reduce((sum, line) => sum + Number(line.lineTotal || 0), 0);
  }, [record]);

  const totalPendingAmount = useMemo(() => {
    return pendingServicesAmount + pendingProductsAmount;
  }, [pendingServicesAmount, pendingProductsAmount]);

  const servicesList = record?.serviceLines || [];
  const servicesTotalPages = Math.max(1, Math.ceil(servicesList.length / servicesPageSize));
  const safeServicesPage = Math.min(servicesPage, servicesTotalPages);
  const paginatedServices = useMemo(() => {
    const start = (safeServicesPage - 1) * servicesPageSize;
    return servicesList.slice(start, start + servicesPageSize);
  }, [servicesList, safeServicesPage, servicesPageSize]);

  const productsList = record?.productLines || [];
  const productsTotalPages = Math.max(1, Math.ceil(productsList.length / productsPageSize));
  const safeProductsPage = Math.min(productsPage, productsTotalPages);
  const paginatedProducts = useMemo(() => {
    const start = (safeProductsPage - 1) * productsPageSize;
    return productsList.slice(start, start + productsPageSize);
  }, [productsList, safeProductsPage, productsPageSize]);

  const paymentsList = record?.payments || [];
  const paymentsTotalPages = Math.max(1, Math.ceil(paymentsList.length / paymentsPageSize));
  const safePaymentsPage = Math.min(paymentsPage, paymentsTotalPages);
  const paginatedPayments = useMemo(() => {
    const start = (safePaymentsPage - 1) * paymentsPageSize;
    return paymentsList.slice(start, start + paymentsPageSize);
  }, [paymentsList, safePaymentsPage, paymentsPageSize]);

  if (loading) {
    return (
      <div className="min-h-[400px] flex flex-col items-center justify-center gap-3 p-8 text-light-on-surface-variant">
        <AppIcon name="progress_activity" size="xl" className="animate-spin text-light-primary" />
        <p className="font-body text-body-md font-medium m-0">
          {t('income.loadingIncomeRecord', 'Loading income record...')}
        </p>
      </div>
    );
  }

  if (!record) {
    const notFoundBackTarget = incomeId ? '/clinic/income' : '/clinic/appointments';
    return (
      <div className="flex flex-col gap-5 py-4">
        <BentoCard padding="lg" radius="xl">
          <EmptyState
            icon="error"
            title={t('income.recordNotFoundTitle', 'Record Not Found')}
            description={t('income.recordNotFoundDesc', 'Could not find the requested income record.')}
            action={
              <button
                type="button"
                onClick={() => navigate(notFoundBackTarget)}
                className="ui-btn-primary"
              >
                <AppIcon name="arrow_back" size="sm" />
                <span>
                  {incomeId
                    ? t('income.backToIncomeList', 'Back to Income List')
                    : t('income.backToAppointments', 'Back to Appointments')}
                </span>
              </button>
            }
          />
        </BentoCard>
      </div>
    );
  }

  const patientFullName = [
    record.patient.firstName,
    record.patient.fatherLastName,
    record.patient.motherLastName,
  ]
    .filter(Boolean)
    .join(' ');

  const isInventoryIncome = record.incomeType === 'INVENTORY' || !record.appointment;
  const backRoute = incomeId || isInventoryIncome ? '/clinic/income' : '/clinic/appointments';
  const backLabel =
    incomeId || isInventoryIncome
      ? t('income.backToIncomeList', 'Back to Income List')
      : t('income.backToAppointments', 'Back to Appointments');

  const isAppointmentScheduled = !isInventoryIncome && record.appointment?.status === 'SCHEDULED';
  const isAppointmentInProgress = !isInventoryIncome && record.appointment?.status === 'IN_PROGRESS';
  const isAppointmentEnded = !isInventoryIncome && record.appointment?.status === 'COMPLETED';
  const isAppointmentCancelled = !isInventoryIncome && record.appointment?.status === 'CANCELLED';

  const canViewBillingAmounts = !isClinicDoctor || hasClinicFeature('income');
  const isAssignedDoctorForRecord = Boolean(
    isClinicDoctor && user?.id && record.doctor?.id === user.id,
  );

  // Appointment Income Permissions:
  // - Services: ONLY assigned Doctor when appointment is IN_PROGRESS (Clinic Admin cannot manage services)
  // - Inventory:
  //   - Appointment Income: ONLY assigned Doctor when appointment is IN_PROGRESS (Clinic Admin cannot add/remove inventory items)
  //   - Direct Inventory Income: Clinic Admin prior to FINALIZED / CANCELLED
  // - End Appointment & Payments: ONLY Clinic Admin (Doctors cannot end appointment or process payments)
  const canManageServices =
    !isInventoryIncome &&
    isAssignedDoctorForRecord &&
    isAppointmentInProgress &&
    !isAppointmentEnded &&
    !isAppointmentCancelled;

  const canManageProducts = isInventoryIncome
    ? Boolean(isClinicAdmin && record.status !== 'FINALIZED' && record.status !== 'CANCELLED')
    : isAssignedDoctorForRecord &&
      isAppointmentInProgress &&
      !isAppointmentEnded &&
      !isAppointmentCancelled;

  const canEndAppointment = Boolean(
    isClinicAdmin &&
      !isInventoryIncome &&
      isAppointmentInProgress &&
      !isAppointmentEnded &&
      !isAppointmentCancelled,
  );

  const canRecordPayments = Boolean(
    !isClinicDoctor &&
      isClinicAdmin &&
      (isInventoryIncome
        ? record.status !== 'CANCELLED'
        : (isAppointmentInProgress || isAppointmentEnded) && !isAppointmentCancelled),
  );

  // Compute Income Financial Status
  const hasCompletedService = Boolean(
    record.serviceLines?.some((line) => line.isCompleted) || Number(record.totalServices || 0) > 0
  );
  const hasProduct = Boolean(
    (record.productLines && record.productLines.length > 0) || Number(record.totalProducts || 0) > 0
  );
  const hasServiceOrProduct = hasCompletedService || hasProduct || Number(record.grandTotal || 0) > 0;

  const balDue = Number(record.balanceDue || 0);
  const paid = Number(record.totalPaid || 0);
  const grandTotal = Number(record.grandTotal || 0);

  const isIncomeInProgress = !isAppointmentScheduled && !hasServiceOrProduct;
  const isIncomePaid = hasServiceOrProduct && balDue <= 0 && (paid > 0 || grandTotal > 0);
  const isIncomePartiallyPaid = hasServiceOrProduct && paid > 0 && balDue > 0;

  const incomeStatusVariant: StageVariant =
    isAppointmentScheduled
      ? 'slate'
      : isIncomeInProgress
      ? 'violet'
      : isIncomePaid
      ? 'emerald'
      : isIncomePartiallyPaid
      ? 'blue'
      : 'amber';

  const incomeStatusLabel =
    isAppointmentScheduled
      ? t('income.statusNotStarted', 'Not Started')
      : isIncomeInProgress
      ? t('income.statusInProgress', isSpanish ? 'En progreso' : 'In Progress')
      : isIncomePaid
      ? t('income.statusPaid', 'Paid')
      : isIncomePartiallyPaid
      ? t('income.statusPartiallyPaid', 'Partially Paid')
      : t('income.statusUnpaid', 'Pending');

  return (
    <div className="flex flex-col gap-5 pb-8">
      {/* Top Header */}
      <PageHeader
        elevated
        title={
          isInventoryIncome
            ? t('income.inventoryIncomeDetailTitle', 'Inventory Income & Billing')
            : t('income.incomeDetailTitle', 'Appointment Income & Billing')
        }
        subtitle={
          isInventoryIncome
            ? t(
                'income.inventoryPageSubtitle',
                'Manage direct inventory sales, stock items, and payment collection',
              )
            : t(
                'income.pageSubtitle',
                'Manage appointment revenue, services, products, and collection records',
              )
        }
        badge={{ label: incomeStatusLabel, variant: incomeStatusVariant }}
        leadingIcon={
          <Tooltip content={backLabel}>
            <button
              type="button"
              onClick={() => navigate(backRoute)}
              className="ui-btn-secondary !px-2.5 !min-h-[40px] !min-w-[40px]"
              aria-label={backLabel}
            >
              <AppIcon name="arrow_back" size="sm" />
            </button>
          </Tooltip>
        }
        onRefresh={() => loadIncomeDetails(true)}
        refreshing={loading || refreshing}
        actions={
          canEndAppointment ? (
            <button
              type="button"
              onClick={() => setShowEndModal(true)}
              className="ui-btn-primary !bg-success w-full sm:w-auto"
            >
              <AppIcon name="check_circle" size="sm" />
              <span>{t('income.endAppointment', 'End Appointment')}</span>
            </button>
          ) : undefined
        }
        footer={
          <>
            <div className="flex flex-wrap items-center gap-2">
              <StageBadge variant={isInventoryIncome ? 'emerald' : 'violet'} size="sm" className="whitespace-nowrap">
                <AppIcon
                  name={isInventoryIncome ? 'inventory_2' : 'calendar_today'}
                  size="xs"
                  className="mr-1"
                />
                {isInventoryIncome
                  ? t('income.typeInventory', 'Inventory Income')
                  : t('income.typeAppointment', 'Appointment Income')}
              </StageBadge>
              <StageBadge variant="slate" size="sm" mono className="whitespace-nowrap">
                {isInventoryIncome
                  ? record.incomeNumber || 'INC'
                  : `#${record.appointment?.appointmentNumber || ''}`}
              </StageBadge>
              <StageBadge
                variant={isSocketConnected ? 'emerald' : 'amber'}
                size="sm"
                showDot
                className={`whitespace-nowrap transition-all ${liveSyncPulse ? 'ring-2 ring-success/40' : ''}`}
              >
                {isSocketConnected
                  ? t('income.liveSyncActive', 'Live Sync Active')
                  : t('income.liveSyncConnecting', 'Reconnecting Live Sync...')}
              </StageBadge>
            </div>

            <div className="w-full sm:w-auto sm:ml-auto flex justify-end">
              <SegmentedTabs<'income' | 'audit'>
                ariaLabel={t('income.viewSwitcher', 'Income View')}
                value={activeTab}
                onChange={(nextTab) => {
                  setActiveTab(nextTab);
                  if (nextTab === 'audit' && record?.id) {
                    fetchAuditLogs(record.id, auditPage, auditLimit);
                  }
                }}
                items={[
                  {
                    key: 'income',
                    label: t('income.viewBilling', 'Billing'),
                    icon: <AppIcon name="receipt_long" size="xs" />,
                  },
                  {
                    key: 'audit',
                    label: t('income.auditSection', 'Audit History'),
                    icon: <AppIcon name="history" size="xs" />,
                  },
                ]}
              />
            </div>
          </>
        }
      />

      {/* Appointment Scheduled (Not Started) Warning Banner */}
      {isAppointmentScheduled && (
        <AlertBanner
          variant="warning"
          title={t('income.appointmentNotStartedTitle', 'Appointment Not Started')}
          message={t(
            'income.appointmentNotStartedDesc',
            'This appointment has not started yet. Managing services, products, and recording payments is disabled until the appointment is started from the appointment list.',
          )}
        />
      )}

      {/* Inventory Income Finalized Notice */}
      {isInventoryIncome && record.status === 'FINALIZED' && (
        <AlertBanner
          variant="success"
          title={t('income.inventoryFinalizedNoticeTitle', 'Inventory Income Settled')}
          message={t(
            'income.inventoryFinalizedNoticeDesc',
            'This inventory income record has been fully paid and finalized. Product items can no longer be modified.',
          )}
        />
      )}

      {/* Appointment Ended Lock Notice */}
      {!isInventoryIncome && isAppointmentEnded && !isClinicDoctor && (
        <AlertBanner
          variant="info"
          title={t('income.appointmentCompletedTitle', 'Appointment Completed')}
          message={t(
            'income.appointmentEndedLocked',
            'Appointment ended. Services and products cannot be added, edited, or deleted. Only pending balance settlement is permitted.',
          )}
        />
      )}

      {/* Role Permission Banners for Appointment Income */}
      {!isInventoryIncome && isClinicDoctor && isAppointmentInProgress && isAssignedDoctorForRecord && (
        <AlertBanner
          variant="info"
          title={t('income.doctorClinicalPermissionNoticeTitle')}
          message={t('income.doctorClinicalPermissionNoticeDesc')}
        />
      )}

      {!isInventoryIncome && isClinicDoctor && isAppointmentEnded && (
        <AlertBanner
          variant="info"
          title={t('income.doctorReadOnlyCompletedTitle')}
          message={t('income.doctorReadOnlyCompletedDesc')}
        />
      )}

      {!isInventoryIncome && isClinicAdmin && isAppointmentInProgress && (
        <AlertBanner
          variant="info"
          title={t('income.adminBillingPermissionNoticeTitle')}
          message={t('income.adminBillingPermissionNoticeDesc')}
        />
      )}

      {/* Appointment & Patient Info Card (Responsive 1 / 2 / 3 / 5 Columns) */}
      <BentoCard padding="md" radius="xl">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4">
          {/* Patient */}
          <div className="flex items-start gap-3">
            <IconWell icon={<AppIcon name="person" size="md" />} variant="blue" size="md" />
            <div className="min-w-0">
              <span className="font-label text-[11px] text-light-on-surface-variant uppercase font-semibold tracking-wider block">
                {t('income.colPatient', 'Patient Name')}
              </span>
              <div className="font-headline text-body-md font-bold text-light-on-surface mt-0.5 truncate">
                {patientFullName}
              </div>
              <div className="font-mono text-[12px] text-light-on-surface-variant mt-0.5 truncate">
                {record.patient.recordNumber}
                {record.patient.phoneNumber && ` • ${record.patient.phoneNumber}`}
              </div>
            </div>
          </div>

          {/* Doctor */}
          <div className="flex items-start gap-3">
            <div
              className="w-10 h-10 rounded-full text-white flex items-center justify-center font-bold text-[13px] shrink-0"
              style={{ backgroundColor: record.doctor.colorCode || 'rgb(var(--ui-primary-rgb))' }}
            >
              {record.doctor.name.substring(0, 2).toUpperCase()}
            </div>
            <div className="min-w-0">
              <span className="font-label text-[11px] text-light-on-surface-variant uppercase font-semibold tracking-wider block">
                {t('income.colDoctor', 'Assigned Doctor')}
              </span>
              <div className="font-headline text-body-md font-bold text-light-on-surface mt-0.5 truncate">
                {record.doctor.name}
              </div>
              <div className="font-body text-[12px] text-light-on-surface-variant mt-0.5 truncate">
                {record.doctor.email}
              </div>
            </div>
          </div>

          {/* Date & Schedule */}
          <div className="flex items-start gap-3">
            <IconWell icon={<AppIcon name="calendar_today" size="md" />} variant="amber" size="md" />
            <div className="min-w-0">
              <span className="font-label text-[11px] text-light-on-surface-variant uppercase font-semibold tracking-wider block">
                {isInventoryIncome
                  ? t('income.transactionDate', 'Transaction Date')
                  : t('income.colDate', 'Appointment Date')}
              </span>
              <div className="font-headline text-body-md font-bold text-light-on-surface mt-0.5">
                {new Date(
                  isInventoryIncome
                    ? record.incomeDate || record.createdAt
                    : record.appointment?.date || record.createdAt,
                ).toLocaleDateString()}
              </div>
              {isInventoryIncome ? (
                record.notes && (
                  <div className="font-body text-[12px] text-light-on-surface-variant mt-0.5 truncate">
                    {record.notes}
                  </div>
                )
              ) : (
                <div className="text-[12px] text-light-on-surface-variant flex items-center gap-1 mt-0.5">
                  <AppIcon name="schedule" size="xs" />
                  <span>
                    {record.appointment?.startTime} - {record.appointment?.endTime}
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Expected Amount (Appointment) or Inventory Total */}
          {canViewBillingAmounts && (
            <div className="flex items-start gap-3">
              <IconWell icon={<AppIcon name="attach_money" size="md" />} variant="emerald" size="md" />
              <div className="min-w-0">
                <span className="font-label text-[11px] text-light-on-surface-variant uppercase font-semibold tracking-wider block">
                  {isInventoryIncome
                    ? t('income.inventoryGrandTotal', 'Inventory Total')
                    : t('income.expectedAmount', 'Expected Amount')}
                </span>
                <div className="font-mono text-title-md font-bold text-light-on-surface mt-0.5">
                  {fmtMoney(
                    isInventoryIncome
                      ? record.totalProducts || 0
                      : record.appointment?.expectedAmount || 0,
                  )}
                </div>
                <div className="text-[12px] text-light-on-surface-variant mt-0.5">
                  {isInventoryIncome ? (
                    <>
                      {record.productLines.length}{' '}
                      {record.productLines.length === 1
                        ? t('income.productItemSingular', 'item')
                        : t('income.productItemPlural', 'items')}
                    </>
                  ) : (
                    t('income.servicesCompletedCount', '{{done}} / {{total}} services completed', {
                      done: record.serviceLines.filter((l) => l.isCompleted).length,
                      total: record.serviceLines.length,
                    })
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Patient Available Advance Balance */}
          {canViewBillingAmounts && (
            <div className="flex items-start gap-3">
              <IconWell
                icon={<AppIcon name="account_balance_wallet" size="md" />}
                variant={patientAdvanceBalance > 0 ? 'emerald' : 'slate'}
                size="md"
              />
              <div className="min-w-0">
                <span className="font-label text-[11px] text-light-on-surface-variant uppercase font-semibold tracking-wider block">
                  {isInventoryIncome
                    ? t('income.generalAdvanceBalanceLabel')
                    : t('income.doctorAdvanceBalanceLabel')}
                </span>
                <div
                  className={`font-mono text-title-md font-bold mt-0.5 ${
                    patientAdvanceBalance > 0 ? 'text-stage-emerald-text' : 'text-light-on-surface'
                  }`}
                >
                  {fmtMoney(patientAdvanceBalance)}
                </div>
                <div className="text-[12px] text-light-on-surface-variant mt-0.5">
                  {patientAdvanceBalance > 0
                    ? isInventoryIncome
                      ? t('income.generalAdvanceEligibleHint')
                      : t('income.doctorAdvanceEligibleHint', { doctor: record.doctor?.name || '' })
                    : t('income.noAdvanceCredit', 'No advance credit')}
                </div>
              </div>
            </div>
          )}
        </div>
      </BentoCard>

      {activeTab === 'audit' ? (
        /* AUDIT TAB */
        <BentoCard padding="none" radius="xl" className="overflow-hidden">
          <div className="px-4 sm:px-5 py-4 border-b border-hairline-border flex items-center justify-between gap-3">
            <h2 className="font-headline text-title-md font-bold text-light-on-surface flex items-center gap-2 m-0">
              <AppIcon name="history" size="md" className="text-light-primary" />
              <span>{t('income.auditSection', 'Audit History')}</span>
            </h2>
            <CountSummaryPill
              icon="history"
              label={t('common.records', 'Records')}
              count={auditTotal}
            />
          </div>

          <div className="p-4 sm:p-5">
            {auditLoading ? (
              <div className="py-10 text-center text-light-on-surface-variant flex flex-col items-center gap-2">
                <AppIcon name="progress_activity" size="lg" className="animate-spin text-light-primary" />
                <p className="text-body-sm m-0">
                  {isSpanish ? 'Cargando registros...' : 'Loading audit entries...'}
                </p>
              </div>
            ) : auditLogs.length === 0 ? (
              <EmptyState
                icon="history"
                title={isSpanish ? 'No hay registros de auditoría aún.' : 'No audit entries recorded yet.'}
              />
            ) : (
              <div className="flex flex-col gap-2.5">
                {auditLogs.map((log) => (
                  <div
                    key={log.id}
                    className="p-3.5 rounded-lg border border-hairline-border bg-light-surface-container-low flex flex-wrap justify-between items-center gap-3"
                  >
                    <div className="flex flex-col gap-1">
                      <div className="flex items-center gap-2">
                        <StageBadge variant="blue" size="sm">
                          {log.action}
                        </StageBadge>
                        <span className="font-mono text-[11px] text-light-on-surface-variant">
                          {log.resourceType}
                        </span>
                      </div>
                      <div className="font-body text-body-sm font-semibold text-light-on-surface">
                        {log.description || 'Activity performed'}
                      </div>
                      {log.user && (
                        <div className="text-[11px] text-light-on-surface-variant">
                          {isSpanish ? 'Por: ' : 'By: '}
                          <strong className="text-light-on-surface">{log.user.name}</strong> ({log.user.email})
                        </div>
                      )}
                    </div>
                    <div className="font-mono text-[11px] text-light-on-surface-variant">
                      {new Date(log.createdAt).toLocaleString()}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Mandatory Table/List Pagination Standard (Rule 11) */}
          {auditTotal > 0 && (
            <Pagination
              currentPage={auditPage}
              totalPages={auditTotalPages}
              totalItems={auditTotal}
              pageSize={auditLimit}
              pageSizeOptions={[10, 25, 50, 100]}
              onPageChange={(p) => {
                if (record?.id) {
                  fetchAuditLogs(record.id, p, auditLimit);
                }
              }}
              onPageSizeChange={(sz) => {
                setAuditLimit(sz);
                if (record?.id) {
                  fetchAuditLogs(record.id, 1, sz);
                }
              }}
            />
          )}
        </BentoCard>
      ) : (
        /* MAIN BILLING & INCOME CONTENT */
        <>
          {/* Variance Flag Card (Appointment Income Only) */}
          {!isInventoryIncome && variance && (
            <BentoCard
              padding="md"
              radius="xl"
              className={`border-l-4 ${
                variance.hasVariation
                  ? variance.variationType === 'HIGHER'
                    ? 'border-l-stage-blue-text'
                    : 'border-l-stage-amber-text'
                  : 'border-l-success'
              }`}
            >
              <div className="flex flex-wrap justify-between items-center gap-4">
                <div className="flex items-start gap-3">
                  <IconWell
                    icon={<AppIcon name={variance.hasVariation ? 'warning' : 'check_circle'} size="md" />}
                    variant={
                      variance.hasVariation
                        ? variance.variationType === 'HIGHER'
                          ? 'blue'
                          : 'amber'
                        : 'emerald'
                    }
                    size="md"
                  />
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="font-headline text-title-md font-bold text-light-on-surface m-0">
                        {variance.hasVariation
                          ? variance.variationType === 'HIGHER'
                            ? t('income.varianceHigher', 'Higher than Expected')
                            : t('income.varianceLower', 'Lower than Expected')
                          : t('income.noVariance', 'Matches Expected Amount')}
                      </h3>
                      <StageBadge
                        variant={
                          variance.difference > 0
                            ? 'blue'
                            : variance.difference < 0
                            ? 'amber'
                            : 'emerald'
                        }
                        size="sm"
                        mono
                      >
                        {variance.difference >= 0
                          ? `+${fmtMoney(variance.difference)}`
                          : `-${fmtMoney(Math.abs(variance.difference))}`}
                      </StageBadge>
                    </div>
                    <p className="font-body text-body-sm text-light-on-surface-variant mt-1 mb-0">
                      {t('income.plannedVsCompletedSummary', 'Planned: {{expected}} | Completed: {{completed}}', {
                        expected: fmtMoney(variance.expectedAmount),
                        completed: fmtMoney(variance.actualCompletedTotal),
                      })}
                      {variance.pendingServicesCount > 0 && (
                        <span className="block text-stage-amber-text mt-0.5 font-semibold">
                          •{' '}
                          {t(
                            'income.pendingServicesAmountHint',
                            '{{count}} service(s) still pending ({{amount}})',
                            {
                              count: variance.pendingServicesCount,
                              amount: fmtMoney(variance.pendingTotal),
                            },
                          )}
                        </span>
                      )}
                      {variance.addedServicesCount > 0 && (
                        <span className="block text-light-primary mt-0.5 font-semibold">
                          •{' '}
                          {t('income.addedServicesCountHint', '{{count}} additional service(s) added', {
                            count: variance.addedServicesCount,
                          })}
                        </span>
                      )}
                    </p>
                  </div>
                </div>

                <div className="text-left sm:text-right">
                  <span className="font-label text-[11px] text-light-on-surface-variant uppercase font-bold tracking-wider block">
                    {t('income.actualCompletedAmount', 'Actual Completed Amount')}
                  </span>
                  <span className="font-mono text-headline-md font-extrabold text-light-on-surface">
                    {fmtMoney(variance.actualCompletedTotal)}
                  </span>
                </div>
              </div>
            </BentoCard>
          )}

          {/* Section 1: Services Table (Appointment Income Only) */}
          {!isInventoryIncome && (
            <BentoCard padding="none" radius="xl" className="overflow-hidden">
              <div className="px-4 sm:px-5 py-4 border-b border-hairline-border flex flex-wrap justify-between items-center gap-3">
                <div className="flex items-start gap-3">
                  <IconWell
                    icon={<AppIcon name="description" size="md" />}
                    variant="blue"
                    size="sm"
                    className="mt-0.5"
                  />
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h2 className="font-headline text-title-md font-bold text-light-on-surface m-0">
                        {t('income.servicesSection', 'Services')}
                      </h2>
                      <StageBadge
                        variant={servicesList.length > 0 ? 'blue' : 'slate'}
                        size="sm"
                      >
                        {servicesList.length}{' '}
                        {servicesList.length === 1
                          ? t('income.productItemSingular', 'item')
                          : t('income.productItemPlural', 'items')}
                        {Number(record.totalServices || 0) > 0 &&
                          ` • ${fmtMoney(record.totalServices)}`}
                      </StageBadge>
                    </div>
                    <p className="font-body text-[12px] text-light-on-surface-variant mt-0.5 mb-0">
                      {t(
                        'income.servicesSubtitle',
                        'Completed services contribute to billable ledger calculations.',
                      )}
                    </p>
                  </div>
                </div>

                {canManageServices && (
                  <button
                    type="button"
                    onClick={handleOpenAddService}
                    className="ui-btn-primary w-full sm:w-auto"
                  >
                    <AppIcon name="add" size="sm" />
                    <span>{t('income.addService', 'Add Service')}</span>
                  </button>
                )}
              </div>

              {servicesList.length === 0 ? (
                <div className="p-5">
                  <EmptyState
                    icon="description"
                    title={t('income.noServicesYet', 'No services added to this income record.')}
                  />
                </div>
              ) : (
                <>
                  {/* Mobile & Tablet Service Cards (< lg) */}
                  <div className="lg:hidden grid grid-cols-1 md:grid-cols-2 gap-3 p-3.5 bg-light-surface-container-low/40">
                    {paginatedServices.map((line) => {
                      const canDelete = !line.isCompleted && line.paymentStatus !== 'PAID' && canManageServices;
                      const canEdit = !line.isCompleted && line.paymentStatus !== 'PAID' && canManageServices;
                      return (
                        <div
                          key={line.id}
                          className={`rounded-lg border border-hairline-border p-3.5 flex flex-col gap-2.5 ${
                            line.isCompleted ? 'bg-light-surface' : 'bg-stage-amber-bg/15'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-2.5 min-w-0">
                              {line.isCompleted ? (
                                <span className="w-7 h-7 rounded-full bg-success text-white inline-flex items-center justify-center shrink-0">
                                  <AppIcon name="check" size="xs" />
                                </span>
                              ) : canManageServices ? (
                                <button
                                  type="button"
                                  onClick={() => setConfirmCompleteServiceLine(line)}
                                  disabled={togglingLineId === line.id}
                                  className="w-7 h-7 rounded-full border-2 border-hairline-border hover:border-success hover:bg-success/10 inline-flex items-center justify-center shrink-0 cursor-pointer bg-transparent"
                                  aria-label={t('income.markAsCompleted', 'Mark as Completed')}
                                />
                              ) : (
                                <span className="w-7 h-7 rounded-full border-2 border-hairline-border opacity-40 inline-flex shrink-0" />
                              )}
                              <div className="min-w-0">
                                <div className="font-semibold text-body-md text-light-on-surface truncate">
                                  {line.serviceName}
                                </div>
                                {line.isFromAppointment && (
                                  <span className="text-[10px] uppercase tracking-wider text-light-on-surface-variant">
                                    {t('income.fromAppointmentTag', 'From Appointment')}
                                  </span>
                                )}
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              {canEdit && (
                                <ActionWellButton
                                  variant="amber"
                                  onClick={() => handleOpenEditService(line)}
                                  icon={<AppIcon name="edit" size="xs" />}
                                  label={t('income.editService', 'Edit Service')}
                                  className="!w-10 !h-10"
                                />
                              )}
                              {canDelete && (
                                <ActionWellButton
                                  variant="rose"
                                  onClick={() => setDeletingServiceLine(line)}
                                  icon={<AppIcon name="delete" size="xs" />}
                                  label={t('income.deleteServiceLabel', 'Delete service')}
                                  className="!w-10 !h-10"
                                />
                              )}
                            </div>
                          </div>

                          <div className="flex items-center justify-between flex-wrap gap-2 text-body-sm">
                            <span className="font-mono text-light-on-surface-variant">
                              {line.quantity} × {fmtMoney(line.unitPrice)}
                              {Number(line.discountValue) > 0 && ` (-${Number(line.discountValue)}%)`}
                            </span>
                            <span className="font-mono font-bold text-light-on-surface">
                              {fmtMoney(line.lineTotal)}
                            </span>
                          </div>

                          <div className="flex items-center gap-2 flex-wrap">
                            <StageBadge variant={line.isCompleted ? 'emerald' : 'amber'} size="sm">
                              {line.isCompleted
                                ? t('income.serviceCompleted', 'Completed')
                                : t('income.servicePending', 'Pending')}
                            </StageBadge>
                            <StageBadge variant={line.paymentStatus === 'PAID' ? 'emerald' : 'slate'} size="sm">
                              {line.paymentStatus === 'PAID'
                                ? t('income.statusPaid', 'Paid')
                                : t('income.statusUnpaid', 'Pending')}
                            </StageBadge>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Desktop Services Table (>= lg, zero horizontal scroll) */}
                  <div className="hidden lg:block w-full">
                    <table className="w-full table-fixed border-collapse text-left text-body-sm">
                      <thead>
                        <tr className="bg-slate-well border-b border-hairline-border">
                          <th className="px-2.5 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant text-center w-[56px]">
                            <Tooltip content={t('income.colComplete', 'Complete')}>
                              <span className="inline-flex items-center justify-center">
                                <AppIcon name="check_circle_outline" size="sm" />
                              </span>
                            </Tooltip>
                          </th>
                          <th className="px-3.5 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                            {t('income.colService', 'Service')}
                          </th>
                          <th className="px-3 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant w-[148px]">
                            {t('income.colQtyRate', 'Qty & Rate')}
                          </th>
                          <th className="px-3 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant text-right w-[104px]">
                            {t('income.colTotal', 'Total')}
                          </th>
                          <th className="px-2.5 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant text-center w-[108px]">
                            {t('income.colStatus', 'Status')}
                          </th>
                          <th className="px-2.5 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant text-center w-[108px]">
                            {t('income.colPaymentStatus', 'Payment')}
                          </th>
                          <th className="px-3.5 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant text-right w-[88px]">
                            {t('income.colActions', 'Actions')}
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-hairline-border">
                        {paginatedServices.map((line) => {
                          const canDelete = !line.isCompleted && line.paymentStatus !== 'PAID' && canManageServices;
                          const canEdit = !line.isCompleted && line.paymentStatus !== 'PAID' && canManageServices;

                          return (
                            <tr
                              key={line.id}
                              className={`transition-colors duration-state-change ${
                                line.isCompleted ? 'hover:bg-slate-well/40' : 'bg-stage-amber-bg/15 hover:bg-stage-amber-bg/25'
                              }`}
                            >
                              <td className="px-2.5 py-3 text-center align-middle">
                                {line.isCompleted ? (
                                  <Tooltip content={t('income.serviceCompleted', 'Completed')}>
                                    <div className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-success text-white mx-auto">
                                      <AppIcon name="check" size="xs" />
                                    </div>
                                  </Tooltip>
                                ) : !canManageServices ? (
                                  <Tooltip
                                    content={
                                      isAppointmentScheduled
                                        ? t('income.statusNotStarted', 'Not Started')
                                        : isClinicAdmin
                                          ? t('income.adminCannotManageServicesOrInventoryNotice', 'Only the assigned doctor can mark services as completed.')
                                          : t('income.appointmentEndedBadge', 'Appointment Ended')
                                    }
                                  >
                                    <div className="inline-flex w-6 h-6 rounded-full border-2 border-hairline-border mx-auto opacity-40 cursor-not-allowed" />
                                  </Tooltip>
                                ) : (
                                  <Tooltip content={t('income.markAsCompleted', 'Mark as Completed')}>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmCompleteServiceLine(line)}
                                      disabled={togglingLineId === line.id}
                                      className="inline-flex items-center justify-center w-6 h-6 rounded-full border-2 border-hairline-border hover:border-success hover:bg-success/10 cursor-pointer mx-auto transition-all bg-transparent"
                                      aria-label={t('income.markAsCompleted', 'Mark as Completed')}
                                    />
                                  </Tooltip>
                                )}
                              </td>

                              <td className="px-3.5 py-3 align-middle min-w-0">
                                <div className="font-semibold text-light-on-surface truncate" title={line.serviceName}>
                                  {line.serviceName}
                                </div>
                                {line.isFromAppointment && (
                                  <span className="text-[10px] uppercase tracking-wider text-light-on-surface-variant block truncate">
                                    {t('income.fromAppointmentTag', 'From Appointment')}
                                  </span>
                                )}
                              </td>

                              <td className="px-3 py-3 align-middle">
                                <div className="font-mono text-[12px] text-light-on-surface whitespace-nowrap">
                                  {line.quantity} × {fmtMoney(line.unitPrice)}
                                </div>
                                {Number(line.discountValue) > 0 && (
                                  <span className="inline-block mt-0.5 text-[10px] font-mono font-semibold text-stage-amber-text bg-stage-amber-bg/70 px-1.5 py-0.5 rounded">
                                    -{Number(line.discountValue)}%
                                  </span>
                                )}
                              </td>

                              <td className="px-3 py-3 text-right font-mono font-bold text-light-on-surface align-middle whitespace-nowrap">
                                {fmtMoney(line.lineTotal)}
                              </td>

                              <td className="px-2.5 py-3 text-center align-middle">
                                <StageBadge variant={line.isCompleted ? 'emerald' : 'amber'} size="sm">
                                  <AppIcon
                                    name={line.isCompleted ? 'check' : 'schedule'}
                                    size="xs"
                                    className="mr-1"
                                  />
                                  {line.isCompleted
                                    ? t('income.serviceCompleted', 'Completed')
                                    : t('income.servicePending', 'Pending')}
                                </StageBadge>
                              </td>

                              <td className="px-2.5 py-3 text-center align-middle">
                                <StageBadge variant={line.paymentStatus === 'PAID' ? 'emerald' : 'amber'} size="sm">
                                  {line.paymentStatus === 'PAID'
                                    ? t('income.statusPaid', 'Paid')
                                    : t('income.statusUnpaid', 'Pending')}
                                </StageBadge>
                              </td>

                              <td className="px-3.5 py-3 text-right align-middle">
                                <div className="inline-flex items-center justify-end gap-1.5">
                                  {canEdit && (
                                    <Tooltip content={t('income.editService', 'Edit Service')}>
                                      <ActionWellButton
                                        variant="amber"
                                        onClick={() => handleOpenEditService(line)}
                                        icon={<AppIcon name="edit" size="xs" />}
                                        label={t('income.editService', 'Edit Service')}
                                      />
                                    </Tooltip>
                                  )}
                                  {canDelete ? (
                                    <Tooltip content={t('income.deleteServiceLabel', 'Delete service')}>
                                      <ActionWellButton
                                        variant="rose"
                                        onClick={() => setDeletingServiceLine(line)}
                                        icon={<AppIcon name="delete" size="xs" />}
                                        label={t('income.deleteServiceLabel', 'Delete service')}
                                      />
                                    </Tooltip>
                                  ) : canManageServices ? (
                                    <Tooltip
                                      content={t(
                                        'income.cannotDeleteCompletedOrPaid',
                                        'Completed or paid items cannot be deleted',
                                      )}
                                    >
                                      <span className="inline-flex items-center justify-center w-8 h-8 rounded-md bg-slate-well text-light-on-surface-variant opacity-40 cursor-not-allowed">
                                        <AppIcon name="delete" size="xs" />
                                      </span>
                                    </Tooltip>
                                  ) : (
                                    <span className="text-light-on-surface-variant/50 text-label-sm">—</span>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Mandatory Table Pagination Standard (Rule 11) */}
                  <div className="border-t border-hairline-border">
                    <Pagination
                      currentPage={safeServicesPage}
                      totalPages={servicesTotalPages}
                      totalItems={servicesList.length}
                      pageSize={servicesPageSize}
                      pageSizeOptions={[10, 25, 50, 100]}
                      onPageChange={setServicesPage}
                      onPageSizeChange={(sz) => {
                        setServicesPageSize(sz);
                        setServicesPage(1);
                      }}
                    />
                  </div>
                </>
              )}
            </BentoCard>
          )}

          {/* Section 2: Products & Inventory Table (Collapsible & Expandable) */}
          <BentoCard padding="none" radius="xl" className="overflow-hidden">
            <div
              onClick={() => setProductsExpanded((prev) => !prev)}
              role="button"
              tabIndex={0}
              aria-expanded={productsExpanded}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setProductsExpanded((prev) => !prev);
                }
              }}
              className={`px-4 sm:px-5 py-4 flex flex-wrap justify-between items-center gap-3 cursor-pointer select-none hover:bg-slate-well/40 transition-colors duration-state-change ${
                productsExpanded ? 'border-b border-hairline-border' : ''
              }`}
            >
              <div className="flex items-start gap-3">
                <IconWell
                  icon={<AppIcon name="inventory_2" size="md" />}
                  variant="emerald"
                  size="sm"
                  className="mt-0.5"
                />
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="font-headline text-title-md font-bold text-light-on-surface m-0">
                      {t('income.productsSection', 'Products & Inventory')}
                    </h2>
                    <StageBadge
                      variant={productsList.length > 0 ? 'emerald' : 'slate'}
                      size="sm"
                    >
                      {productsList.length}{' '}
                      {productsList.length === 1
                        ? t('income.productItemSingular', 'item')
                        : t('income.productItemPlural', 'items')}
                      {Number(record.totalProducts || 0) > 0 &&
                        ` • ${fmtMoney(record.totalProducts)}`}
                    </StageBadge>
                  </div>
                  <p className="font-body text-[12px] text-light-on-surface-variant mt-0.5 mb-0">
                    {t(
                      'income.productsSubtitle',
                      'Adding products automatically deducts Clinic Inventory stock.',
                    )}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2.5 flex-wrap w-full sm:w-auto justify-end">
                {canManageProducts && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleOpenAddProduct();
                    }}
                    className="ui-btn-primary !min-h-[40px] flex-1 sm:flex-initial"
                  >
                    <AppIcon name="add" size="sm" />
                    <span>{t('income.addProduct', 'Add Product')}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setProductsExpanded((prev) => !prev);
                  }}
                  className="ui-btn-secondary !min-h-[40px] flex-1 sm:flex-initial"
                  aria-label={
                    productsExpanded
                      ? t('income.collapseProducts', 'Collapse Products & Inventory')
                      : t('income.expandProducts', 'Expand Products & Inventory')
                  }
                  aria-expanded={productsExpanded}
                >
                  <span>
                    {productsExpanded
                      ? t('income.hideProducts', 'Hide Products')
                      : t('income.showProducts', 'Show Products')}
                  </span>
                  <AppIcon
                    name={productsExpanded ? 'keyboard_arrow_up' : 'keyboard_arrow_down'}
                    size="sm"
                  />
                </button>
              </div>
            </div>

            {productsExpanded && (
              productsList.length === 0 ? (
                <div className="p-5">
                  <EmptyState
                    icon="inventory_2"
                    title={t('income.noProductsYet', 'No products added to this income record.')}
                  />
                </div>
              ) : (
                <>
                  {/* Mobile & Tablet Product Cards (< lg) */}
                  <div className="lg:hidden grid grid-cols-1 md:grid-cols-2 gap-3 p-3.5 bg-light-surface-container-low/40">
                    {paginatedProducts.map((prod) => {
                      const canDelete = prod.paymentStatus !== 'PAID' && canManageProducts;
                      const canEdit = prod.paymentStatus !== 'PAID' && canManageProducts;
                      return (
                        <div key={prod.id} className="rounded-lg border border-hairline-border p-3.5 flex flex-col gap-2 bg-light-surface">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="font-semibold text-body-md text-light-on-surface truncate">
                                {prod.productName}
                              </div>
                              {prod.inventoryItem?.sku && (
                                <span className="font-mono text-[11px] text-light-on-surface-variant">
                                  SKU: {prod.inventoryItem.sku}
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              {(prod.inventoryItemId || prod.inventoryItem?.id) && (
                                <ActionWellButton
                                  variant="blue"
                                  disabled={loadingInventoryItemId === prod.id}
                                  onClick={() => handleViewInventoryDetails(prod)}
                                  icon={<AppIcon name="visibility" size="xs" />}
                                  label={t('income.viewInventoryDetails', 'View Inventory Details')}
                                  className="!w-10 !h-10"
                                />
                              )}
                              {canEdit && (
                                <ActionWellButton
                                  variant="amber"
                                  onClick={() => handleOpenEditProduct(prod)}
                                  icon={<AppIcon name="edit" size="xs" />}
                                  label={t('income.editProduct', 'Edit Product Quantity')}
                                  className="!w-10 !h-10"
                                />
                              )}
                              {canDelete && (
                                <ActionWellButton
                                  variant="rose"
                                  onClick={() => setDeletingProductLine(prod)}
                                  icon={<AppIcon name="delete" size="xs" />}
                                  label={t('income.removeProductRestoreStock', 'Remove product & restore stock')}
                                  className="!w-10 !h-10"
                                />
                              )}
                            </div>
                          </div>

                          <div className="flex items-center justify-between flex-wrap gap-2 text-body-sm">
                            <span className="font-mono text-light-on-surface-variant">
                              {prod.quantity} × {fmtMoney(prod.unitPrice)}
                            </span>
                            <div className="flex items-center gap-2">
                              <StageBadge
                                variant={prod.paymentStatus === 'PAID' ? 'emerald' : 'amber'}
                                size="sm"
                              >
                                {prod.paymentStatus === 'PAID'
                                  ? t('income.statusPaid', 'Paid')
                                  : t('income.statusUnpaid', 'Pending')}
                              </StageBadge>
                              <span className="font-mono font-bold text-light-on-surface">
                                {fmtMoney(prod.lineTotal)}
                              </span>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Desktop Products Table (>= lg, zero horizontal scroll) */}
                  <div className="hidden lg:block w-full">
                    <table className="w-full table-fixed border-collapse text-left text-body-sm">
                      <thead>
                        <tr className="bg-slate-well border-b border-hairline-border">
                          <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                            {t('income.colProduct', 'Product')}
                          </th>
                          <th className="px-3 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant text-center w-[72px]">
                            {t('income.colQuantity', 'Qty')}
                          </th>
                          <th className="px-3 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant text-right w-[116px]">
                            {t('income.unitPriceShort', 'Unit Price')}
                          </th>
                          <th className="px-3 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant text-right w-[116px]">
                            {t('income.colTotal', 'Total')}
                          </th>
                          <th className="px-3 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant text-center w-[112px]">
                            {t('income.colPaymentStatus', 'Payment')}
                          </th>
                          <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant text-right w-[118px]">
                            {t('income.colActions', 'Actions')}
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-hairline-border">
                        {paginatedProducts.map((prod) => {
                          const canDelete = prod.paymentStatus !== 'PAID' && canManageProducts;
                          const canEdit = prod.paymentStatus !== 'PAID' && canManageProducts;

                          return (
                            <tr
                              key={prod.id}
                              className="hover:bg-slate-well/40 transition-colors duration-state-change"
                            >
                              <td className="px-4 py-3 align-middle min-w-0">
                                <div className="font-semibold text-light-on-surface truncate" title={prod.productName}>
                                  {prod.productName}
                                </div>
                                {prod.inventoryItem?.sku && (
                                  <span className="font-mono text-[11px] text-light-on-surface-variant block truncate">
                                    SKU: {prod.inventoryItem.sku}
                                  </span>
                                )}
                              </td>
                              <td className="px-3 py-3 text-center font-mono align-middle text-light-on-surface">
                                {prod.quantity}
                              </td>
                              <td className="px-3 py-3 text-right font-mono align-middle text-light-on-surface whitespace-nowrap">
                                {fmtMoney(prod.unitPrice)}
                              </td>
                              <td className="px-3 py-3 text-right font-mono font-bold text-light-on-surface align-middle whitespace-nowrap">
                                {fmtMoney(prod.lineTotal)}
                              </td>

                              <td className="px-3 py-3 text-center align-middle">
                                <StageBadge
                                  variant={prod.paymentStatus === 'PAID' ? 'emerald' : 'amber'}
                                  size="sm"
                                >
                                  {prod.paymentStatus === 'PAID'
                                    ? t('income.statusPaid', 'Paid')
                                    : t('income.statusUnpaid', 'Pending')}
                                </StageBadge>
                              </td>

                              <td className="px-4 py-3 text-right align-middle">
                                <div className="inline-flex items-center justify-end gap-1.5">
                                  {(prod.inventoryItemId || prod.inventoryItem?.id) && (
                                    <Tooltip content={t('income.viewInventoryDetails', 'View Inventory Details')}>
                                      <ActionWellButton
                                        variant="blue"
                                        disabled={loadingInventoryItemId === prod.id}
                                        onClick={() => handleViewInventoryDetails(prod)}
                                        icon={<AppIcon name="visibility" size="xs" />}
                                        label={t('income.viewInventoryDetails', 'View Inventory Details')}
                                      />
                                    </Tooltip>
                                  )}
                                  {canEdit && (
                                    <Tooltip content={t('income.editProduct', 'Edit Product Quantity')}>
                                      <ActionWellButton
                                        variant="amber"
                                        onClick={() => handleOpenEditProduct(prod)}
                                        icon={<AppIcon name="edit" size="xs" />}
                                        label={t('income.editProduct', 'Edit Product Quantity')}
                                      />
                                    </Tooltip>
                                  )}
                                  {canDelete ? (
                                    <Tooltip content={t('income.removeProductRestoreStock', 'Remove product & restore stock')}>
                                      <ActionWellButton
                                        variant="rose"
                                        onClick={() => setDeletingProductLine(prod)}
                                        icon={<AppIcon name="delete" size="xs" />}
                                        label={t('income.removeProductRestoreStock', 'Remove product & restore stock')}
                                      />
                                    </Tooltip>
                                  ) : canManageProducts ? (
                                    <Tooltip
                                      content={t(
                                        'income.cannotDeleteCompletedOrPaid',
                                        'Completed or paid items cannot be deleted',
                                      )}
                                    >
                                      <span className="inline-flex items-center justify-center w-8 h-8 rounded-md bg-slate-well text-light-on-surface-variant opacity-40 cursor-not-allowed">
                                        <AppIcon name="delete" size="xs" />
                                      </span>
                                    </Tooltip>
                                  ) : null}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Mandatory Table Pagination Standard (Rule 11) */}
                  <div className="border-t border-hairline-border">
                    <Pagination
                      currentPage={safeProductsPage}
                      totalPages={productsTotalPages}
                      totalItems={productsList.length}
                      pageSize={productsPageSize}
                      pageSizeOptions={[10, 25, 50, 100]}
                      onPageChange={setProductsPage}
                      onPageSizeChange={(sz) => {
                        setProductsPageSize(sz);
                        setProductsPage(1);
                      }}
                    />
                  </div>
                </>
              )
            )}
          </BentoCard>

          {/* Section 3: Financial Summary (4 cols) & Payment History (8 cols on xl) */}
          {canViewBillingAmounts && (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
              {/* Financial Ledger Card */}
              <BentoCard padding="md" radius="xl" className="xl:col-span-4 flex flex-col gap-4 justify-between">
                <div className="flex flex-col gap-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <IconWell icon={<AppIcon name="payments" size="md" />} variant="blue" size="sm" />
                      <h3 className="font-headline text-title-md font-bold text-light-on-surface m-0">
                        {t('income.financialSummary', 'Financial Summary')}
                      </h3>
                    </div>
                    <StageBadge variant={incomeStatusVariant} size="sm">
                      {incomeStatusLabel}
                    </StageBadge>
                  </div>

                  <div className="rounded-lg border border-hairline-border bg-light-surface-container-low/60 p-3.5 flex flex-col gap-2.5 text-body-sm">
                    {!isInventoryIncome && (
                      <div className="flex justify-between text-light-on-surface-variant">
                        <span>{t('income.pendingServicesTotal', 'Pending Services')}</span>
                        <span className="font-mono font-semibold text-light-on-surface">
                          {fmtMoney(pendingServicesAmount)}
                        </span>
                      </div>
                    )}

                    <div className="flex justify-between text-light-on-surface-variant">
                      <span>{t('income.pendingProductsTotal', 'Pending Products')}</span>
                      <span className="font-mono font-semibold text-light-on-surface">
                        {fmtMoney(pendingProductsAmount)}
                      </span>
                    </div>

                    <div className="border-t border-hairline-border my-0.5" />

                    <div className="flex justify-between font-bold text-title-md text-light-on-surface">
                      <span>{t('income.totalPendingCombined', 'Total')}</span>
                      <span className="font-mono">{fmtMoney(totalPendingAmount)}</span>
                    </div>

                    <div className="border-t border-hairline-border my-0.5" />

                    {!isInventoryIncome && (
                      <div className="text-[11px] text-light-on-surface-variant flex justify-between">
                        <span>{t('income.completedServiceAmount', 'Completed Service Amount')}</span>
                        <span className="font-mono">{fmtMoney(settledServicesAmount)}</span>
                      </div>
                    )}

                    <div className="text-[11px] text-light-on-surface-variant flex justify-between">
                      <span>{t('income.completedProductAmount', 'Completed Product Amount')}</span>
                      <span className="font-mono">{fmtMoney(completedProductsAmount)}</span>
                    </div>

                    {paid > 0 && balDue > 0 && (
                      <>
                        <div className="border-t border-hairline-border my-0.5" />
                        <div className="text-[12px] text-stage-emerald-text flex justify-between font-semibold">
                          <span>{t('income.alreadyPaidAmount', 'Total Paid')}</span>
                          <span className="font-mono">-{fmtMoney(paid)}</span>
                        </div>
                        <div className="text-body-sm text-stage-amber-text flex justify-between font-bold">
                          <span>{t('income.remainingBalanceDue', 'Remaining Balance Due')}</span>
                          <span className="font-mono">{fmtMoney(balDue)}</span>
                        </div>
                      </>
                    )}
                  </div>
                </div>

                {!isClinicDoctor && (
                  <button
                    type="button"
                    onClick={handleOpenPayment}
                    disabled={
                      !canRecordPayments ||
                      (totalPendingAmount <= 0 && Number(record.balanceDue) <= 0)
                    }
                    className="ui-btn-primary w-full"
                  >
                    <AppIcon name="credit_card" size="sm" />
                    <span>{t('income.recordPayment', 'Record Payment')}</span>
                  </button>
                )}
              </BentoCard>

            {/* Payment History Card */}
            <BentoCard padding="none" radius="xl" className="xl:col-span-8 overflow-hidden flex flex-col justify-between">
              <div>
                <div className="px-4 sm:px-5 py-4 border-b border-hairline-border flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <IconWell icon={<AppIcon name="credit_card" size="md" />} variant="emerald" size="sm" />
                    <h3 className="font-headline text-title-md font-bold text-light-on-surface m-0">
                      {t('income.paymentHistory', 'Payment History')}
                    </h3>
                  </div>
                  <StageBadge variant={paymentsList.length > 0 ? 'emerald' : 'slate'} size="sm">
                    {t('income.recordsCount', '{{count}} Records', { count: paymentsList.length })}
                  </StageBadge>
                </div>

                {paymentsList.length === 0 ? (
                  <div className="p-5">
                    <EmptyState
                      icon="credit_card"
                      title={t('income.noPaymentsYet', 'No payments have been recorded yet.')}
                    />
                  </div>
                ) : (
                  <>
                    {/* Mobile & Tablet Payment Cards (< lg) */}
                    <div className="lg:hidden grid grid-cols-1 md:grid-cols-2 gap-3 p-3.5 bg-light-surface-container-low/40">
                      {paginatedPayments.map((p) => {
                        const directCash = Number(p.amount || 0);
                        const advAdjusted = Number(p.advanceUsed || 0);
                        return (
                          <div key={p.id} className="rounded-lg border border-hairline-border p-3.5 flex flex-col gap-2 bg-light-surface">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-mono text-[12px] text-light-on-surface-variant">
                                {new Date(p.paymentDate).toLocaleDateString()}
                              </span>
                              <StageBadge variant="blue" size="sm">
                                {fmtAllocation(p.allocation)}
                              </StageBadge>
                            </div>
                            <div className="font-semibold text-body-sm text-light-on-surface">
                              {p.paymentMethodName}
                            </div>
                            {p.notes && (
                              <div className="text-[11px] text-light-on-surface-variant">
                                {p.notes}
                              </div>
                            )}
                            <div className="flex justify-between text-body-sm font-mono pt-1 border-t border-hairline-border">
                              <span>
                                {t('income.colDirectPayment', 'Payment Amount')}:{' '}
                                <strong className="text-light-on-surface">{fmtMoney(directCash)}</strong>
                              </span>
                              {advAdjusted > 0 && (
                                <span className="text-light-primary font-bold">
                                  +{t('income.colAdvanceAdjusted', 'Adv')}: {fmtMoney(advAdjusted)}
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Desktop Payments Table (>= lg, 4-col compact layout with ZERO horizontal scroll) */}
                    <div className="hidden lg:block w-full">
                      <table className="w-full table-fixed border-collapse text-left text-body-sm">
                        <thead>
                          <tr className="bg-slate-well border-b border-hairline-border">
                            <th className="px-3.5 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant w-[104px]">
                              {t('income.colDate', 'Date')}
                            </th>
                            <th className="px-3.5 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                              {t('income.colMethod', 'Method')}
                            </th>
                            <th className="px-3 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant text-right w-[124px]">
                              {t('income.colDirectPayment', 'Payment Amount')}
                            </th>
                            <th className="px-3.5 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant text-right w-[138px]">
                              {t('income.colAdvanceAdjusted', 'Advance Adjusted')}
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-hairline-border">
                          {paginatedPayments.map((p) => {
                            const directCash = Number(p.amount || 0);
                            const advAdjusted = Number(p.advanceUsed || 0);

                            return (
                              <tr
                                key={p.id}
                                className="hover:bg-slate-well/40 transition-colors duration-state-change"
                              >
                                <td className="px-3.5 py-3 font-mono text-[12px] text-light-on-surface-variant align-top whitespace-nowrap">
                                  {new Date(p.paymentDate).toLocaleDateString()}
                                </td>
                                <td className="px-3.5 py-3 align-top min-w-0">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <span className="font-semibold text-light-on-surface truncate">
                                      {p.paymentMethodName}
                                    </span>
                                    <StageBadge variant="blue" size="sm">
                                      {fmtAllocation(p.allocation)}
                                    </StageBadge>
                                  </div>
                                  {p.notes && (
                                    <div className="text-[11px] text-light-on-surface-variant mt-0.5 line-clamp-2">
                                      {p.notes}
                                    </div>
                                  )}
                                </td>
                                <td className="px-3 py-3 text-right font-mono font-semibold text-light-on-surface align-top whitespace-nowrap">
                                  {fmtMoney(directCash)}
                                </td>
                                <td
                                  className={`px-3.5 py-3 text-right font-mono align-top ${
                                    advAdjusted > 0
                                      ? 'text-light-primary'
                                      : 'text-light-on-surface-variant'
                                  }`}
                                >
                                  {advAdjusted > 0 ? (
                                    <div className="flex flex-col items-end gap-0.5">
                                      <span className="font-bold whitespace-nowrap">{fmtMoney(advAdjusted)}</span>
                                      {p.advanceUsages && p.advanceUsages.length > 0 ? (
                                        <div className="flex flex-col gap-0.5 text-[11px] text-light-on-surface-variant">
                                          {p.advanceUsages.map((u) => {
                                            const dt = u.advancePayment?.paymentDate
                                              ? new Date(
                                                  u.advancePayment.paymentDate,
                                                ).toLocaleDateString(
                                                  isSpanish ? 'es-MX' : 'en-US',
                                                  {
                                                    day: 'numeric',
                                                    month: 'short',
                                                    year: 'numeric',
                                                    timeZone: 'UTC',
                                                  },
                                                )
                                              : '';
                                            return (
                                              <span key={u.id}>
                                                {dt ? `${dt}: ` : ''}{fmtMoney(u.amountUsed)}
                                              </span>
                                            );
                                          })}
                                        </div>
                                      ) : p.advancePayment?.paymentDate ? (
                                        <span className="text-[11px] text-light-on-surface-variant">
                                          {new Date(
                                            p.advancePayment.paymentDate,
                                          ).toLocaleDateString(
                                            isSpanish ? 'es-MX' : 'en-US',
                                            {
                                              day: 'numeric',
                                              month: 'short',
                                              year: 'numeric',
                                              timeZone: 'UTC',
                                            },
                                          )}
                                        </span>
                                      ) : null}
                                    </div>
                                  ) : (
                                    '—'
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
              </div>

              {/* Mandatory Table Pagination Standard (Rule 11) */}
              {paymentsList.length > 0 && (
                <div className="border-t border-hairline-border">
                  <Pagination
                    currentPage={safePaymentsPage}
                    totalPages={paymentsTotalPages}
                    totalItems={paymentsList.length}
                    pageSize={paymentsPageSize}
                    pageSizeOptions={[10, 25, 50, 100]}
                    onPageChange={setPaymentsPage}
                    onPageSizeChange={(sz) => {
                      setPaymentsPageSize(sz);
                      setPaymentsPage(1);
                    }}
                  />
                </div>
              )}
            </BentoCard>
          </div>
          )}
        </>
      )}

      {/* MODAL: ADD SERVICE (With SearchableSelect) */}
      <ModalShell
        isOpen={canManageServices && showAddServiceModal}
        onClose={() => setShowAddServiceModal(false)}
        title={t('income.addService', 'Add Service')}
        icon={<AppIcon name="medical_services" size="md" />}
        iconVariant="blue"
        size="md"
        disableClose={submittingService}
        footer={
          <div className="flex items-center justify-end gap-2.5 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => setShowAddServiceModal(false)}
              className="ui-btn-secondary flex-1 sm:flex-initial"
              disabled={submittingService}
            >
              {isSpanish ? 'Cancelar' : 'Cancel'}
            </button>
            <button
              type="submit"
              form="add-service-income-form"
              disabled={submittingService}
              className="ui-btn-primary flex-1 sm:flex-initial"
            >
              {submittingService
                ? isSpanish
                  ? 'Guardando...'
                  : 'Saving...'
                : t('income.addService', 'Add Service')}
            </button>
          </div>
        }
      >
        <form
          id="add-service-income-form"
          onSubmit={handleAddServiceSubmit}
          className="flex flex-col gap-3.5"
        >
          <div>
            <label className="block font-label text-label-md font-semibold text-light-on-surface-variant mb-1 uppercase">
              {t('income.colService', 'Service')}
            </label>
            <SearchableSelect
              options={serviceOptions}
              value={serviceForm.serviceId}
              onChange={(sid) => {
                const found = availableServices.find((s) => s.id === sid);
                setServiceForm((prev) => ({
                  ...prev,
                  serviceId: sid,
                  unitPrice: found ? Number(found.price || 0) : prev.unitPrice,
                }));
              }}
              placeholder={isSpanish ? 'Seleccione un servicio...' : 'Select a service...'}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-label text-label-md font-semibold text-light-on-surface-variant mb-1 uppercase">
                {t('income.colQuantity', 'Qty')}
              </label>
              <input
                type="number"
                min="1"
                className="ui-input"
                value={serviceForm.quantity}
                onChange={(e) =>
                  setServiceForm((prev) => ({
                    ...prev,
                    quantity: Math.max(1, parseInt(e.target.value) || 1),
                  }))
                }
                required
              />
            </div>
            <div>
              <label className="block font-label text-label-md font-semibold text-light-on-surface-variant mb-1 uppercase">
                {t('income.colAmount', 'Price ($)')}
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                className="ui-input"
                value={serviceForm.unitPrice}
                onChange={(e) =>
                  setServiceForm((prev) => ({
                    ...prev,
                    unitPrice: parseFloat(e.target.value) || 0,
                  }))
                }
                required
              />
            </div>
          </div>

          <div>
            <label className="block font-label text-label-md font-semibold text-light-on-surface-variant mb-1 uppercase">
              {t('income.colDiscount', 'Discount (%)')}
            </label>
            <input
              type="number"
              min="0"
              max="100"
              className="ui-input"
              value={serviceForm.discountValue}
              onChange={(e) =>
                setServiceForm((prev) => ({
                  ...prev,
                  discountValue: Math.min(100, Math.max(0, parseFloat(e.target.value) || 0)),
                }))
              }
            />
          </div>
        </form>
      </ModalShell>

      {/* MODAL: EDIT SERVICE */}
      <ModalShell
        isOpen={canManageServices && Boolean(editingServiceLine)}
        onClose={() => setEditingServiceLine(null)}
        title={
          editingServiceLine
            ? `${t('income.editService', 'Edit Service')}: ${editingServiceLine.serviceName}`
            : ''
        }
        icon={<AppIcon name="edit" size="md" />}
        iconVariant="blue"
        size="md"
        disableClose={submittingService}
        footer={
          <div className="flex items-center justify-end gap-2.5 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => setEditingServiceLine(null)}
              className="ui-btn-secondary flex-1 sm:flex-initial"
              disabled={submittingService}
            >
              {isSpanish ? 'Cancelar' : 'Cancel'}
            </button>
            <button
              type="submit"
              form="edit-service-income-form"
              disabled={submittingService}
              className="ui-btn-primary flex-1 sm:flex-initial"
            >
              {submittingService
                ? isSpanish
                  ? 'Actualizando...'
                  : 'Updating...'
                : isSpanish
                ? 'Guardar Cambios'
                : 'Save Changes'}
            </button>
          </div>
        }
      >
        <form
          id="edit-service-income-form"
          onSubmit={handleEditServiceSubmit}
          className="flex flex-col gap-3.5"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-label text-label-md font-semibold text-light-on-surface-variant mb-1 uppercase">
                {t('income.colQuantity', 'Qty')}
              </label>
              <input
                type="number"
                min="1"
                className="ui-input"
                value={editServiceForm.quantity}
                onChange={(e) =>
                  setEditServiceForm((prev) => ({
                    ...prev,
                    quantity: Math.max(1, parseInt(e.target.value) || 1),
                  }))
                }
                required
              />
            </div>
            <div>
              <label className="block font-label text-label-md font-semibold text-light-on-surface-variant mb-1 uppercase">
                {t('income.colAmount', 'Price ($)')}
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                className="ui-input"
                value={editServiceForm.unitPrice}
                onChange={(e) =>
                  setEditServiceForm((prev) => ({
                    ...prev,
                    unitPrice: parseFloat(e.target.value) || 0,
                  }))
                }
                required
              />
            </div>
          </div>

          <div>
            <label className="block font-label text-label-md font-semibold text-light-on-surface-variant mb-1 uppercase">
              {t('income.colDiscount', 'Discount (%)')}
            </label>
            <input
              type="number"
              min="0"
              max="100"
              className="ui-input"
              value={editServiceForm.discountValue}
              onChange={(e) =>
                setEditServiceForm((prev) => ({
                  ...prev,
                  discountValue: Math.min(100, Math.max(0, parseFloat(e.target.value) || 0)),
                }))
              }
            />
          </div>
        </form>
      </ModalShell>

      {/* MODAL: ADD PRODUCT (With SearchableSelect) */}
      <ModalShell
        isOpen={canManageProducts && showAddProductModal}
        onClose={() => setShowAddProductModal(false)}
        title={t('income.addProduct', 'Add Product')}
        icon={<AppIcon name="inventory_2" size="md" />}
        iconVariant="emerald"
        size="md"
        disableClose={submittingProduct}
        footer={
          <div className="flex items-center justify-end gap-2.5 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => setShowAddProductModal(false)}
              className="ui-btn-secondary flex-1 sm:flex-initial"
              disabled={submittingProduct}
            >
              {isSpanish ? 'Cancelar' : 'Cancel'}
            </button>
            <button
              type="submit"
              form="add-product-income-form"
              disabled={submittingProduct}
              className="ui-btn-primary flex-1 sm:flex-initial"
            >
              {submittingProduct
                ? isSpanish
                  ? 'Guardando...'
                  : 'Saving...'
                : t('income.addProduct', 'Add Product')}
            </button>
          </div>
        }
      >
        <form
          id="add-product-income-form"
          onSubmit={handleAddProductSubmit}
          className="flex flex-col gap-3.5"
        >
          <div>
            <label className="block font-label text-label-md font-semibold text-light-on-surface-variant mb-1 uppercase">
              {t('income.colProduct', 'Inventory Product')}
            </label>
            <SearchableSelect
              options={productOptions}
              value={productForm.inventoryItemId}
              onChange={(pid) => {
                const found = availableProducts.find((p) => p.id === pid);
                setProductForm((prev) => ({
                  ...prev,
                  inventoryItemId: pid,
                  unitPrice: found ? Number(found.unitPrice || 0) : prev.unitPrice,
                  quantity:
                    found && prev.quantity > found.quantity
                      ? Math.max(1, found.quantity)
                      : prev.quantity,
                }));
              }}
              placeholder={isSpanish ? 'Seleccione un producto...' : 'Select a product...'}
            />

            {/* Current Available Stock & Min Stock Level Indicator */}
            {selectedProduct && (
              <div
                className={`mt-2 px-3 py-2 rounded-md border flex items-center justify-between text-[12px] gap-2 flex-wrap ${
                  selectedProduct.quantity <= (selectedProduct.minQuantity ?? 5)
                    ? 'bg-stage-amber-bg border-stage-amber-border text-stage-amber-text'
                    : 'bg-stage-blue-bg border-stage-blue-border text-stage-blue-text'
                }`}
              >
                <div className="flex items-center gap-1.5">
                  <AppIcon name="inventory_2" size="xs" className="shrink-0" />
                  <span>
                    <strong>{t('income.currentStock', 'Current Stock')}:</strong>{' '}
                    <span className="font-bold">
                      {selectedProduct.quantity}{' '}
                      {selectedProduct.unit || (isSpanish ? 'unidades' : 'units')}
                    </span>
                  </span>
                </div>
                <div className="text-[11px]">
                  <span>
                    <strong>{t('income.minStockThreshold', 'Min. Level')}:</strong>{' '}
                    {selectedProduct.minQuantity ?? 5}
                  </span>
                </div>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-label text-label-md font-semibold text-light-on-surface-variant mb-1 uppercase">
                {t('income.colQuantity', 'Qty')}
              </label>
              <input
                type="number"
                min="1"
                max={selectedProduct ? selectedProduct.quantity : undefined}
                className="ui-input"
                value={productForm.quantity}
                onChange={(e) => {
                  const val = parseInt(e.target.value) || 0;
                  const maxStock = selectedProduct ? selectedProduct.quantity : undefined;
                  if (maxStock !== undefined && val > maxStock) {
                    setProductForm((prev) => ({ ...prev, quantity: maxStock }));
                    setErrorAlertData({
                      title: t('income.stockValidationTitle', 'Stock Validation Error'),
                      message: isSpanish
                        ? `No puedes agregar una cantidad (${val}) mayor al stock disponible (${maxStock}).`
                        : `You cannot add a quantity (${val}) greater than available stock (${maxStock}).`,
                      details: [
                        { label: t('income.productLabel', 'Product'), value: selectedProduct.name },
                        { label: t('income.currentStock', 'Current Stock'), value: maxStock },
                        {
                          label: isSpanish ? 'Cantidad solicitada' : 'Requested Quantity',
                          value: val,
                        },
                      ],
                    });
                    return;
                  }
                  setProductForm((prev) => ({
                    ...prev,
                    quantity: Math.max(1, val),
                  }));
                }}
                required
              />
              {selectedProduct && (
                <div
                  className={`mt-1 text-[11px] ${
                    productForm.quantity >= selectedProduct.quantity
                      ? 'text-stage-rose-text font-semibold'
                      : 'text-light-on-surface-variant'
                  }`}
                >
                  {t('income.maxAllowedQty', 'Max allowed')}: {selectedProduct.quantity}
                </div>
              )}
            </div>
            <div>
              <label className="block font-label text-label-md font-semibold text-light-on-surface-variant mb-1 uppercase">
                {t('income.colAmount', 'Unit Price ($)')}
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                className="ui-input"
                value={productForm.unitPrice}
                onChange={(e) =>
                  setProductForm((prev) => ({
                    ...prev,
                    unitPrice: parseFloat(e.target.value) || 0,
                  }))
                }
                required
              />
            </div>
          </div>

          <AlertBanner
            variant="warning"
            message={
              isSpanish
                ? 'Aviso: Al agregar este producto, el stock en inventario se reducirá automáticamente.'
                : 'Notice: Adding this product will immediately decrement Clinic Inventory stock.'
            }
          />
        </form>
      </ModalShell>

      {/* MODAL: EDIT PRODUCT QUANTITY */}
      <ModalShell
        isOpen={canManageProducts && Boolean(editingProductLine)}
        onClose={() => setEditingProductLine(null)}
        title={t('income.editProduct', 'Edit Product Quantity')}
        icon={<AppIcon name="edit" size="md" />}
        iconVariant="blue"
        size="sm"
        disableClose={submittingProduct}
        footer={
          <div className="flex items-center justify-end gap-2.5 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => setEditingProductLine(null)}
              className="ui-btn-secondary flex-1 sm:flex-initial"
              disabled={submittingProduct}
            >
              {isSpanish ? 'Cancelar' : 'Cancel'}
            </button>
            <button
              type="submit"
              form="edit-product-income-form"
              disabled={submittingProduct}
              className="ui-btn-primary flex-1 sm:flex-initial"
            >
              {submittingProduct
                ? isSpanish
                  ? 'Actualizando...'
                  : 'Updating...'
                : isSpanish
                ? 'Guardar Cambios'
                : 'Save Changes'}
            </button>
          </div>
        }
      >
        {editingProductLine && (
          <form
            id="edit-product-income-form"
            onSubmit={handleEditProductSubmit}
            className="flex flex-col gap-3.5"
          >
            <div className="font-body text-body-sm font-semibold text-light-on-surface">
              {editingProductLine.productName}
            </div>
            <div>
              <label className="block font-label text-label-md font-semibold text-light-on-surface-variant mb-1 uppercase">
                {t('income.colQuantity', 'Qty')}
              </label>
              <input
                type="number"
                min="1"
                className="ui-input"
                value={editProductForm.quantity}
                onChange={(e) =>
                  setEditProductForm({
                    quantity: Math.max(1, parseInt(e.target.value) || 1),
                  })
                }
                required
              />
            </div>
            <div className="px-3 py-2 rounded-md bg-light-surface-container-low border border-hairline-border text-[12px] text-light-on-surface-variant">
              {isSpanish
                ? 'El stock en inventario se ajustará automáticamente según el cambio de cantidad.'
                : 'Inventory stock will automatically be adjusted based on the quantity change.'}
            </div>
          </form>
        )}
      </ModalShell>

      {/* MODAL: CONFIRM SERVICE COMPLETION (Irreversible Alert) */}
      <ModalShell
        isOpen={canManageServices && Boolean(confirmCompleteServiceLine)}
        onClose={() => setConfirmCompleteServiceLine(null)}
        title={t('income.confirmCompleteTitle', 'Complete Service')}
        icon={<AppIcon name="check_circle" size="md" />}
        iconVariant="emerald"
        size="sm"
        disableClose={Boolean(togglingLineId)}
        footer={
          <div className="flex items-center justify-end gap-2.5 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => setConfirmCompleteServiceLine(null)}
              className="ui-btn-secondary flex-1 sm:flex-initial"
              disabled={Boolean(togglingLineId)}
            >
              {isSpanish ? 'Cancelar' : 'Cancel'}
            </button>
            <button
              type="button"
              onClick={handleConfirmCompleteService}
              disabled={
                !confirmCompleteServiceLine ||
                togglingLineId === confirmCompleteServiceLine.id
              }
              className="ui-btn-primary !bg-success flex-1 sm:flex-initial"
            >
              {confirmCompleteServiceLine && togglingLineId === confirmCompleteServiceLine.id
                ? isSpanish
                  ? 'Completando...'
                  : 'Completing...'
                : isSpanish
                ? 'Confirmar Completar'
                : 'Confirm Complete'}
            </button>
          </div>
        }
      >
        {confirmCompleteServiceLine && (
          <div className="flex flex-col gap-3">
            <AlertBanner
              variant="warning"
              message={t(
                'income.confirmCompleteDesc',
                'Are you sure you want to mark this service as completed? Once marked as completed, this action cannot be reverted.',
              )}
            />
            <div className="p-3 rounded-md bg-light-surface-container-low border border-hairline-border text-body-sm">
              <div className="font-bold text-light-on-surface">
                {confirmCompleteServiceLine.serviceName}
              </div>
              <div className="text-light-on-surface-variant text-[12px] mt-0.5 font-mono">
                {t('income.colQuantity', 'Qty')}: {confirmCompleteServiceLine.quantity} •{' '}
                {t('income.colTotal', 'Total')}: {fmtMoney(confirmCompleteServiceLine.lineTotal)}
              </div>
            </div>
          </div>
        )}
      </ModalShell>

      {/* MODAL: RECORD PAYMENT (With Multi-Advance Selector & SearchableSelect) */}
      <ModalShell
        isOpen={canRecordPayments && showPaymentModal}
        onClose={() => setShowPaymentModal(false)}
        title={t('income.recordPayment', 'Record Payment')}
        icon={<AppIcon name="credit_card" size="md" />}
        iconVariant="emerald"
        size="lg"
        disableClose={submittingPayment}
        footer={
          <div className="flex items-center justify-end gap-2.5 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => setShowPaymentModal(false)}
              className="ui-btn-secondary flex-1 sm:flex-initial"
              disabled={submittingPayment}
            >
              {isSpanish ? 'Cancelar' : 'Cancel'}
            </button>
            <button
              type="submit"
              form="record-payment-income-form"
              disabled={submittingPayment}
              className="ui-btn-primary !bg-success flex-1 sm:flex-initial"
            >
              {submittingPayment
                ? isSpanish
                  ? 'Registrando...'
                  : 'Processing...'
                : t('income.recordPayment', 'Record Payment')}
            </button>
          </div>
        }
      >
        <form
          id="record-payment-income-form"
          onSubmit={handlePaymentSubmit}
          className="flex flex-col gap-3.5"
        >
          {concurrentBalanceNotice && (
            <AlertBanner
              variant="warning"
              message={t(
                'income.concurrentBalanceChangedWarning',
                'Amounts were updated while this dialog was open. Review the updated balance before submitting.',
              )}
            />
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-label text-label-md font-semibold text-light-on-surface-variant mb-1 uppercase">
                {t('income.paymentDate', 'Payment Date')}
              </label>
              <input
                type="date"
                className="ui-input"
                value={paymentForm.paymentDate}
                onChange={(e) =>
                  setPaymentForm((prev) => ({ ...prev, paymentDate: e.target.value }))
                }
                required
              />
            </div>
            <div>
              <label className="block font-label text-label-md font-semibold text-light-on-surface-variant mb-1 uppercase">
                {t('income.paymentMethod', 'Payment Method')}{' '}
                {Number(paymentForm.amount || 0) > 0 ? '*' : ''}
              </label>
              <SearchableSelect
                options={paymentMethodOptions}
                value={paymentForm.paymentMethodId}
                onChange={(mid) =>
                  setPaymentForm((prev) => ({ ...prev, paymentMethodId: mid }))
                }
                placeholder={isSpanish ? 'Seleccionar método...' : 'Select method...'}
              />
              {Number(paymentForm.amount || 0) === 0 && totalAdvanceUsed > 0 && (
                <div className="text-[11px] text-stage-emerald-text mt-1 font-semibold">
                  {t('income.paymentMethodOptionalForAdvance')}
                </div>
              )}
            </div>
          </div>

          {/* Scoped Multi-Advance Payment Selector */}
          <AdvancePaymentSelector
            advances={advancePayments}
            incomeType={isInventoryIncome ? 'INVENTORY' : 'APPOINTMENT'}
            doctorName={record?.doctor?.name}
            billRemainingDue={Math.max(0, Number(record?.balanceDue || 0))}
            selections={advanceSelections}
            onChange={(nextSelections) => {
              setAdvanceSelections(nextSelections);
              const nextTotalAdv =
                Math.round(
                  Object.values(nextSelections).reduce((s, v) => s + Number(v || 0), 0) * 100,
                ) / 100;
              const remBalance = Math.max(0, Number(record?.balanceDue || 0));
              setPaymentForm((prev) => ({
                ...prev,
                amount: Math.max(0, Number((remBalance - nextTotalAdv).toFixed(2))),
              }));
            }}
            loading={loadingAdvances}
          />

          {/* Allocation */}
          {!isInventoryIncome && (
            <div>
              <label className="block font-label text-label-md font-semibold text-light-on-surface-variant mb-1.5 uppercase">
                {t('income.paymentAllocation', 'Payment Allocation')}
              </label>
              <SegmentedTabs<'BOTH' | 'SERVICES' | 'PRODUCTS'>
                fullWidth
                ariaLabel={t('income.paymentAllocation', 'Payment Allocation')}
                value={paymentForm.allocation}
                onChange={(alloc) =>
                  setPaymentForm((prev) => ({ ...prev, allocation: alloc }))
                }
                items={[
                  { key: 'BOTH', label: t('income.allocBoth', 'Both') },
                  { key: 'SERVICES', label: t('income.allocServices', 'Services Only') },
                  { key: 'PRODUCTS', label: t('income.allocProducts', 'Products Only') },
                ]}
              />
            </div>
          )}

          {/* Payment Amount */}
          <div>
            <label className="block font-label text-label-md font-semibold text-light-on-surface-variant mb-1 uppercase">
              {t('income.paymentAmount', 'Payment Amount ($)')}
            </label>
            <input
              type="number"
              step="0.01"
              min="0"
              className="ui-input !font-mono !font-bold"
              value={paymentForm.amount}
              onChange={(e) =>
                setPaymentForm((prev) => ({
                  ...prev,
                  amount: parseFloat(e.target.value) || 0,
                }))
              }
              required
            />
          </div>

          {/* Notes */}
          <div>
            <label className="block font-label text-label-md font-semibold text-light-on-surface-variant mb-1 uppercase">
              {t('income.notes', 'Notes / Remarks')}
            </label>
            <input
              type="text"
              className="ui-input"
              value={paymentForm.notes}
              onChange={(e) =>
                setPaymentForm((prev) => ({ ...prev, notes: e.target.value }))
              }
              placeholder={isSpanish ? 'ej. Pago con tarjeta' : 'e.g. Card payment'}
            />
          </div>
        </form>
      </ModalShell>

      {/* CONFIRM MODAL: DELETE SERVICE */}
      <DeleteConfirmationModal
        isOpen={canManageServices && Boolean(deletingServiceLine)}
        onClose={() => setDeletingServiceLine(null)}
        onConfirm={handleDeleteServiceConfirm}
        title={isSpanish ? 'Eliminar Servicio' : 'Delete Service'}
        entityName={
          deletingServiceLine
            ? `${deletingServiceLine.serviceName} (${fmtMoney(deletingServiceLine.lineTotal)})`
            : undefined
        }
        message={t(
          'income.deleteServiceConfirm',
          'Are you sure you want to delete this service line?',
        )}
        confirmText={isSpanish ? 'Eliminar' : 'Delete'}
      />

      {/* CONFIRM MODAL: DELETE PRODUCT */}
      <DeleteConfirmationModal
        isOpen={canManageProducts && Boolean(deletingProductLine)}
        onClose={() => setDeletingProductLine(null)}
        onConfirm={handleDeleteProductConfirm}
        title={isSpanish ? 'Eliminar Producto' : 'Remove Product'}
        entityName={
          deletingProductLine
            ? `${deletingProductLine.productName} (${deletingProductLine.quantity}x)`
            : undefined
        }
        message={t(
          'income.deleteProductConfirm',
          'Are you sure you want to delete this product? The deducted quantity will be restored to inventory stock.',
        )}
        confirmText={isSpanish ? 'Eliminar y Restaurar' : 'Delete & Restore'}
      />

      {/* CONFIRM MODAL: END APPOINTMENT */}
      <ModalShell
        isOpen={canEndAppointment && showEndModal}
        onClose={() => !endingAppointment && setShowEndModal(false)}
        title={t('income.endAppointment', 'End Appointment')}
        icon={<AppIcon name="check_circle" size="md" />}
        iconVariant="emerald"
        size="md"
        disableClose={endingAppointment}
        footer={
          <div className="flex items-center justify-end gap-2.5 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => setShowEndModal(false)}
              className="ui-btn-secondary flex-1 sm:flex-initial"
              disabled={endingAppointment}
            >
              {t('income.keepInProgress', 'Keep In Progress')}
            </button>
            <button
              type="button"
              onClick={handleEndAppointment}
              disabled={endingAppointment}
              className="ui-btn-primary !bg-success flex-1 sm:flex-initial"
            >
              <AppIcon name="check_circle" size="sm" />
              <span>
                {endingAppointment
                  ? t('income.endingAppointment', 'Ending appointment...')
                  : t('income.confirmEndAppointment', 'Confirm & End Appointment')}
              </span>
            </button>
          </div>
        }
      >
        <div className="flex flex-col gap-3.5">
          {/* Appointment & Balance Summary */}
          <div className="p-3 rounded-lg bg-light-surface-container-low border border-hairline-border flex flex-col gap-1 text-body-sm">
            <div className="flex justify-between items-center gap-2 flex-wrap">
              <span className="font-bold text-light-on-surface">{patientFullName}</span>
              <StageBadge variant="slate" size="sm" mono>
                #{record.appointment?.appointmentNumber || ''}
              </StageBadge>
            </div>
            <div className="text-[12px] text-light-on-surface-variant">
              {record.doctor.name} •{' '}
              {t('income.servicesCompletedCount', '{{done}} / {{total}} services completed', {
                done: record.serviceLines.filter((l) => l.isCompleted).length,
                total: record.serviceLines.length,
              })}
            </div>
            {balDue > 0 && (
              <div className="text-[12px] font-bold text-stage-amber-text mt-1">
                {t('income.remainingBalanceDue', 'Remaining Balance Due')}: {fmtMoney(balDue)}
              </div>
            )}
          </div>

          {variance && variance.pendingServicesCount > 0 && (
            <AlertBanner
              variant="warning"
              message={t(
                'appointments.uncompletedServicesWarning',
                '{{count}} planned service(s) are still pending completion and will not be billed once ended.',
                { count: variance.pendingServicesCount },
              )}
            />
          )}

          <AlertBanner
            variant="danger"
            title={t('income.endAppointmentConsequencesTitle', 'Important: Finalize Appointment Warning')}
            message={t(
              'income.endAppointmentConsequencesDesc',
              'Once this appointment is marked as Completed, no further actions can be performed—you will not be able to reopen it or add, edit, complete, or delete services and products. Only collecting the remaining balance payment will be allowed.',
            )}
          />
        </div>
      </ModalShell>

      {/* POPUP: MINIMUM STOCK ALERT MODAL */}
      <ModalShell
        isOpen={Boolean(stockAlertData)}
        onClose={() => setStockAlertData(null)}
        title={
          stockAlertData?.isOutOfStock
            ? t('income.outOfStockTitle', 'Product Out of Stock')
            : t('income.minStockAlertTitle', 'Low Stock Alert')
        }
        icon={<AppIcon name="warning" size="md" />}
        iconVariant={stockAlertData?.isOutOfStock ? 'rose' : 'amber'}
        size="sm"
        zIndex={1100}
        footer={
          <button
            type="button"
            onClick={() => setStockAlertData(null)}
            className={`${
              stockAlertData?.isOutOfStock ? 'ui-btn-danger' : 'ui-btn-primary'
            } w-full sm:w-auto min-w-[100px]`}
          >
            {t('income.alertUnderstood', 'Understood')}
          </button>
        }
      >
        {stockAlertData && (
          <div className="flex flex-col gap-3.5">
            <p className="font-body text-body-sm text-light-on-surface m-0 leading-relaxed">
              {stockAlertData.isOutOfStock
                ? t(
                    'income.outOfStockMsg',
                    'Adding this product has completely exhausted available inventory stock (0 remaining).',
                  )
                : t(
                    'income.minStockAlertMsg',
                    'Adding this product reduced inventory to or below the configured minimum quantity threshold. Please plan a restock purchase order.',
                  )}
            </p>

            <div className="rounded-lg bg-light-surface-container-low border border-hairline-border p-3 flex flex-col gap-2 text-[12px]">
              <div className="flex justify-between border-b border-hairline-border pb-1.5">
                <span className="text-light-on-surface-variant">
                  {t('income.productLabel', 'Product')}:
                </span>
                <span className="font-semibold text-light-on-surface">
                  {stockAlertData.productName}
                </span>
              </div>
              <div className="flex justify-between border-b border-hairline-border pb-1.5">
                <span className="text-light-on-surface-variant">
                  {t('income.quantityAddedLabel', 'Quantity Added')}:
                </span>
                <span className="font-semibold text-light-on-surface">
                  {stockAlertData.quantityAdded}
                </span>
              </div>
              <div className="flex justify-between border-b border-hairline-border pb-1.5">
                <span className="text-light-on-surface-variant">
                  {t('income.remainingStockLabel', 'Remaining Stock')}:
                </span>
                <span
                  className={`font-bold ${
                    stockAlertData.isOutOfStock
                      ? 'text-stage-rose-text'
                      : 'text-stage-amber-text'
                  }`}
                >
                  {stockAlertData.remainingStock}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-light-on-surface-variant">
                  {t('income.configuredMinStockLabel', 'Configured Min. Stock')}:
                </span>
                <span className="font-semibold text-light-on-surface">
                  {stockAlertData.minQuantity}
                </span>
              </div>
            </div>
          </div>
        )}
      </ModalShell>

      {/* POPUP: ERROR ALERT MODAL */}
      <ModalShell
        isOpen={Boolean(errorAlertData)}
        onClose={() => setErrorAlertData(null)}
        title={errorAlertData?.title || ''}
        icon={<AppIcon name="error" size="md" />}
        iconVariant="rose"
        size="sm"
        zIndex={1100}
        footer={
          <button
            type="button"
            onClick={() => setErrorAlertData(null)}
            className="ui-btn-secondary w-full sm:w-auto min-w-[100px]"
          >
            {t('income.closeAlert', 'Close')}
          </button>
        }
      >
        {errorAlertData && (
          <div className="flex flex-col gap-3.5">
            <AlertBanner variant="danger" message={errorAlertData.message} />

            {errorAlertData.details && errorAlertData.details.length > 0 && (
              <div className="rounded-lg bg-light-surface-container-low border border-hairline-border p-3 flex flex-col gap-2 text-[12px]">
                {errorAlertData.details.map((item, idx) => (
                  <div
                    key={idx}
                    className={`flex justify-between ${
                      idx < errorAlertData.details!.length - 1
                        ? 'border-b border-hairline-border pb-1.5'
                        : ''
                    }`}
                  >
                    <span className="text-light-on-surface-variant">{item.label}:</span>
                    <span className="font-semibold text-light-on-surface">{item.value}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </ModalShell>

      {/* READ-ONLY INVENTORY ITEM DETAILS MODAL */}
      <ViewInventoryItemModal
        isOpen={Boolean(viewingInventoryItem)}
        onClose={() => setViewingInventoryItem(null)}
        item={viewingInventoryItem}
        isTenantAdmin={false}
      />
    </div>
  );
};
