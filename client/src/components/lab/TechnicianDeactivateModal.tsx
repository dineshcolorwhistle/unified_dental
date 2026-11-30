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
  X,
} from 'lucide-react';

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

  return (
    <div
      className="tech-modal-overlay"
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(15, 23, 42, 0.65)',
        backdropFilter: 'blur(3px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 120,
        padding: '16px',
        animation: 'fadeIn 0.15s ease-out',
      }}
    >
      <div
        className="card tech-modal-card"
        style={{
          width: '100%',
          maxWidth: '540px',
          padding: '24px',
          borderRadius: '16px',
          boxShadow: 'var(--shadow-xl)',
          backgroundColor: 'var(--bg-modal)',
          border: '1px solid var(--border-color)',
        }}
      >
        {/* Modal Header */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            gap: '12px',
            marginBottom: '16px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 }}>
            <div
              style={{
                width: '44px',
                height: '44px',
                borderRadius: '12px',
                backgroundColor: isBlocked || checkError ? 'var(--badge-danger-bg)' : 'var(--badge-warning-bg)',
                color: isBlocked || checkError ? 'var(--rose-600)' : 'var(--amber-600, #d97706)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              {checking ? (
                <Loader2 size={22} className="animate-spin" />
              ) : isBlocked || checkError ? (
                <ShieldAlert size={22} />
              ) : (
                <UserX size={22} />
              )}
            </div>
            <div style={{ minWidth: 0 }}>
              <h3
                style={{
                  fontSize: '17px',
                  fontWeight: 800,
                  color: 'var(--text-heading)',
                  margin: '0 0 3px',
                }}
              >
                {isBlocked
                  ? t('labTechnicians.deactivateModal.blockedTitle')
                  : t('labTechnicians.deactivateModal.confirmTitle')}
              </h3>
              <p
                style={{
                  fontSize: '13px',
                  color: 'var(--text-muted)',
                  margin: 0,
                  overflowWrap: 'anywhere',
                }}
              >
                {technicianName}
                {checkResult?.branchName || branchName ? ` · ${checkResult?.branchName || branchName}` : ''}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="btn btn-icon btn-sm tech-touch-btn"
            aria-label={t('labTechnicians.deactivateModal.closeBtn')}
            style={{
              border: 'none',
              backgroundColor: 'transparent',
              color: 'var(--text-muted)',
              cursor: 'pointer',
              flexShrink: 0,
            }}
          >
            <X size={18} />
          </button>
        </div>

        {/* Checking state */}
        {checking && (
          <div
            style={{
              padding: '28px 16px',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '10px',
              textAlign: 'center',
            }}
          >
            <Loader2 size={28} className="animate-spin" style={{ color: 'var(--primary-600)' }} />
            <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-muted)' }}>
              {t('labTechnicians.deactivateModal.checking')}
            </div>
          </div>
        )}

        {/* Network/Server Error State */}
        {!checking && checkError && (
          <div
            style={{
              padding: '14px 16px',
              borderRadius: '12px',
              backgroundColor: 'var(--badge-danger-bg)',
              border: '1px solid var(--rose-200, #fecdd3)',
              color: 'var(--rose-700, #be123c)',
              fontSize: '13px',
              lineHeight: 1.5,
              marginBottom: '18px',
            }}
          >
            {checkError}
          </div>
        )}

        {/* Blocked State */}
        {!checking && !checkError && checkResult && !checkResult.canDeactivate && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', marginBottom: '20px' }}>
            {checkResult.isDefaultTechnician && (
              <div
                style={{
                  padding: '14px 16px',
                  borderRadius: '12px',
                  backgroundColor: 'var(--badge-warning-bg)',
                  border: '1px solid var(--amber-300, #fcd34d)',
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: '10px',
                }}
              >
                <Star
                  size={18}
                  style={{ color: 'var(--amber-600, #d97706)', flexShrink: 0, marginTop: '2px' }}
                />
                <div style={{ fontSize: '13px', color: 'var(--text-main)', lineHeight: 1.5 }}>
                  <div style={{ fontWeight: 700, marginBottom: '4px' }}>
                    {t('labTechnicians.deactivateModal.defaultTechBlockedTitle')}
                  </div>
                  <div style={{ color: 'var(--text-muted)' }}>
                    {t('labTechnicians.deactivateModal.defaultTechBlockedDesc', {
                      name: checkResult.technicianName,
                      branch: checkResult.branchName || '',
                    })}
                  </div>
                </div>
              </div>
            )}

            {checkResult.blockingProcessCount > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <div
                  style={{
                    padding: '12px 14px',
                    borderRadius: '12px',
                    backgroundColor: 'var(--badge-danger-bg)',
                    border: '1px solid var(--rose-200, #fecdd3)',
                    color: 'var(--rose-700, #be123c)',
                    fontSize: '13px',
                    lineHeight: 1.5,
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: '10px',
                  }}
                >
                  <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: '2px' }} />
                  <div>
                    <div style={{ fontWeight: 700, marginBottom: '2px' }}>
                      {t('labTechnicians.deactivateModal.activeWorkOrdersBlockedTitle', {
                        count: checkResult.blockingProcessCount,
                        woCount: checkResult.blockingWorkOrders.length,
                      })}
                    </div>
                    <div style={{ fontSize: '12.5px', opacity: 0.92 }}>
                      {t('labTechnicians.deactivateModal.activeWorkOrdersBlockedDesc')}
                    </div>
                  </div>
                </div>

                <div
                  style={{
                    maxHeight: '220px',
                    overflowY: 'auto',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '8px',
                    paddingRight: '2px',
                  }}
                >
                  {checkResult.blockingWorkOrders.map((wo) => (
                    <div
                      key={wo.id}
                      style={{
                        padding: '10px 12px',
                        borderRadius: '10px',
                        backgroundColor: 'var(--bg-surface)',
                        border: '1px solid var(--border-color)',
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: '8px',
                          flexWrap: 'wrap',
                          marginBottom: '6px',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <ClipboardList size={14} style={{ color: 'var(--primary-600)' }} />
                          <span style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text-main)' }}>
                            {wo.folioNumber}
                          </span>
                          {wo.patient && (
                            <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                              · {wo.patient}
                            </span>
                          )}
                        </div>
                      </div>

                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                        {wo.processes.map((proc) => {
                          const isInProgress = proc.status === 'IN_PROGRESS';
                          return (
                            <span
                              key={proc.id}
                              className={`badge ${isInProgress ? 'badge-info' : 'badge-warning'}`}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px',
                                fontSize: '11.5px',
                                padding: '3px 8px',
                              }}
                            >
                              {isInProgress ? <PlayCircle size={12} /> : <PauseCircle size={12} />}
                              <span>{proc.processName}:</span>
                              <strong>
                                {isInProgress
                                  ? t('labTechnicians.deactivateModal.statusInProgress')
                                  : t('labTechnicians.deactivateModal.statusPaused')}
                              </strong>
                            </span>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {checkResult.missingDefaultReplacement && (
              <div
                style={{
                  padding: '12px 14px',
                  borderRadius: '12px',
                  backgroundColor: 'var(--badge-danger-bg)',
                  border: '1px solid var(--rose-200, #fecdd3)',
                  color: 'var(--rose-700, #be123c)',
                  fontSize: '13px',
                  lineHeight: 1.5,
                }}
              >
                {t('labTechnicians.deactivateModal.missingReplacementDesc')}
              </div>
            )}
          </div>
        )}

        {/* Confirmation Ready State */}
        {!checking && !checkError && checkResult && checkResult.canDeactivate && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', marginBottom: '20px' }}>
            <p style={{ fontSize: '13.5px', color: 'var(--text-main)', margin: 0, lineHeight: 1.55 }}>
              {t('labTechnicians.deactivateModal.confirmDesc', { name: checkResult.technicianName })}
            </p>

            {checkResult.replacementTechnician && (
              <div
                style={{
                  padding: '12px 14px',
                  borderRadius: '12px',
                  backgroundColor: 'var(--bg-surface)',
                  border: '1px solid var(--border-color)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '10px',
                  flexWrap: 'wrap',
                }}
              >
                <div style={{ fontSize: '12px', color: 'var(--text-muted)', fontWeight: 600 }}>
                  {t('labTechnicians.deactivateModal.replacementLabel')}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <span
                    className="badge badge-warning"
                    style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '11.5px' }}
                  >
                    <Star size={11} />
                    {checkResult.replacementTechnician.name}
                  </span>
                </div>
              </div>
            )}

            <div
              style={{
                padding: '12px 14px',
                borderRadius: '12px',
                backgroundColor: 'var(--badge-info-bg)',
                border: '1px solid var(--border-subtle)',
                display: 'flex',
                flexDirection: 'column',
                gap: '8px',
                fontSize: '12.5px',
                color: 'var(--text-main)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: '8px' }}>
                <ArrowRight size={14} style={{ color: 'var(--primary-600)', flexShrink: 0, marginTop: '3px' }} />
                <span>
                  {t('labTechnicians.deactivateModal.impactTemplates', {
                    count: checkResult.reassignedTemplateCount,
                    defaultTech: checkResult.replacementTechnician?.name || t('labTechnicians.defaultBadge'),
                  })}
                </span>
              </div>
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: '8px' }}>
                <ArrowRight size={14} style={{ color: 'var(--primary-600)', flexShrink: 0, marginTop: '3px' }} />
                <span>
                  {t('labTechnicians.deactivateModal.impactSteps', {
                    count: checkResult.reassignedStepCount,
                    defaultTech: checkResult.replacementTechnician?.name || t('labTechnicians.defaultBadge'),
                  })}
                </span>
              </div>
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: '8px' }}>
                <CheckCircle2 size={14} style={{ color: 'var(--emerald-500)', flexShrink: 0, marginTop: '3px' }} />
                <span>
                  {t('labTechnicians.deactivateModal.historyPreserved', {
                    name: checkResult.technicianName,
                  })}
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Footer */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'flex-end',
            gap: '10px',
            flexWrap: 'wrap',
            borderTop: '1px solid var(--border-subtle)',
            paddingTop: '16px',
          }}
        >
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="btn btn-secondary tech-touch-btn"
            style={{
              padding: '8px 18px',
              fontSize: '13px',
              fontWeight: 600,
              borderRadius: '10px',
              border: '1px solid var(--border-color)',
            }}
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
              className="btn btn-danger tech-touch-btn"
              style={{
                padding: '8px 18px',
                fontSize: '13px',
                fontWeight: 700,
                borderRadius: '10px',
                backgroundColor: 'var(--rose-600)',
                color: '#ffffff',
                opacity: submitting ? 0.7 : 1,
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
              }}
            >
              {submitting && <Loader2 size={14} className="animate-spin" />}
              <span>{t('labTechnicians.deactivateModal.confirmBtn')}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
