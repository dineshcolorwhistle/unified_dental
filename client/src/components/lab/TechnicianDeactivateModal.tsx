import React from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ClipboardList,
  Loader2,
  PauseCircle,
  PlayCircle,
  ShieldAlert,
  Star,
  UserX,
} from 'lucide-react';
import {
  ModalShell,
  StageBadge,
  AlertBanner,
} from '../ui';

export interface DeactivationBlockingWorkOrder {
  id: string;
  folioNumber: string;
  patient?: string | null;
  workOrderStatus: string;
  processes: Array<{
    id: string;
    processName: string;
    status: string;
    sequence: number;
  }>;
}

export interface TechnicianDeactivationCheckResult {
  technicianId: string;
  technicianName: string;
  currentStatus: string;
  branchId: string | null;
  branchName: string | null;
  isDefaultTechnician: boolean;
  canDeactivate: boolean;
  missingDefaultReplacement?: boolean;
  blockingProcessCount: number;
  blockingWorkOrders: DeactivationBlockingWorkOrder[];
  reassignedStepCount: number;
  reassignedTemplateCount: number;
  replacementTechnician: {
    id: string;
    name: string;
    email: string;
  } | null;
}

interface TechnicianDeactivateModalProps {
  isOpen: boolean;
  technicianName: string;
  branchName?: string | null;
  checking: boolean;
  submitting: boolean;
  checkError?: string | null;
  checkResult: TechnicianDeactivationCheckResult | null;
  onClose: () => void;
  onConfirm: () => void;
}

