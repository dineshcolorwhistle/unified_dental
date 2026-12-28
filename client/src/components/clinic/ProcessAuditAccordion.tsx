import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronDown, ChevronUp, History, RotateCcw } from 'lucide-react';
import { formatDateTime } from '../../core/utils/dateUtils';
import type { ClinicWorkOrderProcessAuditAttempt } from '../../services/clinicWorkOrderService';
import { StageBadge, type StageVariant } from '../ui';

interface ProcessAuditAccordionProps {
  attempts: ClinicWorkOrderProcessAuditAttempt[];
  processName?: string;
}

interface TimelineEntry {
  key: string;
  title: string;
  dotColor: string;
  timestamp: string;
  subtitle: string;
  notes?: string | null;
  highlightRework?: boolean;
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

function formatDoctorDisplay(rawName?: string | null): string {
  const cleaned = (rawName || '').trim().replace(/^(?:dr\.?\s*)+/i, '');
  return cleaned ? `Dr. ${cleaned}` : 'Doctor';
}

export const ProcessAuditAccordion: React.FC<ProcessAuditAccordionProps> = ({
  attempts,
  processName,
}) => {
  const { t } = useTranslation();

  const orderedAttempts = useMemo(
    () => [...attempts].sort((a, b) => b.attemptNumber - a.attemptNumber),
    [attempts],
  );

  const latestAttemptNumber = orderedAttempts[0]?.attemptNumber ?? null;

  // Always start collapsed by default; expand only on explicit user interaction
  const [isSectionOpen, setIsSectionOpen] = useState(false);
  const [expandedAttempts, setExpandedAttempts] = useState<
    Record<number, boolean>
  >({});

  const toggleSection = () => {
    const next = !isSectionOpen;
    setIsSectionOpen(next);
    if (next && latestAttemptNumber !== null) {
      setExpandedAttempts((current) =>
        Object.keys(current).length === 0
          ? { [latestAttemptNumber]: true }
          : current,
      );
    }
  };

  const toggleAttempt = (attemptNumber: number) => {
    setExpandedAttempts((prev) => ({
      ...prev,
      [attemptNumber]: !prev[attemptNumber],
    }));
  };

  const buildAttemptTimeline = (
    attempt: ClinicWorkOrderProcessAuditAttempt,
  ): TimelineEntry[] => {
    const entries: TimelineEntry[] = [];

    if (attempt.resetAt && attempt.resetType) {
      const isRepetition = attempt.resetType === 'REPETITION';
      const fallbackActor =
        attempt.resetByName || t('clinicWorkOrders.auditHistory.labFallbackActor');
      entries.push({
        key: `attempt-${attempt.attemptNumber}-reset`,
        title: isRepetition
          ? t('clinicWorkOrders.auditHistory.repetitionInitiatedTitle')
          : t('clinicWorkOrders.auditHistory.reworkInitiatedTitle'),
        dotColor: '#ef4444',
        timestamp: attempt.resetAt,
        subtitle:
          attempt.resetNotes ||
          t(
            isRepetition
              ? 'clinicWorkOrders.auditHistory.repetitionFallbackDesc'
              : 'clinicWorkOrders.auditHistory.reworkFallbackDesc',
            { user: fallbackActor },
          ),
        highlightRework: true,
      });
    } else if (attempt.approvedAt) {
      entries.push({
        key: `attempt-${attempt.attemptNumber}-approved`,
        title: t('clinicWorkOrders.auditHistory.verificationApprovedTitle'),
        dotColor: '#10b981',
        timestamp: attempt.approvedAt,
        subtitle: t('clinicWorkOrders.auditHistory.approvedByDesc', {
          user:
            attempt.approvedByName ||
            t('clinicWorkOrders.auditHistory.labFallbackActor'),
        }),
      });
    }

    if (attempt.endedAt) {
      const isFailure = attempt.outcome === 'FAILURE';
      const resultLabel = isFailure
        ? t('clinicWorkOrders.resultFailure')
        : t('clinicWorkOrders.resultSuccess');
      const endDoctor = formatDoctorDisplay(
        attempt.completedByName || attempt.startedByName,
      );

      entries.push({
        key: `attempt-${attempt.attemptNumber}-end`,
        title: isFailure
          ? t('clinicWorkOrders.auditHistory.verificationEndedFailureTitle')
          : t('clinicWorkOrders.auditHistory.verificationEndedSuccessTitle'),
        dotColor: isFailure ? '#ef4444' : '#10b981',
        timestamp: attempt.endedAt,
        subtitle: t('clinicWorkOrders.auditHistory.endedByDesc', {
          doctor: endDoctor,
          result: resultLabel,
        }),
        notes: attempt.notes || null,
      });
    }

    if (attempt.startedAt) {
      const startDoctor = formatDoctorDisplay(
        attempt.startedByName || attempt.completedByName,
      );

      entries.push({
        key: `attempt-${attempt.attemptNumber}-start`,
        title: t('clinicWorkOrders.auditHistory.processStartedTitle'),
        dotColor: 'var(--primary-600, #0ea5e9)',
        timestamp: attempt.startedAt,
        subtitle: t('clinicWorkOrders.auditHistory.startedByDesc', {
          doctor: startDoctor,
        }),
      });
    }

    return entries;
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

  const activityHeading = t('clinicWorkOrders.auditHistory.activityHeader', {
    processName: (processName || 'External Verification').toUpperCase(),
  });

  return (
    <div className="pt-2.5 mt-0.5 border-t border-hairline-border flex flex-col gap-2">
      <button
        type="button"
        onClick={toggleSection}
        aria-expanded={isSectionOpen}
        className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-hairline-border bg-light-surface hover:bg-slate-well/60 flex items-center justify-between gap-2 text-left transition-colors cursor-pointer"
      >
        <div className="flex items-center gap-2 min-w-0">
          <History size={14} className="text-light-primary shrink-0" />
          <span className="text-[11px] font-bold uppercase tracking-wider text-light-on-surface-variant truncate">
            {t('clinicWorkOrders.auditHistory.title')}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <StageBadge variant="slate" size="sm" mono>
            {countLabel}
          </StageBadge>
          <span className="text-light-on-surface-variant">
            {isSectionOpen ? (
              <ChevronUp size={15} />
            ) : (
              <ChevronDown size={15} />
            )}
          </span>
        </div>
      </button>

      {isSectionOpen && (
        <div className="flex flex-col gap-2">
          {orderedAttempts.map((attempt) => {
            const isAttemptExpanded = Boolean(
              expandedAttempts[attempt.attemptNumber],
            );
            const statusMeta = ATTEMPT_STATUS_META[attempt.status];
            const timelineEntries = isAttemptExpanded
              ? buildAttemptTimeline(attempt)
              : [];

            return (
              <div
                key={`attempt-${attempt.attemptNumber}`}
                className={`rounded-xl border overflow-hidden transition-colors ${
                  attempt.isLatest
                    ? 'border-stage-blue-border/80 bg-light-surface'
                    : 'border-hairline-border bg-light-surface/80'
                }`}
              >
                <button
                  type="button"
                  onClick={() => toggleAttempt(attempt.attemptNumber)}
                  aria-expanded={isAttemptExpanded}
                  className="w-full min-h-[40px] px-3 py-2 flex items-center justify-between gap-2 bg-light-surface-container-low/60 hover:bg-slate-well/60 text-left transition-colors cursor-pointer"
                >
                  <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                    <span className="font-mono font-bold text-[12px] text-light-on-surface">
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
                          attempt.resetType === 'REPETITION'
                            ? 'violet'
                            : 'amber'
                        }
                        size="sm"
                      >
                        <span className="inline-flex items-center gap-1">
                          <RotateCcw size={10} />
                          <span>
                            {attempt.resetType === 'REPETITION'
                              ? t(
                                  'clinicWorkOrders.auditHistory.repetitionTriggered',
                                )
                              : t(
                                  'clinicWorkOrders.auditHistory.reworkTriggered',
                                )}
                          </span>
                        </span>
                      </StageBadge>
                    )}
                  </div>

                  <span className="text-light-on-surface-variant shrink-0">
                    {isAttemptExpanded ? (
                      <ChevronUp size={15} />
                    ) : (
                      <ChevronDown size={15} />
                    )}
                  </span>
                </button>

                {isAttemptExpanded && (
                  <div className="p-3.5 border-t border-hairline-border bg-light-surface">
                    <div className="font-label text-[11px] font-bold uppercase tracking-wider text-light-on-surface-variant mb-3">
                      {activityHeading}
                    </div>

                    <div className="flex flex-col gap-3">
                      {timelineEntries.map((entry) => (
                        <div key={entry.key} className="flex items-start gap-2.5">
                          <div
                            className="w-2.5 h-2.5 rounded-full mt-1.5 shrink-0"
                            style={{
                              backgroundColor: entry.dotColor,
                              boxShadow: entry.highlightRework
                                ? '0 0 0 3px rgba(239, 68, 68, 0.25)'
                                : undefined,
                            }}
                          />
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                              <span
                                className="font-label text-[12.5px] font-bold"
                                style={{ color: entry.dotColor }}
                              >
                                {entry.title}
                              </span>
                              <span className="font-mono text-[11.5px] text-light-on-surface-variant tabular-nums">
                                {formatDateTime(entry.timestamp)}
                              </span>
                            </div>

                            <div
                              className={`font-body text-[12px] mt-0.5 break-words ${
                                entry.highlightRework
                                  ? 'text-stage-rose-text font-semibold'
                                  : 'text-light-on-surface-variant italic'
                              }`}
                            >
                              {entry.subtitle}
                            </div>

                            {entry.notes && (
                              <div className="font-body text-[12px] mt-1 text-light-on-surface break-words whitespace-pre-wrap">
                                <span className="font-semibold text-light-on-surface-variant">
                                  {t('clinicWorkOrders.auditHistory.notes')}:
                                </span>{' '}
                                {entry.notes}
                              </div>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
