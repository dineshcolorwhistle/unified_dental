import React, { useState, useRef, useMemo, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import api from '../../services/api';
import { useToast } from '../../core/context/ToastContext';
import {
  UploadCloud,
  FileSpreadsheet,
  Download,
  CheckCircle2,
  AlertTriangle,
  Users,
  Layers,
  Cpu,
  UserCheck,
  RefreshCw,
  ArrowRight,
} from 'lucide-react';
import {
  ModalShell,
  KpiStatCard,
  StageBadge,
  DataTableShell,
  type StageVariant,
} from '../ui';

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

interface LabBulkUploadModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
}

const SHEET_VARIANT: Record<string, StageVariant> = {
  Technician: 'emerald',
  Doctor: 'blue',
  'Process Area': 'amber',
  Process: 'violet',
};

export const LabBulkUploadModal: React.FC<LabBulkUploadModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
}) => {
  const { t } = useTranslation();
  const { toast } = useToast();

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

  useEffect(() => {
    setErrorPage(1);
  }, [selectedSheetFilter, validationResult]);

  const filteredErrors = useMemo(() => {
    return (validationResult?.errors || []).filter((err) => {
      if (selectedSheetFilter === 'ALL') return true;
      return err.sheet === selectedSheetFilter;
    });
  }, [validationResult?.errors, selectedSheetFilter]);

  const errorTotalPages = Math.max(1, Math.ceil(filteredErrors.length / errorPageSize));
  const paginatedErrors = useMemo(() => {
    const start = (errorPage - 1) * errorPageSize;
    return filteredErrors.slice(start, start + errorPageSize);
  }, [filteredErrors, errorPage, errorPageSize]);

  if (!isOpen) return null;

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
      toast.error(t('bulkUpload.alerts.invalidExtension'));
      return;
    }

    if (selectedFile.size > 10 * 1024 * 1024) {
      toast.error(t('bulkUpload.alerts.fileTooLarge'));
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
      if (!res.data.valid) {
        toast.error(t('bulkUpload.alerts.issuesFound', { count: res.data.errors.length }));
      } else {
        toast.success(t('bulkUpload.validationSuccess'));
      }
    } catch (err: any) {
      const errMsg =
        err.response?.data?.error?.message ||
        err.response?.data?.message ||
        t('bulkUpload.alerts.validationFailed');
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
      toast.success(res.data.message || t('bulkUpload.alerts.importSuccess'));
    } catch (err: any) {
      if (err.response?.status === 422 && err.response?.data?.errors) {
        setValidationResult({
          valid: false,
          totalRows: 0,
          counts: { technicians: 0, doctors: 0, processAreas: 0, processes: 0 },
          errors: err.response.data.errors,
        });
        toast.error(t('bulkUpload.alerts.validationReviewIssues'));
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

  const handleClose = () => {
    if (importing || validating) return;
    if (importResult && onSuccess) {
      onSuccess();
    }
    setFile(null);
    setValidationResult(null);
    setImportResult(null);
    onClose();
  };

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={handleClose}
      title={t('bulkUpload.modalTitle')}
      subtitle={t('bulkUpload.modalSubtitle')}
      icon={<FileSpreadsheet size={20} />}
      iconVariant="emerald"
      size="2xl"
      zIndex={1060}
      disableClose={importing || validating}
      footer={
        importResult ? (
          <div className="flex w-full justify-end">
            <button
              type="button"
              onClick={handleClose}
              className="ui-btn-primary w-full sm:w-auto"
            >
              {t('bulkUpload.success.closeBtn')}
            </button>
          </div>
        ) : (
          <div className="flex flex-col-reverse sm:flex-row w-full items-stretch sm:items-center justify-between gap-2.5">
            <button
              type="button"
              onClick={handleClose}
              disabled={importing || validating}
              className="ui-btn-secondary w-full sm:w-auto"
            >
              {t('common.cancel', 'Cancel')}
            </button>

            <div className="flex flex-col sm:flex-row gap-2.5 w-full sm:w-auto">
              {validationResult && !validationResult.valid && (
                <button
                  type="button"
                  onClick={() => runValidation()}
                  disabled={validating || !file}
                  className="ui-btn-secondary w-full sm:w-auto"
                >
                  <RefreshCw size={14} className={validating ? 'animate-spin' : ''} />
                  <span>{t('bulkUpload.revalidateBtn')}</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleImport}
                disabled={
                  !file ||
                  validating ||
                  importing ||
                  (validationResult !== null && !validationResult.valid)
                }
                className="ui-btn-primary w-full sm:w-auto"
              >
                {importing ? (
                  <>
                    <RefreshCw size={15} className="animate-spin" />
                    <span>{t('bulkUpload.importing')}</span>
                  </>
                ) : (
                  <>
                    <span>{t('bulkUpload.importBtn')}</span>
                    <ArrowRight size={15} />
                  </>
                )}
              </button>
            </div>
          </div>
        )
      }
    >
      {importResult ? (
        <div className="py-5 px-2 text-center flex flex-col items-center">
          <div className="w-16 h-16 rounded-full bg-emerald-500/12 border border-emerald-500/25 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mb-4">
            <CheckCircle2 size={34} />
          </div>

          <h3 className="text-[20px] font-extrabold text-slate-900 dark:text-slate-100 mb-1.5">
            {t('bulkUpload.success.title')}
          </h3>
          <p className="text-[13.5px] text-slate-500 dark:text-slate-400 mb-6">
            {t('bulkUpload.success.desc')}{' '}
            <strong className="text-slate-800 dark:text-slate-200">{importResult.branchName}</strong>
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 w-full text-left">
            <KpiStatCard
              label={t('bulkUpload.summary.technicians')}
              value={`+${importResult.imported.technicians}`}
              icon={<Users size={18} />}
              variant="emerald"
            />
            <KpiStatCard
              label={t('bulkUpload.summary.doctors')}
              value={`+${importResult.imported.doctors}`}
              icon={<UserCheck size={18} />}
              variant="blue"
            />
            <KpiStatCard
              label={t('bulkUpload.summary.processAreas')}
              value={`+${importResult.imported.processAreas}`}
              icon={<Layers size={18} />}
              variant="amber"
            />
            <KpiStatCard
              label={t('bulkUpload.summary.processes')}
              value={`+${importResult.imported.processes}`}
              icon={<Cpu size={18} />}
              variant="violet"
            />
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-5">
          {/* Step 1: Download Template */}
          <div className="p-4 sm:p-5 rounded-2xl bg-slate-50/70 dark:bg-[#0C1324] border border-slate-200 dark:border-[#1E2A42] flex flex-col sm:flex-row sm:items-center justify-between gap-3.5">
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 mb-1">
                <StageBadge variant="emerald" size="sm">
                  {t('bulkUpload.step1Tag')}
                </StageBadge>
                <h4 className="text-[14px] font-bold text-slate-900 dark:text-slate-100 m-0">
                  {t('bulkUpload.step1Title')}
                </h4>
              </div>
              <p className="text-[12.5px] text-slate-500 dark:text-slate-400 m-0 leading-relaxed">
                {t('bulkUpload.step1Desc')}
              </p>
            </div>

            <button
              type="button"
              onClick={handleDownloadTemplate}
              disabled={downloading}
              className="ui-btn-secondary !border-emerald-600/40 !text-emerald-700 dark:!text-emerald-400 hover:!bg-emerald-500/10 w-full sm:w-auto shrink-0"
            >
              <Download size={15} />
              <span>{downloading ? t('bulkUpload.downloading') : t('bulkUpload.downloadTemplateBtn')}</span>
            </button>
          </div>

          {/* Step 2: Upload Completed File */}
          <div className="flex flex-col gap-2.5">
            <div className="flex items-center gap-2">
              <StageBadge variant="blue" size="sm">
                {t('bulkUpload.step2Tag')}
              </StageBadge>
              <h4 className="text-[14px] font-bold text-slate-900 dark:text-slate-100 m-0">
                {t('bulkUpload.step2Title')}
              </h4>
            </div>

            <input
              type="file"
              ref={fileInputRef}
              onChange={handleFileChange}
              accept=".xlsx,.xls"
              className="hidden"
            />

            <div
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              className={`rounded-2xl border-2 border-dashed px-5 py-6 text-center cursor-pointer transition-all ${
                isDragging
                  ? 'border-blue-500 bg-blue-500/8'
                  : file
                    ? 'border-emerald-500/60 bg-emerald-500/5'
                    : 'border-slate-300 dark:border-[#1E2A42] bg-slate-50/50 dark:bg-[#0C1324] hover:border-blue-400'
              }`}
            >
              <div
                className={`w-12 h-12 rounded-xl mx-auto mb-2.5 flex items-center justify-center ${
                  file
                    ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                    : 'bg-slate-200/70 dark:bg-[#131B2E] text-slate-500 dark:text-slate-400'
                }`}
              >
                {file ? <CheckCircle2 size={24} /> : <UploadCloud size={24} />}
              </div>

              {file ? (
                <div>
                  <div className="text-[14px] font-bold text-slate-900 dark:text-slate-100 mb-1">
                    {file.name}
                  </div>
                  <div className="text-[12px] text-slate-500 dark:text-slate-400 mb-2">
                    {(file.size / 1024).toFixed(1)} KB •{' '}
                    {file.name.endsWith('.xlsx') ? 'OpenXML Spreadsheet' : 'Excel BIFF8'}
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      fileInputRef.current?.click();
                    }}
                    className="text-[12.5px] font-bold text-blue-600 dark:text-blue-400 underline bg-transparent border-0 cursor-pointer"
                  >
                    {t('bulkUpload.changeFile')}
                  </button>
                </div>
              ) : (
                <div>
                  <div className="text-[13.5px] font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    {t('bulkUpload.dragDropText')}
                  </div>
                  <div className="text-[12px] text-slate-500 dark:text-slate-400">
                    {t('bulkUpload.fileLimitText')}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Validating Spinner */}
          {validating && (
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#0C1324] border border-slate-200 dark:border-[#1E2A42] flex items-center justify-center gap-2.5 text-slate-500 dark:text-slate-400 text-[13px]">
              <RefreshCw size={16} className="animate-spin text-blue-600 dark:text-blue-400" />
              <span>{t('bulkUpload.validating')}</span>
            </div>
          )}

          {/* Validation Success Breakdown */}
          {validationResult?.valid && (
            <div className="p-4 rounded-2xl bg-emerald-500/8 border border-emerald-500/30 flex flex-col gap-3">
              <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 size={18} />
                <span className="text-[13.5px] font-bold">{t('bulkUpload.validationSuccess')}</span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <KpiStatCard
                  label={t('bulkUpload.summary.technicians')}
                  value={validationResult.counts.technicians}
                  icon={<Users size={16} />}
                  variant="emerald"
                />
                <KpiStatCard
                  label={t('bulkUpload.summary.doctors')}
                  value={validationResult.counts.doctors}
                  icon={<UserCheck size={16} />}
                  variant="blue"
                />
                <KpiStatCard
                  label={t('bulkUpload.summary.processAreas')}
                  value={validationResult.counts.processAreas}
                  icon={<Layers size={16} />}
                  variant="amber"
                />
                <KpiStatCard
                  label={t('bulkUpload.summary.processes')}
                  value={validationResult.counts.processes}
                  icon={<Cpu size={16} />}
                  variant="violet"
                />
              </div>
            </div>
          )}

          {/* Validation Errors Table (Paginated per Rule 11) */}
          {validationResult && !validationResult.valid && (
            <div className="rounded-2xl border border-rose-500/30 bg-rose-500/5 p-4 flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex items-center gap-2 text-rose-700 dark:text-rose-300">
                  <AlertTriangle size={18} />
                  <span className="text-[14px] font-extrabold">
                    {t('bulkUpload.validationErrorsTitle', { count: validationResult.errors.length })}
                  </span>
                </div>

                {/* Sheet Filter Pills */}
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
                        onClick={() => setSelectedSheetFilter(sheet)}
                        className={`px-2.5 py-1 text-[11px] font-bold rounded-lg border transition-colors cursor-pointer ${
                          active
                            ? 'bg-rose-600 text-white border-rose-600'
                            : 'bg-white dark:bg-[#0C1324] text-rose-700 dark:text-rose-300 border-rose-300/60 dark:border-rose-500/30 hover:bg-rose-500/10'
                        }`}
                      >
                        {sheet} ({count})
                      </button>
                    );
                  })}
                </div>
              </div>

              <p className="text-[12px] text-rose-700 dark:text-rose-300 m-0">
                {t('bulkUpload.validationErrorsDesc')}
              </p>

              <DataTableShell
                pagination={{
                  currentPage: errorPage,
                  totalPages: errorTotalPages,
                  totalItems: filteredErrors.length,
                  pageSize: errorPageSize,
                  pageSizeOptions: [10, 25, 50, 100],
                  onPageChange: setErrorPage,
                  onPageSizeChange: (sz) => {
                    setErrorPageSize(sz);
                    setErrorPage(1);
                  },
                }}
                mobileCards={
                  <div className="flex flex-col gap-2">
                    {paginatedErrors.map((err, idx) => (
                      <div
                        key={idx}
                        className="rounded-xl border border-rose-200 dark:border-rose-500/30 bg-white dark:bg-[#0C1324] p-3 flex flex-col gap-1.5 text-[12px]"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <StageBadge variant={SHEET_VARIANT[err.sheet] || 'slate'} size="sm">
                            {err.sheet}
                          </StageBadge>
                          <span className="font-mono font-bold text-rose-600 dark:text-rose-400">
                            #{err.row}
                          </span>
                        </div>
                        <div className="font-semibold text-slate-800 dark:text-slate-100">
                          {err.column}{' '}
                          {err.value && (
                            <span className="text-[11px] text-slate-400">("{err.value}")</span>
                          )}
                        </div>
                        <div className="text-rose-600 dark:text-rose-400">{err.message}</div>
                      </div>
                    ))}
                  </div>
                }
              >
                <table className="ui-data-table w-full text-[12.5px]">
                  <thead>
                    <tr>
                      <th className="text-left">{t('bulkUpload.table.sheet')}</th>
                      <th className="text-center w-[70px]">{t('bulkUpload.table.row')}</th>
                      <th className="text-left">{t('bulkUpload.table.column')}</th>
                      <th className="text-left">{t('bulkUpload.table.issue')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {paginatedErrors.map((err, idx) => (
                      <tr key={idx}>
                        <td>
                          <StageBadge variant={SHEET_VARIANT[err.sheet] || 'slate'} size="sm">
                            {err.sheet}
                          </StageBadge>
                        </td>
                        <td className="text-center font-mono font-bold text-rose-600 dark:text-rose-400">
                          #{err.row}
                        </td>
                        <td className="font-semibold text-slate-800 dark:text-slate-100">
                          {err.column}
                          {err.value && (
                            <span className="text-[11px] text-slate-400 ml-1">("{err.value}")</span>
                          )}
                        </td>
                        <td className="text-rose-600 dark:text-rose-400">{err.message}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </DataTableShell>
            </div>
          )}
        </div>
      )}
    </ModalShell>
  );
};
