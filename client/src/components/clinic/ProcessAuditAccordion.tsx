import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ChevronDown,
  ChevronUp,
  Clock,
  History,
  RotateCcw,
  CheckCircle2,
} from 'lucide-react';
import { formatDateTime } from '../../core/utils/dateUtils';
import type { ClinicWorkOrderProcessAuditAttempt } from '../../services/clinicWorkOrderService';
import { StageBadge, type StageVariant } from '../ui';

interface ProcessAuditAccordionProps {
  attempts: ClinicWorkOrderProcessAuditAttempt[];
}

const ATTEMPT_STATUS_META: Record<
  ClinicWorkOrderProcessAuditAttempt['status'],
  { labelKey: string; variant: StageVariant }
> = {
  IN_PROGRESS: {
    labelKey: 'clinicWorkOrders.auditHistory.statusInProgress',
    variant: 'blue',
  },
  SUBMITTED: {
    labelKey: 'clinicWorkOrders.auditHistory.statusSubmitted',
    variant: 'emerald',
  },
  FAILED: {
    labelKey: 'clinicWorkOrders.auditHistory.statusFailed',
    variant: 'rose',
  },
  COMPLETED: {
    labelKey: 'clinicWorkOrders.auditHistory.statusCompleted',
    variant: 'emerald',
  },
};

