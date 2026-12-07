import React, { useEffect, useState, useMemo } from 'react';
import { useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Activity,
  Check,
  CheckCircle2,
  Clock,
  Layers,
  Palette,
  PauseCircle,
  Send,
  Sparkles,
  XCircle,
} from 'lucide-react';
import api from '../services/api';
import { formatDate } from '../core/utils/dateUtils';
import { LanguageSwitcher } from '../components/layout/LanguageSwitcher';
import { ThemeSwitcher } from '../components/layout/ThemeSwitcher';
import { BentoCard } from '../components/ui/BentoCard';
import { AlertBanner, EmptyState } from '../components/ui/AlertBanner';
import { ModalShell } from '../components/ui/ModalShell';
import { IconWell, StageBadge, type StageVariant } from '../components/ui/StageBadge';
import { ToothIcon } from '../components/common/ToothIcon';

interface TrackingWorkOrder {
  id: string;
  folioNumber: string;
  fileNumber?: string | null;
  boxNumber?: string | null;
  patient?: string | null;
  specification?: string | null;
  color?: string | null;
  notes?: string | null;
  deliveryDate?: string | null;
  status: string;
  createdAt: string;
  updatedAt: string;
  doctor?: {
    id: string;
    name: string;
    clinicName?: string | null;
  } | null;
  prosthesisType?: {
    id: string;
    name: string;
  } | null;
  branch?: {
    id: string;
    name: string;
  } | null;
  tenant?: {
    id: string;
    name: string;
    slug: string;
    logoUrl?: string | null;
  } | null;
  processes: Array<{
    id: string;
    processName: string;
    processType: string;
    sequence: number;
    isVerification: boolean;
    status: string;
    startedAt?: string | null;
    endedAt?: string | null;
    totalActiveDuration?: number;
  }>;
}

