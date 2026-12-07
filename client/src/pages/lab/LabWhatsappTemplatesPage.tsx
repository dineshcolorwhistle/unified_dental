import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import api from '../../services/api';
import { useAuth } from '../../core/context/AuthContext';
import { useToast } from '../../core/context/ToastContext';
import { SearchableSelect, SearchableSelectOption } from '../../components/common/SearchableSelect';
import { DeleteConfirmationModal } from '../../components/common/DeleteConfirmationModal';
import {
  ActionWellButton,
  BentoCard,
  DataTableShell,
  IconWell,
  KpiStatCard,
  ModalShell,
  PageHeader,
  StageBadge,
  TableFilterBar,
  type StageFilterOption,
} from '../../components/ui';
import { formatDate } from '../../core/utils/dateUtils';
import {
  Building2,
  Calendar,
  CheckCircle2,
  Clipboard,
  Copy,
  Edit2,
  Eye,
  EyeOff,
  MessageSquare,
  Plus,
  Save,
  Trash2,
  User as UserIcon,
  X,
  XCircle,
} from 'lucide-react';
import {
  whatsappTemplateService,
  WhatsappTemplateItem,
  WhatsappTemplateStatus,
} from '../../services/whatsappTemplateService';

interface PlaceholderTagConfig {
  key: string;
  tagKey: string;
  defaultTag: string;
  hintKey: string;
  defaultHint: string;
}

const PLACEHOLDER_CONFIGS: PlaceholderTagConfig[] = [
  {
    key: 'doctorName',
    tagKey: 'labWhatsappTemplates.placeholders.doctorName',
    defaultTag: '{doctor_name}',
    hintKey: 'labWhatsappTemplates.placeholders.doctorNameHint',
    defaultHint: 'Doctor Name',
  },
  {
    key: 'workorderNumber',
    tagKey: 'labWhatsappTemplates.placeholders.workorderNumber',
    defaultTag: '{workorder_number}',
    hintKey: 'labWhatsappTemplates.placeholders.workorderNumberHint',
    defaultHint: 'Work Order Number',
  },
  {
    key: 'folioNumber',
    tagKey: 'labWhatsappTemplates.placeholders.folioNumber',
    defaultTag: '{folio_number}',
    hintKey: 'labWhatsappTemplates.placeholders.folioNumberHint',
    defaultHint: 'Folio Number',
  },
  {
    key: 'boxNumber',
    tagKey: 'labWhatsappTemplates.placeholders.boxNumber',
    defaultTag: '{boxnumber}',
    hintKey: 'labWhatsappTemplates.placeholders.boxNumberHint',
    defaultHint: 'Box Number',
  },
  {
    key: 'verificationLink',
    tagKey: 'labWhatsappTemplates.placeholders.verificationLink',
    defaultTag: '{verification_link}',
    hintKey: 'labWhatsappTemplates.placeholders.verificationLinkHint',
    defaultHint: 'Verification Link',
  },
];

const ALL_SUPPORTED_PLACEHOLDERS = [
  '{doctor_name}',
  '{nombre_doctor}',
  '{workorder_number}',
  '{numero_orden_trabajo}',
  '{numero_orden}',
  '{folio_number}',
  '{numero_folio}',
  '{boxnumber}',
  '{numero_caja}',
  '{caja}',
  '{verification_link}',
  '{enlace_verificacion}',
  '{link_verificacion}',
];

type TemplateStatusFilter = 'ALL' | WhatsappTemplateStatus;