export const ProcessAuditAccordion: React.FC<ProcessAuditAccordionProps> = ({
  attempts,
}) => {
  const { t } = useTranslation();

  const orderedAttempts = useMemo(
    () => [...attempts].sort((a, b) => b.attemptNumber - a.attemptNumber),
    [attempts],
  );

  const latestAttemptNumber = orderedAttempts[0]?.attemptNumber ?? null;
  const autoExpandedRef = useRef<number | null>(null);
  const [expandedMap, setExpandedMap] = useState<Record<number, boolean>>(() =>
    latestAttemptNumber !== null ? { [latestAttemptNumber]: true } : {},
  );

  // Auto-expand the latest attempt whenever a new attempt is created
  useEffect(() => {
    if (
      latestAttemptNumber !== null &&
      autoExpandedRef.current !== latestAttemptNumber
    ) {
      autoExpandedRef.current = latestAttemptNumber;
      setExpandedMap((prev) => ({ ...prev, [latestAttemptNumber]: true }));
    }
  }, [latestAttemptNumber]);

  const toggleAttempt = (attemptNumber: number) => {
    setExpandedMap((prev) => ({
      ...prev,
      [attemptNumber]: !prev[attemptNumber],
    }));
  };

  if (orderedAttempts.length === 0) return null;

  const countLabel =
    orderedAttempts.length === 1
      ? t('clinicWorkOrders.auditHistory.attemptsCount', {
          count: orderedAttempts.length,
        })
      : t('clinicWorkOrders.auditHistory.attemptsCountPlural', {
          count: orderedAttempts.length,
        });

  return (
    <div className="pt-3 mt-1 border-t border-hairline-border flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-light-on-surface-variant">
          <History size={13} className="text-light-primary shrink-0" />
          <span>{t('clinicWorkOrders.auditHistory.title')}</span>
        </div>
        <StageBadge variant="slate" size="sm" mono>
          {countLabel}
        </StageBadge>
      </div>

      <div className="flex flex-col gap-2">
        {orderedAttempts.map((attempt) => {
          const isExpanded = Boolean(expandedMap[attempt.attemptNumber]);
          const statusMeta = ATTEMPT_STATUS_META[attempt.status];

          return (
            <div
              key={`attempt-${attempt.attemptNumber}`}
              className={`rounded-xl border overflow-hidden transition-colors ${
                attempt.isLatest
                  ? 'border-stage-blue-border/80 bg-light-surface'
                  : 'border-hairline-border bg-light-surface/70'
              }`}
            >
              <button
                type="button"
                onClick={() => toggleAttempt(attempt.attemptNumber)}
                aria-expanded={isExpanded}
                className="w-full min-h-[42px] px-3 py-2 flex items-center justify-between gap-2 bg-light-surface-container-low/60 hover:bg-slate-well/60 text-left transition-colors cursor-pointer"
              >
                <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                  <span className="font-mono font-bold text-[12.5px] text-light-on-surface">
                    {t('clinicWorkOrders.auditHistory.attemptLabel', {
                      number: attempt.attemptNumber,
                    })}
                  </span>

                  {attempt.isLatest && (
                    <StageBadge variant="blue" size="sm">
                      {t('clinicWorkOrders.auditHistory.latestBadge')}
                    </StageBadge>
                  )}

                  <StageBadge variant={statusMeta.variant} size="sm" showDot>
                    {t(statusMeta.labelKey)}
                  </StageBadge>

                  {attempt.resetType && (
                    <StageBadge
                      variant={
                        attempt.resetType === 'REPETITION' ? 'violet' : 'amber'
                      }
                      size="sm"
                    >
                      <span className="inline-flex items-center gap-1">
                        <RotateCcw size={10} />
                        <span>
                          {attempt.resetType === 'REPETITION'
                            ? t('clinicWorkOrders.auditHistory.repetitionTriggered')
                            : t('clinicWorkOrders.auditHistory.reworkTriggered')}
                        </span>
                      </span>
                    </StageBadge>
                  )}
                </div>

                <span className="text-light-on-surface-variant shrink-0">
                  {isExpanded ? (
                    <ChevronUp size={15} />
                  ) : (
                    <ChevronDown size={15} />
                  )}
                </span>
              </button>

              {isExpanded && (
                <div className="p-3 border-t border-hairline-border grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-[12px]">
                  <div className="rounded-lg bg-light-surface-container-low/70 border border-hairline-border px-2.5 py-2">
                    <div className="text-[10.5px] font-bold uppercase tracking-wider text-light-on-surface-variant">
                      {t('clinicWorkOrders.auditHistory.startedAt')}
                    </div>
                    <div className="mt-0.5 font-mono font-semibold text-light-on-surface inline-flex items-center gap-1.5">
                      <Clock size={11} className="text-light-primary shrink-0" />
                      <span>
                        {attempt.startedAt
                          ? formatDateTime(attempt.startedAt)
                          : '—'}
                      </span>
                    </div>
                  </div>

                  <div className="rounded-lg bg-light-surface-container-low/70 border border-hairline-border px-2.5 py-2">
                    <div className="text-[10.5px] font-bold uppercase tracking-wider text-light-on-surface-variant">
                      {t('clinicWorkOrders.auditHistory.endedAt')}
                    </div>
                    <div className="mt-0.5 font-mono font-semibold text-light-on-surface inline-flex items-center gap-1.5">
                      <Clock size={11} className="text-light-on-surface-variant shrink-0" />
                      <span>
                        {attempt.endedAt
                          ? formatDateTime(attempt.endedAt)
                          : attempt.status === 'IN_PROGRESS'
                          ? t('clinicWorkOrders.auditHistory.inProgressEnd')
                          : '—'}
                      </span>
                    </div>
                  </div>

                  <div className="rounded-lg bg-light-surface-container-low/70 border border-hairline-border px-2.5 py-2 flex items-center justify-between gap-2">
                    <span className="text-[10.5px] font-bold uppercase tracking-wider text-light-on-surface-variant">
                      {t('clinicWorkOrders.auditHistory.outcome')}
                    </span>
                    {attempt.outcome ? (
                      <StageBadge
                        variant={
                          attempt.outcome === 'FAILURE' ? 'rose' : 'emerald'
                        }
                        size="sm"
                      >
                        {attempt.outcome === 'FAILURE'
                          ? t('clinicWorkOrders.resultFailure')
                          : t('clinicWorkOrders.resultSuccess')}
                      </StageBadge>
                    ) : (
                      <StageBadge variant="slate" size="sm">
                        {t('clinicWorkOrders.auditHistory.pendingOutcome')}
                      </StageBadge>
                    )}
                  </div>

                  {(attempt.resetType || attempt.approvedAt) && (
                    <div className="rounded-lg bg-light-surface-container-low/70 border border-hairline-border px-2.5 py-2 flex flex-col gap-0.5">
                      <div className="text-[10.5px] font-bold uppercase tracking-wider text-light-on-surface-variant">
                        {t('clinicWorkOrders.auditHistory.resetEventLabel')}
                      </div>
                      {attempt.resetType ? (
                        <div className="text-[11.5px] text-light-on-surface font-medium">
                          <span>
                            {attempt.resetType === 'REPETITION'
                              ? t('clinicWorkOrders.auditHistory.repetitionTriggered')
                              : t('clinicWorkOrders.auditHistory.reworkTriggered')}
                          </span>
                          {attempt.resetAt && (
                            <span className="block font-mono text-[11px] text-light-on-surface-variant">
                              {formatDateTime(attempt.resetAt)}
                              {attempt.resetByName
                                ? ` · ${attempt.resetByName}`
                                : ''}
                            </span>
                          )}
                        </div>
                      ) : (
                        <div className="text-[11.5px] text-stage-emerald-text font-medium inline-flex items-center gap-1">
                          <CheckCircle2 size={12} className="shrink-0" />
                          <span>
                            {t('clinicWorkOrders.auditHistory.approvedByLab')}
                            {attempt.approvedAt
                              ? ` · ${formatDateTime(attempt.approvedAt)}`
                              : ''}
                          </span>
                        </div>
                      )}
                    </div>
                  )}

                  <div className="sm:col-span-2 rounded-lg bg-light-surface-container-low/70 border border-hairline-border px-2.5 py-2">
                    <div className="text-[10.5px] font-bold uppercase tracking-wider text-light-on-surface-variant">
                      {t('clinicWorkOrders.auditHistory.notes')}
                    </div>
                    {attempt.notes ? (
                      <p className="mt-1 mb-0 text-[12.5px] text-light-on-surface whitespace-pre-wrap break-words leading-relaxed">
                        {attempt.notes}
                      </p>
                    ) : (
                      <p className="mt-1 mb-0 text-[12px] italic text-light-on-surface-variant">
                        {t('clinicWorkOrders.auditHistory.noNotes')}
                      </p>
                    )}
                    {attempt.resetNotes && (
                      <p className="mt-1.5 mb-0 pt-1.5 border-t border-hairline-border text-[11.5px] text-light-on-surface-variant whitespace-pre-wrap break-words">
                        {attempt.resetNotes}
                      </p>
                    )}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
