import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import api from '../services/api';
import { useAuth } from '../core/context/AuthContext';
import { useModule } from '../core/context/ModuleContext';
import { useToast } from '../core/context/ToastContext';
import { SearchableSelect } from '../components/common/SearchableSelect';
import { Tooltip } from '../components/common/Tooltip';
import { DeleteConfirmationModal } from '../components/common/DeleteConfirmationModal';
import { formatCurrency } from '../core/utils/dateUtils';
import { ViewInventoryItemModal, InventoryItem } from '../components/inventory/ViewInventoryItemModal';
import { AddStockModal } from '../components/inventory/AddStockModal';
import { InventoryActivityModal } from '../components/inventory/InventoryActivityModal';
import {
  AppIcon,
  PageHeader,
  KpiStatCard,
  SegmentedTabs,
  TableFilterBar,
  DataTableShell,
  StageBadge,
  ModalShell,
} from '../components/ui';
import type { StageVariant } from '../components/ui/StageBadge';
import type { StageFilterOption } from '../components/ui/TableFilterBar';

interface InventoryCategory {
  id: string;
  name: string;
  productType: string;
  status: string;
  description?: string;
  branchId?: string;
  moduleKey?: string;
  branch?: { id: string; name: string; code?: string };
  _count?: { items: number };
}

interface InventoryMetrics {
  totalItems: number;
  totalStockValue: number;
  lowStockCount: number;
  outOfStockCount: number;
}

type InventoryTab = 'items' | 'categories';
type InventoryStatusFilter = 'all' | 'IN_STOCK' | 'LOW_STOCK' | 'OUT_OF_STOCK' | 'DISCONTINUED';