export const TechnicianDeactivateModal: React.FC<TechnicianDeactivateModalProps> = ({
  isOpen,
  technicianName,
  branchName,
  checking,
  submitting,
  checkError,
  checkResult,
  onClose,
  onConfirm,
}) => {
  const { t } = useTranslation();

  if (!isOpen) return null;

  const isBlocked = Boolean(checkResult && !checkResult.canDeactivate);
  const subtitleText = `${technicianName}${
    checkResult?.branchName || branchName ? ` · ${checkResult?.branchName || branchName}` : ''
  }`;

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={onClose}
      title={
        isBlocked
          ? t('labTechnicians.deactivateModal.blockedTitle')
          : t('labTechnicians.deactivateModal.confirmTitle')
      }
      subtitle={subtitleText}
      icon={
        checking ? (
          <Loader2 size={20} className="animate-spin" />
        ) : isBlocked || checkError ? (
          <ShieldAlert size={20} />
        ) : (
          <UserX size={20} />
        )
      }
      iconVariant={isBlocked || checkError ? 'rose' : 'amber'}
      size="md"
      zIndex={1070}
      disableClose={submitting}
      footer={
        <div className="flex flex-col-reverse sm:flex-row w-full justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="ui-btn-secondary w-full sm:w-auto"
          >
            {isBlocked || checkError
              ? t('labTechnicians.deactivateModal.closeBtn')
              : t('common.cancel')}
          </button>

          {!checking && !checkError && checkResult?.canDeactivate && (
            <button
              type="button"
              disabled={submitting}
              onClick={onConfirm}
              className="ui-btn-primary !bg-rose-600 hover:!bg-rose-700 !border-rose-600 text-white w-full sm:w-auto"
            >
              {submitting && <Loader2 size={14} className="animate-spin" />}
              <span>{t('labTechnicians.deactivateModal.confirmBtn')}</span>
            </button>
          )}
        </div>
      }
    >
      {/* Checking state */}
      {checking && (
        <div className="py-8 flex flex-col items-center justify-center gap-2.5 text-center">
          <Loader2 size={28} className="animate-spin text-blue-600 dark:text-blue-400" />
          <div className="text-[13px] font-semibold text-slate-500 dark:text-slate-400">
            {t('labTechnicians.deactivateModal.checking')}
          </div>
        </div>
      )}

      {/* Network/Server Error State */}
      {!checking && checkError && (
        <AlertBanner variant="danger" description={checkError} />
      )}

      {/* Blocked State */}
      {!checking && !checkError && checkResult && !checkResult.canDeactivate && (
        <div className="flex flex-col gap-3.5">
          {checkResult.isDefaultTechnician && (
            <AlertBanner
              variant="warning"
              icon={<Star size={18} />}
              title={t('labTechnicians.deactivateModal.defaultTechBlockedTitle')}
              description={t('labTechnicians.deactivateModal.defaultTechBlockedDesc', {
                name: checkResult.technicianName,
                branch: checkResult.branchName || '',
              })}
            />
          )}

          {checkResult.blockingProcessCount > 0 && (
            <div className="flex flex-col gap-2.5">
              <AlertBanner
                variant="danger"
                icon={<AlertTriangle size={18} />}
                title={t('labTechnicians.deactivateModal.activeWorkOrdersBlockedTitle', {
                  count: checkResult.blockingProcessCount,
                  woCount: checkResult.blockingWorkOrders.length,
                })}
                description={t('labTechnicians.deactivateModal.activeWorkOrdersBlockedDesc')}
              />

              <div className="max-h-[220px] overflow-y-auto bento-thin-scroll flex flex-col gap-2 pr-1">
                {checkResult.blockingWorkOrders.map((wo) => (
                  <div
                    key={wo.id}
                    className="p-3 rounded-xl bg-slate-50/70 dark:bg-[#0C1324] border border-slate-200 dark:border-[#1E2A42]"
                  >
                    <div className="flex items-center justify-between flex-wrap gap-2 mb-2">
                      <div className="flex items-center gap-2">
                        <ClipboardList size={14} className="text-blue-600 dark:text-blue-400 shrink-0" />
                        <span className="text-[13px] font-bold font-mono text-slate-900 dark:text-slate-100">
                          {wo.folioNumber}
                        </span>
                        {wo.patient && (
                          <span className="text-[12px] text-slate-500 dark:text-slate-400">
                            · {wo.patient}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {wo.processes.map((proc) => {
                        const isInProgress = proc.status === 'IN_PROGRESS';
                        return (
                          <StageBadge
                            key={proc.id}
                            variant={isInProgress ? 'blue' : 'amber'}
                            size="sm"
                          >
                            <span className="inline-flex items-center gap-1">
                              {isInProgress ? <PlayCircle size={12} /> : <PauseCircle size={12} />}
                              <span>{proc.processName}:</span>
                              <strong>
                                {isInProgress
                                  ? t('labTechnicians.deactivateModal.statusInProgress')
                                  : t('labTechnicians.deactivateModal.statusPaused')}
                              </strong>
                            </span>
                          </StageBadge>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {checkResult.missingDefaultReplacement && (
            <AlertBanner
              variant="danger"
              description={t('labTechnicians.deactivateModal.missingReplacementDesc')}
            />
          )}
        </div>
      )}

      {/* Confirmation Ready State */}
      {!checking && !checkError && checkResult && checkResult.canDeactivate && (
        <div className="flex flex-col gap-3.5">
          <p className="text-[13.5px] text-slate-700 dark:text-slate-200 m-0 leading-relaxed">
            {t('labTechnicians.deactivateModal.confirmDesc', { name: checkResult.technicianName })}
          </p>

          {checkResult.replacementTechnician && (
            <div className="p-3.5 rounded-xl bg-slate-50/70 dark:bg-[#0C1324] border border-slate-200 dark:border-[#1E2A42] flex items-center justify-between flex-wrap gap-2">
              <div className="text-[12px] font-semibold text-slate-500 dark:text-slate-400">
                {t('labTechnicians.deactivateModal.replacementLabel')}
              </div>
              <StageBadge variant="amber" size="sm">
                <span className="inline-flex items-center gap-1">
                  <Star size={11} />
                  <span>{checkResult.replacementTechnician.name}</span>
                </span>
              </StageBadge>
            </div>
          )}

          <div className="p-3.5 rounded-xl bg-blue-500/8 border border-blue-500/20 flex flex-col gap-2 text-[12.5px] text-slate-700 dark:text-slate-200">
            <div className="flex items-start gap-2">
              <ArrowRight size={14} className="text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
              <span>
                {t('labTechnicians.deactivateModal.impactTemplates', {
                  count: checkResult.reassignedTemplateCount,
                  defaultTech: checkResult.replacementTechnician?.name || t('labTechnicians.defaultBadge'),
                })}
              </span>
            </div>
            <div className="flex items-start gap-2">
              <ArrowRight size={14} className="text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
              <span>
                {t('labTechnicians.deactivateModal.impactSteps', {
                  count: checkResult.reassignedStepCount,
                  defaultTech: checkResult.replacementTechnician?.name || t('labTechnicians.defaultBadge'),
                })}
              </span>
            </div>
            <div className="flex items-start gap-2">
              <CheckCircle2 size={14} className="text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
              <span>
                {t('labTechnicians.deactivateModal.historyPreserved', {
                  name: checkResult.technicianName,
                })}
              </span>
            </div>
          </div>
        </div>
      )}
    </ModalShell>
  );
};
