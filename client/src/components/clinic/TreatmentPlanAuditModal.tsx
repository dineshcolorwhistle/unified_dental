import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import {
  clinicOdontogramService,
  TreatmentPlanAuditItem,
} from '../../services/clinicOdontogramService';
import { useAuth } from '../../core/context/AuthContext';
import { useToast } from '../../core/context/ToastContext';
import { Pagination } from '../common/Pagination';
import { SearchableSelect, SearchableSelectOption } from '../common/SearchableSelect';
import {
  ModalShell,
  StageBadge,
  EmptyState,
  AppIcon,
} from '../ui';
import { formatDateTime } from '../../core/utils/dateUtils';

export interface TreatmentPlanAuditModalProps {
  isOpen: boolean;
  onClose: () => void;
  patientId: string;
  initialGroupId?: string;
}

const ACTION_BADGE_MAP: Record<
  string,
  { variant: 'blue' | 'amber' | 'violet' | 'emerald' | 'rose' | 'slate'; iconName: string }
> = {
  PLAN_CREATED: { variant: 'emerald', iconName: 'add_circle' },
  PLAN_RENAMED: { variant: 'blue', iconName: 'edit' },
  PLAN_DELETED: { variant: 'rose', iconName: 'delete' },
  STATUS_CHANGED: { variant: 'emerald', iconName: 'sync' },
  SERVICE_ADDED: { variant: 'emerald', iconName: 'add_circle' },
  SERVICE_UPDATED: { variant: 'amber', iconName: 'edit' },
  SERVICE_REMOVED: { variant: 'rose', iconName: 'delete' },
  APPOINTMENT_CREATED: { variant: 'violet', iconName: 'calendar_today' },
  APPOINTMENT_UPDATED: { variant: 'blue', iconName: 'edit' },
  APPOINTMENT_STATUS_CHANGED: { variant: 'amber', iconName: 'sync' },
  APPOINTMENT_DELETED: { variant: 'rose', iconName: 'delete' },
};

