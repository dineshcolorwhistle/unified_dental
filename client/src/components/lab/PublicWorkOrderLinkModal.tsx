import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Check,
  Clock,
  Copy,
  ExternalLink,
  Link2,
  Loader2,
  Search,
  ShieldCheck,
  Stethoscope,
} from 'lucide-react';
import { useToast } from '../../core/context/ToastContext';
import { formatDateTime } from '../../core/utils/dateUtils';
import { getApiErrorMessage } from '../../core/utils/apiError';
import { getTenantPublicWorkOrderUrl } from '../../core/utils/tenantContext';
import {
  publicWorkOrderService,
  type GeneratedWorkOrderPublicLink,
  type PublicLinkDoctorItem,
} from '../../services/workOrderService';
import { Pagination } from '../common/Pagination';
import { AlertBanner, BentoCard, EmptyState, ModalShell, StageBadge } from '../ui';

export interface PublicWorkOrderLinkModalProps {
  isOpen: boolean;
  onClose: () => void;
}

function formatCountdown(remainingMs: number): string {
  const totalSeconds = Math.max(0, Math.floor(remainingMs / 1000));
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const PublicWorkOrderLinkModal: React.FC<PublicWorkOrderLinkModalProps> = ({
  isOpen,
  onClose,
}) => {
  const { t } = useTranslation();
  const { toast } = useToast();

  const [loadingDoctors, setLoadingDoctors] = useState(false);
  const [branch, setBranch] = useState<{ id: string; name: string; code?: string | null } | null>(
    null,
  );
  const [doctors, setDoctors] = useState<PublicLinkDoctorItem[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [selectedDoctorId, setSelectedDoctorId] = useState<string>('');

  const [generating, setGenerating] = useState(false);
  const [generatedLink, setGeneratedLink] = useState<GeneratedWorkOrderPublicLink | null>(null);
  const [copied, setCopied] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const fetchDoctors = useCallback(async () => {
    setLoadingDoctors(true);
    setLoadError(null);
    try {
      const res = await publicWorkOrderService.getBranchDoctors();
      setBranch(res.branch);
      setDoctors(Array.isArray(res.doctors) ? res.doctors : []);
    } catch (err) {
      const msg = getApiErrorMessage(err, t('workOrders.publicLinkModal.alerts.loadDoctorsFailed'));
      setLoadError(msg);
      setDoctors([]);
    } finally {
      setLoadingDoctors(false);
    }
  }, [t]);

  useEffect(() => {
    if (isOpen) {
      setSearch('');
      setCurrentPage(1);
      setSelectedDoctorId('');
      setGeneratedLink(null);
      setCopied(false);
      setNowMs(Date.now());
      fetchDoctors();
    }
  }, [isOpen, fetchDoctors]);

  // Live 1-second countdown once a link is generated
  useEffect(() => {
    if (!isOpen || !generatedLink) return;
    setNowMs(Date.now());
    const interval = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(interval);
  }, [isOpen, generatedLink]);

  const filteredDoctors = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return doctors;
    return doctors.filter(
      (doc) =>
        doc.name.toLowerCase().includes(q) ||
        (doc.clinicName && doc.clinicName.toLowerCase().includes(q)) ||
        (doc.specialization && doc.specialization.toLowerCase().includes(q)) ||
        (doc.email && doc.email.toLowerCase().includes(q)),
    );
  }, [doctors, search]);

  const totalPages = Math.max(1, Math.ceil(filteredDoctors.length / pageSize));
  const paginatedDoctors = useMemo(() => {
    const safePage = Math.min(currentPage, totalPages);
    const start = (safePage - 1) * pageSize;
    return filteredDoctors.slice(start, start + pageSize);
  }, [filteredDoctors, currentPage, pageSize, totalPages]);

  const selectedDoctor = useMemo(
    () => doctors.find((d) => d.id === selectedDoctorId) || null,
    [doctors, selectedDoctorId],
  );

  const generatedUrl = useMemo(() => {
    if (!generatedLink) return '';
    return getTenantPublicWorkOrderUrl(generatedLink.tenant.slug, generatedLink.token);
  }, [generatedLink]);

  const remainingMs = generatedLink
    ? Math.max(0, new Date(generatedLink.expiresAt).getTime() - nowMs)
    : 0;
  const isGeneratedExpired = Boolean(generatedLink) && remainingMs <= 0;
  const isExpiringSoon = Boolean(generatedLink) && remainingMs > 0 && remainingMs <= 5 * 60 * 1000;

  const handleGenerate = async () => {
    if (!selectedDoctorId) {
      toast.error(t('workOrders.publicLinkModal.alerts.selectDoctorRequired'));
      return;
    }

    setGenerating(true);
    try {
      const result = await publicWorkOrderService.generateLink(selectedDoctorId);
      setGeneratedLink(result);
      setNowMs(Date.now());
      setCopied(false);
      toast.success(
        t('workOrders.publicLinkModal.alerts.generateSuccess', {
          doctor: result.doctor.name,
        }),
      );
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('workOrders.publicLinkModal.alerts.generateFailed')));
    } finally {
      setGenerating(false);
    }
  };

  const handleCopy = async () => {
    if (!generatedUrl) return;
    try {
      await navigator.clipboard.writeText(generatedUrl);
      setCopied(true);
      toast.success(t('workOrders.publicLinkModal.alerts.copySuccess'));
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.error(t('workOrders.publicLinkModal.alerts.copyFailed'));
    }
  };

  const handleResetToDoctorList = () => {
    setGeneratedLink(null);
    setCopied(false);
  };

  if (!isOpen) return null;

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={onClose}
      title={t('workOrders.publicLinkModal.title')}
      subtitle={t('workOrders.publicLinkModal.subtitle')}
      icon={<Link2 size={20} />}
      iconVariant="blue"
      size="2xl"
      zIndex={1065}
      disableClose={generating}
      headerBadge={
        branch ? (
          <StageBadge variant="blue" size="sm" mono>
            {branch.code ? `${branch.name} (${branch.code})` : branch.name}
          </StageBadge>
        ) : undefined
      }
      footer={
        generatedLink ? (
          <div className="w-full flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2.5">
            <button
              type="button"
              onClick={handleResetToDoctorList}
              className="ui-btn-secondary w-full sm:w-auto min-h-[44px] sm:min-h-[38px]"
            >
              {t('workOrders.publicLinkModal.generateAnotherBtn')}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="ui-btn-primary w-full sm:w-auto min-h-[44px] sm:min-h-[38px]"
            >
              {t('common.close', 'Close')}
            </button>
          </div>
        ) : (
          <div className="w-full flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2.5">
            <button
              type="button"
              onClick={onClose}
              disabled={generating}
              className="ui-btn-secondary w-full sm:w-auto min-h-[44px] sm:min-h-[38px]"
            >
              {t('common.cancel', 'Cancel')}
            </button>
            <button
              type="button"
              onClick={handleGenerate}
              disabled={!selectedDoctorId || generating || loadingDoctors}
              className="ui-btn-primary w-full sm:w-auto min-h-[44px] sm:min-h-[38px]"
            >
              {generating ? (
                <>
                  <Loader2 size={16} className="animate-spin" />
                  <span>{t('workOrders.publicLinkModal.generatingBtn')}</span>
                </>
              ) : (
                <>
                  <Link2 size={16} />
                  <span>{t('workOrders.publicLinkModal.generateLinkBtn')}</span>
                </>
              )}
            </button>
          </div>
        )
      }
    >
      <div className="flex flex-col gap-4">
        {generatedLink ? (
          <>
            {/* Expiry & Single-Use Banner */}
            <div
              className={`rounded-lg border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                isGeneratedExpired
                  ? 'border-stage-rose-border bg-stage-rose-bg text-stage-rose-text'
                  : isExpiringSoon
                  ? 'border-stage-amber-border bg-stage-amber-bg text-stage-amber-text'
                  : 'border-stage-emerald-border bg-stage-emerald-bg text-stage-emerald-text'
              }`}
            >
              <div className="flex items-start gap-3 min-w-0">
                <Clock size={20} className="shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <div className="font-display text-title-sm font-bold">
                    {isGeneratedExpired
                      ? t('workOrders.publicLinkModal.expiredBadge')
                      : t('workOrders.publicLinkModal.expiryBannerTitle')}
                  </div>
                  <div className="font-body text-body-sm opacity-90 mt-0.5">
                    {t('workOrders.publicLinkModal.expiresAtLabel')}:{' '}
                    <span className="font-mono font-semibold">
                      {formatDateTime(generatedLink.expiresAt)}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <StageBadge
                  variant={isGeneratedExpired ? 'rose' : isExpiringSoon ? 'amber' : 'emerald'}
                  size="md"
                  mono
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Clock size={12} />
                    <span>
                      {isGeneratedExpired
                        ? '00:00'
                        : `${t('workOrders.publicLinkModal.expiryCountdownLabel')}: ${formatCountdown(
                            remainingMs,
                          )}`}
                    </span>
                  </span>
                </StageBadge>

                <StageBadge variant="blue" size="md">
                  <span className="inline-flex items-center gap-1">
                    <ShieldCheck size={12} />
                    <span>{t('workOrders.publicLinkModal.singleUseBadge')}</span>
                  </span>
                </StageBadge>
              </div>
            </div>

            {/* Selected Doctor & Branch Summary */}
            <BentoCard padding="md" className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-hairline-border">
                <div className="flex items-center gap-2 min-w-0">
                  <Stethoscope size={17} className="text-light-primary shrink-0" />
                  <div className="min-w-0">
                    <div className="font-label text-label-sm uppercase tracking-wider text-light-on-surface-variant">
                      {t('workOrders.publicLinkModal.selectedDoctorLabel')}
                    </div>
                    <div className="font-display text-title-md font-bold text-light-on-surface truncate">
                      {generatedLink.doctor.name}
                      {generatedLink.doctor.clinicName
                        ? ` · ${generatedLink.doctor.clinicName}`
                        : ''}
                    </div>
                  </div>
                </div>

                <StageBadge variant="slate" size="sm">
                  {generatedLink.doctor.type === 'INTEGRATED'
                    ? t('labDoctors.typeIntegrated')
                    : t('labDoctors.typeLocal')}
                </StageBadge>
              </div>

              <p className="font-body text-body-sm text-light-on-surface-variant m-0">
                {t('workOrders.publicLinkModal.linkReadyNotice')}
              </p>

              {/* Copyable Public URL */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={generatedUrl}
                  onFocus={(e) => e.currentTarget.select()}
                  aria-label={t('workOrders.publicLinkModal.title')}
                  className="ui-input flex-1 min-h-[44px] font-mono text-label-md !bg-light-surface-container-low"
                />

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="ui-btn-primary flex-1 sm:flex-initial min-h-[44px]"
                  >
                    {copied ? <Check size={16} /> : <Copy size={16} />}
                    <span>
                      {copied
                        ? t('workOrders.publicLinkModal.copiedBtn')
                        : t('workOrders.publicLinkModal.copyLinkBtn')}
                    </span>
                  </button>

                  <a
                    href={generatedUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="ui-btn-secondary flex-1 sm:flex-initial min-h-[44px] no-underline"
                  >
                    <ExternalLink size={16} />
                    <span>{t('workOrders.publicLinkModal.openLinkBtn')}</span>
                  </a>
                </div>
              </div>
            </BentoCard>
          </>
        ) : (
          <>
            <AlertBanner
              variant="info"
              description={t('workOrders.publicLinkModal.validityNotice')}
            />

            {/* Search Bar & Count */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="relative flex-1">
                <Search
                  size={16}
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-light-on-surface-variant"
                />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setCurrentPage(1);
                  }}
                  placeholder={t('workOrders.publicLinkModal.searchDoctorsPlaceholder')}
                  className="ui-input !pl-9 min-h-[44px] sm:min-h-[40px]"
                />
              </div>

              <StageBadge variant="blue" size="md" mono>
                {t('workOrders.publicLinkModal.doctorsCount', {
                  count: filteredDoctors.length,
                })}
              </StageBadge>
            </div>

            {loadingDoctors ? (
              <div className="py-12 flex flex-col items-center justify-center gap-3 text-light-on-surface-variant">
                <Loader2 size={26} className="animate-spin text-light-primary" />
                <span className="font-body text-body-sm">{t('common.loading', 'Loading...')}</span>
              </div>
            ) : loadError ? (
              <AlertBanner variant="danger" description={loadError} />
            ) : filteredDoctors.length === 0 ? (
              <EmptyState
                icon="person_off"
                title={t('workOrders.publicLinkModal.noDoctorsTitle')}
                description={t('workOrders.publicLinkModal.noDoctorsDesc')}
              />
            ) : (
              <div className="flex flex-col gap-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {paginatedDoctors.map((doc) => {
                    const isSelected = selectedDoctorId === doc.id;
                    return (
                      <button
                        key={doc.id}
                        type="button"
                        aria-pressed={isSelected}
                        onClick={() => setSelectedDoctorId(doc.id)}
                        className={`w-full text-left rounded-lg border p-3.5 min-h-[56px] transition-all flex items-start justify-between gap-3 cursor-pointer ${
                          isSelected
                            ? 'border-light-primary bg-light-primary/8 ring-2 ring-light-primary/20 shadow-bento'
                            : 'border-hairline-border bg-light-surface hover:bg-slate-well/60'
                        }`}
                      >
                        <div className="flex items-start gap-2.5 min-w-0">
                          <div
                            className={`mt-0.5 w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                              isSelected
                                ? 'border-light-primary bg-light-primary text-white'
                                : 'border-hairline-border bg-light-surface'
                            }`}
                          >
                            {isSelected && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
                          </div>

                          <div className="min-w-0">
                            <div className="font-display text-body-md font-bold text-light-on-surface truncate">
                              {doc.name}
                            </div>
                            {doc.clinicName && (
                              <div className="font-body text-label-md text-light-on-surface-variant truncate mt-0.5">
                                {doc.clinicName}
                              </div>
                            )}
                            {(doc.specialization || doc.email) && (
                              <div className="font-body text-label-sm text-light-on-surface-variant/85 truncate mt-0.5">
                                {[doc.specialization, doc.email].filter(Boolean).join(' · ')}
                              </div>
                            )}
                          </div>
                        </div>

                        <StageBadge
                          variant={doc.type === 'INTEGRATED' ? 'violet' : 'slate'}
                          size="sm"
                        >
                          {doc.type === 'INTEGRATED'
                            ? t('labDoctors.typeIntegrated')
                            : t('labDoctors.typeLocal')}
                        </StageBadge>
                      </button>
                    );
                  })}
                </div>

                {/* Rule 11 Mandatory Pagination */}
                <Pagination
                  variant="standalone"
                  currentPage={Math.min(currentPage, totalPages)}
                  totalPages={totalPages}
                  totalItems={filteredDoctors.length}
                  pageSize={pageSize}
                  pageSizeOptions={[10, 25, 50, 100]}
                  onPageChange={(page) => setCurrentPage(page)}
                  onPageSizeChange={(sz) => {
                    setPageSize(sz);
                    setCurrentPage(1);
                  }}
                />
              </div>
            )}

            {selectedDoctor && (
              <div className="rounded-lg border border-stage-blue-border bg-stage-blue-bg px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-stage-blue-text text-body-sm">
                <span>
                  {t('workOrders.publicLinkModal.selectedDoctorLabel')}:{' '}
                  <strong>{selectedDoctor.name}</strong>
                </span>
                <span className="font-mono text-label-md font-semibold">
                  {t('workOrders.publicLinkModal.singleUseBadge')} · 30m
                </span>
              </div>
            )}
          </>
        )}
      </div>
    </ModalShell>
  );
};