export const PublicQrTrackingPage: React.FC = () => {
  const { qrToken } = useParams<{ qrToken: string }>();
  const { t, i18n } = useTranslation();

  const [order, setOrder] = useState<TrackingWorkOrder | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Contact / Interest Form Modal State
  const [isInterestModalOpen, setIsInterestModalOpen] = useState<boolean>(false);
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    phone: '',
    message: '',
  });
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [submitSuccess, setSubmitSuccess] = useState<boolean>(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    if (!qrToken) {
      setError(t('publicQr.invalidQrLink'));
      setLoading(false);
      return;
    }

    const fetchTrackingData = async () => {
      try {
        setLoading(true);
        setError(null);
        const res = await api.get(`/public/qr/${qrToken}`);
        const data = res.data?.data || res.data;
        setOrder(data);
      } catch (err: any) {
        console.error('Failed to load tracking data:', err);
        setError(err?.response?.data?.message || t('publicQr.errorNotFound'));
      } finally {
        setLoading(false);
      }
    };

    fetchTrackingData();
  }, [qrToken, t]);

  // Public tracking initially defaults to Spanish per requirement
  useEffect(() => {
    const savedPublicLang = sessionStorage.getItem('public_qr_lang');
    if (savedPublicLang) {
      if (i18n.language !== savedPublicLang) {
        i18n.changeLanguage(savedPublicLang);
      }
    } else {
      i18n.changeLanguage('es');
      sessionStorage.setItem('public_qr_lang', 'es');
    }
  }, [i18n]);

  // Submit Interest Lead Form
  const handleSubmitLead = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!qrToken || !formData.name.trim() || !formData.email.trim()) {
      return;
    }

    try {
      setSubmitting(true);
      setSubmitError(null);
      await api.post('/public/qr/inquiry', {
        qrToken,
        name: formData.name.trim(),
        email: formData.email.trim(),
        phone: formData.phone.trim() || undefined,
        message: formData.message.trim() || undefined,
      });
      setSubmitSuccess(true);
    } catch (err: any) {
      console.error('Failed to submit interest lead:', err);
      setSubmitError(err?.response?.data?.message || t('publicQr.submitError'));
    } finally {
      setSubmitting(false);
    }
  };

  const closeInterestModal = () => {
    setIsInterestModalOpen(false);
    setSubmitSuccess(false);
    setSubmitError(null);
    setFormData({ name: '', email: '', phone: '', message: '' });
  };

  // Calculation of completed steps
  const { completedCount, totalSteps, completionPct } = useMemo(() => {
    if (!order?.processes) return { completedCount: 0, totalSteps: 0, completionPct: 0 };
    const total = order.processes.length;
    const completed = order.processes.filter((p) => p.status === 'COMPLETED').length;
    const pct = total > 0 ? Math.round((completed / total) * 100) : 0;
    return { completedCount: completed, totalSteps: total, completionPct: pct };
  }, [order?.processes]);

  const getWorkOrderStatusMeta = (
    status: string,
  ): { label: string; variant: StageVariant; icon: React.ReactNode } => {
    switch (status) {
      case 'COMPLETED':
        return {
          label: t('enums.workOrderStatus.COMPLETED'),
          variant: 'emerald',
          icon: <CheckCircle2 size={14} />,
        };
      case 'IN_PROGRESS':
        return {
          label: t('enums.workOrderStatus.IN_PROGRESS'),
          variant: 'blue',
          icon: <Activity size={14} />,
        };
      case 'ASSIGNED':
        return {
          label: t('enums.workOrderStatus.ASSIGNED'),
          variant: 'violet',
          icon: <Clock size={14} />,
        };
      case 'INTERNAL_VERIFICATION':
      case 'EXTERNAL_VERIFICATION':
        return {
          label: t(`enums.workOrderStatus.${status}`),
          variant: 'amber',
          icon: <Clock size={14} />,
        };
      case 'FAILED':
      case 'CANCELLED':
        return {
          label: t(`enums.workOrderStatus.${status}`),
          variant: 'rose',
          icon: <XCircle size={14} />,
        };
      case 'CREATED':
      default:
        return {
          label: t('enums.workOrderStatus.CREATED'),
          variant: 'slate',
          icon: <Clock size={14} />,
        };
    }
  };

  const getProcessStepMeta = (
    status: string,
  ): { label: string; variant: StageVariant; icon: React.ReactNode } => {
    switch (status) {
      case 'COMPLETED':
        return {
          label: t('publicQr.statusCompleted'),
          variant: 'emerald',
          icon: <Check size={13} strokeWidth={2.5} />,
        };
      case 'IN_PROGRESS':
        return {
          label: t('publicQr.statusInProgress'),
          variant: 'blue',
          icon: <Activity size={13} />,
        };
      case 'PAUSED':
        return {
          label: t('publicQr.statusPaused'),
          variant: 'amber',
          icon: <PauseCircle size={13} />,
        };
      case 'FAILED':
      case 'CANCELLED':
        return {
          label: t('publicQr.statusCancelled'),
          variant: 'rose',
          icon: <XCircle size={13} />,
        };
      case 'NOT_STARTED':
      default:
        return {
          label: t('publicQr.statusNotStarted'),
          variant: 'slate',
          icon: null,
        };
    }
  };

  // Loading View
  if (loading) {
    return (
      <div className="min-h-screen bg-ice-canvas text-light-on-surface flex flex-col">
        <header className="w-full max-w-3xl mx-auto px-4 sm:px-6 pt-5 flex justify-end">
          <div className="inline-flex items-center gap-1.5 bg-pure-surface border border-hairline-border rounded-full p-1 shadow-bento">
            <LanguageSwitcher compact />
            <ThemeSwitcher variant="icon" />
          </div>
        </header>

        <div className="flex-1 flex items-center justify-center p-4">
          <BentoCard radius="xl" padding="lg" className="w-full max-w-sm text-center shadow-bento-lg">
            <div className="w-12 h-12 rounded-full border-[3px] border-hairline-border border-t-light-primary animate-spin mx-auto mb-4" />
            <p className="font-label text-label-lg font-medium text-light-on-surface-variant">
              {t('publicQr.loading')}
            </p>
          </BentoCard>
        </div>
      </div>
    );
  }

  // Error / Not Found View
  if (error || !order) {
    return (
      <div className="min-h-screen bg-ice-canvas text-light-on-surface flex flex-col">
        <header className="w-full max-w-3xl mx-auto px-4 sm:px-6 pt-5 flex justify-end">
          <div className="inline-flex items-center gap-1.5 bg-pure-surface border border-hairline-border rounded-full p-1 shadow-bento">
            <LanguageSwitcher compact />
            <ThemeSwitcher variant="icon" />
          </div>
        </header>

        <div className="flex-1 flex items-center justify-center p-4">
          <BentoCard radius="xl" padding="lg" className="w-full max-w-md text-center shadow-bento-lg">
            <div className="flex justify-center mb-4">
              <IconWell icon="qr_code_2" variant="rose" size="lg" iconSize="xl" />
            </div>
            <h1 className="font-display text-headline-md text-light-on-surface mb-2">
              {t('publicQr.errorTitle')}
            </h1>
            <p className="font-body text-body-md text-light-on-surface-variant leading-relaxed">
              {error || t('publicQr.errorNotFound')}
            </p>
          </BentoCard>
        </div>
      </div>
    );
  }

  const statusMeta = getWorkOrderStatusMeta(order.status);
  const tenantName = order.tenant?.name || 'CRIMA';

  return (
    <div className="min-h-screen bg-ice-canvas text-light-on-surface flex flex-col overflow-x-clip">
      {/* Sticky Top Header Bar */}
      <header className="sticky top-0 z-30 border-b border-hairline-border bg-pure-surface/90 backdrop-blur-md">
        <div className="w-full max-w-3xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-2 sm:gap-3">
          {/* Left: Tenant Brand & Subtitle */}
          <div className="flex items-center gap-2.5 min-w-0">
            {order.tenant?.logoUrl ? (
              <img
                src={order.tenant.logoUrl}
                alt={tenantName}
                className="w-9 h-9 rounded-lg object-cover border border-hairline-border shrink-0"
              />
            ) : (
              <div className="w-9 h-9 rounded-lg bg-light-primary text-white flex items-center justify-center shrink-0 shadow-bento">
                <ToothIcon size={18} color="#ffffff" />
              </div>
            )}
            <div className="min-w-0">
              <div className="font-display text-title-md font-bold text-light-on-surface truncate leading-tight">
                {tenantName}
              </div>
              <div className="font-label text-label-md text-light-on-surface-variant truncate">
                {t('publicQr.headerSubtitle')}
              </div>
            </div>
          </div>

          {/* Right: Language, Theme, and Interest Lead Trigger */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <LanguageSwitcher compact />
            <ThemeSwitcher variant="icon" />
            <button
              type="button"
              onClick={() => setIsInterestModalOpen(true)}
              className="ui-btn-primary min-h-[40px] !rounded-full px-3 sm:px-4 text-label-md sm:text-label-lg"
            >
              <Sparkles size={15} className="shrink-0" />
              <span className="hidden xs:inline sm:inline">{t('publicQr.interestedBtn')}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Stack */}
      <main className="w-full max-w-3xl mx-auto px-4 sm:px-6 py-5 sm:py-7 space-y-4 flex-1">
        {/* 1. Folio & Order Status Hero Card */}
        <BentoCard radius="xl" padding="lg" className="relative overflow-hidden">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-20 -right-16 w-56 h-56 rounded-full blur-3xl opacity-60 dark:opacity-40"
            style={{
              background:
                'radial-gradient(closest-side, rgba(var(--ui-primary-rgb), 0.14), transparent)',
            }}
          />

          <div className="relative flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <span className="block font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant mb-1">
                {t('publicQr.folioLabel')}
              </span>
              <h1 className="font-display text-headline-lg sm:text-display-lg font-mono tracking-tight text-light-on-surface">
                {order.folioNumber}
              </h1>
            </div>

            <div className="self-start sm:self-auto">
              <StageBadge variant={statusMeta.variant} size="md" className="px-3 py-1.5 font-semibold">
                <span className="inline-flex items-center gap-1.5">
                  {statusMeta.icon}
                  <span>{statusMeta.label}</span>
                </span>
              </StageBadge>
            </div>
          </div>

          {(order.prosthesisType?.name || order.color) && (
            <div className="relative mt-4 pt-4 border-t border-hairline-border flex flex-wrap gap-2">
              {order.prosthesisType?.name && (
                <StageBadge variant="blue" size="md">
                  <span className="inline-flex items-center gap-1.5">
                    <Layers size={13} />
                    <span>{order.prosthesisType.name}</span>
                  </span>
                </StageBadge>
              )}

              {order.color && (
                <StageBadge variant="slate" size="md">
                  <span className="inline-flex items-center gap-1.5">
                    <Palette size={13} />
                    <span>{order.color}</span>
                  </span>
                </StageBadge>
              )}
            </div>
          )}
        </BentoCard>

        {/* 2. General Information Card */}
        <BentoCard radius="lg" padding="lg">
          <div className="flex items-center gap-2.5 mb-4">
            <IconWell icon="info" variant="blue" size="sm" />
            <h2 className="font-display text-title-md font-bold text-light-on-surface">
              {t('publicQr.generalInfoTitle')}
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <div className="rounded-md bg-slate-well border border-hairline-border p-3">
              <div className="font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant mb-1">
                {t('publicQr.patient')}
              </div>
              <div className="font-body text-body-md font-medium text-light-on-surface break-words">
                {order.patient || '—'}
              </div>
            </div>

            <div className="rounded-md bg-slate-well border border-hairline-border p-3">
              <div className="font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant mb-1">
                {t('publicQr.boxNumber')}
              </div>
              <div className="font-mono text-mono-md font-semibold text-light-on-surface tabular-nums">
                {order.boxNumber ? `#${order.boxNumber}` : '—'}
              </div>
            </div>

            <div className="rounded-md bg-slate-well border border-hairline-border p-3">
              <div className="font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant mb-1">
                {t('publicQr.doctor')}
              </div>
              <div className="font-body text-body-md font-medium text-light-on-surface break-words">
                {order.doctor?.name || '—'}
              </div>
              {order.doctor?.clinicName && (
                <div className="font-body text-body-sm text-light-on-surface-variant mt-0.5 truncate">
                  {order.doctor.clinicName}
                </div>
              )}
            </div>

            <div className="rounded-md bg-slate-well border border-hairline-border p-3">
              <div className="font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant mb-1">
                {t('publicQr.prosthesisType')}
              </div>
              <div className="font-body text-body-md font-medium text-light-on-surface break-words">
                {order.prosthesisType?.name || '—'}
              </div>
            </div>

            <div className="rounded-md bg-slate-well border border-hairline-border p-3">
              <div className="font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant mb-1">
                {t('publicQr.createdDate')}
              </div>
              <div className="font-mono text-mono-md font-medium text-light-on-surface tabular-nums">
                {order.createdAt ? formatDate(order.createdAt) : '—'}
              </div>
            </div>
          </div>
        </BentoCard>

        {/* 3. Specifications Card */}
        {order.specification && (
          <BentoCard radius="lg" padding="lg">
            <div className="flex items-center gap-2.5 mb-3">
              <IconWell icon="description" variant="violet" size="sm" />
              <h2 className="font-display text-title-md font-bold text-light-on-surface">
                {t('publicQr.specificationsTitle')}
              </h2>
            </div>

            <div className="rounded-md bg-slate-well border border-hairline-border p-3.5 font-body text-body-md text-light-on-surface leading-relaxed whitespace-pre-wrap break-words">
              {order.specification}
            </div>
          </BentoCard>
        )}

        {/* 4. Process Flow Timeline Card */}
        <BentoCard radius="lg" padding="lg">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 mb-3.5">
            <div className="flex items-center gap-2.5">
              <IconWell icon="timeline" variant="emerald" size="sm" />
              <div>
                <h2 className="font-display text-title-md font-bold text-light-on-surface">
                  {t('publicQr.processFlowTitle')}
                </h2>
                <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5">
                  {t('publicQr.stepsProgress', {
                    completed: completedCount,
                    total: totalSteps,
                    pct: completionPct,
                  })}
                </p>
              </div>
            </div>

            <StageBadge
              variant={completionPct === 100 ? 'emerald' : 'blue'}
              mono
              size="md"
              className="self-start sm:self-auto font-semibold"
            >
              {completionPct}%
            </StageBadge>
          </div>

          {/* Progress Bar */}
          <div className="w-full h-2.5 rounded-full bg-slate-well border border-hairline-border overflow-hidden mb-5">
            <div
              className={`h-full rounded-full transition-all duration-500 ease-out ${
                completionPct === 100 ? 'bg-success' : 'bg-light-primary'
              }`}
              style={{ width: `${completionPct}%` }}
            />
          </div>

          {order.processes && order.processes.length > 0 ? (
            <div className="space-y-2.5">
              {order.processes.map((proc, index) => {
                const stepMeta = getProcessStepMeta(proc.status);
                const isCompleted = proc.status === 'COMPLETED';
                const isInProgress = proc.status === 'IN_PROGRESS';

                return (
                  <div
                    key={proc.id}
                    className={`flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 p-3 rounded-lg border transition-colors ${
                      isInProgress
                        ? 'border-stage-blue-border bg-stage-blue-bg/50'
                        : 'border-hairline-border bg-slate-well/60'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      {/* Sequence Marker Circle */}
                      <div
                        className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 font-mono text-label-md font-semibold ${
                          isCompleted
                            ? 'bg-stage-emerald-bg border border-stage-emerald-border text-stage-emerald-text'
                            : isInProgress
                            ? 'bg-light-primary text-white shadow-bento'
                            : 'bg-pure-surface border border-hairline-border text-light-on-surface-variant'
                        }`}
                      >
                        {isCompleted ? <Check size={15} strokeWidth={2.5} /> : index + 1}
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant">
                          {t('publicQr.step')} #{index + 1}
                        </div>
                        <div className="font-body text-body-md font-medium text-light-on-surface break-words">
                          {proc.processName}
                        </div>
                      </div>
                    </div>

                    <div className="shrink-0 pl-11 sm:pl-0">
                      <StageBadge variant={stepMeta.variant} showDot size="sm">
                        {stepMeta.label}
                      </StageBadge>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <EmptyState icon="linear_scale" title={t('publicQr.noProcesses')} />
          )}
        </BentoCard>

        {/* 5. CTA Card */}
        <BentoCard radius="lg" padding="lg" className="text-center">
          <div className="max-w-md mx-auto flex flex-col items-center gap-3">
            <p className="font-body text-body-md text-light-on-surface-variant">
              {t('publicQr.interestedSubtitle')}
            </p>
            <button
              type="button"
              onClick={() => setIsInterestModalOpen(true)}
              className="ui-btn-primary min-h-[44px] px-6 !rounded-full"
            >
              <Sparkles size={16} />
              <span>{t('publicQr.interestedBtn')}</span>
            </button>
          </div>
        </BentoCard>
      </main>

      {/* Footer */}
      <footer className="w-full max-w-3xl mx-auto px-4 sm:px-6 pb-6 pt-1 text-center">
        <p className="font-body text-label-md text-light-on-surface-variant">
          {t('publicQr.poweredBy')}{' '}
          <strong className="font-semibold text-light-on-surface">{tenantName}</strong>
        </p>
      </footer>

      {/* Contact / Interest Modal */}
      <ModalShell
        isOpen={isInterestModalOpen}
        onClose={closeInterestModal}
        title={t('publicQr.interestModalTitle')}
        subtitle={t('publicQr.interestedSubtitle')}
        icon="favorite"
        iconVariant="rose"
        size="md"
        footer={
          submitSuccess ? (
            <button
              type="button"
              onClick={closeInterestModal}
              className="ui-btn-primary w-full sm:w-auto min-h-[44px] px-6"
            >
              {t('common.close')}
            </button>
          ) : (
            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 w-full">
              <button
                type="button"
                onClick={closeInterestModal}
                disabled={submitting}
                className="ui-btn-secondary w-full sm:w-auto min-h-[44px]"
              >
                {t('common.cancel')}
              </button>
              <button
                type="submit"
                form="public-qr-interest-form"
                disabled={submitting}
                className="ui-btn-primary w-full sm:w-auto min-h-[44px] px-6"
              >
                {submitting ? (
                  <>
                    <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    <span>{t('publicQr.submittingBtn')}</span>
                  </>
                ) : (
                  <>
                    <Send size={15} />
                    <span>{t('publicQr.submitBtn')}</span>
                  </>
                )}
              </button>
            </div>
          )
        }
      >
        {submitSuccess ? (
          <div className="flex flex-col items-center text-center py-4">
            <IconWell
              icon="check_circle"
              variant="emerald"
              size="lg"
              iconSize="xl"
              className="mb-4"
            />
            <h3 className="font-display text-headline-md text-light-on-surface mb-1.5">
              {t('publicQr.submitSuccessTitle')}
            </h3>
            <p className="font-body text-body-md text-light-on-surface-variant max-w-sm leading-relaxed">
              {t('publicQr.submitSuccessMsg')}
            </p>
          </div>
        ) : (
          <form
            id="public-qr-interest-form"
            onSubmit={handleSubmitLead}
            className="space-y-4"
          >
            {submitError && (
              <AlertBanner
                variant="rose"
                message={submitError}
                onDismiss={() => setSubmitError(null)}
              />
            )}

            <div>
              <label
                htmlFor="qr-lead-name"
                className="block font-label text-label-md font-semibold text-light-on-surface mb-1.5"
              >
                {t('publicQr.fullName')} <span className="text-light-error">*</span>
              </label>
              <input
                id="qr-lead-name"
                type="text"
                required
                value={formData.name}
                onChange={(e) => setFormData((prev) => ({ ...prev, name: e.target.value }))}
                placeholder={t('publicQr.fullNamePlaceholder')}
                className="ui-input min-h-[44px] px-3.5"
              />
            </div>

            <div>
              <label
                htmlFor="qr-lead-email"
                className="block font-label text-label-md font-semibold text-light-on-surface mb-1.5"
              >
                {t('publicQr.email')} <span className="text-light-error">*</span>
              </label>
              <input
                id="qr-lead-email"
                type="email"
                required
                value={formData.email}
                onChange={(e) => setFormData((prev) => ({ ...prev, email: e.target.value }))}
                placeholder={t('publicQr.emailPlaceholder')}
                className="ui-input min-h-[44px] px-3.5"
              />
            </div>

            <div>
              <label
                htmlFor="qr-lead-phone"
                className="block font-label text-label-md font-semibold text-light-on-surface mb-1.5"
              >
                {t('publicQr.phoneOptional')}
              </label>
              <input
                id="qr-lead-phone"
                type="tel"
                value={formData.phone}
                onChange={(e) => setFormData((prev) => ({ ...prev, phone: e.target.value }))}
                placeholder={t('publicQr.phonePlaceholder')}
                className="ui-input min-h-[44px] px-3.5"
              />
            </div>

            <div>
              <label
                htmlFor="qr-lead-message"
                className="block font-label text-label-md font-semibold text-light-on-surface mb-1.5"
              >
                {t('publicQr.message')}
              </label>
              <textarea
                id="qr-lead-message"
                rows={3}
                value={formData.message}
                onChange={(e) => setFormData((prev) => ({ ...prev, message: e.target.value }))}
                placeholder={t('publicQr.messagePlaceholder')}
                className="ui-textarea px-3.5 py-2.5"
              />
            </div>
          </form>
        )}
      </ModalShell>
    </div>
  );
};
export default PublicQrTrackingPage;