export const InventoryPage: React.FC = () => {
  const { t } = useTranslation();
  const { user, isTenantAdmin } = useAuth();
  const { activeModuleMode, enabledModules } = useModule();
  const toast = useToast();

  // Dynamic Module Resolution (Rule 16)
  const currentModuleKey = useMemo(() => {
    if (activeModuleMode && activeModuleMode !== 'PLATFORM') {
      return activeModuleMode;
    }
    if (!isTenantAdmin && user?.allowedModules && user.allowedModules.length > 0) {
      return user.allowedModules[0];
    }
    const saved = localStorage.getItem('ud_active_module_mode');
    if (saved && (saved === 'LAB' || saved === 'CLINIC')) {
      return saved;
    }
    return enabledModules[0] || 'CLINIC';
  }, [activeModuleMode, isTenantAdmin, user?.allowedModules, enabledModules]);

  // Tab State
  const [activeTab, setActiveTab] = useState<InventoryTab>('items');

  // Filter States
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [selectedStatus, setSelectedStatus] = useState<InventoryStatusFilter>('all');
  const [selectedBranch, setSelectedBranch] = useState<string>('all');
  const [lowStockOnly, setLowStockOnly] = useState<boolean>(false);

  // Data States
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [categories, setCategories] = useState<InventoryCategory[]>([]);
  const [metrics, setMetrics] = useState<InventoryMetrics>({
    totalItems: 0,
    totalStockValue: 0,
    lowStockCount: 0,
    outOfStockCount: 0,
  });

  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [totalPages, setTotalPages] = useState(1);
  const [totalItems, setTotalItems] = useState(0);

  // Category Pagination State
  const [categoryPage, setCategoryPage] = useState(1);
  const [categoryPageSize, setCategoryPageSize] = useState(10);

  // Modal States
  const [viewingItem, setViewingItem] = useState<InventoryItem | null>(null);
  const [viewingInitialTab, setViewingInitialTab] = useState<'overview' | 'history'>('overview');
  const [stockItem, setStockItem] = useState<InventoryItem | null>(null);
  const [isStockModalOpen, setIsStockModalOpen] = useState<boolean>(false);
  const [historyItem, setHistoryItem] = useState<InventoryItem | null>(null);
  const [isHistoryModalOpen, setIsHistoryModalOpen] = useState<boolean>(false);
  const [isItemModalOpen, setIsItemModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<InventoryItem | null>(null);
  const [itemForm, setItemForm] = useState({
    name: '',
    sku: '',
    categoryId: '',
    status: 'IN_STOCK',
    quantity: '0',
    minQuantity: '5',
    unitPrice: '0',
    brand: '',
    supplier: '',
    expiryDate: '',
    description: '',
    adjustmentReason: '',
    branchId: '',
  });

  const [isCategoryModalOpen, setIsCategoryModalOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<InventoryCategory | null>(null);
  const [categoryForm, setCategoryForm] = useState({
    name: '',
    productType: 'FOR_USE',
    status: 'ACTIVE',
    description: '',
    branchId: '',
  });

  const [deletingItem, setDeletingItem] = useState<InventoryItem | null>(null);
  const [deletingCategory, setDeletingCategory] = useState<InventoryCategory | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Available branches list scoped strictly to current active module mode
  const availableBranches = useMemo(() => {
    const all = user?.availableBranches || [];
    return all.filter((b) => (b.moduleKey || 'CLINIC').toUpperCase() === currentModuleKey);
  }, [user, currentModuleKey]);

  // Reset filters when switching between Clinic and Lab modules
  useEffect(() => {
    setSelectedBranch('all');
    setSelectedCategory('all');
    setSelectedStatus('all');
    setLowStockOnly(false);
    setSearch('');
    setPage(1);
    setCategoryPage(1);
  }, [currentModuleKey]);

  const generateNewSku = useCallback(async () => {
    try {
      const res = await api.get('/inventory/items/sku/generate');
      if (res.data) {
        return res.data;
      }
    } catch {
      // Fallback local SKU generator
    }
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    const rnd = Math.floor(1000 + Math.random() * 9000);
    return `INV-${y}${m}${d}-${rnd}`;
  }, []);

  const fetchCategories = useCallback(async () => {
    try {
      const params: any = { moduleKey: currentModuleKey };
      if (selectedBranch !== 'all') {
        params.branchId = selectedBranch;
      }
      const res = await api.get('/inventory/categories', { params });
      setCategories(res.data || []);
    } catch (err) {
      console.error('Failed to load inventory categories:', err);
    }
  }, [currentModuleKey, selectedBranch]);

  const fetchItems = useCallback(async () => {
    setLoading(true);
    try {
      const params: any = {
        page,
        limit: pageSize,
        moduleKey: currentModuleKey,
      };

      if (search.trim()) params.search = search.trim();
      if (selectedCategory !== 'all') params.categoryId = selectedCategory;
      if (selectedStatus !== 'all') params.status = selectedStatus;
      if (selectedBranch !== 'all') params.branchId = selectedBranch;
      if (lowStockOnly) params.lowStockOnly = true;

      const res = await api.get('/inventory/items', { params });
      setItems(res.data?.items || []);
      setTotalItems(res.data?.pagination?.totalItems || 0);
      setTotalPages(res.data?.pagination?.totalPages || 1);

      if (res.data?.metrics) {
        setMetrics(res.data.metrics);
      }
    } catch (err) {
      console.error('Failed to load inventory items:', err);
    } finally {
      setLoading(false);
    }
  }, [
    currentModuleKey,
    page,
    pageSize,
    search,
    selectedCategory,
    selectedStatus,
    selectedBranch,
    lowStockOnly,
  ]);

  useEffect(() => {
    fetchCategories();
  }, [fetchCategories]);

  useEffect(() => {
    fetchItems();
  }, [fetchItems]);

  const paginatedCategories = useMemo(() => {
    const start = (categoryPage - 1) * categoryPageSize;
    return categories.slice(start, start + categoryPageSize);
  }, [categories, categoryPage, categoryPageSize]);

  const handleResetFilters = () => {
    setSearch('');
    setSelectedCategory('all');
    setSelectedStatus('all');
    setSelectedBranch('all');
    setLowStockOnly(false);
    setPage(1);
  };

  const calculateItemAutoStatus = (qty: number, minQty: number): string => {
    if (qty <= 0) return 'OUT_OF_STOCK';
    if (qty <= minQty) return 'LOW_STOCK';
    return 'IN_STOCK';
  };

  const handleOpenAddItem = async () => {
    const defaultBranchId =
      (selectedBranch !== 'all' ? selectedBranch : undefined) ||
      (!isTenantAdmin && user?.activeBranchId && user.activeBranchId !== 'all'
        ? user.activeBranchId
        : undefined) ||
      availableBranches[0]?.id ||
      '';
    const suggestedSku = await generateNewSku();

    const initialQty = 0;
    const initialMinQty = 5;
    const initialStatus = calculateItemAutoStatus(initialQty, initialMinQty);

    setEditingItem(null);
    setItemForm({
      name: '',
      sku: suggestedSku,
      categoryId: categories[0]?.id || '',
      status: initialStatus,
      quantity: String(initialQty),
      minQuantity: String(initialMinQty),
      unitPrice: '0',
      brand: '',
      supplier: '',
      expiryDate: '',
      description: '',
      adjustmentReason: '',
      branchId: defaultBranchId,
    });
    setIsItemModalOpen(true);
  };

  const handleOpenEditItem = (item: InventoryItem) => {
    const currentQty = item.quantity ?? 0;
    const currentMinQty = item.minQuantity ?? 5;
    const currentStatus =
      item.status === 'DISCONTINUED'
        ? 'DISCONTINUED'
        : calculateItemAutoStatus(currentQty, currentMinQty);

    setEditingItem(item);
    setItemForm({
      name: item.name,
      sku: item.sku,
      categoryId: item.categoryId,
      status: currentStatus,
      quantity: String(currentQty),
      minQuantity: String(currentMinQty),
      unitPrice: String(item.unitPrice ?? 0),
      brand: item.brand || '',
      supplier: item.supplier || '',
      expiryDate: item.expiryDate ? item.expiryDate.split('T')[0] : '',
      description: item.description || '',
      adjustmentReason: '',
      branchId: item.branchId,
    });
    setIsItemModalOpen(true);
  };

  const handleSubmitItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!itemForm.name.trim() || !itemForm.categoryId) {
      toast.error(t('inventory.placeholders.itemName'));
      return;
    }

    setSubmitting(true);
    try {
      const payload: any = {
        name: itemForm.name.trim(),
        sku: itemForm.sku.trim() || undefined,
        categoryId: itemForm.categoryId,
        status: itemForm.status,
        quantity: Math.max(0, parseInt(itemForm.quantity, 10) || 0),
        minQuantity: Math.max(0, parseInt(itemForm.minQuantity, 10) || 0),
        unitPrice: Math.max(0, parseFloat(itemForm.unitPrice) || 0),
        brand: itemForm.brand.trim() || undefined,
        supplier: itemForm.supplier.trim() || undefined,
        expiryDate: itemForm.expiryDate || undefined,
        description: itemForm.description.trim() || undefined,
        moduleKey: currentModuleKey,
      };

      if (isTenantAdmin && itemForm.branchId) {
        payload.branchId = itemForm.branchId;
      }

      if (editingItem) {
        const isQtyChanged = parseInt(itemForm.quantity, 10) !== editingItem.quantity;
        const isPriceChanged =
          parseFloat(itemForm.unitPrice) !== parseFloat(String(editingItem.unitPrice || 0));
        if (isQtyChanged || isPriceChanged) {
          payload.adjustmentReason =
            itemForm.adjustmentReason?.trim() || 'Manual adjustment via item edit';
        }
        const res = await api.patch(`/inventory/items/${editingItem.id}`, payload);
        toast.success(t('inventory.toast.updatedItem'));
        if (viewingItem?.id === editingItem.id && res.data) {
          setViewingItem(res.data);
        }
      } else {
        await api.post('/inventory/items', payload);
        toast.success(t('inventory.toast.createdItem'));
      }

      setIsItemModalOpen(false);
      fetchItems();
      fetchCategories();
    } catch (err: any) {
      const msg = err.response?.data?.message || t('inventory.toast.errorItem');
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmDeleteItem = async () => {
    if (!deletingItem) return;
    setSubmitting(true);
    try {
      await api.delete(`/inventory/items/${deletingItem.id}`);
      toast.success(t('inventory.toast.deletedItem'));
      setDeletingItem(null);
      fetchItems();
      fetchCategories();
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenAddCategory = () => {
    setEditingCategory(null);
    setCategoryForm({
      name: '',
      productType: 'FOR_USE',
      status: 'ACTIVE',
      description: '',
      branchId:
        (selectedBranch !== 'all' ? selectedBranch : undefined) ||
        (!isTenantAdmin && user?.activeBranchId && user.activeBranchId !== 'all'
          ? user.activeBranchId
          : undefined) ||
        availableBranches[0]?.id ||
        '',
    });
    setIsCategoryModalOpen(true);
  };

  const handleOpenEditCategory = (cat: InventoryCategory) => {
    setEditingCategory(cat);
    setCategoryForm({
      name: cat.name,
      productType: cat.productType || 'FOR_USE',
      status: cat.status || 'ACTIVE',
      description: cat.description || '',
      branchId: cat.branchId || '',
    });
    setIsCategoryModalOpen(true);
  };

  const handleSubmitCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!categoryForm.name.trim()) return;

    setSubmitting(true);
    try {
      const payload: any = {
        name: categoryForm.name.trim(),
        productType: categoryForm.productType,
        status: categoryForm.status,
        description: categoryForm.description.trim() || undefined,
        moduleKey: currentModuleKey,
      };

      if (isTenantAdmin && categoryForm.branchId) {
        payload.branchId = categoryForm.branchId;
      }

      if (editingCategory) {
        await api.patch(`/inventory/categories/${editingCategory.id}`, payload);
        toast.success(t('inventory.toast.updatedCategory'));
      } else {
        await api.post('/inventory/categories', payload);
        toast.success(t('inventory.toast.createdCategory'));
      }

      setIsCategoryModalOpen(false);
      fetchCategories();
    } catch (err: any) {
      const msg = err.response?.data?.message || t('inventory.toast.errorCategory');
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmDeleteCategory = async () => {
    if (!deletingCategory) return;
    setSubmitting(true);
    try {
      await api.delete(`/inventory/categories/${deletingCategory.id}`);
      toast.success(t('inventory.toast.deletedCategory'));
      setDeletingCategory(null);
      fetchCategories();
      fetchItems();
    } finally {
      setSubmitting(false);
    }
  };

  const categoryFilterOptions = useMemo(
    () => [
      { value: 'all', label: t('inventory.filters.categoryAll') },
      ...categories.map((c) => ({ value: c.id, label: c.name })),
    ],
    [categories, t],
  );

  const statusStageFilters: StageFilterOption<InventoryStatusFilter>[] = useMemo(
    () => [
      { key: 'all', label: t('inventory.filters.statusAll'), variant: 'slate' },
      { key: 'IN_STOCK', label: t('inventory.statusOptions.IN_STOCK'), variant: 'emerald' },
      { key: 'LOW_STOCK', label: t('inventory.statusOptions.LOW_STOCK'), variant: 'amber' },
      { key: 'OUT_OF_STOCK', label: t('inventory.statusOptions.OUT_OF_STOCK'), variant: 'rose' },
      { key: 'DISCONTINUED', label: t('inventory.statusOptions.DISCONTINUED'), variant: 'slate' },
    ],
    [t],
  );

  const branchFilterOptions = useMemo(
    () => [
      { value: 'all', label: t('inventory.filters.branchAll') },
      ...availableBranches.map((b) => ({ value: b.id, label: b.name })),
    ],
    [availableBranches, t],
  );

  const categoryFormOptions = useMemo(
    () => categories.map((c) => ({ value: c.id, label: c.name })),
    [categories],
  );

  const currentFormQty = parseInt(itemForm.quantity, 10) || 0;
  const currentFormMinQty = parseInt(itemForm.minQuantity, 10) || 0;
  const currentCalculatedStatus = calculateItemAutoStatus(currentFormQty, currentFormMinQty);

  const statusFormOptions = [
    {
      value: currentCalculatedStatus,
      label: `${t(`inventory.statusOptions.${currentCalculatedStatus}`)} (${t('inventory.statusAuto', 'Automatic')})`,
    },
    {
      value: 'DISCONTINUED',
      label: `${t('inventory.statusOptions.DISCONTINUED')} (${t('inventory.statusManual', 'Manual')})`,
    },
  ];

  const productTypeOptions = [
    { value: 'FOR_USE', label: t('inventory.productTypeOptions.FOR_USE') },
    { value: 'FOR_SALE', label: t('inventory.productTypeOptions.FOR_SALE') },
    { value: 'RAW_MATERIAL', label: t('inventory.productTypeOptions.RAW_MATERIAL') },
    { value: 'EQUIPMENT', label: t('inventory.productTypeOptions.EQUIPMENT') },
  ];

  const categoryStatusOptions = [
    { value: 'ACTIVE', label: t('inventory.categoryStatusOptions.ACTIVE') },
    { value: 'INACTIVE', label: t('inventory.categoryStatusOptions.INACTIVE') },
  ];

  const branchFormOptions = availableBranches.map((b) => ({
    value: b.id,
    label: b.name,
  }));

  const getStatusMeta = (
    status: string,
  ): { variant: StageVariant; label: string; showDot?: boolean } => {
    switch (status) {
      case 'IN_STOCK':
        return { variant: 'emerald', label: t('inventory.statusOptions.IN_STOCK'), showDot: true };
      case 'LOW_STOCK':
        return { variant: 'amber', label: t('inventory.statusOptions.LOW_STOCK'), showDot: true };
      case 'OUT_OF_STOCK':
        return { variant: 'rose', label: t('inventory.statusOptions.OUT_OF_STOCK'), showDot: true };
      case 'DISCONTINUED':
      default:
        return { variant: 'slate', label: t('inventory.statusOptions.DISCONTINUED') };
    }
  };

  const showBranchColumn = isTenantAdmin || availableBranches.length > 1;
  const hasQtyOrPriceChanged =
    Boolean(editingItem) &&
    (parseInt(itemForm.quantity, 10) !== editingItem!.quantity ||
      parseFloat(itemForm.unitPrice) !== parseFloat(String(editingItem!.unitPrice || 0)));

  return (
    <div className="flex flex-col gap-5 pb-12">
      <PageHeader
        title={t('inventory.managementTitle')}
        subtitle={t('inventory.subtitle')}
        leadingIcon={<AppIcon name="inventory_2" size="lg" />}
        onRefresh={() => {
          fetchItems();
          fetchCategories();
        }}
        refreshing={loading}
        actions={
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 w-full sm:w-auto">
            <SegmentedTabs<InventoryTab>
              value={activeTab}
              onChange={setActiveTab}
              items={[
                {
                  key: 'items',
                  label: t('inventory.tabs.items'),
                  icon: <AppIcon name="inventory_2" size="sm" />,
                  count: totalItems,
                },
                {
                  key: 'categories',
                  label: t('inventory.tabs.categories'),
                  icon: <AppIcon name="layers" size="sm" />,
                  count: categories.length,
                },
              ]}
            />

            {!isTenantAdmin && (
              <button
                type="button"
                onClick={activeTab === 'items' ? handleOpenAddItem : handleOpenAddCategory}
                className="ui-btn-primary w-full sm:w-auto justify-center min-h-[42px]"
              >
                <AppIcon name="add" size="md" />
                <span>
                  {activeTab === 'items' ? t('inventory.addItem') : t('inventory.addCategory')}
                </span>
              </button>
            )}
          </div>
        }
      />

      {activeTab === 'items' ? (
        <>
          {/* 4 Summary KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <KpiStatCard
              label={t('inventory.metrics.totalItems')}
              value={metrics.totalItems}
              icon={<AppIcon name="inventory_2" size="md" />}
              variant="blue"
            />
            <KpiStatCard
              label={t('inventory.metrics.totalStockValue')}
              value={formatCurrency(metrics.totalStockValue)}
              icon={<AppIcon name="payments" size="md" />}
              variant="emerald"
            />
            <KpiStatCard
              label={t('inventory.metrics.lowStockItems')}
              value={metrics.lowStockCount}
              icon={<AppIcon name="warning" size="md" />}
              variant="amber"
              className={metrics.lowStockCount > 0 ? 'border-stage-amber-border' : ''}
            />
            <KpiStatCard
              label={t('inventory.metrics.outOfStockItems')}
              value={metrics.outOfStockCount}
              icon={<AppIcon name="trending_down" size="md" />}
              variant="rose"
              className={metrics.outOfStockCount > 0 ? 'border-stage-rose-border' : ''}
            />
          </div>

          {/* Filter Bar */}
          <TableFilterBar<InventoryStatusFilter>
            searchValue={search}
            onSearchChange={(val) => {
              setSearch(val);
              setPage(1);
            }}
            searchPlaceholder={t('inventory.filters.searchPlaceholder')}
            stageFilters={statusStageFilters}
            activeStage={selectedStatus}
            onStageChange={(st) => {
              setSelectedStatus(st);
              setPage(1);
            }}
            topRightActions={
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setLowStockOnly(!lowStockOnly);
                    setPage(1);
                  }}
                  aria-pressed={lowStockOnly}
                  className={`inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-md border font-label text-label-md font-semibold transition-colors ${
                    lowStockOnly
                      ? 'bg-stage-amber-bg border-stage-amber-border text-stage-amber-text'
                      : 'bg-light-surface border-hairline-border text-light-on-surface hover:bg-slate-well'
                  }`}
                >
                  <AppIcon name="warning" size="sm" />
                  <span>{t('inventory.filters.lowStockOnly')}</span>
                </button>

                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="ui-btn-secondary min-h-[40px]"
                >
                  <AppIcon name="restart_alt" size="sm" />
                  <span>{t('inventory.filters.reset')}</span>
                </button>
              </div>
            }
            dropdownFilters={
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 w-full">
                <SearchableSelect
                  options={categoryFilterOptions}
                  value={selectedCategory}
                  onChange={(val) => {
                    setSelectedCategory(val);
                    setPage(1);
                  }}
                  placeholder={t('inventory.filters.categoryAll')}
                />

                {showBranchColumn && (
                  <SearchableSelect
                    options={branchFilterOptions}
                    value={selectedBranch}
                    onChange={(val) => {
                      setSelectedBranch(val);
                      setPage(1);
                    }}
                    placeholder={t('inventory.filters.branchAll')}
                  />
                )}
              </div>
            }
          />

          {/* Items DataTableShell */}
          <DataTableShell
            loading={loading}
            isEmpty={items.length === 0}
            emptyState={{
              icon: 'inventory_2',
              title: t('inventory.emptyState.noItems'),
              description: t('inventory.emptyState.noItemsDesc'),
              action: !isTenantAdmin ? (
                <button type="button" onClick={handleOpenAddItem} className="ui-btn-primary">
                  <AppIcon name="add" size="sm" />
                  <span>{t('inventory.addItem')}</span>
                </button>
              ) : undefined,
            }}
            pagination={{
              currentPage: page,
              totalPages,
              pageSize,
              pageSizeOptions: [10, 25, 50, 100],
              totalItems,
              onPageChange: setPage,
              onPageSizeChange: (newSize) => {
                setPageSize(newSize);
                setPage(1);
              },
            }}
            mobileCards={items.map((it) => {
              const itemQty = Number(it.quantity) || 0;
              const itemMinQty = Number(it.minQuantity) || 0;
              const itemPrice = Number(it.unitPrice) || 0;
              const itemTotalVal = itemQty * itemPrice;
              const statusMeta = getStatusMeta(it.status);

              return (
                <div key={it.id} className="p-4 flex flex-col gap-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => {
                          setViewingItem(it);
                          setViewingInitialTab('overview');
                        }}
                        className="text-left font-headline font-bold text-title-md text-light-on-surface hover:text-light-primary transition-colors break-words"
                      >
                        {it.name}
                      </button>
                      <div className="flex flex-wrap items-center gap-2 mt-1.5">
                        <StageBadge variant="slate" size="sm" mono>
                          {it.sku}
                        </StageBadge>
                        {it.category?.name && (
                          <StageBadge variant="blue" size="sm">
                            {it.category.name}
                          </StageBadge>
                        )}
                      </div>
                    </div>

                    <StageBadge variant={statusMeta.variant} showDot={statusMeta.showDot} size="sm">
                      {statusMeta.label}
                    </StageBadge>
                  </div>

                  <div className="grid grid-cols-2 gap-3 p-3 rounded-lg bg-light-surface-container-low border border-hairline-border">
                    <div>
                      <div className="font-label text-label-sm text-light-on-surface-variant">
                        {t('inventory.fields.stockLevel')}
                      </div>
                      <div
                        className={`font-mono text-title-md font-bold tabular-nums mt-0.5 ${
                          itemQty === 0
                            ? 'text-stage-rose-text'
                            : itemQty <= itemMinQty
                              ? 'text-stage-amber-text'
                              : 'text-light-on-surface'
                        }`}
                      >
                        {itemQty}{' '}
                        <span className="text-label-sm font-normal text-light-on-surface-variant">
                          / min {itemMinQty}
                        </span>
                      </div>
                    </div>

                    <div className="text-right">
                      <div className="font-label text-label-sm text-light-on-surface-variant">
                        {t('inventory.fields.totalValue')}
                      </div>
                      <div className="font-mono text-title-md font-bold text-light-on-surface tabular-nums mt-0.5">
                        {formatCurrency(itemTotalVal)}
                      </div>
                      <div className="font-mono text-label-sm text-light-on-surface-variant">
                        {formatCurrency(itemPrice)} / {t('inventory.fields.unitLabel', 'unit')}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-body-sm text-light-on-surface-variant">
                    <div className="truncate">
                      {it.brand || it.supplier ? (
                        <span>
                          {it.brand || '—'}
                          {it.supplier ? ` • ${it.supplier}` : ''}
                        </span>
                      ) : (
                        <span>—</span>
                      )}
                    </div>
                    {showBranchColumn && it.branch?.name && (
                      <span className="font-label text-label-sm">{it.branch.name}</span>
                    )}
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-2.5 border-t border-hairline-border">
                    {!isTenantAdmin && (
                      <button
                        type="button"
                        onClick={() => {
                          setStockItem(it);
                          setIsStockModalOpen(true);
                        }}
                        aria-label={t('inventory.buttons.addStock', 'Add Stock')}
                        className="ui-action-well-emerald !w-10 !h-10 rounded-md flex items-center justify-center border border-stage-emerald-border"
                      >
                        <AppIcon name="add" size="md" />
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        setViewingItem(it);
                        setViewingInitialTab('history');
                      }}
                      aria-label={t('inventory.buttons.viewAuditHistory', 'Activity History')}
                      className="ui-btn-icon !w-10 !h-10 text-light-primary"
                    >
                      <AppIcon name="history" size="md" />
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setViewingItem(it);
                        setViewingInitialTab('overview');
                      }}
                      aria-label={t('inventory.buttons.viewDetails')}
                      className="ui-btn-icon !w-10 !h-10"
                    >
                      <AppIcon name="visibility" size="md" />
                    </button>

                    {!isTenantAdmin && (
                      <button
                        type="button"
                        onClick={() => handleOpenEditItem(it)}
                        aria-label={t('inventory.buttons.edit')}
                        className="ui-btn-icon !w-10 !h-10"
                      >
                        <AppIcon name="edit" size="md" />
                      </button>
                    )}

                    {isTenantAdmin && (
                      <button
                        type="button"
                        onClick={() => setDeletingItem(it)}
                        aria-label={t('inventory.buttons.delete')}
                        className="ui-btn-icon !w-10 !h-10 text-light-error hover:bg-stage-rose-bg hover:border-stage-rose-border"
                      >
                        <AppIcon name="delete" size="md" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          >
            <table className="w-full min-w-[920px] border-collapse text-left text-body-sm">
              <thead>
                <tr className="bg-slate-well border-b border-hairline-border">
                  <th className="px-4 py-3 font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant">
                    {t('inventory.fields.itemName')} / {t('inventory.fields.sku')}
                  </th>
                  <th className="px-4 py-3 font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant">
                    {t('inventory.fields.category')}
                  </th>
                  <th className="px-4 py-3 font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant">
                    {t('inventory.fields.brand')} &amp; {t('inventory.fields.supplier')}
                  </th>
                  <th className="px-4 py-3 font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant text-center">
                    {t('inventory.fields.stockLevel')}
                  </th>
                  <th className="px-4 py-3 font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant text-right">
                    {t('inventory.fields.unitPrice')} &amp; {t('inventory.fields.totalValue')}
                  </th>
                  <th className="px-4 py-3 font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant text-center">
                    {t('inventory.fields.status')}
                  </th>
                  {showBranchColumn && (
                    <th className="px-4 py-3 font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant">
                      {t('inventory.fields.branch')}
                    </th>
                  )}
                  <th className="px-4 py-3 font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant text-right">
                    {t('inventory.fields.actions')}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline-border">
                {items.map((it) => {
                  const itemQty = Number(it.quantity) || 0;
                  const itemMinQty = Number(it.minQuantity) || 0;
                  const itemPrice = Number(it.unitPrice) || 0;
                  const itemTotalVal = itemQty * itemPrice;
                  const statusMeta = getStatusMeta(it.status);

                  return (
                    <tr key={it.id} className="hover:bg-light-surface-container-low/70 transition-colors">
                      {/* Item & SKU */}
                      <td className="px-4 py-3.5 align-middle">
                        <button
                          type="button"
                          onClick={() => {
                            setViewingItem(it);
                            setViewingInitialTab('overview');
                          }}
                          className="text-left font-semibold text-body-md text-light-on-surface hover:text-light-primary transition-colors"
                        >
                          {it.name}
                        </button>
                        <div className="font-mono text-label-sm text-light-on-surface-variant mt-0.5">
                          {it.sku}
                        </div>
                      </td>

                      {/* Category */}
                      <td className="px-4 py-3.5 align-middle">
                        <StageBadge variant="slate" size="sm">
                          {it.category?.name || '—'}
                        </StageBadge>
                      </td>

                      {/* Brand & Supplier */}
                      <td className="px-4 py-3.5 align-middle">
                        <div className="font-semibold text-light-on-surface">{it.brand || '—'}</div>
                        {it.supplier && (
                          <div className="text-label-sm text-light-on-surface-variant mt-0.5">
                            {it.supplier}
                          </div>
                        )}
                      </td>

                      {/* Stock Level */}
                      <td className="px-4 py-3.5 align-middle text-center">
                        <div
                          className={`font-mono text-body-md font-bold tabular-nums ${
                            itemQty === 0
                              ? 'text-stage-rose-text'
                              : itemQty <= itemMinQty
                                ? 'text-stage-amber-text'
                                : 'text-light-on-surface'
                          }`}
                        >
                          {itemQty}{' '}
                          <span className="font-body text-label-sm font-normal text-light-on-surface-variant">
                            / min {itemMinQty}
                          </span>
                        </div>
                      </td>

                      {/* Unit Price & Total Value */}
                      <td className="px-4 py-3.5 align-middle text-right">
                        <div className="font-mono font-bold text-light-on-surface tabular-nums">
                          {formatCurrency(itemTotalVal)}
                        </div>
                        <div className="font-mono text-label-sm text-light-on-surface-variant mt-0.5 tabular-nums">
                          {formatCurrency(itemPrice)} / {t('inventory.fields.unitLabel', 'unit')}
                        </div>
                      </td>

                      {/* Status */}
                      <td className="px-4 py-3.5 align-middle text-center">
                        <StageBadge variant={statusMeta.variant} showDot={statusMeta.showDot} size="sm">
                          {statusMeta.label}
                        </StageBadge>
                      </td>

                      {/* Branch */}
                      {showBranchColumn && (
                        <td className="px-4 py-3.5 align-middle text-light-on-surface-variant">
                          {it.branch?.name || '—'}
                        </td>
                      )}

                      {/* Actions */}
                      <td className="px-4 py-3.5 align-middle text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          {!isTenantAdmin && (
                            <Tooltip content={t('inventory.buttons.addStock', 'Add Stock')}>
                              <button
                                type="button"
                                onClick={() => {
                                  setStockItem(it);
                                  setIsStockModalOpen(true);
                                }}
                                aria-label={t('inventory.buttons.addStock', 'Add Stock')}
                                className="ui-action-well-emerald !w-9 !h-9 rounded-md flex items-center justify-center border border-stage-emerald-border hover:opacity-90 transition-opacity"
                              >
                                <AppIcon name="add" size="sm" />
                              </button>
                            </Tooltip>
                          )}

                          <Tooltip content={t('inventory.buttons.viewAuditHistory', 'Activity History')}>
                            <button
                              type="button"
                              onClick={() => {
                                setViewingItem(it);
                                setViewingInitialTab('history');
                              }}
                              aria-label={t('inventory.buttons.viewAuditHistory', 'Activity History')}
                              className="ui-btn-icon !w-9 !h-9 text-light-primary"
                            >
                              <AppIcon name="history" size="sm" />
                            </button>
                          </Tooltip>

                          <Tooltip content={t('inventory.buttons.viewDetails')}>
                            <button
                              type="button"
                              onClick={() => {
                                setViewingItem(it);
                                setViewingInitialTab('overview');
                              }}
                              aria-label={t('inventory.buttons.viewDetails')}
                              className="ui-btn-icon !w-9 !h-9"
                            >
                              <AppIcon name="visibility" size="sm" />
                            </button>
                          </Tooltip>

                          {!isTenantAdmin && (
                            <Tooltip content={t('inventory.buttons.edit')}>
                              <button
                                type="button"
                                onClick={() => handleOpenEditItem(it)}
                                aria-label={t('inventory.buttons.edit')}
                                className="ui-btn-icon !w-9 !h-9"
                              >
                                <AppIcon name="edit" size="sm" />
                              </button>
                            </Tooltip>
                          )}

                          {isTenantAdmin && (
                            <Tooltip content={t('inventory.buttons.delete')}>
                              <button
                                type="button"
                                onClick={() => setDeletingItem(it)}
                                aria-label={t('inventory.buttons.delete')}
                                className="ui-btn-icon !w-9 !h-9 text-light-error hover:bg-stage-rose-bg hover:border-stage-rose-border"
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
          </DataTableShell>
        </>
      ) : (
        <DataTableShell
          loading={loading}
          isEmpty={categories.length === 0}
          emptyState={{
            icon: 'layers',
            title: t('inventory.emptyState.noCategories'),
            description: t('inventory.emptyState.noCategoriesDesc'),
            action: !isTenantAdmin ? (
              <button type="button" onClick={handleOpenAddCategory} className="ui-btn-primary">
                <AppIcon name="add" size="sm" />
                <span>{t('inventory.addCategory')}</span>
              </button>
            ) : undefined,
          }}
          pagination={{
            currentPage: categoryPage,
            totalPages: Math.ceil(categories.length / categoryPageSize) || 1,
            pageSize: categoryPageSize,
            pageSizeOptions: [10, 25, 50, 100],
            totalItems: categories.length,
            onPageChange: setCategoryPage,
            onPageSizeChange: (newSize) => {
              setCategoryPageSize(newSize);
              setCategoryPage(1);
            },
          }}
          mobileCards={paginatedCategories.map((cat) => (
            <div key={cat.id} className="p-4 flex flex-col gap-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-headline font-bold text-title-md text-light-on-surface">
                    {cat.name}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                    <StageBadge variant="slate" size="sm">
                      {t(`inventory.productTypeOptions.${cat.productType || 'FOR_USE'}`)}
                    </StageBadge>
                    <StageBadge variant="blue" size="sm" mono>
                      {cat._count?.items ?? 0} {t('inventory.fields.itemsCount')}
                    </StageBadge>
                  </div>
                </div>

                <StageBadge variant={cat.status === 'ACTIVE' ? 'emerald' : 'slate'} size="sm" showDot>
                  {t(`inventory.categoryStatusOptions.${cat.status || 'ACTIVE'}`)}
                </StageBadge>
              </div>

              {cat.description && (
                <p className="font-body text-body-sm text-light-on-surface-variant m-0">
                  {cat.description}
                </p>
              )}

              <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-hairline-border">
                <span className="font-label text-label-sm text-light-on-surface-variant">
                  {showBranchColumn ? cat.branch?.name || t('inventory.filters.branchAll') : ''}
                </span>
                <div className="flex items-center gap-2">
                  {!isTenantAdmin && (
                    <button
                      type="button"
                      onClick={() => handleOpenEditCategory(cat)}
                      aria-label={t('inventory.buttons.edit')}
                      className="ui-btn-icon !w-10 !h-10"
                    >
                      <AppIcon name="edit" size="md" />
                    </button>
                  )}
                  {isTenantAdmin && (
                    <button
                      type="button"
                      onClick={() => setDeletingCategory(cat)}
                      aria-label={t('inventory.buttons.delete')}
                      className="ui-btn-icon !w-10 !h-10 text-light-error hover:bg-stage-rose-bg hover:border-stage-rose-border"
                    >
                      <AppIcon name="delete" size="md" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        >
          <table className="w-full min-w-[780px] border-collapse text-left text-body-sm">
            <thead>
              <tr className="bg-slate-well border-b border-hairline-border">
                <th className="px-4 py-3 font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant">
                  {t('inventory.fields.categoryName')}
                </th>
                <th className="px-4 py-3 font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant">
                  {t('inventory.fields.productType')}
                </th>
                <th className="px-4 py-3 font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant">
                  {t('inventory.fields.categoryStatus')}
                </th>
                <th className="px-4 py-3 font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant">
                  {t('inventory.fields.categoryDescription')}
                </th>
                <th className="px-4 py-3 font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant text-center">
                  {t('inventory.fields.itemsCount')}
                </th>
                {showBranchColumn && (
                  <th className="px-4 py-3 font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant">
                    {t('inventory.fields.branch')}
                  </th>
                )}
                <th className="px-4 py-3 font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant text-right">
                  {t('inventory.fields.actions')}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-hairline-border">
              {paginatedCategories.map((cat) => (
                <tr key={cat.id} className="hover:bg-light-surface-container-low/70 transition-colors">
                  <td className="px-4 py-3.5 align-middle font-semibold text-body-md text-light-on-surface">
                    {cat.name}
                  </td>
                  <td className="px-4 py-3.5 align-middle">
                    <StageBadge variant="slate" size="sm">
                      {t(`inventory.productTypeOptions.${cat.productType || 'FOR_USE'}`)}
                    </StageBadge>
                  </td>
                  <td className="px-4 py-3.5 align-middle">
                    <StageBadge variant={cat.status === 'ACTIVE' ? 'emerald' : 'slate'} size="sm" showDot>
                      {t(`inventory.categoryStatusOptions.${cat.status || 'ACTIVE'}`)}
                    </StageBadge>
                  </td>
                  <td className="px-4 py-3.5 align-middle text-light-on-surface-variant max-w-[280px] truncate">
                    {cat.description || '—'}
                  </td>
                  <td className="px-4 py-3.5 align-middle text-center">
                    <StageBadge variant="blue" size="sm" mono>
                      {cat._count?.items ?? 0}
                    </StageBadge>
                  </td>
                  {showBranchColumn && (
                    <td className="px-4 py-3.5 align-middle text-light-on-surface-variant">
                      {cat.branch?.name || t('inventory.filters.branchAll')}
                    </td>
                  )}
                  <td className="px-4 py-3.5 align-middle text-right whitespace-nowrap">
                    <div className="inline-flex items-center justify-end gap-1.5">
                      {!isTenantAdmin && (
                        <Tooltip content={t('inventory.buttons.edit')}>
                          <button
                            type="button"
                            onClick={() => handleOpenEditCategory(cat)}
                            aria-label={t('inventory.buttons.edit')}
                            className="ui-btn-icon !w-9 !h-9"
                          >
                            <AppIcon name="edit" size="sm" />
                          </button>
                        </Tooltip>
                      )}
                      {isTenantAdmin && (
                        <Tooltip content={t('inventory.buttons.delete')}>
                          <button
                            type="button"
                            onClick={() => setDeletingCategory(cat)}
                            aria-label={t('inventory.buttons.delete')}
                            className="ui-btn-icon !w-9 !h-9 text-light-error hover:bg-stage-rose-bg hover:border-stage-rose-border"
                          >
                            <AppIcon name="delete" size="sm" />
                          </button>
                        </Tooltip>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </DataTableShell>
      )}

      {/* ─── ADD / EDIT ITEM MODAL ─── */}
      <ModalShell
        isOpen={isItemModalOpen}
        onClose={() => !submitting && setIsItemModalOpen(false)}
        title={editingItem ? t('inventory.modals.editItemTitle') : t('inventory.modals.addItemTitle')}
        icon={<AppIcon name="inventory_2" size="md" />}
        iconVariant="blue"
        size="lg"
        disableClose={submitting}
        footer={
          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 w-full">
            <button
              type="button"
              onClick={() => setIsItemModalOpen(false)}
              disabled={submitting}
              className="ui-btn-secondary w-full sm:w-auto justify-center min-h-[42px]"
            >
              {t('inventory.buttons.cancel')}
            </button>
            <button
              type="submit"
              form="inventory-item-form"
              disabled={submitting}
              className="ui-btn-primary w-full sm:w-auto justify-center min-h-[42px]"
            >
              {submitting
                ? t('common.loading')
                : editingItem
                  ? t('inventory.buttons.saveChanges')
                  : t('inventory.buttons.createItem')}
            </button>
          </div>
        }
      >
        <form id="inventory-item-form" onSubmit={handleSubmitItem} className="flex flex-col gap-4">
          {/* Row 1: Item Name & SKU */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="flex flex-col gap-1.5">
              <label className="font-label text-label-md font-semibold text-light-on-surface">
                {t('inventory.fields.itemName')} <span className="text-light-error">*</span>
              </label>
              <input
                type="text"
                className="ui-input min-h-[42px]"
                placeholder={t('inventory.placeholders.itemName')}
                value={itemForm.name}
                onChange={(e) => setItemForm({ ...itemForm, name: e.target.value })}
                required
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <label className="font-label text-label-md font-semibold text-light-on-surface">
                  {t('inventory.fields.sku')} <span className="text-light-error">*</span>
                </label>
                {!editingItem && (
                  <button
                    type="button"
                    onClick={async () => {
                      const newSku = await generateNewSku();
                      setItemForm((f) => ({ ...f, sku: newSku }));
                    }}
                    className="inline-flex items-center gap-1 font-label text-label-sm font-semibold text-light-primary hover:underline"
                  >
                    <AppIcon name="refresh" size="xs" />
                    <span>{t('inventory.buttons.generateSku', 'Generate')}</span>
                  </button>
                )}
              </div>
              <input
                type="text"
                className="ui-input min-h-[42px] font-mono"
                placeholder="INV-YYYYMMDD-XXXX"
                value={itemForm.sku}
                onChange={(e) => setItemForm({ ...itemForm, sku: e.target.value })}
                required
              />
            </div>
          </div>

          {/* Row 2: Category & Status */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="flex flex-col gap-1.5">
              <label className="font-label text-label-md font-semibold text-light-on-surface">
                {t('inventory.fields.category')} <span className="text-light-error">*</span>
              </label>
              <SearchableSelect
                options={categoryFormOptions}
                value={itemForm.categoryId}
                onChange={(val) => setItemForm({ ...itemForm, categoryId: val })}
                placeholder={t('inventory.placeholders.selectCategory')}
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="font-label text-label-md font-semibold text-light-on-surface">
                {t('inventory.fields.status')} <span className="text-light-error">*</span>
              </label>
              <SearchableSelect
                options={statusFormOptions}
                value={itemForm.status === 'DISCONTINUED' ? 'DISCONTINUED' : currentCalculatedStatus}
                onChange={(val) => {
                  if (val === 'DISCONTINUED') {
                    setItemForm({ ...itemForm, status: 'DISCONTINUED' });
                  } else {
                    const numQ = parseInt(itemForm.quantity, 10) || 0;
                    const numMin = parseInt(itemForm.minQuantity, 10) || 0;
                    setItemForm({ ...itemForm, status: calculateItemAutoStatus(numQ, numMin) });
                  }
                }}
                placeholder={t('inventory.placeholders.selectStatus')}
              />
              <p className="font-body text-label-sm text-light-on-surface-variant m-0 leading-snug">
                {t('inventory.statusAutoHelper')}
              </p>
            </div>
          </div>

          {/* Row 3: Quantity, Min Quantity, Unit Price */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div className="flex flex-col gap-1.5">
              <label className="font-label text-label-md font-semibold text-light-on-surface">
                {t('inventory.fields.currentQuantity')} <span className="text-light-error">*</span>
              </label>
              <input
                type="number"
                min="0"
                className="ui-input min-h-[42px] font-mono"
                value={itemForm.quantity}
                onChange={(e) => {
                  const newQ = e.target.value;
                  const numQ = parseInt(newQ, 10) || 0;
                  const numMin = parseInt(itemForm.minQuantity, 10) || 0;
                  const nextStatus =
                    itemForm.status === 'DISCONTINUED'
                      ? 'DISCONTINUED'
                      : calculateItemAutoStatus(numQ, numMin);
                  setItemForm({ ...itemForm, quantity: newQ, status: nextStatus });
                }}
                required
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="font-label text-label-md font-semibold text-light-on-surface">
                {t('inventory.fields.minimumQuantity')} <span className="text-light-error">*</span>
              </label>
              <input
                type="number"
                min="0"
                className="ui-input min-h-[42px] font-mono"
                value={itemForm.minQuantity}
                onChange={(e) => {
                  const newMin = e.target.value;
                  const numMin = parseInt(newMin, 10) || 0;
                  const numQ = parseInt(itemForm.quantity, 10) || 0;
                  const nextStatus =
                    itemForm.status === 'DISCONTINUED'
                      ? 'DISCONTINUED'
                      : calculateItemAutoStatus(numQ, numMin);
                  setItemForm({ ...itemForm, minQuantity: newMin, status: nextStatus });
                }}
                required
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="font-label text-label-md font-semibold text-light-on-surface">
                {t('inventory.fields.unitPrice')} <span className="text-light-error">*</span>
              </label>
              <div className="relative">
                <span className="font-mono text-label-sm font-bold text-light-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none">
                  MXN
                </span>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  className="ui-input min-h-[42px] pl-12 font-mono"
                  value={itemForm.unitPrice}
                  onChange={(e) => setItemForm({ ...itemForm, unitPrice: e.target.value })}
                  required
                />
              </div>
            </div>
          </div>

          {/* Row 4: Brand, Supplier, Expiry Date */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div className="flex flex-col gap-1.5">
              <label className="font-label text-label-md font-semibold text-light-on-surface">
                {t('inventory.fields.brand')}
              </label>
              <input
                type="text"
                className="ui-input min-h-[42px]"
                placeholder={t('inventory.placeholders.brand')}
                value={itemForm.brand}
                onChange={(e) => setItemForm({ ...itemForm, brand: e.target.value })}
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="font-label text-label-md font-semibold text-light-on-surface">
                {t('inventory.fields.supplier')}
              </label>
              <input
                type="text"
                className="ui-input min-h-[42px]"
                placeholder={t('inventory.placeholders.supplier')}
                value={itemForm.supplier}
                onChange={(e) => setItemForm({ ...itemForm, supplier: e.target.value })}
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="font-label text-label-md font-semibold text-light-on-surface">
                {t('inventory.fields.expiryDate')}
              </label>
              <input
                type="date"
                className="ui-input min-h-[42px]"
                value={itemForm.expiryDate}
                onChange={(e) => setItemForm({ ...itemForm, expiryDate: e.target.value })}
              />
            </div>
          </div>

          {/* Conditional Adjustment Reason */}
          {hasQtyOrPriceChanged && (
            <div className="p-3.5 rounded-lg bg-stage-amber-bg border border-stage-amber-border flex flex-col gap-2">
              <label className="font-label text-label-md font-bold text-stage-amber-text">
                {t('inventory.fields.adjustmentReason', 'Reason for Stock / Price Adjustment')}{' '}
                <span className="text-light-error">*</span>
              </label>
              <input
                type="text"
                className="ui-input min-h-[42px] bg-light-surface"
                value={itemForm.adjustmentReason}
                onChange={(e) => setItemForm({ ...itemForm, adjustmentReason: e.target.value })}
                placeholder={t(
                  'inventory.placeholders.adjustmentReason',
                  'e.g. Physical inventory count discrepancy, supplier price change, damaged material',
                )}
                required
              />
            </div>
          )}

          {/* Description */}
          <div className="flex flex-col gap-1.5">
            <label className="font-label text-label-md font-semibold text-light-on-surface">
              {t('inventory.fields.description')}
            </label>
            <textarea
              rows={3}
              className="ui-textarea"
              placeholder={t('inventory.placeholders.description')}
              value={itemForm.description}
              onChange={(e) => setItemForm({ ...itemForm, description: e.target.value })}
            />
          </div>

          {/* Branch Selection (for Tenant Admin) */}
          {isTenantAdmin && (
            <div className="flex flex-col gap-1.5">
              <label className="font-label text-label-md font-semibold text-light-on-surface">
                {t('inventory.fields.branch')}
              </label>
              <SearchableSelect
                options={branchFormOptions}
                value={itemForm.branchId}
                onChange={(val) => setItemForm({ ...itemForm, branchId: val })}
                placeholder={t('inventory.placeholders.selectBranch', 'Select branch')}
              />
            </div>
          )}
        </form>
      </ModalShell>

      {/* ─── ADD / EDIT CATEGORY MODAL ─── */}
      <ModalShell
        isOpen={isCategoryModalOpen}
        onClose={() => !submitting && setIsCategoryModalOpen(false)}
        title={
          editingCategory
            ? t('inventory.modals.editCategoryTitle')
            : t('inventory.modals.addCategoryTitle')
        }
        icon={<AppIcon name="layers" size="md" />}
        iconVariant="blue"
        size="md"
        disableClose={submitting}
        footer={
          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 w-full">
            <button
              type="button"
              onClick={() => setIsCategoryModalOpen(false)}
              disabled={submitting}
              className="ui-btn-secondary w-full sm:w-auto justify-center min-h-[42px]"
            >
              {t('inventory.buttons.cancel')}
            </button>
            <button
              type="submit"
              form="inventory-category-form"
              disabled={submitting}
              className="ui-btn-primary w-full sm:w-auto justify-center min-h-[42px]"
            >
              {submitting ? t('common.loading') : t('inventory.buttons.save')}
            </button>
          </div>
        }
      >
        <form id="inventory-category-form" onSubmit={handleSubmitCategory} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <label className="font-label text-label-md font-semibold text-light-on-surface">
              {t('inventory.fields.categoryName')} <span className="text-light-error">*</span>
            </label>
            <input
              type="text"
              className="ui-input min-h-[42px]"
              placeholder={t('inventory.placeholders.categoryName')}
              value={categoryForm.name}
              onChange={(e) => setCategoryForm({ ...categoryForm, name: e.target.value })}
              required
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="flex flex-col gap-1.5">
              <label className="font-label text-label-md font-semibold text-light-on-surface">
                {t('inventory.fields.productType')} <span className="text-light-error">*</span>
              </label>
              <SearchableSelect
                options={productTypeOptions}
                value={categoryForm.productType}
                onChange={(val) => setCategoryForm({ ...categoryForm, productType: val })}
                placeholder={t('inventory.placeholders.selectProductType')}
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="font-label text-label-md font-semibold text-light-on-surface">
                {t('inventory.fields.categoryStatus')} <span className="text-light-error">*</span>
              </label>
              <SearchableSelect
                options={categoryStatusOptions}
                value={categoryForm.status}
                onChange={(val) => setCategoryForm({ ...categoryForm, status: val })}
                placeholder={t('inventory.placeholders.selectCategoryStatus')}
              />
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="font-label text-label-md font-semibold text-light-on-surface">
              {t('inventory.fields.categoryDescription')}
            </label>
            <textarea
              rows={3}
              className="ui-textarea"
              placeholder={t('inventory.placeholders.categoryDescription')}
              value={categoryForm.description}
              onChange={(e) => setCategoryForm({ ...categoryForm, description: e.target.value })}
            />
          </div>
        </form>
      </ModalShell>

      {/* ─── VIEW ITEM MODAL ─── */}
      <ViewInventoryItemModal
        item={viewingItem}
        isOpen={Boolean(viewingItem)}
        onClose={() => setViewingItem(null)}
        initialTab={viewingInitialTab}
        onEdit={handleOpenEditItem}
        onDelete={(it) => setDeletingItem(it)}
        onAddStock={(it) => {
          setStockItem(it);
          setIsStockModalOpen(true);
        }}
        isTenantAdmin={isTenantAdmin}
      />

      {/* ─── ADD STOCK MODAL ─── */}
      <AddStockModal
        isOpen={isStockModalOpen}
        onClose={() => {
          setIsStockModalOpen(false);
          setStockItem(null);
        }}
        item={stockItem}
        onStockAdded={(updatedItem) => {
          setItems((prev) => prev.map((it) => (it.id === updatedItem.id ? updatedItem : it)));
          if (viewingItem?.id === updatedItem.id) {
            setViewingItem(updatedItem);
          }
          fetchItems();
          fetchCategories();
        }}
      />

      {/* ─── INVENTORY ACTIVITY / AUDIT MODAL ─── */}
      <InventoryActivityModal
        isOpen={isHistoryModalOpen}
        onClose={() => {
          setIsHistoryModalOpen(false);
          setHistoryItem(null);
        }}
        item={historyItem}
        onOpenAddStock={(it) => {
          setStockItem(it);
          setIsStockModalOpen(true);
        }}
      />

      {/* ─── DELETE ITEM CONFIRMATION MODAL ─── */}
      <DeleteConfirmationModal
        isOpen={Boolean(deletingItem)}
        onClose={() => !submitting && setDeletingItem(null)}
        onConfirm={handleConfirmDeleteItem}
        title={t('inventory.deleteModal.titleItem')}
        entityName={deletingItem?.name}
        message={t('inventory.deleteModal.msgItem')}
        confirmText={t('inventory.deleteModal.confirm')}
        cancelText={t('inventory.deleteModal.cancel')}
        loading={submitting}
        isBlocked={Boolean(deletingItem && (deletingItem._count?.incomeProductLines || 0) > 0)}
        blockedMessage={
          deletingItem
            ? t('common.deleteBlocked.inventoryItem', {
                name: deletingItem.name,
                count: deletingItem._count?.incomeProductLines || 0,
              })
            : undefined
        }
        dependencies={
          deletingItem && (deletingItem._count?.incomeProductLines || 0) > 0
            ? [
                {
                  label: t('common.deleteBlocked.inventoryItemDepLabel'),
                  count: deletingItem._count?.incomeProductLines || 0,
                },
              ]
            : undefined
        }
      />

      {/* ─── DELETE CATEGORY CONFIRMATION MODAL ─── */}
      <DeleteConfirmationModal
        isOpen={Boolean(deletingCategory)}
        onClose={() => !submitting && setDeletingCategory(null)}
        onConfirm={handleConfirmDeleteCategory}
        title={t('inventory.deleteModal.titleCategory')}
        entityName={deletingCategory?.name}
        message={t('inventory.deleteModal.msgCategory')}
        confirmText={t('inventory.deleteModal.confirm')}
        cancelText={t('inventory.deleteModal.cancel')}
        loading={submitting}
        isBlocked={Boolean(deletingCategory && (deletingCategory._count?.items || 0) > 0)}
        blockedMessage={
          deletingCategory
            ? t('common.deleteBlocked.inventoryCategory', {
                name: deletingCategory.name,
                count: deletingCategory._count?.items || 0,
              })
            : undefined
        }
        dependencies={
          deletingCategory && (deletingCategory._count?.items || 0) > 0
            ? [
                {
                  label: t('common.deleteBlocked.inventoryCategoryDepLabel'),
                  count: deletingCategory._count?.items || 0,
                },
              ]
            : undefined
        }
      />
    </div>
  );
};