export const TreatmentPlanAuditModal: React.FC<TreatmentPlanAuditModalProps> = ({
  isOpen,
  onClose,
  patientId,
  initialGroupId = 'ALL',
}) => {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const { error } = useToast();
  const tenantTz = user?.activeTenant?.settings?.timezone;

  const [audits, setAudits] = useState<TreatmentPlanAuditItem[]>([]);
  const [availablePlans, setAvailablePlans] = useState<Array<{ groupId: string; name: string }>>([]);
  const [selectedGroupId, setSelectedGroupId] = useState<string>(initialGroupId);
  const [loading, setLoading] = useState<boolean>(false);
  const [page, setPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(10);
  const [totalItems, setTotalItems] = useState<number>(0);
  const [totalPages, setTotalPages] = useState<number>(1);

  useEffect(() => {
    if (isOpen) {
      setSelectedGroupId(initialGroupId || 'ALL');
      setPage(1);
    }
  }, [isOpen, initialGroupId]);

  const fetchAuditHistory = useCallback(async () => {
    if (!isOpen || !patientId) return;
    try {
      setLoading(true);
      const res = await clinicOdontogramService.getTreatmentPlanAuditHistory(patientId, {
        groupId: selectedGroupId,
        page,
        limit: pageSize,
      });
      setAudits(res.audits || []);
      setTotalItems(res.total || 0);
      setTotalPages(res.totalPages || 1);
      setAvailablePlans(res.availablePlans || []);
    } catch (err: any) {
      console.error('Failed to load treatment plan audit history:', err);
      error(
        err?.response?.data?.message ||
          t('patientTreatmentPlan.loadFailed', 'Failed to load audit history.'),
      );
    } finally {
      setLoading(false);
    }
  }, [isOpen, patientId, selectedGroupId, page, pageSize, error, t]);

  useEffect(() => {
    fetchAuditHistory();
  }, [fetchAuditHistory]);

  const planFilterOptions: SearchableSelectOption[] = useMemo(
    () => [
      { value: 'ALL', label: t('patientTreatmentPlan.auditAllPlans', 'All Treatment Plans') },
      ...availablePlans.map((p) => ({ value: p.groupId, label: p.name })),
    ],
    [availablePlans, t],
  );

  const renderDiffEntries = (
    oldVals: Record<string, any> | null,
    newVals: Record<string, any> | null,
  ) => {
    if (!oldVals && !newVals) return null;

    const formatObj = (obj: Record<string, any>) =>
      Object.entries(obj)
        .filter(([, v]) => v !== null && v !== undefined && v !== '')
        .map(([k, v]) => `${k}: ${String(v)}`)
        .join(' • ');

    const oldStr = oldVals ? formatObj(oldVals) : '';
    const newStr = newVals ? formatObj(newVals) : '';

    if (!oldStr && !newStr) return null;

    return (
      <div className="flex flex-wrap items-center gap-1.5 mt-1.5 text-label-sm">
        {oldStr && (
          <span className="px-2 py-0.5 rounded-md bg-rose-500/10 text-rose-700 dark:text-rose-300 border border-rose-500/20">
            <strong>{t('patientTreatmentPlan.auditBeforeLabel', 'Before')}:</strong> {oldStr}
          </span>
        )}
        {oldStr && newStr && (
          <AppIcon name="arrow_forward" size="xs" className="text-light-on-surface-variant shrink-0" />
        )}
        {newStr && (
          <span className="px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25">
            <strong>{t('patientTreatmentPlan.auditAfterLabel', 'After')}:</strong> {newStr}
          </span>
        )}
      </div>
    );
  };

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={onClose}
      title={t('patientTreatmentPlan.auditHistoryTitle', 'Treatment Plan Audit History')}
      subtitle={t(
        'patientTreatmentPlan.auditHistorySubtitle',
        'Complete chronological log of status changes, service edits, and appointment actions',
      )}
      icon={<AppIcon name="history" size="md" />}
      iconVariant="blue"
      size="4xl"
      zIndex={1080}
      bodyClassName="!p-0 !overflow-hidden flex flex-col"
    >
      {/* Filters Bar */}
      <div className="px-4 sm:px-6 py-3 border-b border-hairline-border bg-light-surface-container-low flex items-center justify-between flex-wrap gap-3 shrink-0">
        <div className="flex-1 min-w-[220px] sm:max-w-[380px]">
          <SearchableSelect
            options={planFilterOptions}
            value={selectedGroupId}
            onChange={(val) => {
              setSelectedGroupId(val);
              setPage(1);
            }}
            placeholder={t('patientTreatmentPlan.auditAllPlans', 'All Treatment Plans')}
            icon={<AppIcon name="description" size="xs" />}
          />
        </div>
        <span className="text-label-md font-semibold text-light-on-surface-variant whitespace-nowrap tabular-nums">
          {totalItems === 1
            ? t('patientTreatmentPlan.auditRecordSingular', '{{count}} record', {
                count: totalItems,
              })
            : t('patientTreatmentPlan.auditRecordsPlural', '{{count}} records', {
                count: totalItems,
              })}
        </span>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto bento-thin-scroll p-4 sm:p-6 bg-light-surface">
        {loading ? (
          <div className="flex flex-col items-center justify-center py-12 gap-2.5 text-light-on-surface-variant">
            <AppIcon name="progress_activity" size="lg" className="animate-spin text-medical-blue" />
            <span className="text-body-sm">{t('common.loading', 'Loading...')}</span>
          </div>
        ) : audits.length === 0 ? (
          <EmptyState
            icon={<AppIcon name="history" size="lg" />}
            title={t(
              'patientTreatmentPlan.auditNoRecords',
              'No audit history recorded for this treatment plan yet.',
            )}
          />
        ) : (
          <div className="flex flex-col gap-2.5">
            {audits.map((audit) => {
              const badge = ACTION_BADGE_MAP[audit.action] || ACTION_BADGE_MAP.STATUS_CHANGED;
              return (
                <div
                  key={audit.id}
                  className="p-3.5 sm:p-4 rounded-xl border border-hairline-border bg-light-surface-container-low flex flex-col md:flex-row justify-between items-stretch md:items-start gap-2.5 md:gap-4"
                >
                  <div className="flex flex-col gap-1.5 flex-1 min-w-0">
                    <div className="flex items-center flex-wrap gap-2">
                      <StageBadge variant={badge.variant} size="sm">
                        <AppIcon name={badge.iconName} size="xs" />
                        <span>
                          {t(`patientTreatmentPlan.auditActions.${audit.action}`, audit.action)}
                        </span>
                      </StageBadge>

                      {audit.treatmentPlanName && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-label-sm font-bold text-light-on-surface bg-light-surface border border-hairline-border">
                          <AppIcon name="description" size="xs" className="text-medical-blue shrink-0" />
                          <span>{audit.treatmentPlanName}</span>
                        </span>
                      )}
                    </div>

                    <div className="text-body-sm font-semibold text-light-on-surface leading-snug break-words">
                      {audit.description ||
                        t(`patientTreatmentPlan.auditActions.${audit.action}`, audit.action)}
                    </div>

                    {renderDiffEntries(audit.oldValues, audit.newValues)}

                    <div className="inline-flex items-center gap-1.5 text-label-sm text-light-on-surface-variant mt-0.5">
                      <AppIcon name="person" size="xs" className="shrink-0" />
                      <span>
                        {t('patientTreatmentPlan.auditPerformedBy', 'Performed By')}:{' '}
                        <strong className="text-light-on-surface">
                          {audit.user?.name || audit.user?.email || t('common.system', 'System')}
                        </strong>
                      </span>
                    </div>
                  </div>

                  <div className="inline-flex items-center gap-1.5 text-label-sm font-semibold text-light-on-surface-variant whitespace-nowrap shrink-0 pt-2 md:pt-0.5 border-t md:border-t-0 border-hairline-border tabular-nums">
                    <AppIcon name="schedule" size="xs" className="shrink-0" />
                    <span>
                      {formatDateTime(audit.createdAt, {
                        locale: i18n.language,
                        timeZone: tenantTz,
                      })}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Mandatory Pagination (Rule 11) */}
      {totalItems > 0 && (
        <div className="border-t border-hairline-border px-4 py-2 bg-light-surface-container-low shrink-0">
          <Pagination
            currentPage={page}
            totalPages={totalPages}
            totalItems={totalItems}
            pageSize={pageSize}
            pageSizeOptions={[10, 25, 50, 100]}
            onPageChange={(p) => setPage(p)}
            onPageSizeChange={(sz) => {
              setPageSize(sz);
              setPage(1);
            }}
          />
        </div>
      )}
    </ModalShell>
  );
};
