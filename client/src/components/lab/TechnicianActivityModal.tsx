import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { X, Wrench, Eye, RotateCcw, Loader2, ClipboardList } from 'lucide-react';
import { useToast } from '../../core/context/ToastContext';
import {
  workOrderService,
  TechnicianActivityDetailData,
} from '../../services/workOrderService';
import { Pagination } from '../common/Pagination';
import { formatDateTime } from '../../core/utils/dateUtils';

interface TechnicianActivityModalProps {
  isOpen: boolean;
  onClose: () => void;
  technicianId: string | null;
  onViewWorkOrder: (workOrderId: string) => void;
  onInitiateRepetition: (workOrderId: string, technicianId: string) => void;
}

export const TechnicianActivityModal: React.FC<TechnicianActivityModalProps> = ({
  isOpen,
  onClose,
  technicianId,
  onViewWorkOrder,
  onInitiateRepetition,
}) => {
  const { t } = useTranslation();
  const { toast } = useToast();

  const [loading, setLoading] = useState(false);
  const [detail, setDetail] = useState<TechnicianActivityDetailData | null>(null);
  const [activeTab, setActiveTab] = useState<'orders' | 'repetitions'>('orders');
  const [ordersPage, setOrdersPage] = useState(1);
  const [ordersPageSize, setOrdersPageSize] = useState(10);
  const [repPage, setRepPage] = useState(1);
  const [repPageSize, setRepPageSize] = useState(10);

  useEffect(() => {
    if (!isOpen || !technicianId) {
      setDetail(null);
      return;
    }

    setActiveTab('orders');
    setOrdersPage(1);
    setRepPage(1);

    let cancelled = false;
    setLoading(true);
    workOrderService
      .getTechnicianActivityDetail(technicianId)
      .then((res) => {
        if (!cancelled) setDetail(res);
      })
      .catch((err) => {
        if (!cancelled) {
          toast.error(err?.response?.data?.message || t('dashboard.labAdmin.loadFailed'));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, technicianId, toast, t]);

  if (!isOpen || !technicianId) return null;

  const ordersList = detail?.workOrders || [];
  const ordersTotalPages = Math.max(1, Math.ceil(ordersList.length / ordersPageSize));
  const paginatedOrders = ordersList.slice(
    (ordersPage - 1) * ordersPageSize,
    ordersPage * ordersPageSize,
  );

  const repList = detail?.repetitions || [];
  const repTotalPages = Math.max(1, Math.ceil(repList.length / repPageSize));
  const paginatedReps = repList.slice(
    (repPage - 1) * repPageSize,
    repPage * repPageSize,
  );

  return (
    <>
      <div
        onClick={onClose}
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: 10050,
          backgroundColor: 'rgba(15, 23, 42, 0.55)',
          backdropFilter: 'blur(3px)',
        }}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="tech-activity-modal-title"
        style={{
          position: 'fixed',
          top: '50%',
          left: '50%',
          transform: 'translate(-50%, -50%)',
          zIndex: 10051,
          width: 'calc(100% - 24px)',
          maxWidth: '760px',
          maxHeight: '90dvh',
          display: 'flex',
          flexDirection: 'column',
          borderRadius: '16px',
          backgroundColor: 'var(--bg-card)',
          border: '1px solid var(--border-color)',
          boxShadow: '0 24px 60px rgba(0, 0, 0, 0.25)',
          overflow: 'hidden',
        }}
      >
        {/* Header */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
            padding: '18px 22px',
            borderBottom: '1px solid var(--border-subtle)',
            backgroundColor: 'var(--bg-surface)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
            <div
              style={{
                width: '38px',
                height: '38px',
                borderRadius: '10px',
                backgroundColor: 'rgba(37, 99, 235, 0.12)',
                color: '#2563eb',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <Wrench size={18} />
            </div>
            <div style={{ minWidth: 0 }}>
              <h3
                id="tech-activity-modal-title"
                style={{ margin: 0, fontSize: '16px', fontWeight: 800, color: 'var(--text-heading)' }}
              >
                {detail?.technician.name || t('repetition.technicianActivityModalTitle')}
              </h3>
              <p style={{ margin: '2px 0 0', fontSize: '12px', color: 'var(--text-muted)' }}>
                {detail?.technician.email || t('repetition.technicianActivityModalTitle')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              width: '36px',
              height: '36px',
              borderRadius: '8px',
              border: '1px solid var(--border-color)',
              backgroundColor: 'transparent',
              color: 'var(--text-muted)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              flexShrink: 0,
            }}
          >
            <X size={16} />
          </button>
        </div>

        {/* Body */}
        <div style={{ padding: '18px 22px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '16px' }}>
          {loading ? (
            <div style={{ padding: '48px 16px', textAlign: 'center', color: 'var(--text-muted)' }}>
              <Loader2 size={24} className="spinner" style={{ margin: '0 auto 8px', color: 'var(--primary-600)' }} />
              <div style={{ fontSize: '13px' }}>{t('common.loading', 'Loading...')}</div>
            </div>
          ) : detail ? (
            <>
              {/* Summary Stat Strip */}
              <div className="rg-4" style={{ gap: '10px' }}>
                <div style={{ padding: '10px 12px', borderRadius: '10px', backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-subtle)' }}>
                  <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)' }}>
                    {t('repetition.summaryCompleted')}
                  </div>
                  <div style={{ fontSize: '20px', fontWeight: 800, color: 'var(--text-heading)', marginTop: '2px' }}>
                    {detail.summary.allTimeCompleted}
                  </div>
                </div>
                <div style={{ padding: '10px 12px', borderRadius: '10px', backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-subtle)' }}>
                  <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)' }}>
                    {t('repetition.summaryReworks')}
                  </div>
                  <div style={{ fontSize: '20px', fontWeight: 800, color: '#e11d48', marginTop: '2px' }}>
                    {detail.summary.totalReworks}
                  </div>
                </div>
                <div style={{ padding: '10px 12px', borderRadius: '10px', backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-subtle)' }}>
                  <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)' }}>
                    {t('repetition.summaryRepetitions')}
                  </div>
                  <div style={{ fontSize: '20px', fontWeight: 800, color: '#7c3aed', marginTop: '2px' }}>
                    {detail.summary.totalRepetitions}
                  </div>
                </div>
                <div style={{ padding: '10px 12px', borderRadius: '10px', backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-subtle)' }}>
                  <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)' }}>
                    {t('repetition.summaryAssignedOrders')}
                  </div>
                  <div style={{ fontSize: '20px', fontWeight: 800, color: '#2563eb', marginTop: '2px' }}>
                    {detail.summary.assignedWorkOrdersCount}
                  </div>
                </div>
              </div>

              {/* Tabs */}
              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '4px',
                  borderRadius: '10px',
                  backgroundColor: 'var(--bg-surface-muted)',
                  border: '1px solid var(--border-color)',
                  width: 'fit-content',
                  maxWidth: '100%',
                  flexWrap: 'wrap',
                }}
              >
                <button
                  type="button"
                  onClick={() => setActiveTab('orders')}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    padding: '6px 14px',
                    borderRadius: '8px',
                    border: 'none',
                    backgroundColor: activeTab === 'orders' ? 'var(--bg-card)' : 'transparent',
                    color: activeTab === 'orders' ? '#2563eb' : 'var(--text-muted)',
                    fontWeight: 700,
                    fontSize: '12.5px',
                    cursor: 'pointer',
                    boxShadow: activeTab === 'orders' ? '0 1px 4px rgba(0,0,0,0.08)' : 'none',
                  }}
                >
                  <ClipboardList size={14} />
                  <span>{t('repetition.assignedOrdersTab')}</span>
                  <span style={{ fontSize: '11px', padding: '1px 6px', borderRadius: '999px', backgroundColor: 'rgba(37,99,235,0.12)', color: '#2563eb' }}>
                    {ordersList.length}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('repetitions')}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    padding: '6px 14px',
                    borderRadius: '8px',
                    border: 'none',
                    backgroundColor: activeTab === 'repetitions' ? 'var(--bg-card)' : 'transparent',
                    color: activeTab === 'repetitions' ? '#7c3aed' : 'var(--text-muted)',
                    fontWeight: 700,
                    fontSize: '12.5px',
                    cursor: 'pointer',
                    boxShadow: activeTab === 'repetitions' ? '0 1px 4px rgba(0,0,0,0.08)' : 'none',
                  }}
                >
                  <RotateCcw size={14} />
                  <span>{t('repetition.repetitionHistoryTab')}</span>
                  <span style={{ fontSize: '11px', padding: '1px 6px', borderRadius: '999px', backgroundColor: 'rgba(139,92,246,0.12)', color: '#7c3aed' }}>
                    {repList.length}
                  </span>
                </button>
              </div>

              {/* Tab 1: Assigned Work Orders */}
              {activeTab === 'orders' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  {ordersList.length === 0 ? (
                    <div style={{ padding: '28px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '13px', backgroundColor: 'var(--bg-surface)', borderRadius: '10px', border: '1px dashed var(--border-color)' }}>
                      {t('repetition.noAssignedOrders')}
                    </div>
                  ) : (
                    <>
                      {paginatedOrders.map((wo) => {
                        const hasStartedOrCompleted = wo.steps.some((s) => s.status !== 'NOT_STARTED') || wo.workOrderStatus === 'COMPLETED';
                        return (
                          <div
                            key={wo.workOrderId}
                            style={{
                              padding: '12px 14px',
                              borderRadius: '12px',
                              border: '1px solid var(--border-color)',
                              backgroundColor: 'var(--bg-surface)',
                              display: 'flex',
                              flexDirection: 'column',
                              gap: '8px',
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                                <span style={{ fontSize: '12px', fontWeight: 800, padding: '2px 8px', borderRadius: '6px', backgroundColor: 'rgba(37, 99, 235, 0.1)', color: '#2563eb', fontFamily: 'monospace' }}>
                                  {wo.folioNumber}
                                </span>
                                <strong style={{ fontSize: '13.5px', color: 'var(--text-heading)' }}>
                                  {wo.patient || '—'}
                                </strong>
                                {wo.repetitionCount > 0 && (
                                  <span style={{ fontSize: '11px', fontWeight: 700, padding: '2px 8px', borderRadius: '999px', backgroundColor: 'rgba(139,92,246,0.12)', color: '#7c3aed' }}>
                                    {t('repetition.repeatedBadge', { count: wo.repetitionCount })}
                                  </span>
                                )}
                              </div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                                <button
                                  type="button"
                                  onClick={() => onViewWorkOrder(wo.workOrderId)}
                                  className="btn btn-secondary btn-sm"
                                  style={{ minHeight: '36px', fontSize: '12px', fontWeight: 600 }}
                                >
                                  <Eye size={13} />
                                  <span>{t('dashboard.labAdmin.viewWO')}</span>
                                </button>
                                {hasStartedOrCompleted && (
                                  <button
                                    type="button"
                                    onClick={() => onInitiateRepetition(wo.workOrderId, technicianId)}
                                    style={{
                                      minHeight: '36px',
                                      padding: '5px 12px',
                                      borderRadius: '8px',
                                      border: '1px solid rgba(225, 29, 72, 0.3)',
                                      backgroundColor: 'rgba(225, 29, 72, 0.08)',
                                      color: '#e11d48',
                                      fontSize: '12px',
                                      fontWeight: 700,
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: '5px',
                                      cursor: 'pointer',
                                    }}
                                  >
                                    <RotateCcw size={13} />
                                    <span>{t('repetition.initiateBtn')}</span>
                                  </button>
                                )}
                              </div>
                            </div>
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                              {wo.steps.map((s) => (
                                <span
                                  key={s.processId}
                                  style={{
                                    fontSize: '11.5px',
                                    fontWeight: 600,
                                    padding: '3px 8px',
                                    borderRadius: '6px',
                                    backgroundColor: 'var(--bg-card)',
                                    border: '1px solid var(--border-subtle)',
                                    color: 'var(--text-main)',
                                  }}
                                >
                                  #{s.sequence} {s.processName} ({t(`enums.processStatus.${s.status}`, s.status)})
                                </span>
                              ))}
                            </div>
                          </div>
                        );
                      })}
                      <Pagination
                        currentPage={ordersPage}
                        totalPages={ordersTotalPages}
                        totalItems={ordersList.length}
                        pageSize={ordersPageSize}
                        pageSizeOptions={[10, 25, 50, 100]}
                        onPageChange={setOrdersPage}
                        onPageSizeChange={(sz) => {
                          setOrdersPageSize(sz);
                          setOrdersPage(1);
                        }}
                      />
                    </>
                  )}
                </div>
              )}

              {/* Tab 2: Repetition History */}
              {activeTab === 'repetitions' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  {repList.length === 0 ? (
                    <div style={{ padding: '28px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '13px', backgroundColor: 'var(--bg-surface)', borderRadius: '10px', border: '1px dashed var(--border-color)' }}>
                      {t('repetition.noTechRepetitions')}
                    </div>
                  ) : (
                    <>
                      {paginatedReps.map((rep) => (
                        <div
                          key={rep.id}
                          style={{
                            padding: '12px 14px',
                            borderRadius: '12px',
                            border: '1px solid rgba(225, 29, 72, 0.2)',
                            backgroundColor: 'var(--bg-surface)',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '6px',
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                              <span style={{ fontSize: '12px', fontWeight: 800, color: '#e11d48', fontFamily: 'monospace' }}>
                                {rep.folioNumber}
                              </span>
                              <strong style={{ fontSize: '13.5px', color: 'var(--text-heading)' }}>
                                {rep.patient || '—'}
                              </strong>
                              <span style={{ fontSize: '11px', fontWeight: 700, padding: '2px 8px', borderRadius: '999px', backgroundColor: 'rgba(139,92,246,0.12)', color: '#7c3aed' }}>
                                {t('dashboard.labAdmin.repetitionCycleBadge', { count: rep.cycleNumber })}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => onViewWorkOrder(rep.workOrderId)}
                              className="btn btn-secondary btn-sm"
                              style={{ minHeight: '34px', fontSize: '12px', fontWeight: 600 }}
                            >
                              <Eye size={13} />
                              <span>{t('dashboard.labAdmin.viewWO')}</span>
                            </button>
                          </div>
                          <div style={{ fontSize: '12px', color: 'var(--text-muted)', display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '6px' }}>
                            <span>
                              {t('dashboard.labAdmin.triggeredBy')}: <strong style={{ color: 'var(--text-main)' }}>{rep.initiatedByName}</strong>
                            </span>
                            <span>
                              {t('dashboard.labAdmin.triggeredAt')}: <strong style={{ color: 'var(--text-main)' }}>{rep.initiatedAt ? formatDateTime(rep.initiatedAt) : '—'}</strong>
                            </span>
                          </div>
                          <div style={{ fontSize: '12px', color: 'var(--text-main)' }}>
                            <strong>{t('dashboard.labAdmin.stageLabel')}:</strong> {rep.triggeringStage}
                            {rep.step1ProcessName ? ` • ${t('repetition.columns.restartedFrom')}: ${rep.step1ProcessName}` : ''}
                          </div>
                        </div>
                      ))}
                      <Pagination
                        currentPage={repPage}
                        totalPages={repTotalPages}
                        totalItems={repList.length}
                        pageSize={repPageSize}
                        pageSizeOptions={[10, 25, 50, 100]}
                        onPageChange={setRepPage}
                        onPageSizeChange={(sz) => {
                          setRepPageSize(sz);
                          setRepPage(1);
                        }}
                      />
                    </>
                  )}
                </div>
              )}
            </>
          ) : null}
        </div>
      </div>
    </>
  );
};
