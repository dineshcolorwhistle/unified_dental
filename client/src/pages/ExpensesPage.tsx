import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import api from '../services/api';
import { useAuth } from '../core/context/AuthContext';
import { useModule } from '../core/context/ModuleContext';
import { useToast } from '../core/context/ToastContext';
import { SearchableSelect } from '../components/common/SearchableSelect';
import { Tooltip } from '../components/common/Tooltip';
import { DeleteConfirmationModal } from '../components/common/DeleteConfirmationModal';
import { DateRangePicker, DateRange } from '../components/common/DateRangePicker';
import { formatDate, formatCurrency } from '../core/utils/dateUtils';
import { ViewExpenseModal } from '../components/expenses/ViewExpenseModal';
import { paymentMethodService, PaymentMethodItem } from '../services/paymentMethodService';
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

export interface ExpenseSubcategory {
  id: string;
  name: string;
  description?: string;
  categoryId: string;
  category?: { id: string; name: string };
  _count?: { expenses: number };
  totalAmount?: number;
}

interface ExpenseCategory {
  id: string;
  name: string;
  description?: string;
  branchId?: string;
  branch?: { id: string; name: string; code?: string };
  _count?: { expenses: number; subcategories?: number };
  totalAmount?: number;
  subcategories?: ExpenseSubcategory[];
}

interface Expense {
  id: string;
  title: string;
  description?: string;
  amount: number | string;
  expenseDate: string;
  paymentMethod: string;
  branchId: string;
  categoryId: string;
  subcategoryId?: string;
  category?: { id: string; name: string };
  subcategory?: { id: string; name: string };
  branch?: { id: string; name: string; code?: string };
  createdBy?: { id: string; name: string; email: string };
  createdAt?: string;
  updatedAt?: string;
}

interface ExpenseMetrics {
  totalExpenses: number;
  averageExpense: number;
  expenseCount: number;
}

type ExpensesTab = 'expenses' | 'categories';

function getInitialDateRange(): DateRange {
  return {
    startDate: '',
    endDate: '',
  };
}

