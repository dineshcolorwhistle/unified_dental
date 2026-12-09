import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import api from '../../services/api';
import { useAuth } from '../../core/context/AuthContext';
import { useToast } from '../../core/context/ToastContext';
import { SearchableSelect, SearchableSelectOption } from '../../components/common/SearchableSelect';
import { Tooltip } from '../../components/common/Tooltip';
import { DeleteConfirmationModal } from '../../components/common/DeleteConfirmationModal';
import {
  ActionWellButton,
  AlertBanner,
  AppIcon,
  DataTableShell,
  IconWell,
  KpiStatCard,
  ModalShell,
  PageHeader,
  StageBadge,
  TableFilterBar,
} from '../../components/ui';
import {
  MessageSquare,
  Plus,
  Building2,
  Trash2,
  Edit2,
  Sparkles,
  Eye,
} from 'lucide-react';
import {
  clinicWhatsappTemplateService,
  ClinicWhatsappTemplateItem,
  WhatsappTemplateStatus,
} from '../../services/clinicWhatsappTemplateService';

interface PlaceholderItem {
  key: string;
  tag: string;
  label: string;
  description: string;
  sample: string;
}

const PLACEHOLDERS: PlaceholderItem[] = [
  {
    key: 'patient_name',
    tag: '{patient_name}',
    label: 'Patient Name',
    description: 'Patient full name',
    sample: 'John Doe',
  },
  {
    key: 'site_name',
    tag: '{site_name}',
    label: 'Site Name',
    description: 'Clinic / Practice name',
    sample: 'Smile Care Dental Clinic',
  },
  {
    key: 'phone',
    tag: '{phone}',
    label: 'Phone',
    description: 'Clinic contact phone number',
    sample: '+52 55 1234 5678',
  },
];

