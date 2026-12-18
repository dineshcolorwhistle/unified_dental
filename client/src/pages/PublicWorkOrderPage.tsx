import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Loader2,
  Send,
  ShieldCheck,
} from 'lucide-react';
import { useToast } from '../core/context/ToastContext';
import { getApiErrorMessage } from '../core/utils/apiError';
import {
  DEFAULT_TIMEZONE,
  formatDate,
  formatDateTime,
  setActiveTimezone,
} from '../core/utils/dateUtils';
import {
  publicWorkOrderService,
  type PublicWorkOrderContext,
  type PublicWorkOrderSubmitResult,
} from '../services/workOrderService';
import { LanguageSwitcher } from '../components/layout/LanguageSwitcher';
import { ThemeSwitcher } from '../components/layout/ThemeSwitcher';
import { ToothIcon } from '../components/common/ToothIcon';
import { WorkOrderOrderDetailsFields } from '../components/lab/WorkOrderOrderDetailsFields';
import { BentoCard, IconWell, StageBadge } from '../components/ui';

type PublicLinkErrorKind = 'INVALID' | 'EXPIRED' | 'USED';

function formatCountdown(remainingMs: number): string {
  const totalSeconds = Math.max(0, Math.floor(remainingMs / 1000));
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function classifyPublicLinkError(err: unknown): PublicLinkErrorKind {
  const anyErr = err as any;
  const status = anyErr?.response?.status;
  const code = String(anyErr?.response?.data?.error?.code || '').toUpperCase();

  if (code === 'PUBLIC_WO_LINK_ALREADY_USED' || status === 409) {
    return 'USED';
  }
  if (code === 'PUBLIC_WO_LINK_EXPIRED' || status === 410) {
    return 'EXPIRED';
  }
  return 'INVALID';
}

export const PublicWorkOrderPage: React.FC = () => {
  const { token } = useParams<{ token: string }>();
  const { t } = useTranslation();
  const { toast } = useToast();

  const [loading, setLoading] = useState(true);
  const [context, setContext] = useState<PublicWorkOrderContext | null>(null);
  const [errorState, setErrorState] = useState<{
    kind: PublicLinkErrorKind;
    message: string;
  } | null>(null);

  // Order Details form fields
  const [patient, setPatient] = useState('');
  const [fileNumber, setFileNumber] = useState('');
  const [boxNumber, setBoxNumber] = useState('');
  const [deliveryDate, setDeliveryDate] = useState('');
  const [prosthesisTypeId, setProsthesisTypeId] = useState('');
  const [color, setColor] = useState('');
  const [specification, setSpecification] = useState('');
  const [notes, setNotes] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});

  // Single-use / duplicate submission protection
  const [submitting, setSubmitting] = useState(false);
  const submitLockRef = useRef(false);
  const [submittedResult, setSubmittedResult] = useState<PublicWorkOrderSubmitResult | null>(null);

  // Live 30-minute expiry timer
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    let active = true;
    const loadContext = async () => {
      if (!token) {
        setErrorState({
          kind: 'INVALID',
          message: t('publicWorkOrder.invalidDesc'),
        });
        setLoading(false);
        return;
      }

      setLoading(true);
      setErrorState(null);
      try {
        const data = await publicWorkOrderService.getPublicContext(token);
        if (!active) return;
        setContext(data);
        setActiveTimezone(data.tenant?.timezone || DEFAULT_TIMEZONE);
        setNowMs(Date.now());
      } catch (err) {
        if (!active) return;
        const kind = classifyPublicLinkError(err);
        const fallback =
          kind === 'USED'
            ? t('publicWorkOrder.usedDesc')
            : kind === 'EXPIRED'
            ? t('publicWorkOrder.expiredDesc')
            : t('publicWorkOrder.invalidDesc');
        setErrorState({
          kind,
          message: getApiErrorMessage(err, fallback),
        });
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    };

    loadContext();
    return () => {
      active = false;
    };
  }, [token, t]);

  useEffect(() => {
    if (!context || submittedResult || errorState) return;
    const interval = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(interval);
  }, [context, submittedResult, errorState]);

  const remainingMs = context
    ? Math.max(0, new Date(context.expiresAt).getTime() - nowMs)
    : 0;
  const isExpired = Boolean(context) && !submittedResult && remainingMs <= 0;
  const isExpiringSoon = Boolean(context) && remainingMs > 0 && remainingMs <= 5 * 60 * 1000;

  // Prosthesis options (strictly scoped to branch, no internal pricing exposed)
  const prosthesisOptions = useMemo(() => {
    if (!context?.prosthesisTypes) return [];
    return context.prosthesisTypes.map((pt) => ({
      value: pt.id,
      label: pt.name,
      ...(pt.description ? { sublabel: pt.description } : {}),
    }));
  }, [context?.prosthesisTypes]);

  const validateForm = (): boolean => {
    const errs: Record<string, string> = {};
    if (!prosthesisTypeId) {
      errs.prosthesisTypeId = t('workOrders.validation.prosthesisRequired');
    }
    if (!color.trim()) {
      errs.color = t('workOrders.validation.colorRequired');
    }
    if (!specification.trim()) {
      errs.specification = t('workOrders.validation.specificationRequired');
    }

    setErrors(errs);
    if (Object.keys(errs).length > 0) {
      toast.error(t('workOrders.validation.fillMandatoryFirst'));
      return false;
    }
    return true;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !context || submittedResult || isExpired) return;
    if (submitLockRef.current || submitting) return;
    if (!validateForm()) return;

    submitLockRef.current = true;
    setSubmitting(true);
    try {
      const result = await publicWorkOrderService.submitPublicWorkOrder(token, {
        ...(patient.trim() ? { patient: patient.trim() } : {}),
        ...(fileNumber.trim() ? { fileNumber: fileNumber.trim() } : {}),
        ...(boxNumber.trim() ? { boxNumber: boxNumber.trim() } : {}),
        ...(deliveryDate ? { deliveryDate } : {}),
        prosthesisTypeId,
        color: color.trim(),
        specification: specification.trim(),
        ...(notes.trim() ? { notes: notes.trim() } : {}),
      });

      setSubmittedResult(result);
      toast.success(
        t('publicWorkOrder.success.toast', {
          folio: result.folioNumber,
        }),
      );
    } catch (err) {
      const kind = classifyPublicLinkError(err);
      if (kind === 'USED' || kind === 'EXPIRED') {
        setErrorState({
          kind,
          message: getApiErrorMessage(
            err,
            kind === 'USED'
              ? t('publicWorkOrder.usedDesc')
              : t('publicWorkOrder.expiredDesc'),
          ),
        });
      } else {
        toast.error(getApiErrorMessage(err, t('publicWorkOrder.submitFailed')));
      }
      submitLockRef.current = false;
    } finally {
      setSubmitting(false);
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
            <Loader2 size={30} className="animate-spin text-light-primary mx-auto mb-3" />
            <div className="font-display text-title-md font-bold text-light-on-surface">
              {t('publicWorkOrder.loadingTitle')}
            </div>
            <p className="font-body text-body-sm text-light-on-surface-variant mt-1 m-0">
              {t('publicWorkOrder.loadingDesc')}
            </p>
          </BentoCard>
        </div>
      </div>
    );
  }

  // Error / Expired / Already Used View
  if (errorState || !context || isExpired) {
    const activeErrorKind: PublicLinkErrorKind = errorState?.kind || 'EXPIRED';
    const title =
      activeErrorKind === 'USED'
        ? t('publicWorkOrder.usedTitle')
        : activeErrorKind === 'EXPIRED'
        ? t('publicWorkOrder.expiredTitle')
        : t('publicWorkOrder.invalidTitle');
    const description =
      errorState?.message ||
      (activeErrorKind === 'USED'
        ? t('publicWorkOrder.usedDesc')
        : activeErrorKind === 'EXPIRED'
        ? t('publicWorkOrder.expiredDesc')
        : t('publicWorkOrder.invalidDesc'));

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
              {activeErrorKind === 'EXPIRED' ? (
                <IconWell icon="schedule" variant="amber" size="lg" iconSize="xl" />
              ) : activeErrorKind === 'USED' ? (
                <IconWell icon="task_alt" variant="blue" size="lg" iconSize="xl" />
              ) : (
                <IconWell icon="link_off" variant="rose" size="lg" iconSize="xl" />
              )}
            </div>
            <h1 className="font-display text-headline-md font-bold text-light-on-surface mb-2">
              {title}
            </h1>
            <p className="font-body text-body-md text-light-on-surface-variant leading-relaxed m-0">
              {description}
            </p>
          </BentoCard>
        </div>
      </div>
    );
  }

  const tenantName = context.tenant.name;
  const branchLabel = context.branch.code
    ? `${context.branch.name} (${context.branch.code})`
    : context.branch.name;

  return (
    <div className="min-h-screen bg-ice-canvas text-light-on-surface flex flex-col overflow-x-clip">
      {/* Sticky Top Header Bar */}
      <header className="sticky top-0 z-30 border-b border-hairline-border bg-pure-surface/90 backdrop-blur-md">
        <div className="w-full max-w-3xl mx-auto px-4 sm:px-6 py-2.5 min-h-[64px] flex items-center justify-between gap-2 sm:gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            {context.tenant.logoUrl ? (
              <img
                src={context.tenant.logoUrl}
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
              <div className="font-label text-label-sm sm:text-label-md text-light-on-surface-variant truncate">
                {t('publicWorkOrder.headerSubtitle', { branch: branchLabel })}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {!submittedResult && (
              <StageBadge
                variant={isExpiringSoon ? 'amber' : 'emerald'}
                size="sm"
                mono
                className="hidden sm:inline-flex"
              >
                <span className="inline-flex items-center gap-1">
                  <Clock size={12} />
                  <span>{formatCountdown(remainingMs)}</span>
                </span>
              </StageBadge>
            )}
            <LanguageSwitcher compact />
            <ThemeSwitcher variant="icon" />
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="w-full max-w-3xl mx-auto px-4 sm:px-6 py-5 sm:py-7 flex-1">
        {submittedResult ? (
          <BentoCard radius="xl" padding="lg" className="shadow-bento-lg flex flex-col gap-5">
            <div className="flex flex-col items-center text-center gap-2.5">
              <div className="w-14 h-14 rounded-2xl bg-stage-emerald-bg border border-stage-emerald-border text-stage-emerald-text flex items-center justify-center">
                <CheckCircle2 size={28} />
              </div>
              <h1 className="font-headline text-xl sm:text-2xl font-bold text-light-on-surface m-0">
                {t('publicWorkOrder.success.title')}
              </h1>
              <p className="font-body text-body-sm sm:text-body-md text-light-on-surface-variant m-0 max-w-lg">
                {t('publicWorkOrder.success.subtitle', {
                  branch: branchLabel,
                })}
              </p>
            </div>

            <div className="rounded-xl border border-hairline-border bg-light-surface-container-low p-4 space-y-2.5 text-[13.5px]">
              <div className="flex items-center justify-between gap-3">
                <span className="text-light-on-surface-variant">
                  {t('publicWorkOrder.success.folio')}
                </span>
                <span className="font-mono font-bold text-light-primary text-right">
                  {submittedResult.folioNumber}
                </span>
              </div>

              <div className="flex items-center justify-between gap-3">
                <span className="text-light-on-surface-variant">
                  {t('publicWorkOrder.success.doctor')}
                </span>
                <span className="font-semibold text-light-on-surface text-right">
                  {submittedResult.doctor.name}
                </span>
              </div>

              <div className="flex items-center justify-between gap-3">
                <span className="text-light-on-surface-variant">
                  {t('publicWorkOrder.success.branch')}
                </span>
                <span className="font-medium text-light-on-surface text-right">
                  {submittedResult.branch.code
                    ? `${submittedResult.branch.name} (${submittedResult.branch.code})`
                    : submittedResult.branch.name}
                </span>
              </div>

              <div className="flex items-center justify-between gap-3">
                <span className="text-light-on-surface-variant">
                  {t('publicWorkOrder.success.prosthesisType')}
                </span>
                <span className="font-medium text-light-on-surface text-right">
                  {submittedResult.prosthesisType.name}
                </span>
              </div>

              <div className="flex items-center justify-between gap-3">
                <span className="text-light-on-surface-variant">
                  {t('publicWorkOrder.success.color')}
                </span>
                <span className="font-mono font-semibold text-light-on-surface text-right">
                  {submittedResult.color}
                </span>
              </div>

              {submittedResult.patient && (
                <div className="flex items-center justify-between gap-3">
                  <span className="text-light-on-surface-variant">
                    {t('publicWorkOrder.success.patient')}
                  </span>
                  <span className="font-medium text-light-on-surface text-right">
                    {submittedResult.patient}
                  </span>
                </div>
              )}

              {submittedResult.deliveryDate && (
                <div className="flex items-center justify-between gap-3">
                  <span className="text-light-on-surface-variant">
                    {t('workOrders.form.deliveryDate')}
                  </span>
                  <span className="font-mono text-light-on-surface text-right">
                    {formatDate(submittedResult.deliveryDate)}
                  </span>
                </div>
              )}

              <div className="flex items-center justify-between gap-3 pt-2 border-t border-hairline-border">
                <span className="text-light-on-surface-variant">
                  {t('publicWorkOrder.success.status')}
                </span>
                <StageBadge variant="slate" showDot size="sm">
                  {t('enums.workOrderStatus.CREATED', 'Created')}
                </StageBadge>
              </div>

              <div className="flex items-center justify-between gap-3">
                <span className="text-light-on-surface-variant">
                  {t('publicWorkOrder.success.submittedAt')}
                </span>
                <span className="font-mono text-label-md text-light-on-surface-variant text-right">
                  {formatDateTime(submittedResult.createdAt)}
                </span>
              </div>
            </div>

            <div className="rounded-xl border border-stage-blue-border bg-stage-blue-bg p-3.5 text-[12.5px] text-stage-blue-text flex items-start gap-2.5">
              <ShieldCheck size={16} className="shrink-0 mt-0.5" />
              <p className="m-0 leading-relaxed">
                {t('publicWorkOrder.success.singleUseInvalidatedNote')}
              </p>
            </div>
          </BentoCard>
        ) : (
          <form onSubmit={handleSubmit} className="flex flex-col gap-5" noValidate>
            {/* Title + Expiry Banner */}
            <BentoCard radius="xl" padding="lg" className="flex flex-col gap-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div>
                  <span className="inline-flex items-center gap-1.5 font-label text-label-sm font-bold uppercase tracking-wider text-light-primary">
                    <ShieldCheck size={13} />
                    <span>{t('publicWorkOrder.portalBadge')}</span>
                  </span>
                  <h1 className="font-display text-lg sm:text-xl md:text-2xl font-bold text-light-on-surface mt-1 mb-0">
                    {t('publicWorkOrder.formTitle')}
                  </h1>
                </div>

                <StageBadge variant="blue" size="md" mono className="self-start sm:self-auto">
                  {context.folioPreview}
                </StageBadge>
              </div>

              {/* 30-Minute Validity & Single-Use Info Strip */}
              <div
                className={`rounded-lg border px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-body-sm ${
                  isExpiringSoon
                    ? 'border-stage-amber-border bg-stage-amber-bg text-stage-amber-text'
                    : 'border-stage-emerald-border bg-stage-emerald-bg text-stage-emerald-text'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Clock size={16} className="shrink-0" />
                  <span>
                    {t('publicWorkOrder.expiresAtLabel')}:{' '}
                    <strong className="font-mono">{formatDateTime(context.expiresAt)}</strong> ·{' '}
                    {t('publicWorkOrder.singleUseNotice')}
                  </span>
                </div>
                <span className="font-mono font-bold tabular-nums shrink-0">
                  {t('publicWorkOrder.countdownLabel')}: {formatCountdown(remainingMs)}
                </span>
              </div>
            </BentoCard>

            {/* WO Order Details Section ONLY */}
            <WorkOrderOrderDetailsFields
              doctorMode="locked"
              lockedDoctorName={context.doctor.name}
              lockedDoctorClinicName={context.doctor.clinicName}
              folioPreview={context.folioPreview}
              patient={patient}
              onPatientChange={setPatient}
              fileNumber={fileNumber}
              onFileNumberChange={setFileNumber}
              boxNumber={boxNumber}
              onBoxNumberChange={setBoxNumber}
              deliveryDate={deliveryDate}
              onDeliveryDateChange={setDeliveryDate}
              prosthesisOptions={prosthesisOptions}
              prosthesisTypeId={prosthesisTypeId}
              onProsthesisTypeChange={setProsthesisTypeId}
              color={color}
              onColorChange={setColor}
              specification={specification}
              onSpecificationChange={setSpecification}
              notes={notes}
              onNotesChange={setNotes}
              errors={errors}
              onClearError={(field) =>
                setErrors((prev) => {
                  if (!prev[field]) return prev;
                  const copy = { ...prev };
                  delete copy[field];
                  return copy;
                })
              }
              disabled={submitting || Boolean(submittedResult) || isExpired}
            />

            {/* Submit Bar */}
            <BentoCard padding="md" className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-label-md text-light-on-surface-variant">
                <AlertTriangle size={15} className="text-light-primary shrink-0" />
                <span>{t('publicWorkOrder.submitOneTimeNote')}</span>
              </div>

              <button
                type="submit"
                disabled={submitting || Boolean(submittedResult) || isExpired}
                className="ui-btn-primary w-full sm:w-auto min-h-[44px] px-6 shrink-0"
              >
                {submitting ? (
                  <>
                    <Loader2 size={16} className="animate-spin" />
                    <span>{t('publicWorkOrder.submittingBtn')}</span>
                  </>
                ) : (
                  <>
                    <Send size={16} />
                    <span>{t('publicWorkOrder.submitBtn')}</span>
                  </>
                )}
              </button>
            </BentoCard>
          </form>
        )}
      </main>
    </div>
  );
};