export const LabWhatsappTemplatesPage: React.FC = () => {
  const { t, i18n } = useTranslation();
  const { isTenantAdmin } = useAuth();
  const { toast } = useToast();

  const [templates, setTemplates] = useState<WhatsappTemplateItem[]>([]);
  const [branches, setBranches] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<TemplateStatusFilter>('ALL');
  const [selectedBranchFilter, setSelectedBranchFilter] = useState<string>('all');

  // Form & View State
  const [showFormCard, setShowFormCard] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState<WhatsappTemplateItem | null>(null);
  const [viewingTemplate, setViewingTemplate] = useState<WhatsappTemplateItem | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [showPreview, setShowPreview] = useState(true);

  // Form fields
  const [formData, setFormData] = useState<{
    name: string;
    status: WhatsappTemplateStatus;
    message: string;
    branchId: string;
  }>({
    name: '',
    status: 'ACTIVE',
    message: '',
    branchId: '',
  });
  const [formErrors, setFormErrors] = useState<{ [key: string]: string }>({});

  // Delete modal state (Tenant Admin only)
  const [deletingTemplate, setDeletingTemplate] = useState<WhatsappTemplateItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const formCardRef = useRef<HTMLDivElement | null>(null);

  // Fetch branches (for Tenant Admin)
  useEffect(() => {
    const fetchBranches = async () => {
      try {
        const res = await api.get('/branches', { params: { moduleKey: 'LAB' } });
        const list = Array.isArray(res.data) ? res.data : res.data?.data || [];
        setBranches(list);
      } catch (err) {
        console.error('Failed to load branches', err);
      }
    };

    fetchBranches();
  }, []);

  // Fetch Templates
  const fetchTemplates = async () => {
    setLoading(true);
    try {
      const params: any = {};
      if (isTenantAdmin && selectedBranchFilter && selectedBranchFilter !== 'all') {
        params.branchId = selectedBranchFilter;
      }
      if (statusFilter !== 'ALL') {
        params.status = statusFilter;
      }
      if (search.trim()) {
        params.search = search.trim();
      }

      const list = await whatsappTemplateService.getAll(params);
      setTemplates(list);
    } catch (err: any) {
      console.error('Failed to fetch WhatsApp templates', err);
      toast.error(
        err?.response?.data?.message ||
          t('labWhatsappTemplates.alerts.loadFailed', 'Failed to load WhatsApp templates'),
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchTemplates();
  }, [selectedBranchFilter, statusFilter]);

  // Branch Options for Select
  const branchOptions: SearchableSelectOption[] = useMemo(() => {
    const options: SearchableSelectOption[] = [
      { value: 'all', label: t('labWhatsappTemplates.allBranches', 'All Branches') },
    ];
    branches.forEach((b) => {
      options.push({ value: b.id, label: b.name });
    });
    return options;
  }, [branches, t]);

  const modalBranchOptions: SearchableSelectOption[] = useMemo(
    () => branches.map((b) => ({ value: b.id, label: b.name })),
    [branches],
  );

  const statusFormOptions: SearchableSelectOption[] = useMemo(
    () => [
      { value: 'ACTIVE', label: t('labWhatsappTemplates.active', 'Active') },
      { value: 'INACTIVE', label: t('labWhatsappTemplates.inactive', 'Inactive') },
    ],
    [t],
  );

  // Open Create Form
  const handleOpenCreateForm = () => {
    setEditingTemplate(null);
    setFormData({
      name: '',
      status: 'ACTIVE',
      message: '',
      branchId: branches[0]?.id || '',
    });
    setFormErrors({});
    setShowFormCard(true);
    setTimeout(() => {
      formCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 100);
  };

  // Open Edit Form
  const handleOpenEditForm = (item: WhatsappTemplateItem) => {
    setEditingTemplate(item);
    setFormData({
      name: item.name,
      status: item.status,
      message: item.message,
      branchId: item.branchId || branches[0]?.id || '',
    });
    setFormErrors({});
    setShowFormCard(true);
    setTimeout(() => {
      formCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 100);
  };

  // Active localized placeholders for insertion
  const activePlaceholders = useMemo(() => {
    return PLACEHOLDER_CONFIGS.map((cfg) => ({
      tag: t(cfg.tagKey, cfg.defaultTag),
      hint: t(cfg.hintKey, cfg.defaultHint),
    }));
  }, [t]);

  // Duplicate Template
  const handleDuplicate = (item: WhatsappTemplateItem) => {
    setEditingTemplate(null);
    setFormData({
      name: `${item.name} (${t('labWhatsappTemplates.copySuffix', 'Copy')})`,
      status: item.status,
      message: item.message,
      branchId: item.branchId || branches[0]?.id || '',
    });
    setFormErrors({});
    setShowFormCard(true);
    setTimeout(() => {
      formCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 100);
  };

  // Cancel Form
  const handleCancelForm = () => {
    setShowFormCard(false);
    setEditingTemplate(null);
    setFormErrors({});
  };

  // Insert placeholder tag at cursor location in textarea
  const handleInsertPlaceholder = (placeholderTag: string) => {
    const textarea = textareaRef.current;
    if (!textarea) {
      setFormData((prev) => ({
        ...prev,
        message: prev.message ? `${prev.message} ${placeholderTag}` : placeholderTag,
      }));
      return;
    }

    const start = textarea.selectionStart ?? formData.message.length;
    const end = textarea.selectionEnd ?? formData.message.length;
    const current = formData.message;
    const nextMessage = current.substring(0, start) + placeholderTag + current.substring(end);

    setFormData((prev) => ({ ...prev, message: nextMessage }));

    setTimeout(() => {
      textarea.focus();
      textarea.setSelectionRange(start + placeholderTag.length, start + placeholderTag.length);
    }, 0);
  };

  // Form Validation
  const validateForm = () => {
    const errors: { [key: string]: string } = {};
    if (!formData.name.trim()) {
      errors.name = t('labWhatsappTemplates.errors.nameRequired', 'Template name is required');
    }
    if (!formData.message.trim()) {
      errors.message = t('labWhatsappTemplates.errors.messageRequired', 'Message body is required');
    }
    setFormErrors(errors);
    return Object.keys(errors).length === 0;
  };

  // Handle Form Submit
  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateForm()) return;

    setSubmitting(true);
    try {
      const payload: any = {
        name: formData.name.trim(),
        status: formData.status,
        message: formData.message.trim(),
      };
      if (isTenantAdmin && formData.branchId) {
        payload.branchId = formData.branchId;
      }

      if (editingTemplate) {
        await whatsappTemplateService.update(editingTemplate.id, payload);
        toast.success(
          t('labWhatsappTemplates.alerts.updateSuccess', {
            name: formData.name,
            defaultValue: `WhatsApp template "${formData.name}" updated successfully`,
          }),
        );
      } else {
        await whatsappTemplateService.create(payload);
        toast.success(
          t('labWhatsappTemplates.alerts.createSuccess', {
            name: formData.name,
            defaultValue: `WhatsApp template "${formData.name}" created successfully`,
          }),
        );
      }

      setShowFormCard(false);
      setEditingTemplate(null);
      fetchTemplates();
    } catch (err: any) {
      console.error('Template save failed', err);
      toast.error(
        err?.response?.data?.message ||
          (editingTemplate
            ? t('labWhatsappTemplates.alerts.updateFailed', 'Failed to update WhatsApp template')
            : t('labWhatsappTemplates.alerts.createFailed', 'Failed to create WhatsApp template')),
      );
    } finally {
      setSubmitting(false);
    }
  };

  // Handle Delete (Tenant Admin Only)
  const handleDeleteConfirm = async () => {
    if (!deletingTemplate) return;
    setDeleting(true);
    try {
      await whatsappTemplateService.delete(deletingTemplate.id);
      toast.success(
        t('labWhatsappTemplates.alerts.deleteSuccess', {
          name: deletingTemplate.name,
          defaultValue: `WhatsApp template "${deletingTemplate.name}" deleted successfully`,
        }),
      );
      setDeletingTemplate(null);
      fetchTemplates();
    } finally {
      setDeleting(false);
    }
  };

  // Copy message to clipboard
  const handleCopyMessage = (text: string) => {
    navigator.clipboard.writeText(text);
    toast.success(
      t('labWhatsappTemplates.viewModal.messageCopied', 'Message copied to clipboard'),
    );
  };

  // Stats & Filtered list
  const activeCount = useMemo(
    () => templates.filter((item) => item.status === 'ACTIVE').length,
    [templates],
  );
  const inactiveCount = useMemo(
    () => templates.filter((item) => item.status === 'INACTIVE').length,
    [templates],
  );

  const filteredTemplates = useMemo(() => {
    let result = templates;
    if (search.trim()) {
      const q = search.toLowerCase().trim();
      result = result.filter(
        (item) =>
          item.name.toLowerCase().includes(q) || item.message.toLowerCase().includes(q),
      );
    }
    return result;
  }, [templates, search]);

  const totalPages = Math.ceil(filteredTemplates.length / pageSize) || 1;
  const paginatedTemplates = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredTemplates.slice(start, start + pageSize);
  }, [filteredTemplates, currentPage, pageSize]);

  // Helper to generate live simulated WhatsApp preview
  const getSimulatedPreviewText = (text: string) => {
    if (!text) return '';
    const isEs = i18n.language?.startsWith('es');
    return text
      .replace(/{doctor_name}|{nombre_doctor}/gi, isEs ? 'Dra. Sarah Jenkins' : 'Dr. Sarah Jenkins')
      .replace(/{workorder_number}|{numero_orden_trabajo}|{numero_orden}/gi, 'WO-2026-089')
      .replace(/{folio_number}|{numero_folio}/gi, 'FOL-7841')
      .replace(/{boxnumber}|{numero_caja}|{caja}/gi, isEs ? 'CAJA-04' : 'BOX-04')
      .replace(
        /{verification_link}|{enlace_verificacion}|{link_verificacion}/gi,
        `${window.location.origin}/qr/sample-token`,
      );
  };

  // Helper to highlight placeholder tags in raw message display
  const renderHighlightedMessage = (text: string) => {
    if (!text) return null;
    const parts = text.split(/({[a-zA-Z0-9_áéíóúñÁÉÍÓÚÑ]+})/g);
    return parts.map((part, idx) => {
      const lower = part.toLowerCase();
      if (ALL_SUPPORTED_PLACEHOLDERS.some((p) => p.toLowerCase() === lower)) {
        return (
          <span
            key={idx}
            className="inline-block mx-0.5 px-1.5 py-0.5 rounded-sm bg-stage-blue-bg text-stage-blue-text font-mono font-semibold text-xs border border-stage-blue-border"
          >
            {part}
          </span>
        );
      }
      return part;
    });
  };

  const stageFilterOptions: StageFilterOption<TemplateStatusFilter>[] = [
    { key: 'ALL', label: t('labWhatsappTemplates.allStatuses', 'All Statuses'), variant: 'blue' },
    { key: 'ACTIVE', label: t('labWhatsappTemplates.active', 'Active'), variant: 'emerald' },
    { key: 'INACTIVE', label: t('labWhatsappTemplates.inactive', 'Inactive'), variant: 'slate' },
  ];

  const detectedViewPlaceholders = viewingTemplate
    ? ALL_SUPPORTED_PLACEHOLDERS.filter((p) =>
        viewingTemplate.message.toLowerCase().includes(p.toLowerCase()),
      )
    : [];

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title={t('labWhatsappTemplates.title', 'WhatsApp Templates')}
        subtitle={t(
          'labWhatsappTemplates.description',
          'Design and customize automated WhatsApp notification templates for cases and alerts.',
        )}
        leadingIcon={<IconWell icon="chat" variant="blue" size="lg" iconSize="lg" />}
        onRefresh={fetchTemplates}
        refreshing={loading}
        actions={
          !showFormCard ? (
            <button
              type="button"
              onClick={handleOpenCreateForm}
              className="ui-btn-primary whitespace-nowrap"
            >
              <Plus size={16} />
              <span>{t('labWhatsappTemplates.createNew', 'Create New Template')}</span>
            </button>
          ) : undefined
        }
      />

      {/* KPI Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <KpiStatCard
          label={t('labWhatsappTemplates.stats.total', 'Total Templates')}
          value={templates.length}
          icon="chat"
          variant="blue"
          onClick={() => {
            setStatusFilter('ALL');
            setCurrentPage(1);
          }}
        />
        <KpiStatCard
          label={t('labWhatsappTemplates.active', 'Active')}
          value={activeCount}
          icon="check_circle"
          variant="emerald"
          onClick={() => {
            setStatusFilter('ACTIVE');
            setCurrentPage(1);
          }}
        />
        <KpiStatCard
          label={t('labWhatsappTemplates.inactive', 'Inactive')}
          value={inactiveCount}
          icon="cancel"
          variant="slate"
          onClick={() => {
            setStatusFilter('INACTIVE');
            setCurrentPage(1);
          }}
        />
      </section>

      {/* Inline Create / Edit Composer Card */}
      {showFormCard && (
        <BentoCard ref={formCardRef} padding="lg" className="space-y-5">
          <div className="flex items-center justify-between gap-3 pb-4 border-b border-hairline-border">
            <div className="flex items-center gap-3 min-w-0">
              <IconWell
                icon={editingTemplate ? 'edit' : 'add_comment'}
                variant="blue"
                size="md"
              />
              <h2 className="font-headline text-headline-sm sm:text-headline-md text-light-on-surface">
                {editingTemplate
                  ? t('labWhatsappTemplates.editTemplate', 'Edit Template')
                  : t('labWhatsappTemplates.createNew', 'Create New Template')}
              </h2>
            </div>

            <button
              type="button"
              onClick={handleCancelForm}
              aria-label={t('common.close', 'Close')}
              className="ui-btn-icon shrink-0"
            >
              <X size={18} />
            </button>
          </div>

          <form onSubmit={handleFormSubmit} className="space-y-5">
            {/* Row 1: Name, Status, Branch */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <label className="block font-label text-label-md font-semibold text-light-on-surface mb-1.5">
                  {t('labWhatsappTemplates.templateName', 'Template Name')}{' '}
                  <span className="text-stage-rose-text">*</span>
                </label>
                <input
                  type="text"
                  className={`ui-input ${formErrors.name ? 'border-light-error' : ''}`}
                  placeholder={t(
                    'labWhatsappTemplates.templateNamePlaceholder',
                    'e.g. External Verification Reminder',
                  )}
                  value={formData.name}
                  onChange={(e) => {
                    setFormData({ ...formData, name: e.target.value });
                    if (formErrors.name) setFormErrors({ ...formErrors, name: '' });
                  }}
                />
                {formErrors.name && (
                  <p className="font-body text-body-sm text-stage-rose-text mt-1">
                    {formErrors.name}
                  </p>
                )}
              </div>

              <div>
                <label className="block font-label text-label-md font-semibold text-light-on-surface mb-1.5">
                  {t('labWhatsappTemplates.status', 'Status')}{' '}
                  <span className="text-stage-rose-text">*</span>
                </label>
                <SearchableSelect
                  options={statusFormOptions}
                  value={formData.status}
                  onChange={(val) =>
                    setFormData({ ...formData, status: val as WhatsappTemplateStatus })
                  }
                  placeholder={t('labWhatsappTemplates.status', 'Status')}
                />
              </div>

              {isTenantAdmin && (
                <div>
                  <label className="block font-label text-label-md font-semibold text-light-on-surface mb-1.5">
                    {t('labWhatsappTemplates.branch', 'Branch')}
                  </label>
                  <SearchableSelect
                    options={modalBranchOptions}
                    value={formData.branchId}
                    onChange={(val) => setFormData({ ...formData, branchId: val })}
                    placeholder={t('labWhatsappTemplates.branch', 'Branch')}
                  />
                </div>
              )}
            </div>

            {/* Row 2: Message Textarea */}
            <div>
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <label className="font-label text-label-md font-semibold text-light-on-surface">
                  {t('labWhatsappTemplates.message', 'Message')}{' '}
                  <span className="text-stage-rose-text">*</span>
                </label>
                <span className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
                  {t('labWhatsappTemplates.charCount', {
                    count: formData.message.length,
                    defaultValue: `Characters: ${formData.message.length}`,
                  })}
                </span>
              </div>

              <textarea
                ref={textareaRef}
                rows={5}
                className={`ui-textarea resize-y leading-relaxed ${
                  formErrors.message ? 'border-light-error' : ''
                }`}
                placeholder={t(
                  'labWhatsappTemplates.messagePlaceholder',
                  'Type your WhatsApp notification message here...',
                )}
                value={formData.message}
                onChange={(e) => {
                  setFormData({ ...formData, message: e.target.value });
                  if (formErrors.message) setFormErrors({ ...formErrors, message: '' });
                }}
              />
              {formErrors.message && (
                <p className="font-body text-body-sm text-stage-rose-text mt-1">
                  {formErrors.message}
                </p>
              )}
            </div>

            {/* Row 3: Dynamic Placeholder Chips */}
            <div className="bg-slate-well border border-hairline-border rounded-md p-4 space-y-2.5">
              <div className="font-body text-body-sm text-light-on-surface-variant">
                <strong className="text-light-on-surface">
                  {t('labWhatsappTemplates.placeholdersTitle', 'Placeholders:')}
                </strong>{' '}
                <em>
                  ({t('labWhatsappTemplates.placeholdersHint', 'Click any tag to insert into message')})
                </em>
              </div>

              <div className="flex flex-wrap gap-2">
                {activePlaceholders.map(({ tag, hint }) => (
                  <button
                    key={tag}
                    type="button"
                    title={hint}
                    onClick={() => handleInsertPlaceholder(tag)}
                    className="min-h-[36px] px-3 py-1 rounded-md bg-light-surface border border-stage-blue-border text-stage-blue-text font-mono text-xs font-semibold hover:bg-stage-blue-bg transition-colors"
                  >
                    {tag}
                  </button>
                ))}
              </div>
            </div>

            {/* Optional Live WhatsApp Chat Bubble Preview */}
            {formData.message.trim() && (
              <div className="space-y-2.5">
                <button
                  type="button"
                  onClick={() => setShowPreview(!showPreview)}
                  className="inline-flex items-center gap-1.5 font-label text-label-md font-semibold text-light-primary hover:underline"
                >
                  {showPreview ? <EyeOff size={14} /> : <Eye size={14} />}
                  <span>
                    {showPreview
                      ? t('labWhatsappTemplates.hidePreview', 'Hide Live WhatsApp Preview')
                      : t('labWhatsappTemplates.livePreview', 'WhatsApp Live Preview')}
                  </span>
                </button>

                {showPreview && (
                  <div
                    className="rounded-lg p-4 sm:p-5 border border-gray-300 shadow-inner"
                    style={{
                      backgroundColor: '#e5ddd5',
                      backgroundImage:
                        'radial-gradient(#cfc6bc 1px, transparent 1px), radial-gradient(#cfc6bc 1px, #e5ddd5 1px)',
                      backgroundSize: '20px 20px',
                    }}
                  >
                    <div
                      className="max-w-[540px] ml-auto p-3 rounded-[10px_10px_2px_10px] text-[13.5px] leading-relaxed shadow-sm whitespace-pre-wrap break-words"
                      style={{ backgroundColor: '#dcf8c6', color: '#111827' }}
                    >
                      {getSimulatedPreviewText(formData.message)}
                      <div className="flex items-center justify-end gap-1 mt-1.5 text-[11px] text-gray-500">
                        <span>12:45 PM</span>
                        <span className="text-blue-500 font-bold">✓✓</span>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Action Buttons */}
            <div className="flex flex-wrap items-center justify-end gap-2.5 pt-3 border-t border-hairline-border">
              <button
                type="button"
                onClick={handleCancelForm}
                disabled={submitting}
                className="ui-btn-danger"
              >
                <X size={16} />
                <span>{t('labWhatsappTemplates.cancel', 'Cancel')}</span>
              </button>

              <button type="submit" disabled={submitting} className="ui-btn-primary">
                <Save size={16} />
                <span>
                  {submitting
                    ? t('labWhatsappTemplates.saving', 'Saving...')
                    : editingTemplate
                    ? t('labWhatsappTemplates.saveChanges', 'Save Changes')
                    : t('labWhatsappTemplates.createButton', 'Create New Template')}
                </span>
              </button>
            </div>
          </form>
        </BentoCard>
      )}

      {/* Search & Status / Branch Filter Bar */}
      <TableFilterBar<TemplateStatusFilter>
        searchValue={search}
        onSearchChange={(val) => {
          setSearch(val);
          setCurrentPage(1);
        }}
        searchPlaceholder={t(
          'labWhatsappTemplates.searchPlaceholder',
          'Search templates by name or content...',
        )}
        stageFilters={stageFilterOptions}
        activeStage={statusFilter}
        onStageChange={(val) => {
          setStatusFilter(val);
          setCurrentPage(1);
        }}
        dropdownFilters={
          isTenantAdmin ? (
            <div className="w-full sm:w-64">
              <SearchableSelect
                options={branchOptions}
                value={selectedBranchFilter}
                onChange={(val) => {
                  setSelectedBranchFilter(val);
                  setCurrentPage(1);
                }}
                placeholder={t('labWhatsappTemplates.allBranches', 'All Branches')}
              />
            </div>
          ) : undefined
        }
      />

      {/* Responsive Templates Table + Mobile Cards + Rule-11 Pagination */}
      <DataTableShell
        loading={loading}
        isEmpty={paginatedTemplates.length === 0}
        emptyState={{
          icon: 'chat',
          title: t('labWhatsappTemplates.noTemplates', 'No WhatsApp templates found'),
          description: t(
            'labWhatsappTemplates.noTemplatesDesc',
            'Create your first automated message template to send status updates and verification alerts.',
          ),
          action: !showFormCard ? (
            <button type="button" onClick={handleOpenCreateForm} className="ui-btn-primary">
              <Plus size={16} />
              <span>{t('labWhatsappTemplates.createNew', 'Create New Template')}</span>
            </button>
          ) : undefined,
        }}
        pagination={{
          currentPage,
          totalPages,
          pageSize,
          pageSizeOptions: [10, 25, 50, 100],
          totalItems: filteredTemplates.length,
          onPageChange: setCurrentPage,
          onPageSizeChange: (size) => {
            setPageSize(size);
            setCurrentPage(1);
          },
        }}
        mobileCards={
          <div className="divide-y divide-hairline-border">
            {paginatedTemplates.map((item) => (
              <div key={item.id} className="p-4 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-8 h-8 rounded-md bg-stage-blue-bg text-stage-blue-text flex items-center justify-center font-label text-xs font-bold shrink-0">
                      WA
                    </span>
                    <button
                      type="button"
                      onClick={() => setViewingTemplate(item)}
                      className="text-left font-body text-body-md font-semibold text-light-on-surface hover:text-light-primary break-words"
                    >
                      {item.name}
                    </button>
                  </div>
                  <StageBadge variant={item.status === 'ACTIVE' ? 'emerald' : 'slate'} size="sm">
                    {item.status === 'ACTIVE' ? (
                      <>
                        <CheckCircle2 size={11} className="inline mr-1" />
                        {t('labWhatsappTemplates.active', 'Active')}
                      </>
                    ) : (
                      <>
                        <XCircle size={11} className="inline mr-1" />
                        {t('labWhatsappTemplates.inactive', 'Inactive')}
                      </>
                    )}
                  </StageBadge>
                </div>

                <p className="font-body text-body-sm text-light-on-surface-variant line-clamp-2 leading-relaxed">
                  {item.message}
                </p>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-hairline-border">
                  <div className="flex flex-wrap items-center gap-3 font-body text-xs text-light-on-surface-variant">
                    {isTenantAdmin && (
                      <span className="inline-flex items-center gap-1">
                        <Building2 size={13} />
                        <span>
                          {item.branch?.name ||
                            t('labWhatsappTemplates.allBranches', 'All Branches')}
                        </span>
                      </span>
                    )}
                    <span className="tabular-nums">
                      {formatDate(item.updatedAt || item.createdAt)}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <ActionWellButton
                      icon={<Eye size={15} />}
                      variant="blue"
                      label={t('labWhatsappTemplates.viewTemplate', 'View Template')}
                      onClick={() => setViewingTemplate(item)}
                    />
                    <ActionWellButton
                      icon={<Edit2 size={15} />}
                      variant="slate"
                      label={t('common.edit', 'Edit')}
                      onClick={() => handleOpenEditForm(item)}
                    />
                    <ActionWellButton
                      icon={<Copy size={15} />}
                      variant="slate"
                      label={t('common.duplicate', 'Duplicate')}
                      onClick={() => handleDuplicate(item)}
                    />
                    {isTenantAdmin && (
                      <ActionWellButton
                        icon={<Trash2 size={15} />}
                        variant="rose"
                        label={t('common.delete', 'Delete')}
                        onClick={() => setDeletingTemplate(item)}
                      />
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        }
      >
        <table className="w-full min-w-[820px] border-collapse text-left">
          <thead>
            <tr className="bg-slate-well border-b border-hairline-border">
              <th className="px-4 py-3 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                {t('labWhatsappTemplates.templateName', 'Template Name')}
              </th>
              <th className="px-4 py-3 w-[130px] font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider text-center">
                {t('labWhatsappTemplates.status', 'Status')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                {t('labWhatsappTemplates.message', 'Message')}
              </th>
              {isTenantAdmin && (
                <th className="px-4 py-3 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                  {t('labWhatsappTemplates.branch', 'Branch')}
                </th>
              )}
              <th className="px-4 py-3 w-[150px] font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                {t('labWhatsappTemplates.lastUpdated', 'Last Updated')}
              </th>
              <th className="px-4 py-3 w-[170px] font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider text-right">
                {t('labWhatsappTemplates.actions', 'Actions')}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-hairline-border">
            {paginatedTemplates.map((item) => (
              <tr key={item.id} className="hover:bg-slate-well/40 transition-colors">
                <td className="px-4 py-3">
                  <div className="flex items-center gap-2.5">
                    <span className="w-7 h-7 rounded-md bg-stage-blue-bg text-stage-blue-text flex items-center justify-center font-label text-xs font-bold shrink-0">
                      WA
                    </span>
                    <button
                      type="button"
                      onClick={() => setViewingTemplate(item)}
                      className="text-left font-body text-body-md font-semibold text-light-on-surface hover:text-light-primary transition-colors"
                    >
                      {item.name}
                    </button>
                  </div>
                </td>

                <td className="px-4 py-3 text-center">
                  <StageBadge variant={item.status === 'ACTIVE' ? 'emerald' : 'slate'} size="sm">
                    {item.status === 'ACTIVE' ? (
                      <>
                        <CheckCircle2 size={12} className="inline mr-1" />
                        {t('labWhatsappTemplates.active', 'Active')}
                      </>
                    ) : (
                      <>
                        <XCircle size={12} className="inline mr-1" />
                        {t('labWhatsappTemplates.inactive', 'Inactive')}
                      </>
                    )}
                  </StageBadge>
                </td>

                <td className="px-4 py-3 max-w-[380px]">
                  <div className="font-body text-body-sm text-light-on-surface line-clamp-2 leading-relaxed">
                    {item.message}
                  </div>
                </td>

                {isTenantAdmin && (
                  <td className="px-4 py-3 font-body text-body-sm text-light-on-surface-variant">
                    <div className="inline-flex items-center gap-1.5">
                      <Building2 size={14} className="shrink-0" />
                      <span>
                        {item.branch?.name ||
                          t('labWhatsappTemplates.allBranches', 'All Branches')}
                      </span>
                    </div>
                  </td>
                )}

                <td className="px-4 py-3 font-body text-body-sm text-light-on-surface-variant tabular-nums">
                  {formatDate(item.updatedAt || item.createdAt)}
                </td>

                <td className="px-4 py-3 text-right">
                  <div className="inline-flex items-center justify-end gap-1.5">
                    <ActionWellButton
                      icon={<Eye size={14} />}
                      variant="blue"
                      label={t('labWhatsappTemplates.viewTemplate', 'View Template')}
                      onClick={() => setViewingTemplate(item)}
                    />
                    <ActionWellButton
                      icon={<Edit2 size={14} />}
                      variant="slate"
                      label={t('common.edit', 'Edit')}
                      onClick={() => handleOpenEditForm(item)}
                    />
                    <ActionWellButton
                      icon={<Copy size={14} />}
                      variant="slate"
                      label={t('common.duplicate', 'Duplicate')}
                      onClick={() => handleDuplicate(item)}
                    />
                    {isTenantAdmin && (
                      <ActionWellButton
                        icon={<Trash2 size={14} />}
                        variant="rose"
                        label={t('common.delete', 'Delete')}
                        onClick={() => setDeletingTemplate(item)}
                      />
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </DataTableShell>

      {/* View Template Modal */}
      <ModalShell
        isOpen={Boolean(viewingTemplate)}
        onClose={() => setViewingTemplate(null)}
        size="lg"
        zIndex={1050}
        icon={<MessageSquare size={18} />}
        iconVariant="blue"
        title={viewingTemplate?.name || ''}
        subtitle={t('labWhatsappTemplates.viewModal.title', 'Template Details')}
        footer={
          viewingTemplate && (
            <>
              <button
                type="button"
                className="ui-btn-secondary"
                onClick={() => setViewingTemplate(null)}
              >
                {t('labWhatsappTemplates.viewModal.close', 'Close')}
              </button>
              <button
                type="button"
                className="ui-btn-primary"
                onClick={() => {
                  const target = viewingTemplate;
                  setViewingTemplate(null);
                  handleOpenEditForm(target);
                }}
              >
                <Edit2 size={14} />
                <span>{t('labWhatsappTemplates.viewModal.edit', 'Edit Template')}</span>
              </button>
            </>
          )
        }
      >
        {viewingTemplate && (
          <div className="space-y-5">
            {/* Meta Info Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3.5 bg-slate-well border border-hairline-border rounded-md">
              <div>
                <span className="block font-label text-[11px] font-semibold text-light-on-surface-variant uppercase">
                  {t('labWhatsappTemplates.viewModal.status', 'Status')}
                </span>
                <div className="mt-1">
                  <StageBadge
                    variant={viewingTemplate.status === 'ACTIVE' ? 'emerald' : 'slate'}
                    size="sm"
                  >
                    {viewingTemplate.status === 'ACTIVE' ? (
                      <>
                        <CheckCircle2 size={11} className="inline mr-1" />
                        {t('labWhatsappTemplates.active', 'Active')}
                      </>
                    ) : (
                      <>
                        <XCircle size={11} className="inline mr-1" />
                        {t('labWhatsappTemplates.inactive', 'Inactive')}
                      </>
                    )}
                  </StageBadge>
                </div>
              </div>

              <div>
                <span className="block font-label text-[11px] font-semibold text-light-on-surface-variant uppercase">
                  {t('labWhatsappTemplates.branch', 'Branch')}
                </span>
                <div className="inline-flex items-center gap-1.5 mt-1 font-body text-body-sm font-semibold text-light-on-surface">
                  <Building2 size={13} className="text-light-on-surface-variant shrink-0" />
                  <span>
                    {viewingTemplate.branch?.name ||
                      t('labWhatsappTemplates.allBranches', 'All Branches')}
                  </span>
                </div>
              </div>

              <div>
                <span className="block font-label text-[11px] font-semibold text-light-on-surface-variant uppercase">
                  {t('labWhatsappTemplates.lastUpdated', 'Last Updated')}
                </span>
                <div className="inline-flex items-center gap-1.5 mt-1 font-body text-body-sm text-light-on-surface tabular-nums">
                  <Calendar size={13} className="text-light-on-surface-variant shrink-0" />
                  <span>{formatDate(viewingTemplate.updatedAt || viewingTemplate.createdAt)}</span>
                </div>
              </div>

              {viewingTemplate.createdBy && (
                <div>
                  <span className="block font-label text-[11px] font-semibold text-light-on-surface-variant uppercase">
                    {t('labWhatsappTemplates.viewModal.createdBy', 'Created By')}
                  </span>
                  <div className="inline-flex items-center gap-1.5 mt-1 font-body text-body-sm text-light-on-surface">
                    <UserIcon size={13} className="text-light-on-surface-variant shrink-0" />
                    <span>{viewingTemplate.createdBy.name}</span>
                  </div>
                </div>
              )}
            </div>

            {/* Message Body Section */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-label text-label-md font-semibold text-light-on-surface">
                  {t('labWhatsappTemplates.viewModal.messageContent', 'Message Content')}
                </span>
                <button
                  type="button"
                  onClick={() => handleCopyMessage(viewingTemplate.message)}
                  className="inline-flex items-center gap-1 font-label text-xs font-semibold text-light-primary hover:underline px-2 py-1"
                >
                  <Clipboard size={13} />
                  <span>{t('labWhatsappTemplates.viewModal.copyMessage', 'Copy Message')}</span>
                </button>
              </div>

              <div className="p-3.5 rounded-md bg-light-surface border border-hairline-border font-body text-body-sm text-light-on-surface leading-relaxed whitespace-pre-wrap break-words">
                {renderHighlightedMessage(viewingTemplate.message)}
              </div>
            </div>

            {/* WhatsApp Simulated Live Preview */}
            <div className="space-y-2">
              <span className="block font-label text-label-md font-semibold text-light-on-surface">
                {t('labWhatsappTemplates.viewModal.simulatedPreview', 'Simulated WhatsApp Preview')}
              </span>

              <div
                className="rounded-lg p-4 sm:p-5 border border-gray-300 shadow-inner"
                style={{
                  backgroundColor: '#e5ddd5',
                  backgroundImage:
                    'radial-gradient(#cfc6bc 1px, transparent 1px), radial-gradient(#cfc6bc 1px, #e5ddd5 1px)',
                  backgroundSize: '20px 20px',
                }}
              >
                <div
                  className="max-w-[520px] ml-auto p-3.5 rounded-[10px_10px_2px_10px] text-[13.5px] leading-relaxed shadow-sm whitespace-pre-wrap break-words"
                  style={{ backgroundColor: '#dcf8c6', color: '#111827' }}
                >
                  {getSimulatedPreviewText(viewingTemplate.message)}
                  <div className="flex items-center justify-end gap-1 mt-1.5 text-[11px] text-gray-500">
                    <span>12:45 PM</span>
                    <span className="text-blue-500 font-bold">✓✓</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Placeholders Detected */}
            <div className="space-y-2">
              <span className="block font-label text-label-sm font-semibold text-light-on-surface-variant uppercase">
                {t('labWhatsappTemplates.viewModal.placeholdersDetected', 'Placeholders In Use')}
              </span>
              <div className="flex flex-wrap gap-1.5">
                {detectedViewPlaceholders.length > 0 ? (
                  detectedViewPlaceholders.map((tag) => (
                    <span
                      key={tag}
                      className="px-2.5 py-1 rounded-sm bg-stage-blue-bg border border-stage-blue-border text-stage-blue-text font-mono text-xs font-semibold"
                    >
                      {tag}
                    </span>
                  ))
                ) : (
                  <span className="font-body text-body-sm text-light-on-surface-variant italic">
                    {t('labWhatsappTemplates.viewModal.noneDetected', 'No placeholders detected')}
                  </span>
                )}
              </div>
            </div>
          </div>
        )}
      </ModalShell>

      {/* Delete Confirmation Modal (Tenant Admin Only) */}
      <DeleteConfirmationModal
        isOpen={Boolean(isTenantAdmin && deletingTemplate)}
        onClose={() => !deleting && setDeletingTemplate(null)}
        onConfirm={handleDeleteConfirm}
        title={t('labWhatsappTemplates.deleteModal.title', 'Delete WhatsApp Template')}
        entityName={deletingTemplate?.name}
        message={t('labWhatsappTemplates.deleteModal.message', {
          name: deletingTemplate?.name || '',
          defaultValue: `Are you sure you want to delete template "${
            deletingTemplate?.name || ''
          }"? This action cannot be undone.`,
        })}
        confirmText={t('labWhatsappTemplates.deleteModal.confirm', 'Delete Template')}
        cancelText={t('labWhatsappTemplates.deleteModal.cancel', 'Cancel')}
        loading={deleting}
        zIndex={1100}
      />
    </div>
  );
};