export const ClinicWhatsappTemplatesPage: React.FC = () => {
  const { t } = useTranslation();
  const { user, isTenantAdmin } = useAuth();
  const { toast } = useToast();

  const [templates, setTemplates] = useState<ClinicWhatsappTemplateItem[]>([]);
  const [branches, setBranches] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | WhatsappTemplateStatus>('ALL');
  const [selectedBranchFilter, setSelectedBranchFilter] = useState(
    isTenantAdmin ? 'all' : user?.activeBranchId || '',
  );

  // Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Modal & Form States
  const [showModal, setShowModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [editingItem, setEditingItem] = useState<ClinicWhatsappTemplateItem | null>(null);
  const [deletingItem, setDeletingItem] = useState<ClinicWhatsappTemplateItem | null>(null);
  const [previewTemplate, setPreviewTemplate] = useState<ClinicWhatsappTemplateItem | null>(null);

  const [formData, setFormData] = useState<{
    name: string;
    description: string;
    status: WhatsappTemplateStatus;
    branchId: string;
  }>({
    name: '',
    description: '',
    status: 'ACTIVE',
    branchId: '',
  });

  const [formErrors, setFormErrors] = useState<{ [key: string]: string }>({});
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const fetchBranches = async () => {
      try {
        const res = await api.get('/branches', { params: { moduleKey: 'CLINIC' } });
        const list = Array.isArray(res.data) ? res.data : res.data?.data || [];
        const activeBranches = list.filter((b: any) => b.status === 'ACTIVE');
        setBranches(activeBranches);
        if (activeBranches.length > 0 && !selectedBranchFilter) {
          const initBranch = isTenantAdmin ? 'all' : user?.activeBranchId || activeBranches[0].id;
          setSelectedBranchFilter(initBranch);
        }
      } catch (err) {
        console.error('Failed to load clinic branches', err);
      }
    };

    fetchBranches();
  }, [isTenantAdmin, user?.activeBranchId, selectedBranchFilter]);

  const fetchTemplates = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const activeBranch = isTenantAdmin
        ? selectedBranchFilter
        : selectedBranchFilter || user?.activeBranchId || branches[0]?.id;
      const params: any = {};
      if (activeBranch && activeBranch !== 'all') {
        params.branchId = activeBranch;
      }
      if (statusFilter !== 'ALL') {
        params.status = statusFilter;
      }
      if (search.trim()) {
        params.search = search.trim();
      }

      const list = await clinicWhatsappTemplateService.getAll(params);
      setTemplates(list);
    } catch (err: any) {
      console.error('Failed to fetch WhatsApp templates', err);
      toast.error(
        err?.response?.data?.message ||
          t('clinicWhatsapp.alerts.loadFailed', 'Failed to load clinic WhatsApp templates'),
      );
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    fetchTemplates();
  }, [selectedBranchFilter, statusFilter]);

  const branchFilterOptions: SearchableSelectOption[] = useMemo(() => {
    const opts: SearchableSelectOption[] = [
      { value: 'all', label: t('common.allBranches', 'All Branches') },
    ];
    branches.forEach((b) => {
      opts.push({ value: b.id, label: b.name });
    });
    return opts;
  }, [branches, t]);

  const branchFormOptions: SearchableSelectOption[] = useMemo(() => {
    return branches.map((b) => ({ value: b.id, label: b.name }));
  }, [branches]);

  const statusFilterOptions: SearchableSelectOption[] = useMemo(
    () => [
      { value: 'ALL', label: t('common.allStatuses', 'All Statuses') },
      { value: 'ACTIVE', label: t('common.active', 'Active') },
      { value: 'INACTIVE', label: t('common.inactive', 'Inactive') },
    ],
    [t],
  );

  const statusFormOptions: SearchableSelectOption[] = useMemo(
    () => [
      { value: 'ACTIVE', label: t('common.active', 'Active') },
      { value: 'INACTIVE', label: t('common.inactive', 'Inactive') },
    ],
    [t],
  );

  const handleInsertPlaceholder = (tag: string) => {
    const textarea = textareaRef.current;
    if (!textarea) {
      setFormData((prev) => ({
        ...prev,
        description: prev.description ? `${prev.description} ${tag}` : tag,
      }));
      return;
    }

    const start = textarea.selectionStart ?? formData.description.length;
    const end = textarea.selectionEnd ?? formData.description.length;
    const current = formData.description;
    const nextDesc = current.substring(0, start) + tag + current.substring(end);

    setFormData((prev) => ({ ...prev, description: nextDesc }));

    setTimeout(() => {
      textarea.focus();
      const newPos = start + tag.length;
      textarea.setSelectionRange(newPos, newPos);
    }, 0);
  };

  const handleOpenCreateModal = () => {
    setEditingItem(null);
    setFormData({
      name: '',
      description: '',
      status: 'ACTIVE',
      branchId: selectedBranchFilter !== 'all' ? selectedBranchFilter : branches[0]?.id || '',
    });
    setFormErrors({});
    setShowModal(true);
  };

  const handleOpenEditModal = (item: ClinicWhatsappTemplateItem) => {
    setEditingItem(item);
    setFormData({
      name: item.name,
      description: item.message,
      status: item.status,
      branchId: item.branchId || branches[0]?.id || '',
    });
    setFormErrors({});
    setShowModal(true);
  };

  const validateForm = () => {
    const errors: { [key: string]: string } = {};
    if (!formData.name.trim()) {
      errors.name = t('clinicWhatsapp.validation.nameRequired', 'Template name is required.');
    }
    if (!formData.description.trim()) {
      errors.description = t(
        'clinicWhatsapp.validation.descRequired',
        'Template message/description is required.',
      );
    }
    setFormErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateForm()) return;

    setSubmitting(true);
    try {
      if (editingItem) {
        await clinicWhatsappTemplateService.update(editingItem.id, {
          name: formData.name.trim(),
          message: formData.description.trim(),
          status: formData.status,
          branchId: formData.branchId || undefined,
        });
        toast.success(
          t('clinicWhatsapp.alerts.updateSuccess', 'WhatsApp template updated successfully.'),
        );
      } else {
        await clinicWhatsappTemplateService.create({
          name: formData.name.trim(),
          message: formData.description.trim(),
          status: formData.status,
          branchId: formData.branchId || undefined,
        });
        toast.success(
          t('clinicWhatsapp.alerts.createSuccess', 'WhatsApp template created successfully.'),
        );
      }
      setShowModal(false);
      fetchTemplates(true);
    } catch (err: any) {
      console.error('Failed to save WhatsApp template', err);
      const msg =
        err?.response?.data?.message ||
        t('clinicWhatsapp.alerts.saveFailed', 'Failed to save WhatsApp template.');
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deletingItem) return;
    setSubmitting(true);
    try {
      await clinicWhatsappTemplateService.delete(deletingItem.id);
      toast.success(
        t('clinicWhatsapp.alerts.deleteSuccess', 'WhatsApp template removed successfully.'),
      );
      setDeletingItem(null);
      fetchTemplates(true);
    } finally {
      setSubmitting(false);
    }
  };

  const renderResolvedPreview = (msg: string) => {
    let out = msg;
    PLACEHOLDERS.forEach((p) => {
      out = out.split(p.tag).join(p.sample);
    });
    return out;
  };

  const filteredTemplates = useMemo(() => {
    return templates.filter((item) => {
      if (statusFilter !== 'ALL' && item.status !== statusFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          item.name.toLowerCase().includes(q) ||
          item.message.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [templates, search, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredTemplates.length / pageSize));
  const paginatedTemplates = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredTemplates.slice(start, start + pageSize);
  }, [filteredTemplates, currentPage, pageSize]);

  const stats = useMemo(() => {
    const total = templates.length;
    const active = templates.filter((tpl) => tpl.status === 'ACTIVE').length;
    const inactive = templates.filter((tpl) => tpl.status === 'INACTIVE').length;
    return { total, active, inactive };
  }, [templates]);

  const renderStatusBadge = (status: WhatsappTemplateStatus) => (
    <StageBadge variant={status === 'ACTIVE' ? 'emerald' : 'rose'} size="sm" showDot>
      {status === 'ACTIVE' ? t('common.active', 'Active') : t('common.inactive', 'Inactive')}
    </StageBadge>
  );

  const renderRowActions = (item: ClinicWhatsappTemplateItem, isMobile = false) => {
    const dim = isMobile ? '!min-h-[40px] !min-w-[40px]' : '';
    return (
      <div className="inline-flex items-center justify-end gap-1.5">
        <Tooltip content={t('clinicWhatsapp.preview', 'Live Preview')}>
          <ActionWellButton
            icon={<Eye size={14} />}
            variant="emerald"
            label={t('clinicWhatsapp.preview', 'Live Preview')}
            onClick={() => setPreviewTemplate(item)}
            className={dim}
          />
        </Tooltip>

        {!isTenantAdmin && (
          <Tooltip content={t('common.edit', 'Edit')}>
            <ActionWellButton
              icon={<Edit2 size={14} />}
              variant="slate"
              label={t('common.edit', 'Edit')}
              onClick={() => handleOpenEditModal(item)}
              className={dim}
            />
          </Tooltip>
        )}

        {isTenantAdmin && (
          <Tooltip content={t('common.delete', 'Delete')}>
            <ActionWellButton
              icon={<Trash2 size={14} />}
              variant="rose"
              label={t('common.delete', 'Delete')}
              onClick={() => setDeletingItem(item)}
              className={dim}
            />
          </Tooltip>
        )}
      </div>
    );
  };

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title={t('clinicWhatsapp.title', 'WhatsApp Template')}
        subtitle={t(
          'clinicWhatsapp.subtitle',
          'Configure automated messaging templates with dynamic placeholders for patients',
        )}
        leadingIcon={<IconWell icon="chat" variant="emerald" size="lg" />}
        onRefresh={fetchTemplates}
        refreshing={loading}
        elevated
        actions={
          !isTenantAdmin ? (
            <button
              type="button"
              className="ui-btn-primary w-full sm:w-auto"
              onClick={handleOpenCreateModal}
            >
              <Plus size={16} />
              <span>{t('clinicWhatsapp.addBtn', 'Add Template')}</span>
            </button>
          ) : undefined
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <KpiStatCard
          label={t('clinicWhatsapp.title', 'WhatsApp Template')}
          value={stats.total}
          icon="chat"
          variant="emerald"
          onClick={() => {
            setStatusFilter('ALL');
            setCurrentPage(1);
          }}
        />
        <KpiStatCard
          label={t('common.active', 'Active')}
          value={stats.active}
          icon="check_circle"
          variant="blue"
          onClick={() => {
            setStatusFilter('ACTIVE');
            setCurrentPage(1);
          }}
        />
        <KpiStatCard
          label={t('common.inactive', 'Inactive')}
          value={stats.inactive}
          icon="cancel"
          variant="rose"
          onClick={() => {
            setStatusFilter('INACTIVE');
            setCurrentPage(1);
          }}
        />
      </div>

      <TableFilterBar
        searchValue={search}
        onSearchChange={(val) => {
          setSearch(val);
          setCurrentPage(1);
        }}
        searchPlaceholder={t(
          'clinicWhatsapp.searchPlaceholder',
          'Search template by name or description...',
        )}
        dropdownFilters={
          <>
            {branches.length > 1 && (
              <div className="w-full sm:w-[220px]">
                <SearchableSelect
                  options={branchFilterOptions}
                  value={selectedBranchFilter}
                  onChange={(val) => {
                    setSelectedBranchFilter(val);
                    setCurrentPage(1);
                  }}
                  icon={<Building2 size={15} />}
                  placeholder={t('common.selectBranch', 'Filter Branch')}
                />
              </div>
            )}
            <div className="w-full sm:w-[190px]">
              <SearchableSelect
                options={statusFilterOptions}
                value={statusFilter}
                onChange={(val) => {
                  setStatusFilter(val as any);
                  setCurrentPage(1);
                }}
                placeholder={t('common.status', 'Status')}
              />
            </div>
          </>
        }
      />

      <DataTableShell
        loading={loading}
        isEmpty={!loading && paginatedTemplates.length === 0}
        emptyState={{
          icon: 'chat',
          title: t('clinicWhatsapp.noRecords', 'No WhatsApp templates found'),
          description: search
            ? t('clinicWhatsapp.empty.searchDesc', 'No templates matched your search criteria.')
            : t(
                'clinicWhatsapp.noRecordsDesc',
                'Create your first automated WhatsApp template using the button above.',
              ),
          action:
            !isTenantAdmin && !search ? (
              <button
                type="button"
                className="ui-btn-primary"
                onClick={handleOpenCreateModal}
              >
                <Plus size={16} />
                <span>{t('clinicWhatsapp.addBtn', 'Add Template')}</span>
              </button>
            ) : undefined,
        }}
        pagination={
          filteredTemplates.length > 0
            ? {
                currentPage,
                totalPages,
                totalItems: filteredTemplates.length,
                pageSize,
                pageSizeOptions: [10, 25, 50, 100],
                onPageChange: setCurrentPage,
                onPageSizeChange: (size) => {
                  setPageSize(size);
                  setCurrentPage(1);
                },
              }
            : undefined
        }
        mobileCards={paginatedTemplates.map((item) => (
          <div key={item.id} className="p-4 space-y-3 bg-light-surface">
            <div className="flex items-start justify-between gap-2.5">
              <div className="flex items-center gap-3 min-w-0">
                <IconWell icon={<MessageSquare size={16} />} variant="emerald" size="sm" />
                <span className="font-body text-body-md font-semibold text-light-on-surface truncate">
                  {item.name}
                </span>
              </div>
              {renderStatusBadge(item.status)}
            </div>

            <p className="font-body text-body-sm text-light-on-surface-variant leading-relaxed line-clamp-3">
              {item.message}
            </p>

            <div className="pt-2.5 border-t border-hairline-border flex items-center justify-between gap-2">
              {branches.length > 1 ? (
                <StageBadge variant="slate" size="sm">
                  <Building2 size={12} className="shrink-0" />
                  <span>{item.branch?.name || t('common.allBranches', 'All Branches')}</span>
                </StageBadge>
              ) : (
                <span />
              )}
              {renderRowActions(item, true)}
            </div>
          </div>
        ))}
      >
        <table className="w-full min-w-[740px] border-collapse text-left">
          <thead>
            <tr className="bg-slate-well border-b border-hairline-border">
              <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                {t('clinicWhatsapp.fields.name', 'Template Name')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                {t('clinicWhatsapp.fields.description', 'Description (Message)')}
              </th>
              {branches.length > 1 && (
                <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                  {t('clinicWhatsapp.fields.branch', 'Branch')}
                </th>
              )}
              <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant text-center">
                {t('common.status', 'Status')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant text-right">
                {t('common.actions', 'Actions')}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-hairline-border">
            {paginatedTemplates.map((item) => (
              <tr
                key={item.id}
                className="hover:bg-slate-well/60 transition-colors duration-state-change"
              >
                <td className="px-4 py-3">
                  <div className="flex items-center gap-2.5">
                    <IconWell icon={<MessageSquare size={15} />} variant="emerald" size="sm" />
                    <span className="font-body text-body-md font-semibold text-light-on-surface">
                      {item.name}
                    </span>
                  </div>
                </td>
                <td className="px-4 py-3 max-w-[420px]">
                  <p className="font-body text-body-sm text-light-on-surface-variant line-clamp-2 leading-relaxed">
                    {item.message}
                  </p>
                </td>
                {branches.length > 1 && (
                  <td className="px-4 py-3">
                    <span className="inline-flex items-center gap-1.5 font-body text-body-sm text-light-on-surface">
                      <Building2 size={14} className="text-light-primary shrink-0" />
                      <span>{item.branch?.name || t('common.allBranches', 'All Branches')}</span>
                    </span>
                  </td>
                )}
                <td className="px-4 py-3 text-center">{renderStatusBadge(item.status)}</td>
                <td className="px-4 py-3 text-right">{renderRowActions(item)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </DataTableShell>

      {/* CREATE / EDIT MODAL */}
      <ModalShell
        isOpen={showModal}
        onClose={() => !submitting && setShowModal(false)}
        disableClose={submitting}
        size="md"
        zIndex={1070}
        icon={<MessageSquare size={18} />}
        iconVariant="emerald"
        title={
          editingItem
            ? t('clinicWhatsapp.modal.editTitle', 'Edit WhatsApp Template')
            : t('clinicWhatsapp.modal.createTitle', 'Add WhatsApp Template')
        }
        subtitle={t(
          'clinicWhatsapp.modal.subtitle',
          'Configure template name, body message, and placeholders',
        )}
        footer={
          <>
            <button
              type="button"
              className="ui-btn-secondary w-full sm:w-auto"
              onClick={() => setShowModal(false)}
              disabled={submitting}
            >
              {t('common.cancel', 'Cancel')}
            </button>
            <button
              type="submit"
              form="clinic-wa-template-form"
              className="ui-btn-primary w-full sm:w-auto"
              disabled={submitting}
            >
              {submitting && (
                <AppIcon name="progress_activity" size="sm" className="animate-spin" />
              )}
              <span>
                {editingItem
                  ? t('common.saveChanges', 'Save Changes')
                  : t('clinicWhatsapp.modal.createBtn', 'Create Template')}
              </span>
            </button>
          </>
        }
      >
        <form id="clinic-wa-template-form" onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label className="block font-label text-label-md font-semibold text-light-on-surface">
              {t('clinicWhatsapp.fields.name', 'Template Name')}{' '}
              <span className="text-light-error">*</span>
            </label>
            <input
              type="text"
              className={`ui-input ${formErrors.name ? 'border-light-error' : ''}`}
              value={formData.name}
              onChange={(e) => {
                setFormData({ ...formData, name: e.target.value });
                if (formErrors.name) setFormErrors({ ...formErrors, name: '' });
              }}
              placeholder={t(
                'clinicWhatsapp.fields.namePlaceholder',
                'e.g., Appointment Confirmation, Reminder, Follow-up',
              )}
              autoFocus
              required
            />
            {formErrors.name && (
              <p className="font-body text-label-md text-light-error">{formErrors.name}</p>
            )}
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="font-label text-label-md font-semibold text-light-on-surface">
                {t('clinicWhatsapp.fields.description', 'Description (Message)')}{' '}
                <span className="text-light-error">*</span>
              </label>
              <span className="inline-flex items-center gap-1 font-body text-label-md text-light-on-surface-variant">
                <Sparkles size={12} className="text-warning" />
                <span>{t('clinicWhatsapp.clickToInsert', 'Click tags to insert')}</span>
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 p-2 rounded-md border border-hairline-border bg-light-surface-container-low">
              <span className="font-label text-label-sm font-semibold text-light-on-surface-variant mr-1">
                {t('clinicWhatsapp.tags', 'Tags:')}
              </span>
              {PLACEHOLDERS.map((p) => (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => handleInsertPlaceholder(p.tag)}
                  title={`${p.label} - ${p.description}`}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-sm border border-stage-emerald-border bg-stage-emerald-bg text-stage-emerald-text font-mono text-[11.5px] font-semibold hover:brightness-95 transition-all"
                >
                  <Plus size={11} />
                  <span>{p.tag}</span>
                </button>
              ))}
            </div>

            <textarea
              ref={textareaRef}
              rows={4}
              className={`ui-textarea resize-y leading-relaxed ${
                formErrors.description ? 'border-light-error' : ''
              }`}
              value={formData.description}
              onChange={(e) => {
                setFormData({ ...formData, description: e.target.value });
                if (formErrors.description) setFormErrors({ ...formErrors, description: '' });
              }}
              placeholder={t(
                'clinicWhatsapp.fields.descPlaceholder',
                'Hello {patient_name}, your appointment at {site_name} is confirmed. If you have questions, please call us at {phone}.',
              )}
              required
            />
            {formErrors.description && (
              <p className="font-body text-label-md text-light-error">{formErrors.description}</p>
            )}
          </div>

          {formData.description.trim() && (
            <AlertBanner
              variant="emerald"
              icon={<Eye size={16} />}
              title={t('clinicWhatsapp.liveSamplePreview', 'Sample Resolved Preview:')}
              message={
                <span className="whitespace-pre-wrap">
                  {renderResolvedPreview(formData.description)}
                </span>
              }
            />
          )}

          {branches.length > 1 && (
            <div className="space-y-1.5">
              <label className="block font-label text-label-md font-semibold text-light-on-surface">
                {t('clinicWhatsapp.fields.branch', 'Clinic Branch')}
              </label>
              <SearchableSelect
                options={branchFormOptions}
                value={formData.branchId}
                onChange={(val) => setFormData({ ...formData, branchId: val })}
                placeholder={t('common.selectBranch', 'Select Branch')}
                icon={<Building2 size={15} />}
              />
            </div>
          )}

          <div className="space-y-1.5">
            <label className="block font-label text-label-md font-semibold text-light-on-surface">
              {t('common.status', 'Status')}
            </label>
            <SearchableSelect
              options={statusFormOptions}
              value={formData.status}
              onChange={(val) =>
                setFormData({ ...formData, status: val as WhatsappTemplateStatus })
              }
              placeholder={t('common.selectStatus', 'Select Status')}
            />
          </div>
        </form>
      </ModalShell>

      {/* LIVE PREVIEW MODAL */}
      <ModalShell
        isOpen={Boolean(previewTemplate)}
        onClose={() => setPreviewTemplate(null)}
        size="md"
        zIndex={1075}
        icon={<MessageSquare size={18} />}
        iconVariant="emerald"
        title={previewTemplate?.name || ''}
        footer={
          <button
            type="button"
            className="ui-btn-primary w-full sm:w-auto"
            onClick={() => setPreviewTemplate(null)}
          >
            {t('common.close', 'Close')}
          </button>
        }
      >
        {previewTemplate && (
          <div className="space-y-4">
            <AlertBanner
              variant="emerald"
              icon={<MessageSquare size={16} />}
              title={t('clinicWhatsapp.sampleWhatsappMessage', 'WhatsApp Preview')}
              message={
                <span className="whitespace-pre-wrap text-body-md">
                  {renderResolvedPreview(previewTemplate.message)}
                </span>
              }
            />

            <div className="space-y-1.5">
              <span className="block font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                {t('clinicWhatsapp.templateRaw', 'Raw Template:')}
              </span>
              <pre className="m-0 p-3 rounded-lg bg-light-surface-container-low border border-hairline-border font-mono text-body-sm text-light-on-surface whitespace-pre-wrap">
                {previewTemplate.message}
              </pre>
            </div>
          </div>
        )}
      </ModalShell>

      {/* DELETE CONFIRMATION MODAL */}
      <DeleteConfirmationModal
        isOpen={Boolean(deletingItem)}
        onClose={() => !submitting && setDeletingItem(null)}
        onConfirm={handleDeleteConfirm}
        title={t('clinicWhatsapp.deleteModal.title', 'Delete WhatsApp Template')}
        entityName={deletingItem?.name}
        message={t(
          'clinicWhatsapp.deleteModal.confirmPrompt',
          'Are you sure you want to permanently delete "{{name}}"?',
          { name: deletingItem?.name || '' },
        )}
        warning={t('clinicWhatsapp.deleteModal.warning', 'This action cannot be undone.')}
        confirmText={t('common.delete', 'Delete')}
        loading={submitting}
        zIndex={1080}
      />
    </div>
  );
};

export default ClinicWhatsappTemplatesPage;
