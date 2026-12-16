import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  clinicPatientService,
  PatientBulkCreatedSummary,
  PatientBulkFieldError,
  PatientBulkImportResponse,
  PatientBulkRowFailure,
  PatientBulkValidationResponse,
} from '../../services/clinicPatientService';
import { useToast } from '../../core/context/ToastContext';
import { exportToCSV } from '../../core/utils/exportUtils';
import {
  AlertBanner,
  AppIcon,
  DataTableShell,
  KpiStatCard,
  ModalShell,
  SegmentedTabs,
  StageBadge,
} from '../ui';

interface PatientBulkUploadModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
}

type FailureCategoryFilter = 'ALL' | 'VALIDATION' | 'DUPLICATE';
type SummaryTab = 'failures' | 'created';

const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10MB
const ACCEPTED_EXTENSIONS = ['.xlsx', '.xls', '.csv'];

export const PatientBulkUploadModal: React.FC<PatientBulkUploadModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
}) => {
  const { t } = useTranslation();
  const { success, error, warning } = useToast();

  const [file, setFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [downloadingFormat, setDownloadingFormat] = useState<'xlsx' | 'csv' | null>(null);
  const [validating, setValidating] = useState(false);
  const [importing, setImporting] = useState(false);

  const [validationResult, setValidationResult] = useState<PatientBulkValidationResponse | null>(
    null,
  );
  const [importResult, setImportResult] = useState<PatientBulkImportResponse | null>(null);

  const [failureFilter, setFailureFilter] = useState<FailureCategoryFilter>('ALL');
  const [failurePage, setFailurePage] = useState(1);
  const [failurePageSize, setFailurePageSize] = useState(10);

  const [summaryTab, setSummaryTab] = useState<SummaryTab>('failures');
  const [createdPage, setCreatedPage] = useState(1);
  const [createdPageSize, setCreatedPageSize] = useState(10);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Reset pagination when data or filter changes
  useEffect(() => {
    setFailurePage(1);
  }, [failureFilter, validationResult, importResult]);

  useEffect(() => {
    setCreatedPage(1);
  }, [importResult]);

  const formatFieldError = (err: PatientBulkFieldError): string => {
    return t(`clinicPatients.bulkUpload.errors.${err.code}`, {
      ...(err.params || {}),
      defaultValue: err.message,
    });
  };

  const formatRowReasons = (failure: PatientBulkRowFailure): string => {
    if (!failure.reasons || failure.reasons.length === 0) {
      return failure.summaryMessage;
    }
    return failure.reasons.map(formatFieldError).join(' • ');
  };

  const formatRowColumns = (failure: PatientBulkRowFailure): string => {
    const cols = Array.from(new Set(failure.reasons.map((r) => r.column).filter(Boolean)));
    return cols.length > 0 ? cols.join(', ') : '—';
  };

  const activeFailures = useMemo<PatientBulkRowFailure[]>(() => {
    if (importResult) return importResult.failures || [];
    if (validationResult) return validationResult.failures || [];
    return [];
  }, [importResult, validationResult]);

  const filteredFailures = useMemo(() => {
    return activeFailures.filter((item) => {
      if (failureFilter === 'ALL') return true;
      return item.category === failureFilter;
    });
  }, [activeFailures, failureFilter]);

  const failureTotalPages = Math.max(1, Math.ceil(filteredFailures.length / failurePageSize));
  const paginatedFailures = useMemo(() => {
    const start = (failurePage - 1) * failurePageSize;
    return filteredFailures.slice(start, start + failurePageSize);
  }, [filteredFailures, failurePage, failurePageSize]);

  const createdPatients = useMemo<PatientBulkCreatedSummary[]>(() => {
    return importResult?.createdPatients || [];
  }, [importResult]);

  const createdTotalPages = Math.max(1, Math.ceil(createdPatients.length / createdPageSize));
  const paginatedCreated = useMemo(() => {
    const start = (createdPage - 1) * createdPageSize;
    return createdPatients.slice(start, start + createdPageSize);
  }, [createdPatients, createdPage, createdPageSize]);

  if (!isOpen) return null;

  const resetUploadState = () => {
    setFile(null);
    setValidationResult(null);
    setImportResult(null);
    setFailureFilter('ALL');
    setFailurePage(1);
    setCreatedPage(1);
    setSummaryTab('failures');
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleClose = () => {
    if (validating || importing) return;
    resetUploadState();
    onClose();
  };

  const handleDownloadTemplate = async (format: 'xlsx' | 'csv') => {
    try {
      setDownloadingFormat(format);
      const { blob, fileName } = await clinicPatientService.downloadBulkTemplate(format);
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', fileName);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
      success(t('clinicPatients.bulkUpload.alerts.templateDownloaded'));
    } catch (err: any) {
      const msg =
        err?.response?.data?.error?.message ||
        err?.response?.data?.message ||
        t('clinicPatients.bulkUpload.alerts.downloadFailed');
      error(msg);
    } finally {
      setDownloadingFormat(null);
    }
  };

  const runValidation = async (targetFile?: File) => {
    const fileToCheck = targetFile || file;
    if (!fileToCheck) return;

    try {
      setValidating(true);
      const res = await clinicPatientService.validateBulkUpload(fileToCheck);
      setValidationResult(res);
      setFailureFilter('ALL');
      setFailurePage(1);

      if (!res.structureValid) {
        error(
          res.structureErrorCode
            ? t(`clinicPatients.bulkUpload.errors.${res.structureErrorCode}`, {
                defaultValue: res.structureError,
              })
            : res.structureError || t('clinicPatients.bulkUpload.structureErrorTitle'),
        );
      } else if (res.validCount > 0 && res.failedCount === 0) {
        success(
          t('clinicPatients.bulkUpload.validationReadyBanner', {
            count: res.validCount,
          }),
        );
      } else if (res.validCount > 0 && res.failedCount > 0) {
        warning(
          t('clinicPatients.bulkUpload.validationPartialBanner', {
            validCount: res.validCount,
            failedCount: res.failedCount,
          }),
        );
      } else {
        error(
          t('clinicPatients.bulkUpload.validationAllFailedBanner', {
            failedCount: res.failedCount,
          }),
        );
      }
    } catch (err: any) {
      const msg =
        err?.response?.data?.error?.message ||
        err?.response?.data?.message ||
        t('clinicPatients.bulkUpload.alerts.validationFailed');
      error(msg);
    } finally {
      setValidating(false);
    }
  };

  const processSelectedFile = (selectedFile: File) => {
    const lowerName = selectedFile.name.toLowerCase();
    const validExt = ACCEPTED_EXTENSIONS.some((ext) => lowerName.endsWith(ext));
    if (!validExt) {
      error(t('clinicPatients.bulkUpload.alerts.invalidExtension'));
      return;
    }

    if (selectedFile.size > MAX_FILE_SIZE_BYTES) {
      error(t('clinicPatients.bulkUpload.alerts.fileTooLarge'));
      return;
    }

    setFile(selectedFile);
    setValidationResult(null);
    setImportResult(null);
    setFailureFilter('ALL');
    setFailurePage(1);
    runValidation(selectedFile);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      processSelectedFile(e.target.files[0]);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      processSelectedFile(e.dataTransfer.files[0]);
    }
  };

  const handleImport = async () => {
    if (!file) return;
    try {
      setImporting(true);
      const res = await clinicPatientService.executeBulkUpload(file);
      setImportResult(res);
      setFailureFilter('ALL');
      setFailurePage(1);
      setCreatedPage(1);
      setSummaryTab(res.failedCount > 0 ? 'failures' : 'created');

      if (res.successCount > 0 && onSuccess) {
        onSuccess();
      }

      if (res.successCount > 0 && res.failedCount === 0) {
        success(
          t('clinicPatients.bulkUpload.alerts.importSuccess', {
            count: res.successCount,
          }),
        );
      } else if (res.successCount > 0 && res.failedCount > 0) {
        warning(
          t('clinicPatients.bulkUpload.alerts.importPartial', {
            successCount: res.successCount,
            failedCount: res.failedCount,
          }),
        );
      } else {
        error(t('clinicPatients.bulkUpload.alerts.importNoneCreated'));
      }
    } catch (err: any) {
      const details = err?.response?.data?.error?.details;
      if (err?.response?.status === 422 && details) {
        setValidationResult(details as PatientBulkValidationResponse);
        error(
          details.structureErrorCode
            ? t(`clinicPatients.bulkUpload.errors.${details.structureErrorCode}`, {
                defaultValue: details.structureError,
              })
            : details.structureError || t('clinicPatients.bulkUpload.structureErrorTitle'),
        );
      } else {
        const msg =
          err?.response?.data?.error?.message ||
          err?.response?.data?.message ||
          t('clinicPatients.bulkUpload.alerts.importFailed');
        error(msg);
      }
    } finally {
      setImporting(false);
    }
  };

  const handleExportFailuresCsv = () => {
    if (activeFailures.length === 0) return;
    exportToCSV(
      `patient_bulk_upload_failures_${new Date().toISOString().slice(0, 10)}`,
      [
        { header: t('clinicPatients.bulkUpload.table.row'), accessor: (r) => r.row },
        { header: t('clinicPatients.bulkUpload.table.patient'), accessor: (r) => r.patientName },
        { header: t('clinicPatients.bulkUpload.table.phone'), accessor: (r) => r.phoneNumber || '' },
        { header: 'Email', accessor: (r) => r.email || '' },
        {
          header: t('clinicPatients.bulkUpload.table.category'),
          accessor: (r) =>
            r.category === 'DUPLICATE'
              ? t('clinicPatients.bulkUpload.table.categoryDuplicate')
              : t('clinicPatients.bulkUpload.table.categoryValidation'),
        },
        {
          header: t('clinicPatients.bulkUpload.table.field'),
          accessor: (r) => formatRowColumns(r),
        },
        {
          header: t('clinicPatients.bulkUpload.table.reason'),
          accessor: (r) => formatRowReasons(r),
        },
      ],
      activeFailures,
    );
    success(t('clinicPatients.bulkUpload.alerts.failedCsvExported'));
  };

  const handleExportCreatedCsv = () => {
    if (createdPatients.length === 0) return;
    exportToCSV(
      `patient_bulk_upload_created_${new Date().toISOString().slice(0, 10)}`,
      [
        {
          header: t('clinicPatients.bulkUpload.table.recordNumber'),
          accessor: (r) => r.recordNumber,
        },
        {
          header: t('clinicPatients.bulkUpload.table.fullName'),
          accessor: (r) => r.fullName,
        },
        {
          header: t('clinicPatients.bulkUpload.table.phone'),
          accessor: (r) => r.phoneNumber,
        },
      ],
      createdPatients,
    );
  };

  const renderFailuresSection = (
    totalFailures: number,
    invalidCount: number,
    duplicateCount: number,
  ) => {
    if (totalFailures === 0) return null;

    return (
      <div className="flex flex-col gap-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                {
                  key: 'ALL',
                  label: t('clinicPatients.bulkUpload.filters.all', { count: totalFailures }),
                  count: totalFailures,
                },
                {
                  key: 'VALIDATION',
                  label: t('clinicPatients.bulkUpload.filters.validation', {
                    count: invalidCount,
                  }),
                  count: invalidCount,
                },
                {
                  key: 'DUPLICATE',
                  label: t('clinicPatients.bulkUpload.filters.duplicate', {
                    count: duplicateCount,
                  }),
                  count: duplicateCount,
                },
              ] as const
            ).map((pill) => {
              if (pill.key !== 'ALL' && pill.count === 0) return null;
              const isActive = failureFilter === pill.key;
              return (
                <button
                  key={pill.key}
                  type="button"
                  onClick={() => setFailureFilter(pill.key)}
                  className={`min-h-[36px] px-3 py-1 rounded-full font-label text-label-md font-semibold border transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-light-error text-white border-transparent'
                      : 'bg-light-surface text-stage-rose-text border-stage-rose-border hover:bg-stage-rose-bg'
                  }`}
                >
                  {pill.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={handleExportFailuresCsv}
            className="ui-btn-secondary !min-h-[38px] text-label-md w-full sm:w-auto"
          >
            <AppIcon name="download" size="sm" />
            <span>{t('clinicPatients.bulkUpload.exportFailedCsvBtn')}</span>
          </button>
        </div>

        <DataTableShell
          isEmpty={filteredFailures.length === 0}
          pagination={
            filteredFailures.length > 0
              ? {
                  currentPage: failurePage,
                  totalPages: failureTotalPages,
                  totalItems: filteredFailures.length,
                  pageSize: failurePageSize,
                  pageSizeOptions: [10, 25, 50, 100],
                  onPageChange: setFailurePage,
                  onPageSizeChange: (sz) => {
                    setFailurePageSize(sz);
                    setFailurePage(1);
                  },
                }
              : null
          }
          mobileCards={paginatedFailures.map((item) => (
            <div key={`${item.row}-${item.category}`} className="p-3.5 space-y-2 bg-light-surface">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-mono text-label-md font-bold text-stage-rose-text shrink-0">
                    #{item.row}
                  </span>
                  <span className="font-body text-body-sm font-bold text-light-on-surface truncate">
                    {item.patientName}
                  </span>
                </div>
                <StageBadge
                  variant={item.category === 'DUPLICATE' ? 'amber' : 'rose'}
                  size="sm"
                >
                  {item.category === 'DUPLICATE'
                    ? t('clinicPatients.bulkUpload.table.categoryDuplicate')
                    : t('clinicPatients.bulkUpload.table.categoryValidation')}
                </StageBadge>
              </div>
              <div className="font-label text-label-sm text-light-on-surface-variant">
                {t('clinicPatients.bulkUpload.table.field')}:{' '}
                <span className="font-semibold text-light-on-surface">
                  {formatRowColumns(item)}
                </span>
              </div>
              <div className="font-body text-body-sm text-stage-rose-text leading-snug">
                {formatRowReasons(item)}
              </div>
            </div>
          ))}
        >
          <table className="w-full min-w-[640px] border-collapse text-left">
            <thead>
              <tr className="bg-slate-well border-b border-hairline-border">
                <th className="px-3.5 py-2.5 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant text-center w-[72px]">
                  {t('clinicPatients.bulkUpload.table.row')}
                </th>
                <th className="px-3.5 py-2.5 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant w-[22%]">
                  {t('clinicPatients.bulkUpload.table.patient')}
                </th>
                <th className="px-3.5 py-2.5 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant w-[14%]">
                  {t('clinicPatients.bulkUpload.table.category')}
                </th>
                <th className="px-3.5 py-2.5 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant w-[20%]">
                  {t('clinicPatients.bulkUpload.table.field')}
                </th>
                <th className="px-3.5 py-2.5 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                  {t('clinicPatients.bulkUpload.table.reason')}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-hairline-border">
              {paginatedFailures.map((item) => (
                <tr key={`${item.row}-${item.category}`} className="hover:bg-slate-well/60">
                  <td className="px-3.5 py-2.5 text-center font-mono text-body-sm font-bold text-stage-rose-text tabular-nums">
                    #{item.row}
                  </td>
                  <td className="px-3.5 py-2.5">
                    <div className="font-body text-body-sm font-semibold text-light-on-surface">
                      {item.patientName}
                    </div>
                    {item.phoneNumber && (
                      <div className="font-mono text-label-sm text-light-on-surface-variant">
                        {item.phoneNumber}
                      </div>
                    )}
                  </td>
                  <td className="px-3.5 py-2.5">
                    <StageBadge
                      variant={item.category === 'DUPLICATE' ? 'amber' : 'rose'}
                      size="sm"
                    >
                      {item.category === 'DUPLICATE'
                        ? t('clinicPatients.bulkUpload.table.categoryDuplicate')
                        : t('clinicPatients.bulkUpload.table.categoryValidation')}
                    </StageBadge>
                  </td>
                  <td className="px-3.5 py-2.5 font-body text-body-sm font-semibold text-light-on-surface">
                    {formatRowColumns(item)}
                  </td>
                  <td className="px-3.5 py-2.5 font-body text-body-sm text-stage-rose-text leading-snug">
                    {formatRowReasons(item)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </DataTableShell>
      </div>
    );
  };

  const renderCreatedSection = () => {
    if (createdPatients.length === 0) return null;

    return (
      <div className="flex flex-col gap-3">
        <div className="flex justify-end">
          <button
            type="button"
            onClick={handleExportCreatedCsv}
            className="ui-btn-secondary !min-h-[38px] text-label-md w-full sm:w-auto"
          >
            <AppIcon name="download" size="sm" />
            <span>{t('clinicPatients.bulkUpload.exportCreatedCsvBtn')}</span>
          </button>
        </div>

        <DataTableShell
          isEmpty={createdPatients.length === 0}
          pagination={{
            currentPage: createdPage,
            totalPages: createdTotalPages,
            totalItems: createdPatients.length,
            pageSize: createdPageSize,
            pageSizeOptions: [10, 25, 50, 100],
            onPageChange: setCreatedPage,
            onPageSizeChange: (sz) => {
              setCreatedPageSize(sz);
              setCreatedPage(1);
            },
          }}
          mobileCards={paginatedCreated.map((p) => (
            <div
              key={p.id}
              className="p-3.5 flex items-center justify-between gap-2 bg-light-surface"
            >
              <div className="min-w-0">
                <div className="font-body text-body-sm font-bold text-light-on-surface truncate">
                  {p.fullName}
                </div>
                <div className="font-mono text-label-sm text-light-on-surface-variant mt-0.5">
                  {p.phoneNumber}
                </div>
              </div>
              <StageBadge variant="blue" size="sm" mono>
                {p.recordNumber}
              </StageBadge>
            </div>
          ))}
        >
          <table className="w-full min-w-[520px] border-collapse text-left">
            <thead>
              <tr className="bg-slate-well border-b border-hairline-border">
                <th className="px-4 py-2.5 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant w-[28%]">
                  {t('clinicPatients.bulkUpload.table.recordNumber')}
                </th>
                <th className="px-4 py-2.5 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                  {t('clinicPatients.bulkUpload.table.fullName')}
                </th>
                <th className="px-4 py-2.5 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant w-[28%]">
                  {t('clinicPatients.bulkUpload.table.phone')}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-hairline-border">
              {paginatedCreated.map((p) => (
                <tr key={p.id} className="hover:bg-slate-well/60">
                  <td className="px-4 py-2.5">
                    <StageBadge variant="blue" size="sm" mono>
                      {p.recordNumber}
                    </StageBadge>
                  </td>
                  <td className="px-4 py-2.5 font-body text-body-sm font-semibold text-light-on-surface">
                    {p.fullName}
                  </td>
                  <td className="px-4 py-2.5 font-mono text-body-sm text-light-on-surface-variant">
                    {p.phoneNumber}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </DataTableShell>
      </div>
    );
  };

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={handleClose}
      title={t('clinicPatients.bulkUpload.modalTitle')}
      subtitle={t('clinicPatients.bulkUpload.modalSubtitle')}
      icon={<AppIcon name="upload_file" size="md" />}
      iconVariant="blue"
      size="2xl"
      zIndex={1060}
      disableClose={validating || importing}
      footer={
        importResult ? (
          <div className="flex flex-col-reverse sm:flex-row w-full items-stretch sm:items-center justify-between gap-2.5">
            <button
              type="button"
              onClick={resetUploadState}
              className="ui-btn-secondary !min-h-[42px] w-full sm:w-auto"
            >
              <AppIcon name="upload_file" size="sm" />
              <span>{t('clinicPatients.bulkUpload.success.uploadAnotherBtn')}</span>
            </button>
            <button
              type="button"
              onClick={handleClose}
              className="ui-btn-primary !min-h-[42px] w-full sm:w-auto"
            >
              <span>{t('clinicPatients.bulkUpload.success.closeBtn')}</span>
            </button>
          </div>
        ) : (
          <div className="flex flex-col-reverse sm:flex-row w-full items-stretch sm:items-center justify-between gap-2.5">
            <button
              type="button"
              onClick={handleClose}
              disabled={validating || importing}
              className="ui-btn-secondary !min-h-[42px] w-full sm:w-auto"
            >
              {t('common.cancel', 'Cancel')}
            </button>

            <div className="flex flex-col sm:flex-row gap-2.5 w-full sm:w-auto">
              {validationResult && !validationResult.valid && file && (
                <button
                  type="button"
                  onClick={() => runValidation()}
                  disabled={validating || importing}
                  className="ui-btn-secondary !min-h-[42px] w-full sm:w-auto"
                >
                  <AppIcon
                    name="refresh"
                    size="sm"
                    className={validating ? 'animate-spin' : ''}
                  />
                  <span>{t('clinicPatients.bulkUpload.revalidateBtn')}</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleImport}
                disabled={
                  !file ||
                  validating ||
                  importing ||
                  !validationResult ||
                  !validationResult.structureValid ||
                  validationResult.validCount === 0
                }
                className="ui-btn-primary !min-h-[42px] w-full sm:w-auto"
              >
                {importing ? (
                  <>
                    <AppIcon name="progress_activity" size="sm" className="animate-spin" />
                    <span>{t('clinicPatients.bulkUpload.importing')}</span>
                  </>
                ) : (
                  <>
                    <span>
                      {validationResult && validationResult.failedCount > 0
                        ? t('clinicPatients.bulkUpload.importValidOnlyBtn', {
                            validCount: validationResult.validCount,
                            failedCount: validationResult.failedCount,
                          })
                        : t('clinicPatients.bulkUpload.importAllBtn', {
                            count: validationResult?.validCount || 0,
                          })}
                    </span>
                    <AppIcon name="arrow_forward" size="sm" />
                  </>
                )}
              </button>
            </div>
          </div>
        )
      }
    >
      {importResult ? (
        <div className="flex flex-col gap-5">
          {/* Summary Banner Header */}
          <div className="flex flex-col items-center text-center pt-1">
            <div
              className={`w-14 h-14 rounded-full border flex items-center justify-center mb-3 ${
                importResult.successCount === 0
                  ? 'bg-stage-rose-bg border-stage-rose-border text-stage-rose-text'
                  : importResult.failedCount > 0
                    ? 'bg-stage-amber-bg border-stage-amber-border text-stage-amber-text'
                    : 'bg-stage-emerald-bg border-stage-emerald-border text-stage-emerald-text'
              }`}
            >
              <AppIcon
                name={
                  importResult.successCount === 0
                    ? 'error'
                    : importResult.failedCount > 0
                      ? 'warning'
                      : 'check_circle'
                }
                size="xl"
              />
            </div>

            <h3 className="font-headline text-headline-sm font-bold text-light-on-surface m-0">
              {importResult.successCount === 0
                ? t('clinicPatients.bulkUpload.success.noneTitle')
                : importResult.failedCount > 0
                  ? t('clinicPatients.bulkUpload.success.partialTitle')
                  : t('clinicPatients.bulkUpload.success.title')}
            </h3>
            <p className="font-body text-body-sm text-light-on-surface-variant mt-1 mb-0">
              {t('clinicPatients.bulkUpload.success.desc', { total: importResult.totalRows })}{' '}
              <strong className="text-light-on-surface">{importResult.branchName}</strong>
            </p>
          </div>

          {/* 4 Summary KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <KpiStatCard
              label={t('clinicPatients.bulkUpload.summary.totalRows')}
              value={importResult.totalRows}
              icon={<AppIcon name="table_rows" size="md" />}
              variant="blue"
            />
            <KpiStatCard
              label={t('clinicPatients.bulkUpload.summary.successfulCount')}
              value={importResult.successCount}
              icon={<AppIcon name="check_circle" size="md" />}
              variant="emerald"
            />
            <KpiStatCard
              label={t('clinicPatients.bulkUpload.summary.failedCount')}
              value={importResult.failedCount}
              icon={<AppIcon name="error" size="md" />}
              variant="rose"
            />
            <KpiStatCard
              label={t('clinicPatients.bulkUpload.summary.duplicateCount')}
              value={importResult.duplicateCount}
              icon={<AppIcon name="content_copy" size="md" />}
              variant="amber"
            />
          </div>

          {/* Failures / Created Segmented View */}
          {importResult.failedCount > 0 && importResult.successCount > 0 && (
            <SegmentedTabs<SummaryTab>
              fullWidth
              value={summaryTab}
              onChange={(val) => setSummaryTab(val)}
              items={[
                {
                  key: 'failures',
                  label: t('clinicPatients.bulkUpload.tabs.failures', {
                    count: importResult.failedCount,
                  }),
                  icon: <AppIcon name="warning" size="sm" />,
                },
                {
                  key: 'created',
                  label: t('clinicPatients.bulkUpload.tabs.created', {
                    count: importResult.successCount,
                  }),
                  icon: <AppIcon name="check_circle" size="sm" />,
                },
              ]}
            />
          )}

          {importResult.failedCount > 0 &&
            (importResult.successCount === 0 || summaryTab === 'failures') &&
            renderFailuresSection(
              importResult.failedCount,
              importResult.invalidCount,
              importResult.duplicateCount,
            )}

          {importResult.successCount > 0 &&
            (importResult.failedCount === 0 || summaryTab === 'created') &&
            renderCreatedSection()}
        </div>
      ) : (
        <div className="flex flex-col gap-5">
          {/* Step 1: Download Fixed Template */}
          <div className="p-4 sm:p-5 rounded-xl bg-light-surface-container-low border border-hairline-border flex flex-col gap-3.5">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 mb-1">
                  <StageBadge variant="blue" size="sm" mono>
                    {t('clinicPatients.bulkUpload.step1Tag')}
                  </StageBadge>
                  <h4 className="font-headline text-title-sm font-bold text-light-on-surface m-0">
                    {t('clinicPatients.bulkUpload.step1Title')}
                  </h4>
                </div>
                <p className="font-body text-body-sm text-light-on-surface-variant m-0 leading-relaxed">
                  {t('clinicPatients.bulkUpload.step1Desc')}
                </p>
              </div>
            </div>

            <div className="text-label-sm text-light-on-surface-variant bg-light-surface rounded-lg border border-hairline-border px-3 py-2 flex items-start gap-2">
              <AppIcon name="info" size="sm" className="text-medical-blue shrink-0 mt-0.5" />
              <span>{t('clinicPatients.bulkUpload.fixedHeadersHint')}</span>
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5">
              <button
                type="button"
                onClick={() => handleDownloadTemplate('xlsx')}
                disabled={downloadingFormat !== null}
                className="ui-btn-secondary !min-h-[42px] !border-sky-600/40 !text-medical-blue hover:!bg-sky-500/10 w-full sm:w-auto"
              >
                <AppIcon name="download" size="sm" />
                <span>
                  {downloadingFormat === 'xlsx'
                    ? t('clinicPatients.bulkUpload.downloading')
                    : t('clinicPatients.bulkUpload.downloadXlsxBtn')}
                </span>
              </button>

              <button
                type="button"
                onClick={() => handleDownloadTemplate('csv')}
                disabled={downloadingFormat !== null}
                className="ui-btn-secondary !min-h-[42px] w-full sm:w-auto"
              >
                <AppIcon name="download" size="sm" />
                <span>
                  {downloadingFormat === 'csv'
                    ? t('clinicPatients.bulkUpload.downloading')
                    : t('clinicPatients.bulkUpload.downloadCsvBtn')}
                </span>
              </button>
            </div>
          </div>

          {/* Step 2: Upload Completed File */}
          <div className="flex flex-col gap-2.5">
            <div className="flex items-center gap-2">
              <StageBadge variant="emerald" size="sm" mono>
                {t('clinicPatients.bulkUpload.step2Tag')}
              </StageBadge>
              <h4 className="font-headline text-title-sm font-bold text-light-on-surface m-0">
                {t('clinicPatients.bulkUpload.step2Title')}
              </h4>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={handleFileChange}
              className="hidden"
            />

            <div
              role="button"
              tabIndex={0}
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={(e) => {
                e.preventDefault();
                setIsDragging(false);
              }}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  fileInputRef.current?.click();
                }
              }}
              className={`rounded-xl border-2 border-dashed px-4 py-6 text-center cursor-pointer transition-all ${
                isDragging
                  ? 'border-medical-blue bg-sky-500/8'
                  : file
                    ? 'border-emerald-500/60 bg-emerald-500/5'
                    : 'border-hairline-border bg-light-surface-container-low hover:border-medical-blue/60'
              }`}
            >
              <div
                className={`w-12 h-12 rounded-xl mx-auto mb-2.5 flex items-center justify-center ${
                  file
                    ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                    : 'bg-light-surface text-light-on-surface-variant border border-hairline-border'
                }`}
              >
                <AppIcon name={file ? 'check_circle' : 'cloud_upload'} size="xl" />
              </div>

              {file ? (
                <div>
                  <div className="font-body text-body-md font-bold text-light-on-surface mb-1 break-all">
                    {file.name}
                  </div>
                  <div className="font-mono text-label-sm text-light-on-surface-variant mb-2.5">
                    {(file.size / 1024).toFixed(1)} KB
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      fileInputRef.current?.click();
                    }}
                    className="min-h-[36px] px-3 py-1 rounded-md text-label-md font-semibold text-medical-blue underline bg-transparent border-0 cursor-pointer"
                  >
                    {t('clinicPatients.bulkUpload.changeFile')}
                  </button>
                </div>
              ) : (
                <div>
                  <div className="font-body text-body-md font-semibold text-light-on-surface mb-1">
                    {t('clinicPatients.bulkUpload.dragDropText')}
                  </div>
                  <div className="font-body text-body-sm text-light-on-surface-variant">
                    {t('clinicPatients.bulkUpload.fileLimitText')}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Validating Spinner */}
          {validating && (
            <div className="p-4 rounded-xl bg-light-surface-container-low border border-hairline-border flex items-center justify-center gap-2.5 text-light-on-surface-variant text-body-sm">
              <AppIcon name="progress_activity" size="lg" className="animate-spin text-medical-blue" />
              <span>{t('clinicPatients.bulkUpload.validating')}</span>
            </div>
          )}

          {/* Structural Template Failure */}
          {validationResult && !validationResult.structureValid && (
            <div className="flex flex-col gap-3">
              <AlertBanner
                variant="rose"
                title={t('clinicPatients.bulkUpload.structureErrorTitle')}
                message={
                  validationResult.structureErrorCode
                    ? t(`clinicPatients.bulkUpload.errors.${validationResult.structureErrorCode}`, {
                        defaultValue: validationResult.structureError,
                      })
                    : validationResult.structureError
                }
              />

              {validationResult.structureErrorCode === 'HEADER_MISMATCH' && (
                <div className="rounded-xl border border-hairline-border bg-light-surface-container-low p-3.5 space-y-2.5 text-label-sm">
                  <div>
                    <div className="font-semibold text-light-on-surface mb-1">
                      {t('clinicPatients.bulkUpload.expectedHeadersLabel')}:
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {validationResult.expectedHeaders.map((h, i) => (
                        <span
                          key={`${h}-${i}`}
                          className="px-2 py-0.5 rounded bg-light-surface border border-hairline-border font-mono text-[11px] text-light-on-surface"
                        >
                          {i + 1}. {h}
                        </span>
                      ))}
                    </div>
                  </div>
                  {validationResult.foundHeaders && validationResult.foundHeaders.length > 0 && (
                    <div>
                      <div className="font-semibold text-stage-rose-text mb-1">
                        {t('clinicPatients.bulkUpload.foundHeadersLabel')}:
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {validationResult.foundHeaders.map((h, i) => {
                          const matches = validationResult.expectedHeaders[i] === h;
                          return (
                            <span
                              key={`${h}-${i}`}
                              className={`px-2 py-0.5 rounded border font-mono text-[11px] ${
                                matches
                                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                                  : 'bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300'
                              }`}
                            >
                              {i + 1}. {h || '∅'}
                            </span>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Row-Level Validation Preview */}
          {validationResult && validationResult.structureValid && (
            <div className="flex flex-col gap-3.5">
              <AlertBanner
                variant={
                  validationResult.validCount === 0
                    ? 'rose'
                    : validationResult.failedCount > 0
                      ? 'amber'
                      : 'emerald'
                }
                message={
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span>
                      {validationResult.validCount === 0
                        ? t('clinicPatients.bulkUpload.validationAllFailedBanner', {
                            failedCount: validationResult.failedCount,
                          })
                        : validationResult.failedCount > 0
                          ? t('clinicPatients.bulkUpload.validationPartialBanner', {
                              validCount: validationResult.validCount,
                              failedCount: validationResult.failedCount,
                            })
                          : t('clinicPatients.bulkUpload.validationReadyBanner', {
                              count: validationResult.validCount,
                            })}
                    </span>
                    <StageBadge variant="blue" size="sm">
                      {t('clinicPatients.bulkUpload.targetBranchLabel')}:{' '}
                      {validationResult.branchName}
                    </StageBadge>
                  </div>
                }
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <KpiStatCard
                  label={t('clinicPatients.bulkUpload.summary.totalRows')}
                  value={validationResult.totalRows}
                  icon={<AppIcon name="table_rows" size="md" />}
                  variant="blue"
                />
                <KpiStatCard
                  label={t('clinicPatients.bulkUpload.summary.validRows')}
                  value={validationResult.validCount}
                  icon={<AppIcon name="check_circle" size="md" />}
                  variant="emerald"
                />
                <KpiStatCard
                  label={t('clinicPatients.bulkUpload.summary.invalidCount')}
                  value={validationResult.invalidCount}
                  icon={<AppIcon name="error" size="md" />}
                  variant="rose"
                />
                <KpiStatCard
                  label={t('clinicPatients.bulkUpload.summary.duplicateCount')}
                  value={validationResult.duplicateCount}
                  icon={<AppIcon name="content_copy" size="md" />}
                  variant="amber"
                />
              </div>

              {renderFailuresSection(
                validationResult.failedCount,
                validationResult.invalidCount,
                validationResult.duplicateCount,
              )}
            </div>
          )}
        </div>
      )}
    </ModalShell>
  );
};