export const ExpensesPage: React.FC = () => {
  const { t, i18n } = useTranslation();
  const { user, isTenantAdmin, loading: authLoading } = useAuth();
  const { activeModuleMode, enabledModules } = useModule();
  const toast = useToast();

  const locale = i18n.language === 'es' ? 'es-MX' : 'en-US';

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

  const [activeTab, setActiveTab] = useState<ExpensesTab>('expenses');

  // Filter states
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [selectedSubcategory, setSelectedSubcategory] = useState<string>('all');
  const [dateRange, setDateRange] = useState<DateRange>(getInitialDateRange);
  const [selectedBranch, setSelectedBranch] = useState<string>('all');

  // Data states
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [categories, setCategories] = useState<ExpenseCategory[]>([]);
  const [configuredPaymentMethods, setConfiguredPaymentMethods] = useState<PaymentMethodItem[]>([]);
  const [metrics, setMetrics] = useState<ExpenseMetrics>({
    totalExpenses: 0,
    averageExpense: 0,
    expenseCount: 0,
  });
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [totalPages, setTotalPages] = useState(1);
  const [totalItems, setTotalItems] = useState(0);

  // Category pagination state
  const [categoryPage, setCategoryPage] = useState(1);
  const [categoryPageSize, setCategoryPageSize] = useState(10);

  // Expanded categories accordion map
  const [expandedCategories, setExpandedCategories] = useState<Record<string, boolean>>({});

  // Modal states
  const [viewingExpense, setViewingExpense] = useState<Expense | null>(null);
  const [isExpenseModalOpen, setIsExpenseModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [expenseForm, setExpenseForm] = useState({
    expenseDate: new Date().toISOString().split('T')[0],
    title: '',
    categoryId: '',
    subcategoryId: '',
    description: '',
    amount: '',
    paymentMethod: 'BBVA Crédito',
    branchId: '',
  });

  const [isCategoryModalOpen, setIsCategoryModalOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<ExpenseCategory | null>(null);
  const [categoryForm, setCategoryForm] = useState({
    name: '',
    description: '',
    branchId: '',
  });

  const [isSubcategoryModalOpen, setIsSubcategoryModalOpen] = useState(false);
  const [editingSubcategory, setEditingSubcategory] = useState<ExpenseSubcategory | null>(null);
  const [subcategoryForm, setSubcategoryForm] = useState({
    categoryId: '',
    name: '',
    description: '',
  });

  const [deletingExpense, setDeletingExpense] = useState<Expense | null>(null);
  const [deletingCategory, setDeletingCategory] = useState<ExpenseCategory | null>(null);
  const [deletingSubcategory, setDeletingSubcategory] = useState<ExpenseSubcategory | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const availableBranches = useMemo(() => {
    const all = user?.availableBranches || [];
    return all.filter((b) => (b.moduleKey || 'CLINIC').toUpperCase() === currentModuleKey);
  }, [user, currentModuleKey]);

  useEffect(() => {
    setSelectedBranch('all');
    setSelectedCategory('all');
    setSelectedSubcategory('all');
    setPage(1);
    setCategoryPage(1);
  }, [currentModuleKey]);

  const paginatedCategories = useMemo(() => {
    const start = (categoryPage - 1) * categoryPageSize;
    return categories.slice(start, start + categoryPageSize);
  }, [categories, categoryPage, categoryPageSize]);

  const fetchCategories = useCallback(async () => {
    if (authLoading || !user) return;
    if (!isTenantAdmin && user.allowedModules && user.allowedModules.length > 0) {
      if (!user.allowedModules.includes(currentModuleKey)) {
        return;
      }
    }
    try {
      const res = await api.get('/expenses/categories', {
        params: {
          branchId: selectedBranch !== 'all' ? selectedBranch : undefined,
          moduleKey: currentModuleKey,
        },
      });
      const list = Array.isArray(res.data)
        ? res.data
        : Array.isArray(res.data?.data)
          ? res.data.data
          : [];
      setCategories(list);
    } catch (err) {
      console.error('Failed to load expense categories:', err);
    }
  }, [authLoading, user, isTenantAdmin, selectedBranch, currentModuleKey]);

  const fetchExpenses = useCallback(async () => {
    if (authLoading || !user) return;
    if (!isTenantAdmin && user.allowedModules && user.allowedModules.length > 0) {
      if (!user.allowedModules.includes(currentModuleKey)) {
        return;
      }
    }
    setLoading(true);
    try {
      const res = await api.get('/expenses', {
        params: {
          search: search.trim() || undefined,
          categoryId: selectedCategory !== 'all' ? selectedCategory : undefined,
          subcategoryId: selectedSubcategory !== 'all' ? selectedSubcategory : undefined,
          startDate: dateRange.startDate || undefined,
          endDate: dateRange.endDate || undefined,
          branchId: selectedBranch !== 'all' ? selectedBranch : undefined,
          moduleKey: currentModuleKey,
          page,
          limit: pageSize,
        },
      });

      const rawData = res.data?.data || res.data;
      setExpenses(rawData?.expenses || []);
      if (rawData?.metrics) {
        setMetrics(rawData.metrics);
      }
      if (rawData?.pagination) {
        setTotalPages(rawData.pagination.totalPages || 1);
        setTotalItems(rawData.pagination.total || 0);
      }
    } catch (err) {
      console.error('Failed to load expenses:', err);
      toast.error(t('expenses.toast.errorExpense'));
    } finally {
      setLoading(false);
    }
  }, [
    authLoading,
    user,
    isTenantAdmin,
    search,
    selectedCategory,
    selectedSubcategory,
    dateRange,
    selectedBranch,
    currentModuleKey,
    page,
    pageSize,
    toast,
    t,
  ]);

  useEffect(() => {
    fetchCategories();
  }, [fetchCategories]);

  const fetchPaymentMethods = useCallback(
    async (branchId?: string) => {
      try {
        const list = await paymentMethodService.getAll({
          branchId: branchId && branchId !== 'all' ? branchId : undefined,
          moduleKey: currentModuleKey,
          activeOnly: true,
          type: 'EXPENSE',
        });
        setConfiguredPaymentMethods(list);
      } catch (err) {
        console.error('Failed to load payment methods for expenses:', err);
      }
    },
    [currentModuleKey],
  );

  useEffect(() => {
    const branchForPm =
      (selectedBranch !== 'all' ? selectedBranch : undefined) ||
      (!isTenantAdmin && user?.activeBranchId && user.activeBranchId !== 'all'
        ? user.activeBranchId
        : undefined) ||
      availableBranches[0]?.id;
    if (branchForPm) {
      fetchPaymentMethods(branchForPm);
    }
  }, [fetchPaymentMethods, selectedBranch, isTenantAdmin, user?.activeBranchId, availableBranches]);

  useEffect(() => {
    fetchExpenses();
  }, [fetchExpenses]);

  const paymentMethodOptions = useMemo(() => {
    const seen = new Set<string>();
    const options: Array<{ value: string; label: string }> = [];
    for (const pm of configuredPaymentMethods) {
      if (pm.type && pm.type !== 'EXPENSE' && pm.type !== 'BOTH') {
        continue;
      }
      const cleanName = pm.name?.trim();
      if (cleanName && !seen.has(cleanName.toLowerCase())) {
        seen.add(cleanName.toLowerCase());
        options.push({
          value: cleanName,
          label: cleanName,
        });
      }
    }
    return options;
  }, [configuredPaymentMethods]);

  const handleResetFilters = () => {
    setSearch('');
    setSelectedCategory('all');
    setSelectedSubcategory('all');
    setSelectedBranch('all');
    setDateRange(getInitialDateRange());
    setPage(1);
  };

  const handleOpenAddExpense = () => {
    setEditingExpense(null);
    setExpenseForm({
      expenseDate: new Date().toISOString().split('T')[0],
      title: '',
      categoryId: categories.length > 0 ? categories[0].id : '',
      subcategoryId: '',
      description: '',
      amount: '',
      paymentMethod:
        paymentMethodOptions.length > 0
          ? paymentMethodOptions[0].value
          : configuredPaymentMethods.find(
              (pm) => !pm.type || pm.type === 'EXPENSE' || pm.type === 'BOTH',
            )?.name || '',
      branchId:
        (selectedBranch !== 'all' ? selectedBranch : undefined) ||
        (!isTenantAdmin && user?.activeBranchId && user.activeBranchId !== 'all'
          ? user.activeBranchId
          : undefined) ||
        availableBranches[0]?.id ||
        '',
    });
    setIsExpenseModalOpen(true);
  };

  const handleOpenEditExpense = (expense: Expense) => {
    setEditingExpense(expense);
    setExpenseForm({
      expenseDate: expense.expenseDate ? expense.expenseDate.split('T')[0] : '',
      title: expense.title,
      categoryId: expense.categoryId,
      subcategoryId: expense.subcategoryId || '',
      description: expense.description || '',
      amount: String(expense.amount),
      paymentMethod: expense.paymentMethod,
      branchId: expense.branchId,
    });
    setIsExpenseModalOpen(true);
  };

  const handleSubmitExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!expenseForm.title.trim() || !expenseForm.categoryId || !expenseForm.amount) {
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        title: expenseForm.title.trim(),
        categoryId: expenseForm.categoryId,
        subcategoryId: expenseForm.subcategoryId || undefined,
        amount: parseFloat(expenseForm.amount),
        expenseDate: expenseForm.expenseDate,
        paymentMethod: expenseForm.paymentMethod,
        description: expenseForm.description.trim() || undefined,
        branchId: isTenantAdmin && expenseForm.branchId ? expenseForm.branchId : undefined,
        moduleKey: currentModuleKey,
      };

      if (editingExpense) {
        await api.patch(`/expenses/${editingExpense.id}`, payload);
        toast.success(t('expenses.toast.updatedExpense'));
      } else {
        await api.post('/expenses', payload);
        toast.success(t('expenses.toast.createdExpense'));
      }

      setIsExpenseModalOpen(false);
      fetchExpenses();
      fetchCategories();
    } catch (err: any) {
      const msg = err.response?.data?.message || t('expenses.toast.errorExpense');
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmDeleteExpense = async () => {
    if (!deletingExpense) return;
    setSubmitting(true);
    try {
      await api.delete(`/expenses/${deletingExpense.id}`);
      toast.success(t('expenses.toast.deletedExpense'));
      setDeletingExpense(null);
      fetchExpenses();
      fetchCategories();
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenAddCategory = () => {
    setEditingCategory(null);
    setCategoryForm({
      name: '',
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

  const handleOpenEditCategory = (cat: ExpenseCategory) => {
    setEditingCategory(cat);
    setCategoryForm({
      name: cat.name,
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
      const payload = {
        name: categoryForm.name.trim(),
        description: categoryForm.description.trim() || undefined,
        branchId: isTenantAdmin && categoryForm.branchId ? categoryForm.branchId : undefined,
        moduleKey: currentModuleKey,
      };

      if (editingCategory) {
        await api.patch(`/expenses/categories/${editingCategory.id}`, payload);
        toast.success(t('expenses.toast.updatedCategory'));
      } else {
        await api.post('/expenses/categories', payload);
        toast.success(t('expenses.toast.createdCategory'));
      }

      setIsCategoryModalOpen(false);
      fetchCategories();
    } catch (err: any) {
      const msg = err.response?.data?.message || t('expenses.toast.errorCategory');
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmDeleteCategory = async () => {
    if (!deletingCategory) return;
    setSubmitting(true);
    try {
      await api.delete(`/expenses/categories/${deletingCategory.id}`);
      toast.success(t('expenses.toast.deletedCategory'));
      setDeletingCategory(null);
      fetchCategories();
      fetchExpenses();
    } finally {
      setSubmitting(false);
    }
  };

  const toggleExpandCategory = (catId: string) => {
    setExpandedCategories((p) => ({ ...p, [catId]: !p[catId] }));
  };

  const handleOpenAddSubcategory = (preselectedCatId?: string) => {
    setEditingSubcategory(null);
    setSubcategoryForm({
      categoryId: preselectedCatId || (categories.length > 0 ? categories[0].id : ''),
      name: '',
      description: '',
    });
    setIsSubcategoryModalOpen(true);
  };

  const handleOpenEditSubcategory = (sub: ExpenseSubcategory) => {
    setEditingSubcategory(sub);
    setSubcategoryForm({
      categoryId: sub.categoryId,
      name: sub.name,
      description: sub.description || '',
    });
    setIsSubcategoryModalOpen(true);
  };

  const handleSubmitSubcategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subcategoryForm.name.trim() || !subcategoryForm.categoryId) return;

    setSubmitting(true);
    try {
      const payload = {
        name: subcategoryForm.name.trim(),
        categoryId: subcategoryForm.categoryId,
        description: subcategoryForm.description.trim() || undefined,
      };

      if (editingSubcategory) {
        await api.patch(`/expenses/subcategories/${editingSubcategory.id}`, payload);
        toast.success(t('expenses.toast.updatedSubcategory'));
      } else {
        await api.post('/expenses/subcategories', payload);
        toast.success(t('expenses.toast.createdSubcategory'));
        setExpandedCategories((p) => ({ ...p, [subcategoryForm.categoryId]: true }));
      }

      setIsSubcategoryModalOpen(false);
      fetchCategories();
      fetchExpenses();
    } catch (err: any) {
      const msg = err.response?.data?.message || t('expenses.toast.errorSubcategory');
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmDeleteSubcategory = async () => {
    if (!deletingSubcategory) return;
    setSubmitting(true);
    try {
      await api.delete(`/expenses/subcategories/${deletingSubcategory.id}`);
      toast.success(t('expenses.toast.deletedSubcategory'));
      setDeletingSubcategory(null);
      fetchCategories();
      fetchExpenses();
    } finally {
      setSubmitting(false);
    }
  };

  const categoryFilterOptions = useMemo(
    () => [
      { value: 'all', label: t('expenses.filters.categoryAll') },
      ...categories.map((c) => ({ value: c.id, label: c.name })),
    ],
    [categories, t],
  );

  const subcategoryFilterOptions = useMemo(() => {
    if (selectedCategory === 'all') {
      const allSubs = categories.flatMap((c) => c.subcategories || []);
      return [
        { value: 'all', label: t('expenses.filters.subcategoryAll') },
        ...allSubs.map((s) => ({ value: s.id, label: s.name })),
      ];
    }
    const cat = categories.find((c) => c.id === selectedCategory);
    const subs = cat?.subcategories || [];
    return [
      { value: 'all', label: t('expenses.filters.subcategoryAll') },
      ...subs.map((s) => ({ value: s.id, label: s.name })),
    ];
  }, [categories, selectedCategory, t]);

  const expenseFormSubcategoryOptions = useMemo(() => {
    if (!expenseForm.categoryId) return [];
    const cat = categories.find((c) => c.id === expenseForm.categoryId);
    return (cat?.subcategories || []).map((s) => ({ value: s.id, label: s.name }));
  }, [categories, expenseForm.categoryId]);

  const branchFilterOptions = useMemo(
    () => [
      { value: 'all', label: t('expenses.filters.branchAll') },
      ...availableBranches.map((b) => ({ value: b.id, label: b.name })),
    ],
    [availableBranches, t],
  );

  const categoryFormOptions = useMemo(
    () => categories.map((c) => ({ value: c.id, label: c.name })),
    [categories],
  );

  const branchFormOptions = useMemo(
    () => availableBranches.map((b) => ({ value: b.id, label: b.name })),
    [availableBranches],
  );

  return (
    <div className="flex flex-col gap-5 pb-12">
      <PageHeader
        title={t('expenses.managementTitle')}
        subtitle={t('expenses.subtitle')}
        leadingIcon={<AppIcon name="receipt_long" size="lg" />}
        onRefresh={() => {
          fetchExpenses();
          fetchCategories();
        }}
        refreshing={loading}
        actions={
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 w-full sm:w-auto">
            <SegmentedTabs<ExpensesTab>
              value={activeTab}
              onChange={setActiveTab}
              items={[
                {
                  key: 'expenses',
                  label: t('expenses.tabs.expenses'),
                  icon: <AppIcon name="payments" size="sm" />,
                  count: totalItems,
                },
                {
                  key: 'categories',
                  label: t('expenses.tabs.categories'),
                  icon: <AppIcon name="layers" size="sm" />,
                  count: categories.length,
                },
              ]}
            />

            {!isTenantAdmin &&
              (activeTab === 'expenses' ? (
                <button
                  type="button"
                  onClick={handleOpenAddExpense}
                  className="ui-btn-primary w-full sm:w-auto justify-center min-h-[42px]"
                >
                  <AppIcon name="add" size="md" />
                  <span>{t('expenses.addExpense')}</span>
                </button>
              ) : (
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleOpenAddSubcategory()}
                    disabled={categories.length === 0}
                    className="ui-btn-secondary w-full sm:w-auto justify-center min-h-[42px]"
                  >
                    <AppIcon name="create_new_folder" size="sm" />
                    <span>{t('expenses.addSubcategory')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleOpenAddCategory}
                    className="ui-btn-primary w-full sm:w-auto justify-center min-h-[42px]"
                  >
                    <AppIcon name="add" size="md" />
                    <span>{t('expenses.addCategory')}</span>
                  </button>
                </div>
              ))}
          </div>
        }
      />

      {activeTab === 'expenses' ? (
        <>
          {/* 3 Metric Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <KpiStatCard
              label={t('expenses.metrics.totalExpenses')}
              value={formatCurrency(metrics.totalExpenses)}
              icon={<AppIcon name="payments" size="md" />}
              variant="rose"
            />
            <KpiStatCard
              label={t('expenses.metrics.averageExpense')}
              value={formatCurrency(metrics.averageExpense)}
              icon={<AppIcon name="trending_down" size="md" />}
              variant="blue"
            />
            <KpiStatCard
              label={t('expenses.metrics.expenseCount')}
              value={metrics.expenseCount}
              icon={<AppIcon name="layers" size="md" />}
              variant="emerald"
            />
          </div>

          {/* Filter Bar */}
          <TableFilterBar
            searchValue={search}
            onSearchChange={(val) => {
              setSearch(val);
              setPage(1);
            }}
            searchPlaceholder={t('expenses.filters.searchPlaceholder')}
            topRightActions={
              <button type="button" onClick={handleResetFilters} className="ui-btn-secondary min-h-[40px]">
                <AppIcon name="restart_alt" size="sm" />
                <span>{t('expenses.filters.reset')}</span>
              </button>
            }
            dropdownFilters={
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 w-full items-center">
                <SearchableSelect
                  options={categoryFilterOptions}
                  value={selectedCategory}
                  onChange={(val) => {
                    setSelectedCategory(val);
                    setSelectedSubcategory('all');
                    setPage(1);
                  }}
                  placeholder={t('expenses.filters.categoryAll')}
                />

                <SearchableSelect
                  options={subcategoryFilterOptions}
                  value={selectedSubcategory}
                  onChange={(val) => {
                    setSelectedSubcategory(val);
                    setPage(1);
                  }}
                  placeholder={t('expenses.filters.subcategoryAll')}
                />

                <div>
                  <DateRangePicker
                    value={dateRange}
                    onChange={(newRange) => {
                      setDateRange(newRange);
                      setPage(1);
                    }}
                  />
                </div>

                {isTenantAdmin && (
                  <SearchableSelect
                    options={branchFilterOptions}
                    value={selectedBranch}
                    onChange={(val) => {
                      setSelectedBranch(val);
                      setPage(1);
                    }}
                    placeholder={t('expenses.filters.branchAll')}
                  />
                )}
              </div>
            }
          />

          {/* Expenses DataTableShell */}
          <DataTableShell
            loading={loading}
            isEmpty={expenses.length === 0}
            emptyState={{
              icon: 'payments',
              title: t('expenses.emptyState.noExpenses'),
              description: t('expenses.emptyState.noExpensesDesc'),
              action: !isTenantAdmin ? (
                <button type="button" onClick={handleOpenAddExpense} className="ui-btn-primary">
                  <AppIcon name="add" size="sm" />
                  <span>{t('expenses.addExpense')}</span>
                </button>
              ) : undefined,
            }}
            pagination={{
              currentPage: page,
              totalPages,
              totalItems,
              pageSize,
              pageSizeOptions: [10, 25, 50, 100],
              onPageChange: setPage,
              onPageSizeChange: (newSize) => {
                setPageSize(newSize);
                setPage(1);
              },
            }}
            mobileCards={expenses.map((expense) => (
              <div key={expense.id} className="p-4 flex flex-col gap-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <button
                      type="button"
                      onClick={() => setViewingExpense(expense)}
                      className="text-left font-headline font-bold text-title-md text-light-on-surface hover:text-light-primary transition-colors break-words"
                    >
                      {expense.title}
                    </button>
                    <div className="font-mono text-label-sm text-light-on-surface-variant mt-0.5">
                      {formatDate(expense.expenseDate, { locale })}
                    </div>
                  </div>
                  <div className="font-mono text-title-md font-bold text-light-on-surface tabular-nums shrink-0">
                    {formatCurrency(expense.amount)}
                  </div>
                </div>

                {expense.description && (
                  <p className="font-body text-body-sm text-light-on-surface-variant m-0 line-clamp-2">
                    {expense.description}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-1.5">
                  <StageBadge variant="blue" size="sm">
                    {expense.category?.name || '—'}
                  </StageBadge>
                  {expense.subcategory?.name && (
                    <StageBadge variant="slate" size="sm" showDot>
                      {expense.subcategory.name}
                    </StageBadge>
                  )}
                  <StageBadge variant="violet" size="sm">
                    {expense.paymentMethod}
                  </StageBadge>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-hairline-border">
                  <span className="font-label text-label-sm text-light-on-surface-variant">
                    {isTenantAdmin ? expense.branch?.name || '—' : ''}
                  </span>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setViewingExpense(expense)}
                      aria-label={t('expenses.viewExpense')}
                      className="ui-btn-icon !w-10 !h-10 text-light-primary"
                    >
                      <AppIcon name="visibility" size="md" />
                    </button>

                    {!isTenantAdmin && (
                      <button
                        type="button"
                        onClick={() => handleOpenEditExpense(expense)}
                        aria-label={t('expenses.editExpense')}
                        className="ui-btn-icon !w-10 !h-10"
                      >
                        <AppIcon name="edit" size="md" />
                      </button>
                    )}

                    {isTenantAdmin && (
                      <button
                        type="button"
                        onClick={() => setDeletingExpense(expense)}
                        aria-label={t('expenses.deleteModal.titleExpense')}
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
            <table className="w-full min-w-[860px] border-collapse text-left text-body-sm">
              <thead>
                <tr className="bg-slate-well border-b border-hairline-border">
                  <th className="px-4 py-3 font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant">
                    {t('expenses.fields.date')}
                  </th>
                  <th className="px-4 py-3 font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant">
                    {t('expenses.fields.title')}
                  </th>
                  <th className="px-4 py-3 font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant">
                    {t('expenses.fields.category')}
                  </th>
                  <th className="px-4 py-3 font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant">
                    {t('expenses.fields.subcategory')}
                  </th>
                  <th className="px-4 py-3 font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant text-right">
                    {t('expenses.fields.amount')}
                  </th>
                  <th className="px-4 py-3 font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant">
                    {t('expenses.fields.paymentMethod')}
                  </th>
                  {isTenantAdmin && (
                    <th className="px-4 py-3 font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant">
                      {t('expenses.fields.branch')}
                    </th>
                  )}
                  <th className="px-4 py-3 font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant text-right">
                    {t('expenses.fields.actions')}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline-border">
                {expenses.map((expense) => (
                  <tr
                    key={expense.id}
                    className="hover:bg-light-surface-container-low/70 transition-colors"
                  >
                    <td className="px-4 py-3.5 align-middle font-mono text-label-md text-light-on-surface whitespace-nowrap">
                      {formatDate(expense.expenseDate, { locale })}
                    </td>
                    <td className="px-4 py-3.5 align-middle">
                      <button
                        type="button"
                        onClick={() => setViewingExpense(expense)}
                        className="text-left font-semibold text-body-md text-light-on-surface hover:text-light-primary transition-colors"
                      >
                        {expense.title}
                      </button>
                      {expense.description && (
                        <div className="text-label-sm text-light-on-surface-variant mt-0.5 line-clamp-1 max-w-[260px]">
                          {expense.description}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3.5 align-middle">
                      <StageBadge variant="blue" size="sm">
                        {expense.category?.name || '—'}
                      </StageBadge>
                    </td>
                    <td className="px-4 py-3.5 align-middle">
                      {expense.subcategory?.name ? (
                        <StageBadge variant="slate" size="sm" showDot>
                          {expense.subcategory.name}
                        </StageBadge>
                      ) : (
                        <span className="text-light-on-surface-variant/60">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3.5 align-middle text-right font-mono font-bold text-light-on-surface tabular-nums whitespace-nowrap">
                      {formatCurrency(expense.amount)}
                    </td>
                    <td className="px-4 py-3.5 align-middle text-light-on-surface whitespace-nowrap">
                      {expense.paymentMethod}
                    </td>
                    {isTenantAdmin && (
                      <td className="px-4 py-3.5 align-middle text-light-on-surface-variant whitespace-nowrap">
                        {expense.branch?.name || '—'}
                      </td>
                    )}
                    <td className="px-4 py-3.5 align-middle text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <Tooltip content={t('expenses.viewExpense')}>
                          <button
                            type="button"
                            onClick={() => setViewingExpense(expense)}
                            aria-label={t('expenses.viewExpense')}
                            className="ui-btn-icon !w-9 !h-9 text-light-primary"
                          >
                            <AppIcon name="visibility" size="sm" />
                          </button>
                        </Tooltip>

                        {!isTenantAdmin && (
                          <Tooltip content={t('expenses.editExpense')}>
                            <button
                              type="button"
                              onClick={() => handleOpenEditExpense(expense)}
                              aria-label={t('expenses.editExpense')}
                              className="ui-btn-icon !w-9 !h-9"
                            >
                              <AppIcon name="edit" size="sm" />
                            </button>
                          </Tooltip>
                        )}

                        {isTenantAdmin && (
                          <Tooltip content={t('expenses.deleteModal.titleExpense')}>
                            <button
                              type="button"
                              onClick={() => setDeletingExpense(expense)}
                              aria-label={t('expenses.deleteModal.titleExpense')}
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
        </>
      ) : (
        <DataTableShell
          loading={loading}
          isEmpty={categories.length === 0}
          emptyState={{
            icon: 'layers',
            title: t('expenses.emptyState.noCategories'),
            description: t('expenses.emptyState.noCategoriesDesc'),
            action: !isTenantAdmin ? (
              <button type="button" onClick={handleOpenAddCategory} className="ui-btn-primary">
                <AppIcon name="add" size="sm" />
                <span>{t('expenses.addCategory')}</span>
              </button>
            ) : undefined,
          }}
          pagination={{
            currentPage: categoryPage,
            totalPages: Math.ceil(categories.length / categoryPageSize) || 1,
            totalItems: categories.length,
            pageSize: categoryPageSize,
            pageSizeOptions: [10, 25, 50, 100],
            onPageChange: (p) => setCategoryPage(p),
            onPageSizeChange: (newSize) => {
              setCategoryPageSize(newSize);
              setCategoryPage(1);
            },
          }}
          mobileCards={paginatedCategories.map((cat) => {
            const isExpanded = Boolean(expandedCategories[cat.id]);
            const subCount = cat.subcategories?.length || 0;

            return (
              <div key={cat.id} className="p-4 flex flex-col gap-3">
                <div className="flex items-start justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => toggleExpandCategory(cat.id)}
                    className="flex items-start gap-2 text-left min-w-0"
                  >
                    <AppIcon
                      name={isExpanded ? 'expand_more' : 'chevron_right'}
                      size="md"
                      className="text-light-on-surface-variant shrink-0 mt-0.5"
                    />
                    <div className="min-w-0">
                      <div className="font-headline font-bold text-title-md text-light-on-surface break-words">
                        {cat.name}
                      </div>
                      {cat.description && (
                        <p className="font-body text-body-sm text-light-on-surface-variant m-0 mt-0.5">
                          {cat.description}
                        </p>
                      )}
                    </div>
                  </button>

                  <div className="font-mono text-title-md font-bold text-light-primary tabular-nums shrink-0">
                    {formatCurrency(cat.totalAmount || 0)}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <StageBadge variant={subCount > 0 ? 'blue' : 'slate'} size="sm" mono>
                    {subCount} {t('expenses.fields.subcategoriesCount')}
                  </StageBadge>
                  <StageBadge variant="slate" size="sm" mono>
                    {cat._count?.expenses || 0} {t('expenses.metrics.expenseCount')}
                  </StageBadge>
                  {isTenantAdmin && (
                    <span className="font-label text-label-sm text-light-on-surface-variant ml-auto">
                      {cat.branch?.name || t('expenses.filters.branchAll')}
                    </span>
                  )}
                </div>

                {isExpanded && (
                  <div className="p-3 rounded-lg bg-light-surface-container-low border border-hairline-border flex flex-col gap-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-label text-label-md font-bold text-light-on-surface">
                        {t('expenses.subcategories')} ({subCount})
                      </span>
                      {!isTenantAdmin && (
                        <button
                          type="button"
                          onClick={() => handleOpenAddSubcategory(cat.id)}
                          className="ui-btn-secondary !min-h-[34px] !px-2.5 !py-1 text-label-sm"
                        >
                          <AppIcon name="add" size="xs" />
                          <span>{t('expenses.addSubcategory')}</span>
                        </button>
                      )}
                    </div>

                    {!cat.subcategories || cat.subcategories.length === 0 ? (
                      <div className="py-3 text-center font-body text-body-sm text-light-on-surface-variant">
                        {t('expenses.noSubcategoriesFound')}
                      </div>
                    ) : (
                      <div className="flex flex-col gap-2">
                        {cat.subcategories.map((sub) => (
                          <div
                            key={sub.id}
                            className="p-2.5 rounded-md bg-light-surface border border-hairline-border flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <div className="font-semibold text-body-sm text-light-on-surface truncate">
                                {sub.name}
                              </div>
                              <div className="font-mono text-label-sm text-light-on-surface-variant">
                                {sub._count?.expenses || 0} •{' '}
                                <span className="text-light-primary font-bold">
                                  {formatCurrency(sub.totalAmount || 0)}
                                </span>
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              {!isTenantAdmin && (
                                <button
                                  type="button"
                                  onClick={() => handleOpenEditSubcategory(sub)}
                                  aria-label={t('expenses.editSubcategory')}
                                  className="ui-btn-icon !w-9 !h-9"
                                >
                                  <AppIcon name="edit" size="sm" />
                                </button>
                              )}
                              {isTenantAdmin && (
                                <button
                                  type="button"
                                  onClick={() => setDeletingSubcategory(sub)}
                                  aria-label={t('expenses.deleteModal.titleSubcategory')}
                                  className="ui-btn-icon !w-9 !h-9 text-light-error hover:bg-stage-rose-bg"
                                >
                                  <AppIcon name="delete" size="sm" />
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                <div className="flex items-center justify-end gap-2 pt-2.5 border-t border-hairline-border">
                  {!isTenantAdmin && (
                    <>
                      <button
                        type="button"
                        onClick={() => handleOpenAddSubcategory(cat.id)}
                        aria-label={t('expenses.addSubcategory')}
                        className="ui-btn-icon !w-10 !h-10 text-light-primary"
                      >
                        <AppIcon name="create_new_folder" size="md" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleOpenEditCategory(cat)}
                        aria-label={t('expenses.editCategory')}
                        className="ui-btn-icon !w-10 !h-10"
                      >
                        <AppIcon name="edit" size="md" />
                      </button>
                    </>
                  )}
                  {isTenantAdmin && (
                    <button
                      type="button"
                      onClick={() => setDeletingCategory(cat)}
                      aria-label={t('expenses.deleteModal.titleCategory')}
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
          <table className="w-full min-w-[820px] border-collapse text-left text-body-sm">
            <thead>
              <tr className="bg-slate-well border-b border-hairline-border">
                <th className="w-10 px-3 py-3" />
                <th className="px-4 py-3 font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant">
                  {t('expenses.fields.categoryName')}
                </th>
                <th className="px-4 py-3 font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant">
                  {t('expenses.fields.categoryDescription')}
                </th>
                <th className="px-4 py-3 font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant">
                  {t('expenses.fields.subcategoriesCount')}
                </th>
                <th className="px-4 py-3 font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant text-center">
                  {t('expenses.metrics.expenseCount')}
                </th>
                <th className="px-4 py-3 font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant text-right">
                  {t('expenses.fields.totalAmount')}
                </th>
                {isTenantAdmin && (
                  <th className="px-4 py-3 font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant">
                    {t('expenses.fields.branch')}
                  </th>
                )}
                <th className="px-4 py-3 font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant text-right">
                  {t('expenses.fields.actions')}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-hairline-border">
              {paginatedCategories.map((cat) => {
                const isExpanded = Boolean(expandedCategories[cat.id]);
                const subCount = cat.subcategories?.length || 0;

                return (
                  <React.Fragment key={cat.id}>
                    <tr
                      className={`transition-colors ${
                        isExpanded
                          ? 'bg-light-surface-container-low/80'
                          : 'hover:bg-light-surface-container-low/60'
                      }`}
                    >
                      <td className="px-3 py-3.5 align-middle text-center">
                        <button
                          type="button"
                          onClick={() => toggleExpandCategory(cat.id)}
                          aria-label={isExpanded ? t('common.collapse', 'Collapse') : t('common.expand', 'Expand')}
                          className="w-7 h-7 rounded hover:bg-slate-well text-light-on-surface-variant inline-flex items-center justify-center transition-colors"
                        >
                          <AppIcon name={isExpanded ? 'expand_more' : 'chevron_right'} size="md" />
                        </button>
                      </td>
                      <td className="px-4 py-3.5 align-middle">
                        <button
                          type="button"
                          onClick={() => toggleExpandCategory(cat.id)}
                          className="font-semibold text-body-md text-light-on-surface hover:text-light-primary transition-colors text-left"
                        >
                          {cat.name}
                        </button>
                      </td>
                      <td className="px-4 py-3.5 align-middle text-light-on-surface-variant">
                        {cat.description || '—'}
                      </td>
                      <td className="px-4 py-3.5 align-middle">
                        <button
                          type="button"
                          onClick={() => toggleExpandCategory(cat.id)}
                          className="inline-flex items-center gap-1.5"
                        >
                          <StageBadge variant={subCount > 0 ? 'blue' : 'slate'} size="sm" mono>
                            <AppIcon name="create_new_folder" size="xs" />
                            <span>
                              {subCount} {t('expenses.fields.subcategoriesCount')}
                            </span>
                          </StageBadge>
                        </button>
                      </td>
                      <td className="px-4 py-3.5 align-middle text-center font-mono font-semibold text-light-on-surface">
                        {cat._count?.expenses || 0}
                      </td>
                      <td className="px-4 py-3.5 align-middle text-right font-mono font-bold text-light-primary tabular-nums whitespace-nowrap">
                        {formatCurrency(cat.totalAmount || 0)}
                      </td>
                      {isTenantAdmin && (
                        <td className="px-4 py-3.5 align-middle text-light-on-surface-variant">
                          {cat.branch?.name || t('expenses.filters.branchAll')}
                        </td>
                      )}
                      <td className="px-4 py-3.5 align-middle text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          {!isTenantAdmin && (
                            <>
                              <Tooltip content={t('expenses.addSubcategory')}>
                                <button
                                  type="button"
                                  onClick={() => handleOpenAddSubcategory(cat.id)}
                                  aria-label={t('expenses.addSubcategory')}
                                  className="ui-btn-icon !w-9 !h-9 text-light-primary"
                                >
                                  <AppIcon name="create_new_folder" size="sm" />
                                </button>
                              </Tooltip>
                              <Tooltip content={t('expenses.editCategory')}>
                                <button
                                  type="button"
                                  onClick={() => handleOpenEditCategory(cat)}
                                  aria-label={t('expenses.editCategory')}
                                  className="ui-btn-icon !w-9 !h-9"
                                >
                                  <AppIcon name="edit" size="sm" />
                                </button>
                              </Tooltip>
                            </>
                          )}
                          {isTenantAdmin && (
                            <Tooltip content={t('expenses.deleteModal.titleCategory')}>
                              <button
                                type="button"
                                onClick={() => setDeletingCategory(cat)}
                                aria-label={t('expenses.deleteModal.titleCategory')}
                                className="ui-btn-icon !w-9 !h-9 text-light-error hover:bg-stage-rose-bg hover:border-stage-rose-border"
                              >
                                <AppIcon name="delete" size="sm" />
                              </button>
                            </Tooltip>
                          )}
                        </div>
                      </td>
                    </tr>

                    {isExpanded && (
                      <tr className="bg-light-surface-container-low/50">
                        <td colSpan={isTenantAdmin ? 8 : 7} className="px-6 py-4 pl-12">
                          <div className="rounded-lg border border-hairline-border bg-light-surface p-4">
                            <div className="flex items-center justify-between gap-2 mb-3">
                              <div className="flex items-center gap-2">
                                <AppIcon name="sell" size="sm" className="text-light-primary" />
                                <span className="font-headline text-body-md font-bold text-light-on-surface">
                                  {t('expenses.subcategories')} ({subCount})
                                </span>
                              </div>
                              {!isTenantAdmin && (
                                <button
                                  type="button"
                                  onClick={() => handleOpenAddSubcategory(cat.id)}
                                  className="ui-btn-secondary !min-h-[34px] !px-3 !py-1 text-label-md"
                                >
                                  <AppIcon name="add" size="xs" />
                                  <span>{t('expenses.addSubcategory')}</span>
                                </button>
                              )}
                            </div>

                            {!cat.subcategories || cat.subcategories.length === 0 ? (
                              <div className="py-4 text-center font-body text-body-sm text-light-on-surface-variant">
                                {t('expenses.noSubcategoriesFound')}
                              </div>
                            ) : (
                              <div className="overflow-x-auto">
                                <table className="w-full border-collapse text-left text-body-sm">
                                  <thead>
                                    <tr className="border-b border-hairline-border text-light-on-surface-variant font-label text-label-sm uppercase">
                                      <th className="px-3 py-2">{t('expenses.fields.subcategoryName')}</th>
                                      <th className="px-3 py-2">
                                        {t('expenses.fields.subcategoryDescription')}
                                      </th>
                                      <th className="px-3 py-2">{t('expenses.metrics.expenseCount')}</th>
                                      <th className="px-3 py-2">{t('expenses.fields.totalAmount')}</th>
                                      <th className="px-3 py-2 text-right">
                                        {t('expenses.fields.actions')}
                                      </th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-hairline-border">
                                    {cat.subcategories.map((sub) => (
                                      <tr key={sub.id}>
                                        <td className="px-3 py-2.5 font-semibold text-light-on-surface">
                                          <div className="inline-flex items-center gap-2">
                                            <span className="w-1.5 h-1.5 rounded-full bg-light-primary shrink-0" />
                                            <span>{sub.name}</span>
                                          </div>
                                        </td>
                                        <td className="px-3 py-2.5 text-light-on-surface-variant">
                                          {sub.description || '—'}
                                        </td>
                                        <td className="px-3 py-2.5 font-mono font-semibold text-light-on-surface">
                                          {sub._count?.expenses || 0}
                                        </td>
                                        <td className="px-3 py-2.5 font-mono font-bold text-light-primary tabular-nums whitespace-nowrap">
                                          {formatCurrency(sub.totalAmount || 0)}
                                        </td>
                                        <td className="px-3 py-2.5 text-right whitespace-nowrap">
                                          <div className="inline-flex items-center justify-end gap-1.5">
                                            {!isTenantAdmin && (
                                              <Tooltip content={t('expenses.editSubcategory')}>
                                                <button
                                                  type="button"
                                                  onClick={() => handleOpenEditSubcategory(sub)}
                                                  aria-label={t('expenses.editSubcategory')}
                                                  className="ui-btn-icon !w-8 !h-8"
                                                >
                                                  <AppIcon name="edit" size="xs" />
                                                </button>
                                              </Tooltip>
                                            )}
                                            {isTenantAdmin && (
                                              <Tooltip content={t('expenses.deleteModal.titleSubcategory')}>
                                                <button
                                                  type="button"
                                                  onClick={() => setDeletingSubcategory(sub)}
                                                  aria-label={t('expenses.deleteModal.titleSubcategory')}
                                                  className="ui-btn-icon !w-8 !h-8 text-light-error hover:bg-stage-rose-bg"
                                                >
                                                  <AppIcon name="delete" size="xs" />
                                                </button>
                                              </Tooltip>
                                            )}
                                          </div>
                                        </td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            )}
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </DataTableShell>
      )}

      {/* Add / Edit Expense Modal */}
      <ModalShell
        isOpen={isExpenseModalOpen}
        onClose={() => !submitting && setIsExpenseModalOpen(false)}
        title={
          editingExpense
            ? t('expenses.modals.editExpenseTitle')
            : t('expenses.modals.addExpenseTitle')
        }
        subtitle={
          editingExpense
            ? t('expenses.modals.editExpenseSubtitle')
            : t('expenses.modals.addExpenseSubtitle')
        }
        icon={<AppIcon name="receipt_long" size="md" />}
        iconVariant="blue"
        size="lg"
        disableClose={submitting}
        footer={
          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 w-full">
            <button
              type="button"
              onClick={() => setIsExpenseModalOpen(false)}
              disabled={submitting}
              className="ui-btn-secondary w-full sm:w-auto justify-center min-h-[42px]"
            >
              {t('expenses.buttons.cancel')}
            </button>
            <button
              type="submit"
              form="expense-form"
              disabled={submitting}
              className="ui-btn-primary w-full sm:w-auto justify-center min-h-[42px]"
            >
              {submitting
                ? t('expenses.buttons.submitting')
                : editingExpense
                  ? t('expenses.buttons.saveChanges')
                  : t('expenses.buttons.submit')}
            </button>
          </div>
        }
      >
        <form id="expense-form" onSubmit={handleSubmitExpense} className="flex flex-col gap-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="flex flex-col gap-1.5">
              <label className="font-label text-label-md font-semibold text-light-on-surface">
                {t('expenses.fields.date')} <span className="text-light-error">*</span>
              </label>
              <input
                type="date"
                required
                className="ui-input min-h-[42px]"
                value={expenseForm.expenseDate}
                onChange={(e) => setExpenseForm((p) => ({ ...p, expenseDate: e.target.value }))}
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="font-label text-label-md font-semibold text-light-on-surface">
                {t('expenses.fields.title')} <span className="text-light-error">*</span>
              </label>
              <input
                type="text"
                required
                className="ui-input min-h-[42px]"
                placeholder={t('expenses.placeholders.title')}
                value={expenseForm.title}
                onChange={(e) => setExpenseForm((p) => ({ ...p, title: e.target.value }))}
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="font-label text-label-md font-semibold text-light-on-surface">
                {t('expenses.fields.category')} <span className="text-light-error">*</span>
              </label>
              <SearchableSelect
                options={categoryFormOptions}
                value={expenseForm.categoryId}
                onChange={(val) =>
                  setExpenseForm((p) => ({ ...p, categoryId: val, subcategoryId: '' }))
                }
                placeholder={t('expenses.placeholders.selectCategory')}
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="font-label text-label-md font-semibold text-light-on-surface">
                {t('expenses.fields.subcategory')}
              </label>
              <SearchableSelect
                options={expenseFormSubcategoryOptions}
                value={expenseForm.subcategoryId}
                onChange={(val) => setExpenseForm((p) => ({ ...p, subcategoryId: val }))}
                placeholder={
                  !expenseForm.categoryId
                    ? t('expenses.placeholders.selectCategoryFirst')
                    : expenseFormSubcategoryOptions.length === 0
                      ? t('expenses.noSubcategories')
                      : t('expenses.placeholders.selectSubcategoryOptional')
                }
                disabled={!expenseForm.categoryId || expenseFormSubcategoryOptions.length === 0}
              />
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="font-label text-label-md font-semibold text-light-on-surface">
              {t('expenses.fields.description')}
            </label>
            <textarea
              rows={3}
              className="ui-textarea"
              placeholder={t('expenses.placeholders.description')}
              value={expenseForm.description}
              onChange={(e) => setExpenseForm((p) => ({ ...p, description: e.target.value }))}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="flex flex-col gap-1.5">
              <label className="font-label text-label-md font-semibold text-light-on-surface">
                {t('expenses.fields.amount')} <span className="text-light-error">*</span>
              </label>
              <div className="relative">
                <span className="font-mono text-label-sm font-bold text-light-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none">
                  MXN
                </span>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  className="ui-input min-h-[42px] pl-12 font-mono"
                  placeholder={t('expenses.placeholders.amount')}
                  value={expenseForm.amount}
                  onChange={(e) => setExpenseForm((p) => ({ ...p, amount: e.target.value }))}
                />
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="font-label text-label-md font-semibold text-light-on-surface">
                {t('expenses.fields.paymentMethod')} <span className="text-light-error">*</span>
              </label>
              <SearchableSelect
                options={paymentMethodOptions}
                value={expenseForm.paymentMethod}
                onChange={(val) => setExpenseForm((p) => ({ ...p, paymentMethod: val }))}
                placeholder={t('expenses.placeholders.selectPaymentMethod')}
              />
            </div>
          </div>

          {isTenantAdmin && (
            <div className="flex flex-col gap-1.5">
              <label className="font-label text-label-md font-semibold text-light-on-surface">
                {t('expenses.fields.branch')} <span className="text-light-error">*</span>
              </label>
              <SearchableSelect
                options={branchFormOptions}
                value={expenseForm.branchId}
                onChange={(val) => setExpenseForm((p) => ({ ...p, branchId: val }))}
              />
            </div>
          )}
        </form>
      </ModalShell>

      {/* Add / Edit Category Modal */}
      <ModalShell
        isOpen={isCategoryModalOpen}
        onClose={() => !submitting && setIsCategoryModalOpen(false)}
        title={
          editingCategory
            ? t('expenses.modals.editCategoryTitle')
            : t('expenses.modals.addCategoryTitle')
        }
        subtitle={
          editingCategory
            ? t('expenses.modals.editCategorySubtitle')
            : t('expenses.modals.addCategorySubtitle')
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
              {t('expenses.buttons.cancel')}
            </button>
            <button
              type="submit"
              form="expense-category-form"
              disabled={submitting}
              className="ui-btn-primary w-full sm:w-auto justify-center min-h-[42px]"
            >
              {submitting
                ? t('expenses.buttons.submitting')
                : editingCategory
                  ? t('expenses.buttons.saveChanges')
                  : t('expenses.buttons.submit')}
            </button>
          </div>
        }
      >
        <form id="expense-category-form" onSubmit={handleSubmitCategory} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <label className="font-label text-label-md font-semibold text-light-on-surface">
              {t('expenses.fields.categoryName')} <span className="text-light-error">*</span>
            </label>
            <input
              type="text"
              required
              className="ui-input min-h-[42px]"
              placeholder={t('expenses.placeholders.categoryName')}
              value={categoryForm.name}
              onChange={(e) => setCategoryForm((p) => ({ ...p, name: e.target.value }))}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="font-label text-label-md font-semibold text-light-on-surface">
              {t('expenses.fields.categoryDescription')}
            </label>
            <textarea
              rows={3}
              className="ui-textarea"
              placeholder={t('expenses.placeholders.categoryDescription')}
              value={categoryForm.description}
              onChange={(e) => setCategoryForm((p) => ({ ...p, description: e.target.value }))}
            />
          </div>

          {isTenantAdmin && (
            <div className="flex flex-col gap-1.5">
              <label className="font-label text-label-md font-semibold text-light-on-surface">
                {t('expenses.fields.branch')}
              </label>
              <SearchableSelect
                options={[{ value: '', label: t('expenses.filters.branchAll') }, ...branchFormOptions]}
                value={categoryForm.branchId}
                onChange={(val) => setCategoryForm((p) => ({ ...p, branchId: val }))}
              />
            </div>
          )}
        </form>
      </ModalShell>

      {/* Delete Expense Modal */}
      <DeleteConfirmationModal
        isOpen={Boolean(deletingExpense)}
        onClose={() => !submitting && setDeletingExpense(null)}
        onConfirm={handleConfirmDeleteExpense}
        title={t('expenses.deleteModal.titleExpense')}
        entityName={deletingExpense?.title}
        message={t('expenses.deleteModal.msgExpense')}
        confirmText={t('expenses.deleteModal.confirm')}
        cancelText={t('expenses.deleteModal.cancel')}
        loading={submitting}
      />

      {/* Delete Category Modal */}
      <DeleteConfirmationModal
        isOpen={Boolean(deletingCategory)}
        onClose={() => !submitting && setDeletingCategory(null)}
        onConfirm={handleConfirmDeleteCategory}
        title={t('expenses.deleteModal.titleCategory')}
        entityName={deletingCategory?.name}
        message={t('expenses.deleteModal.msgCategory')}
        confirmText={t('expenses.deleteModal.confirm')}
        cancelText={t('expenses.deleteModal.cancel')}
        loading={submitting}
        isBlocked={Boolean(
          deletingCategory &&
            ((deletingCategory._count?.expenses || 0) > 0 ||
              (deletingCategory._count?.subcategories ||
                deletingCategory.subcategories?.length ||
                0) > 0),
        )}
        blockedMessage={
          deletingCategory
            ? t('common.deleteBlocked.expenseCategory', {
                name: deletingCategory.name,
                expenseCount: deletingCategory._count?.expenses || 0,
                subCount:
                  deletingCategory._count?.subcategories ??
                  deletingCategory.subcategories?.length ??
                  0,
              })
            : undefined
        }
        dependencies={
          deletingCategory
            ? [
                {
                  label: t('common.deleteBlocked.expensesDepLabel'),
                  count: deletingCategory._count?.expenses || 0,
                },
                {
                  label: t('common.deleteBlocked.subcategoriesDepLabel'),
                  count:
                    deletingCategory._count?.subcategories ??
                    deletingCategory.subcategories?.length ??
                    0,
                },
              ]
            : undefined
        }
      />

      {/* Add / Edit Subcategory Modal */}
      <ModalShell
        isOpen={isSubcategoryModalOpen}
        onClose={() => !submitting && setIsSubcategoryModalOpen(false)}
        title={
          editingSubcategory
            ? t('expenses.modals.editSubcategoryTitle')
            : t('expenses.modals.addSubcategoryTitle')
        }
        subtitle={
          editingSubcategory
            ? t('expenses.modals.editSubcategorySubtitle')
            : t('expenses.modals.addSubcategorySubtitle')
        }
        icon={<AppIcon name="create_new_folder" size="md" />}
        iconVariant="blue"
        size="md"
        disableClose={submitting}
        footer={
          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 w-full">
            <button
              type="button"
              onClick={() => setIsSubcategoryModalOpen(false)}
              disabled={submitting}
              className="ui-btn-secondary w-full sm:w-auto justify-center min-h-[42px]"
            >
              {t('expenses.buttons.cancel')}
            </button>
            <button
              type="submit"
              form="expense-subcategory-form"
              disabled={submitting}
              className="ui-btn-primary w-full sm:w-auto justify-center min-h-[42px]"
            >
              {submitting
                ? t('expenses.buttons.submitting')
                : editingSubcategory
                  ? t('expenses.buttons.saveChanges')
                  : t('expenses.buttons.submit')}
            </button>
          </div>
        }
      >
        <form
          id="expense-subcategory-form"
          onSubmit={handleSubmitSubcategory}
          className="flex flex-col gap-4"
        >
          <div className="flex flex-col gap-1.5">
            <label className="font-label text-label-md font-semibold text-light-on-surface">
              {t('expenses.fields.parentCategory')} <span className="text-light-error">*</span>
            </label>
            <SearchableSelect
              options={categoryFormOptions}
              value={subcategoryForm.categoryId}
              onChange={(val) => setSubcategoryForm((p) => ({ ...p, categoryId: val }))}
              placeholder={t('expenses.placeholders.selectCategory')}
              disabled={Boolean(editingSubcategory)}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="font-label text-label-md font-semibold text-light-on-surface">
              {t('expenses.fields.subcategoryName')} <span className="text-light-error">*</span>
            </label>
            <input
              type="text"
              required
              className="ui-input min-h-[42px]"
              placeholder={t('expenses.placeholders.subcategoryName')}
              value={subcategoryForm.name}
              onChange={(e) => setSubcategoryForm((p) => ({ ...p, name: e.target.value }))}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="font-label text-label-md font-semibold text-light-on-surface">
              {t('expenses.fields.subcategoryDescription')}
            </label>
            <textarea
              rows={3}
              className="ui-textarea"
              placeholder={t('expenses.placeholders.subcategoryDescription')}
              value={subcategoryForm.description}
              onChange={(e) => setSubcategoryForm((p) => ({ ...p, description: e.target.value }))}
            />
          </div>
        </form>
      </ModalShell>

      {/* Delete Subcategory Modal */}
      <DeleteConfirmationModal
        isOpen={Boolean(deletingSubcategory)}
        onClose={() => !submitting && setDeletingSubcategory(null)}
        onConfirm={handleConfirmDeleteSubcategory}
        title={t('expenses.deleteModal.titleSubcategory')}
        entityName={deletingSubcategory?.name}
        message={t('expenses.deleteModal.msgSubcategory')}
        confirmText={t('expenses.deleteModal.confirm')}
        cancelText={t('expenses.deleteModal.cancel')}
        loading={submitting}
        isBlocked={Boolean(deletingSubcategory && (deletingSubcategory._count?.expenses || 0) > 0)}
        blockedMessage={
          deletingSubcategory
            ? t('common.deleteBlocked.expenseSubcategory', {
                name: deletingSubcategory.name,
                count: deletingSubcategory._count?.expenses || 0,
              })
            : undefined
        }
        dependencies={
          deletingSubcategory && (deletingSubcategory._count?.expenses || 0) > 0
            ? [
                {
                  label: t('common.deleteBlocked.expensesDepLabel'),
                  count: deletingSubcategory._count?.expenses || 0,
                },
              ]
            : undefined
        }
      />

      {/* View Expense Modal */}
      <ViewExpenseModal
        expense={viewingExpense}
        isOpen={Boolean(viewingExpense)}
        onClose={() => setViewingExpense(null)}
        onEdit={(exp) => handleOpenEditExpense(exp)}
        onDelete={(exp) => setDeletingExpense(exp)}
        isTenantAdmin={isTenantAdmin}
      />
    </div>
  );
};
