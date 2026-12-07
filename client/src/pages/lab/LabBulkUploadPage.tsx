import React, { useState, useRef, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import api from '../../services/api';
import { useToast } from '../../core/context/ToastContext';
import {
  PageHeader,
  BentoCard,
  KpiStatCard,
  DataTableShell,
  StageBadge,
  IconWell,
  AppIcon,
  type StageVariant,
} from '../../components/ui';

interface RowError {
  sheet: 'Technician' | 'Doctor' | 'Process Area' | 'Process';
  row: number;
  column: string;
  value?: string;
  message: string;
}

interface ValidationData {
  valid: boolean;
  totalRows: number;
  counts: {
    technicians: number;
    doctors: number;
    processAreas: number;
    processes: number;
  };
  errors: RowError[];
}

interface ImportResult {
  success: boolean;
  imported: {
    technicians: number;
    doctors: number;
    processAreas: number;
    processes: number;
  };
  branchName: string;
}

const getSheetVariant = (sheet: string): StageVariant => {
  switch (sheet) {
    case 'Technician':
      return 'emerald';
    case 'Doctor':
      return 'blue';
    case 'Process Area':
      return 'amber';
    case 'Process':
      return 'violet';
    default:
      return 'slate';
  }
};

export const LabBulkUploadPage: React.FC = () => {
  const { t } = useTranslation();
  const { toast } = useToast();
  const navigate = useNavigate();

  const [file, setFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [validating, setValidating] = useState(false);
  const [importing, setImporting] = useState(false);

  const [validationResult, setValidationResult] = useState<ValidationData | null>(null);
  const [importResult, setImportResult] = useState<ImportResult | null>(null);
  const [selectedSheetFilter, setSelectedSheetFilter] = useState<string>('ALL');
  const [errorPage, setErrorPage] = useState(1);
  const [errorPageSize, setErrorPageSize] = useState(10);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleDownloadTemplate = async () => {
    try {
      setDownloading(true);
      const res = await api.get('/lab/bulk-upload/template', {
        responseType: 'blob',
      });

      let fileName = 'Dental_Lab_Bulk_Upload_Template.xlsx';
      const disposition = res.headers['content-disposition'];
      if (disposition && disposition.includes('filename=')) {
        const match = disposition.match(/filename="?([^";]+)"?/);
        if (match && match[1]) fileName = match[1];
      }

      const url = window.URL.createObjectURL(new Blob([res.data]));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', fileName);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
      toast.success(t('bulkUpload.alerts.templateDownloaded', 'Template downloaded successfully.'));
    } catch {
      toast.error(t('bulkUpload.alerts.downloadFailed'));
    } finally {
      setDownloading(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      processSelectedFile(e.target.files[0]);
    }
  };

  const processSelectedFile = (selectedFile: File) => {
    const validExtensions = ['.xlsx', '.xls'];
    const lowerName = selectedFile.name.toLowerCase();
    const isValidExt = validExtensions.some((ext) => lowerName.endsWith(ext));

    if (!isValidExt) {
      toast.error(
        t('bulkUpload.alerts.invalidExtension', 'Only Excel files (.xlsx or .xls) are accepted.'),
      );
      return;
    }

    if (selectedFile.size > 10 * 1024 * 1024) {
      toast.error(t('bulkUpload.alerts.fileTooLarge', 'File size exceeds 10MB limit.'));
      return;
    }

    setFile(selectedFile);
    setValidationResult(null);
    setImportResult(null);
    setSelectedSheetFilter('ALL');
    setErrorPage(1);

    runValidation(selectedFile);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      processSelectedFile(e.dataTransfer.files[0]);
    }
  };

  const runValidation = async (targetFile?: File) => {
    const fileToValidate = targetFile || file;
    if (!fileToValidate) {
      toast.error(t('bulkUpload.alerts.selectFileFirst'));
      return;
    }

    try {
      setValidating(true);
      const formData = new FormData();
      formData.append('file', fileToValidate);

      const res = await api.post('/lab/bulk-upload/validate', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });

      setValidationResult(res.data);
      setErrorPage(1);
      if (!res.data.valid) {
        toast.error(
          t('bulkUpload.alerts.issuesFound', {
            count: res.data.errors.length,
            defaultValue: `Found ${res.data.errors.length} issue(s) in the template.`,
          }),
        );
      } else {
        toast.success(t('bulkUpload.validationSuccess'));
      }
    } catch (err: any) {
      const errMsg =
        err.response?.data?.error?.message ||
        err.response?.data?.message ||
        t('bulkUpload.alerts.validationFailed', 'Validation failed');
      toast.error(errMsg);
    } finally {
      setValidating(false);
    }
  };

  const handleImport = async () => {
    if (!file) return;

    try {
      setImporting(true);
      const formData = new FormData();
      formData.append('file', file);

      const res = await api.post('/lab/bulk-upload', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });

      setImportResult(res.data);
      toast.success(
        res.data.message ||
          t('bulkUpload.alerts.importSuccess', 'Bulk upload completed successfully!'),
      );
    } catch (err: any) {
      if (err.response?.status === 422 && err.response?.data?.errors) {
        setValidationResult({
          valid: false,
          totalRows: 0,
          counts: { technicians: 0, doctors: 0, processAreas: 0, processes: 0 },
          errors: err.response.data.errors,
        });
        setErrorPage(1);
        toast.error(
          t(
            'bulkUpload.alerts.validationReviewIssues',
            'Validation failed. Please review the highlighted issues.',
          ),
        );
      } else {
        const msg =
          err.response?.data?.error?.message ||
          err.response?.data?.message ||
          t('bulkUpload.alerts.importFailed');
        toast.error(msg);
      }
    } finally {
      setImporting(false);
    }
  };

  const handleReset = () => {
    setFile(null);
    setValidationResult(null);
    setImportResult(null);
    setSelectedSheetFilter('ALL');
    setErrorPage(1);
  };

  const filteredErrors = useMemo(
    () =>
      (validationResult?.errors || []).filter((err) => {
        if (selectedSheetFilter === 'ALL') return true;
        return err.sheet === selectedSheetFilter;
      }),
    [validationResult?.errors, selectedSheetFilter],
  );

  const errorTotalPages = Math.max(1, Math.ceil(filteredErrors.length / errorPageSize));
  const paginatedErrors = useMemo(() => {
    const start = (errorPage - 1) * errorPageSize;
    return filteredErrors.slice(start, start + errorPageSize);
  }, [filteredErrors, errorPage, errorPageSize]);

  return (
    <div className="flex flex-col gap-5 pb-8">
      {/* Page Header */}
      <PageHeader
        leadingIcon="upload_file"
        title={t('bulkUpload.modalTitle')}
        subtitle={t('bulkUpload.modalSubtitle')}
        badge={{
          label: 'Excel .xlsx / .xls',
          variant: 'emerald',
          showDot: true,
        }}
        elevated
      />

      {importResult ? (
        <BentoCard padding="lg" className="text-center">
          <div className="w-16 h-16 rounded-full bg-stage-emerald-bg text-stage-emerald-text border border-stage-emerald-border flex items-center justify-center mx-auto mb-4">
            <AppIcon name="check_circle" size="xl" />
          </div>

          <h2 className="font-display text-headline-sm font-bold text-light-on-surface mb-2">
            {t('bulkUpload.success.title')}
          </h2>
          <p className="font-body text-body-md text-light-on-surface-variant mb-7">
            {t('bulkUpload.success.desc')}{' '}
            <strong className="text-light-on-surface">{importResult.branchName}</strong>
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 max-w-4xl mx-auto mb-8 text-left">
            <KpiStatCard
              label={t('bulkUpload.summary.techniciansCreated', 'Technicians Created')}
              value={`+${importResult.imported.technicians}`}
              icon="groups"
              variant="emerald"
            />
            <KpiStatCard
              label={t('bulkUpload.summary.doctorsCreated', 'Doctors Created')}
              value={`+${importResult.imported.doctors}`}
              icon="how_to_reg"
              variant="blue"
            />
            <KpiStatCard
              label={t('bulkUpload.summary.processAreas', 'Process Areas')}
              value={`+${importResult.imported.processAreas}`}
              icon="layers"
              variant="amber"
            />
            <KpiStatCard
              label={t('bulkUpload.summary.processes', 'Processes')}
              value={`+${importResult.imported.processes}`}
              icon="settings_suggest"
              variant="violet"
            />
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3">
            <button type="button" onClick={handleReset} className="ui-btn-secondary">
              <AppIcon name="upload_file" size="md" />
              <span>{t('bulkUpload.uploadAnotherBtn', 'Upload Another Spreadsheet')}</span>
            </button>
            <button
              type="button"
              onClick={() => navigate('/lab/users/technicians')}
              className="ui-btn-primary"
            >
              <AppIcon name="groups" size="md" />
              <span>{t('bulkUpload.viewTechniciansBtn', 'View Technicians')}</span>
            </button>
            <button
              type="button"
              onClick={() => navigate('/lab/processes')}
              className="ui-btn-primary"
            >
              <AppIcon name="account_tree" size="md" />
              <span>{t('bulkUpload.viewProcessesBtn', 'View Processes')}</span>
            </button>
          </div>
        </BentoCard>
      ) : (
        <div className="flex flex-col gap-5">
          {/* Workbook Sheet Guide Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
            <BentoCard padding="md" className="border-l-4 border-l-success">
              <div className="flex items-center gap-2 mb-1.5">
                <IconWell icon="groups" variant="emerald" size="sm" />
                <span className="font-display text-title-sm font-bold text-stage-emerald-text">
                  {t('bulkUpload.sheets.technicianTitle', 'Sheet 1: Technician')}
                </span>
              </div>
              <p className="font-body text-body-sm text-light-on-surface-variant m-0 leading-relaxed">
                {t(
                  'bulkUpload.sheets.technicianDesc',
                  'Enter technician name, email, and phone. Creates new branch staff and builds the technician dropdown list.',
                )}
              </p>
            </BentoCard>

            <BentoCard padding="md" className="border-l-4 border-l-light-primary">
              <div className="flex items-center gap-2 mb-1.5">
                <IconWell icon="how_to_reg" variant="blue" size="sm" />
                <span className="font-display text-title-sm font-bold text-stage-blue-text">
                  {t('bulkUpload.sheets.doctorTitle', 'Sheet 2: Doctor')}
                </span>
              </div>
              <p className="font-body text-body-sm text-light-on-surface-variant m-0 leading-relaxed">
                {t(
                  'bulkUpload.sheets.doctorDesc',
                  'Enter doctor name, clinic name, and contact details. All uploaded doctors are registered as Local Doctors.',
                )}
              </p>
            </BentoCard>

            <BentoCard padding="md" className="border-l-4 border-l-warning">
              <div className="flex items-center gap-2 mb-1.5">
                <IconWell icon="layers" variant="amber" size="sm" />
                <span className="font-display text-title-sm font-bold text-stage-amber-text">
                  {t('bulkUpload.sheets.processAreaTitle', 'Sheet 3: Process Area')}
                </span>
              </div>
              <p className="font-body text-body-sm text-light-on-surface-variant m-0 leading-relaxed">
                {t(
                  'bulkUpload.sheets.processAreaDesc',
                  'Define workstations/departments (e.g. CAD/CAM, Ceramics) which automatically feed the Process sheet dropdown.',
                )}
              </p>
            </BentoCard>

            <BentoCard padding="md" className="border-l-4 border-l-light-secondary">
              <div className="flex items-center gap-2 mb-1.5">
                <IconWell icon="settings_suggest" variant="violet" size="sm" />
                <span className="font-display text-title-sm font-bold text-stage-violet-text">
                  {t('bulkUpload.sheets.processTitle', 'Sheet 4: Process')}
                </span>
              </div>
              <p className="font-body text-body-sm text-light-on-surface-variant m-0 leading-relaxed">
                {t(
                  'bulkUpload.sheets.processDesc',
                  'Select Process Area and Technician from Excel dropdowns populated from Sheets 1 & 3.',
                )}
              </p>
            </BentoCard>
          </div>

          {/* Step 1: Download Template */}
          <BentoCard padding="md">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2.5 mb-1.5 flex-wrap">
                  <StageBadge variant="emerald" size="sm" mono>
                    {t('bulkUpload.step1Tag', 'STEP 1')}
                  </StageBadge>
                  <h3 className="font-display text-title-md font-bold text-light-on-surface m-0">
                    {t('bulkUpload.step1Title')}
                  </h3>
                </div>
                <p className="font-body text-body-sm text-light-on-surface-variant m-0 leading-relaxed">
                  {t('bulkUpload.step1Desc')}
                </p>
              </div>

              <button
                type="button"
                onClick={handleDownloadTemplate}
                disabled={downloading}
                className="inline-flex items-center justify-center gap-2 min-h-[42px] px-5 py-2.5 rounded-sm border border-stage-emerald-border bg-stage-emerald-bg text-stage-emerald-text font-label text-label-lg font-semibold hover:opacity-90 disabled:opacity-50 shrink-0 transition-opacity"
              >
                <AppIcon name="download" size="md" />
                <span>
                  {downloading
                    ? t('bulkUpload.downloading', 'Downloading...')
                    : t('bulkUpload.downloadTemplateBtn')}
                </span>
              </button>
            </div>
          </BentoCard>

          {/* Step 2: Upload Spreadsheet */}
          <BentoCard padding="md">
            <div className="flex items-center gap-2.5 mb-3.5">
              <StageBadge variant="blue" size="sm" mono>
                {t('bulkUpload.step2Tag', 'STEP 2')}
              </StageBadge>
              <h3 className="font-display text-title-md font-bold text-light-on-surface m-0">
                {t('bulkUpload.step2Title')}
              </h3>
            </div>

            <input
              type="file"
              ref={fileInputRef}
              onChange={handleFileChange}
              accept=".xlsx,.xls"
              className="hidden"
            />

            <div
              role="button"
              tabIndex={0}
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  fileInputRef.current?.click();
                }
              }}
              className={`rounded-lg border-2 border-dashed p-7 sm:p-9 text-center cursor-pointer transition-all duration-state-change ${
                isDragging
                  ? 'border-light-primary bg-stage-blue-bg/60'
                  : file
                  ? 'border-success bg-stage-emerald-bg/40'
                  : 'border-hairline-border bg-slate-well hover:border-light-primary/60'
              }`}
            >
              <div
                className={`w-14 h-14 rounded-lg flex items-center justify-center mx-auto mb-3.5 shadow-bento ${
                  file
                    ? 'bg-stage-emerald-bg text-stage-emerald-text border border-stage-emerald-border'
                    : 'bg-light-surface text-light-on-surface-variant border border-hairline-border'
                }`}
              >
                <AppIcon name={file ? 'check_circle' : 'cloud_upload'} size="xl" />
              </div>

              {file ? (
                <div>
                  <div className="font-display text-title-sm font-bold text-light-on-surface mb-1">
                    {file.name}
                  </div>
                  <div className="font-mono text-label-md text-light-on-surface-variant mb-3">
                    {(file.size / 1024).toFixed(1)} KB ·{' '}
                    {file.name.endsWith('.xlsx') ? 'OpenXML Workbook' : 'Excel BIFF8'}
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      fileInputRef.current?.click();
                    }}
                    className="ui-btn-secondary"
                  >
                    {t('bulkUpload.changeFile')}
                  </button>
                </div>
              ) : (
                <div>
                  <div className="font-display text-title-sm font-semibold text-light-on-surface mb-1">
                    {t('bulkUpload.dragDropText')}
                  </div>
                  <div className="font-body text-body-sm text-light-on-surface-variant">
                    {t('bulkUpload.fileLimitText')}
                  </div>
                </div>
              )}
            </div>
          </BentoCard>

          {/* Step 3: Validating Spinner */}
          {validating && (
            <BentoCard padding="md" className="flex items-center justify-center gap-3 py-8 text-light-on-surface-variant">
              <AppIcon name="progress_activity" size="xl" className="animate-spin text-light-primary" />
              <span className="font-body text-body-md">{t('bulkUpload.validating')}</span>
            </BentoCard>
          )}

          {/* Validation Success Card */}
          {validationResult?.valid && (
            <BentoCard
              padding="md"
              className="border-stage-emerald-border bg-stage-emerald-bg/35"
            >
              <div className="flex items-center gap-2.5 text-stage-emerald-text mb-4">
                <AppIcon name="check_circle" size="xl" />
                <h3 className="font-display text-title-md font-bold m-0">
                  {t('bulkUpload.validationSuccess')}
                </h3>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 mb-5">
                <KpiStatCard
                  label={t('bulkUpload.summary.technicians')}
                  value={validationResult.counts.technicians}
                  icon="groups"
                  variant="emerald"
                />
                <KpiStatCard
                  label={t('bulkUpload.summary.doctors')}
                  value={validationResult.counts.doctors}
                  icon="how_to_reg"
                  variant="blue"
                />
                <KpiStatCard
                  label={t('bulkUpload.summary.processAreas')}
                  value={validationResult.counts.processAreas}
                  icon="layers"
                  variant="amber"
                />
                <KpiStatCard
                  label={t('bulkUpload.summary.processes')}
                  value={validationResult.counts.processes}
                  icon="settings_suggest"
                  variant="violet"
                />
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={handleImport}
                  disabled={importing}
                  className="ui-btn-primary"
                >
                  {importing ? (
                    <>
                      <AppIcon name="progress_activity" size="md" className="animate-spin" />
                      <span>{t('bulkUpload.importing')}</span>
                    </>
                  ) : (
                    <>
                      <span>{t('bulkUpload.importBtn')}</span>
                      <AppIcon name="arrow_forward" size="md" />
                    </>
                  )}
                </button>
              </div>
            </BentoCard>
          )}

          {/* Validation Errors Card + Paginated Error Table */}
          {validationResult && !validationResult.valid && (
            <BentoCard padding="md" className="border-stage-rose-border bg-stage-rose-bg/25 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 text-stage-rose-text">
                  <AppIcon name="warning" size="xl" />
                  <h3 className="font-display text-title-md font-bold m-0">
                    {t('bulkUpload.validationErrorsTitle', {
                      count: validationResult.errors.length,
                    })}
                  </h3>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {['ALL', 'Technician', 'Doctor', 'Process Area', 'Process'].map((sheet) => {
                    const count =
                      sheet === 'ALL'
                        ? validationResult.errors.length
                        : validationResult.errors.filter((e) => e.sheet === sheet).length;
                    if (sheet !== 'ALL' && count === 0) return null;
                    const active = selectedSheetFilter === sheet;

                    return (
                      <button
                        key={sheet}
                        type="button"
                        onClick={() => {
                          setSelectedSheetFilter(sheet);
                          setErrorPage(1);
                        }}
                        className={`min-h-[32px] px-2.5 py-1 rounded-full font-label text-label-md font-semibold border transition-colors ${
                          active
                            ? 'bg-light-error text-white border-transparent'
                            : 'bg-light-surface text-stage-rose-text border-stage-rose-border hover:bg-stage-rose-bg'
                        }`}
                      >
                        {sheet} ({count})
                      </button>
                    );
                  })}
                </div>
              </div>

              <p className="font-body text-body-sm text-stage-rose-text m-0">
                {t('bulkUpload.validationErrorsDesc')}
              </p>

              <DataTableShell
                isEmpty={filteredErrors.length === 0}
                pagination={{
                  currentPage: errorPage,
                  totalPages: errorTotalPages,
                  totalItems: filteredErrors.length,
                  pageSize: errorPageSize,
                  pageSizeOptions: [10, 25, 50, 100],
                  onPageChange: (p) => setErrorPage(p),
                  onPageSizeChange: (sz) => {
                    setErrorPageSize(sz);
                    setErrorPage(1);
                  },
                }}
                mobileCards={paginatedErrors.map((err, idx) => (
                  <div key={idx} className="p-3.5 space-y-1.5 bg-light-surface">
                    <div className="flex items-center justify-between gap-2">
                      <StageBadge variant={getSheetVariant(err.sheet)} size="sm">
                        {err.sheet}
                      </StageBadge>
                      <span className="font-mono text-label-md font-bold text-stage-rose-text">
                        #{err.row}
                      </span>
                    </div>
                    <div className="font-body text-body-sm font-semibold text-light-on-surface">
                      {err.column}
                      {err.value && (
                        <span className="font-mono text-label-sm text-light-on-surface-variant ml-1.5">
                          ("{err.value}")
                        </span>
                      )}
                    </div>
                    <div className="font-body text-body-sm text-stage-rose-text">{err.message}</div>
                  </div>
                ))}
              >
                <table className="w-full min-w-[600px] border-collapse text-left">
                  <thead>
                    <tr className="bg-slate-well border-b border-hairline-border">
                      <th className="px-4 py-2.5 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                        {t('bulkUpload.table.sheet')}
                      </th>
                      <th className="px-4 py-2.5 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant text-center w-20">
                        {t('bulkUpload.table.row')}
                      </th>
                      <th className="px-4 py-2.5 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                        {t('bulkUpload.table.column')}
                      </th>
                      <th className="px-4 py-2.5 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                        {t('bulkUpload.table.issue')}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline-border">
                    {paginatedErrors.map((err, idx) => (
                      <tr key={idx} className="hover:bg-slate-well/60 transition-colors">
                        <td className="px-4 py-2.5">
                          <StageBadge variant={getSheetVariant(err.sheet)} size="sm">
                            {err.sheet}
                          </StageBadge>
                        </td>
                        <td className="px-4 py-2.5 text-center font-mono text-body-sm font-bold text-stage-rose-text tabular-nums">
                          #{err.row}
                        </td>
                        <td className="px-4 py-2.5 font-body text-body-sm font-semibold text-light-on-surface">
                          {err.column}
                          {err.value && (
                            <span className="font-mono text-label-sm text-light-on-surface-variant ml-1.5">
                              ("{err.value}")
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-2.5 font-body text-body-sm text-stage-rose-text">
                          {err.message}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </DataTableShell>

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => runValidation()}
                  disabled={validating}
                  className="ui-btn-secondary"
                >
                  <AppIcon
                    name="refresh"
                    size="md"
                    className={validating ? 'animate-spin' : ''}
                  />
                  <span>{t('bulkUpload.revalidateBtn', 'Re-Validate File')}</span>
                </button>
              </div>
            </BentoCard>
          )}
        </div>
      )}
    </div>
  );
};

export default LabBulkUploadPage;
