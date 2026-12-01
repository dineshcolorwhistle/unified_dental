import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { X, List, FileText } from 'lucide-react';
import { financeService, type DoctorListBreakdownResponse } from '../../services/finance.service';
import { formatCurrency } from '../../core/utils/dateUtils';
import { useToast } from '../../core/context/ToastContext';
import { useAuth } from '../../core/context/AuthContext';
import { DoctorOrdersModal } from './DoctorOrdersModal';

interface Props {
  listId: string;
  listName: string;
  listDescription: string | null;
  branchId?: string;
  moduleKey?: string;
  startDate?: string;
  endDate?: string;
  onClose: () => void;
  onRefresh?: () => void;
}

export const DoctorListBreakdownModal: React.FC<Props> = ({
  listId,
  listName,
  listDescription,
  branchId,
  moduleKey,
  startDate,
  endDate,
  onClose,
  onRefresh,
}) => {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const { user } = useAuth();
  const [data, setData] = useState<DoctorListBreakdownResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [viewOrdersDoctor, setViewOrdersDoctor] = useState<{
    id: string;
    name: string;
    clinicName: string | null;
  } | null>(null);

  const currency = user?.activeTenant?.settings?.currency || 'MXN';
  const localeCode = i18n.language?.startsWith('en') ? 'en' : 'es-MX';
  const fmtMoney = (v: number) => formatCurrency(v, currency, localeCode);

  const fetchBreakdown = async () => {
    try {
      setLoading(true);
      const result = await financeService.getDoctorListBreakdown(listId, {
        moduleKey,
        branchId,
        startDate,
        endDate,
      });
      setData(result);
    } catch {
      toast.error(t('finance.listBreakdown.loadFailed'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchBreakdown();
  }, [listId]);

  return (
    <>
      <div
        style={{
          position: 'fixed',
          inset: 0,
          backgroundColor: 'rgba(0, 0, 0, 0.55)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 1050,
          padding: '16px',
        }}
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div
          className="card"
          style={{
            width: '100%',
            maxWidth: '940px',
            padding: 0,
            overflow: 'hidden',
            borderRadius: '16px',
            border: '1px solid var(--border-color)',
            backgroundColor: 'var(--bg-modal, var(--bg-card))',
            boxShadow: '0 20px 40px rgba(0, 0, 0, 0.25)',
            maxHeight: '90vh',
            display: 'flex',
            flexDirection: 'column',
          }}
        >
          {/* Header */}
          <div
            style={{
              padding: '18px 24px',
              borderBottom: '1px solid var(--border-color)',
              display: 'flex',
              alignItems: 'flex-start',
              justifyContent: 'space-between',
              gap: '12px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 }}>
              <div
                style={{
                  width: '38px',
                  height: '38px',
                  borderRadius: '10px',
                  backgroundColor: 'rgba(37, 99, 235, 0.1)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#2563eb',
                  flexShrink: 0,
                }}
              >
                <List size={18} />
              </div>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: '18px', fontWeight: 700, color: 'var(--text-heading)', wordBreak: 'break-word' }}>
                  {listName}
                </div>
                <div style={{ fontSize: '13px', color: 'var(--text-muted)', marginTop: '2px' }}>
                  {listDescription || '—'}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="btn-icon"
              style={{
                width: '36px',
                height: '36px',
                borderRadius: '8px',
                border: '1px solid var(--border-color)',
                backgroundColor: 'var(--bg-card)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                flexShrink: 0,
              }}
            >
              <X size={18} />
            </button>
          </div>

          {/* 4-Card Summary Banner */}
          {data && (
            <div
              className="rg-4"
              style={{
                margin: '16px 24px 0',
                padding: '14px 18px',
                borderRadius: '12px',
                backgroundColor: 'var(--bg-surface-muted, var(--bg-app))',
                border: '1px solid var(--border-subtle, var(--border-color))',
                gap: '12px',
              }}
            >
              <div>
                <div style={{ fontSize: '10.5px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.03em' }}>
                  {t('finance.listBreakdown.quotedRevenue')}
                </div>
                <div style={{ fontSize: '18px', fontWeight: 800, color: 'var(--text-heading)', marginTop: '4px', fontVariantNumeric: 'tabular-nums' }}>
                  {fmtMoney(data.summary.quoted)}
                </div>
              </div>
              <div>
                <div style={{ fontSize: '10.5px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.03em' }}>
                  {t('finance.listBreakdown.totalCollected')}
                </div>
                <div style={{ fontSize: '18px', fontWeight: 800, color: '#059669', marginTop: '4px', fontVariantNumeric: 'tabular-nums' }}>
                  {fmtMoney(data.summary.collected)}
                </div>
              </div>
              <div>
                <div style={{ fontSize: '10.5px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.03em' }}>
                  {t('finance.listBreakdown.totalOutstandingBalance')}
                </div>
                <div style={{ fontSize: '18px', fontWeight: 800, color: data.summary.outstanding > 0 ? '#dc2626' : '#059669', marginTop: '4px', fontVariantNumeric: 'tabular-nums' }}>
                  {fmtMoney(data.summary.outstanding)}
                </div>
              </div>
              <div>
                <div style={{ fontSize: '10.5px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.03em' }}>
                  {t('finance.listBreakdown.completedWoOutstanding')}
                </div>
                <div style={{ fontSize: '18px', fontWeight: 800, color: data.summary.completedWoOutstanding > 0 ? '#d97706' : 'var(--text-muted)', marginTop: '4px', fontVariantNumeric: 'tabular-nums' }}>
                  {fmtMoney(data.summary.completedWoOutstanding)}
                </div>
              </div>
            </div>
          )}

          {/* Section Title */}
          <div style={{ padding: '18px 24px 8px' }}>
            <h3 style={{ fontSize: '14.5px', fontWeight: 700, color: 'var(--text-heading)', margin: 0 }}>
              {t('finance.listBreakdown.memberDoctorsTitle', { name: listName })}
            </h3>
          </div>

          {/* Members Table (Zero Horizontal Scroll) */}
          <div style={{ flex: 1, overflowY: 'auto', overflowX: 'hidden', padding: '8px 24px 20px' }}>
            <div className="view-wo-desktop-table">
              <table className="finance-table">
                <colgroup>
                  <col style={{ width: '17%' }} />
                  <col style={{ width: '15%' }} />
                  <col style={{ width: '9%' }} />
                  <col style={{ width: '12%' }} />
                  <col style={{ width: '12%' }} />
                  <col style={{ width: '12%' }} />
                  <col style={{ width: '12%' }} />
                  <col style={{ width: '11%' }} />
                </colgroup>
                <thead>
                  <tr style={{ backgroundColor: 'var(--table-th-bg)', borderBottom: '1px solid var(--border-color)' }}>
                    <th>{t('finance.listBreakdown.doctor')}</th>
                    <th>{t('finance.listBreakdown.clinic')}</th>
                    <th>{t('finance.listBreakdown.totalOrders')}</th>
                    <th>{t('finance.listBreakdown.quoted')}</th>
                    <th>{t('finance.listBreakdown.collected')}</th>
                    <th>{t('finance.listBreakdown.outstanding')}</th>
                    <th>{t('finance.listBreakdown.completedWoOutstandingCol')}</th>
                    <th style={{ textAlign: 'right' }}>{t('finance.listBreakdown.actions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <tr>
                      <td colSpan={8} style={{ padding: '40px 20px', textAlign: 'center', color: 'var(--text-muted)' }}>
                        {t('common.loading')}
                      </td>
                    </tr>
                  ) : !data || data.members.length === 0 ? (
                    <tr>
                      <td colSpan={8} style={{ padding: '40px 20px', textAlign: 'center', color: 'var(--text-muted)' }}>
                        {t('common.noData', 'No members found')}
                      </td>
                    </tr>
                  ) : (
                    data.members.map((member) => (
                      <tr key={member.id} style={{ borderBottom: '1px solid var(--border-color)' }}>
                        <td style={{ fontWeight: 600, color: 'var(--text-heading)' }}>
                          <div>{member.name}</div>
                          {member.phone && (
                            <div style={{ fontSize: '11px', fontWeight: 400, color: 'var(--text-muted)' }}>{member.phone}</div>
                          )}
                        </td>
                        <td style={{ color: 'var(--text-muted)' }}>{member.clinicName || '—'}</td>
                        <td style={{ fontVariantNumeric: 'tabular-nums' }}>{member.totalOrders}</td>
                        <td style={{ fontVariantNumeric: 'tabular-nums' }}>{fmtMoney(member.quoted)}</td>
                        <td style={{ color: '#059669', fontVariantNumeric: 'tabular-nums' }}>{fmtMoney(member.collected)}</td>
                        <td style={{ color: member.outstanding > 0 ? '#dc2626' : '#059669', fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>
                          {fmtMoney(member.outstanding)}
                        </td>
                        <td style={{ color: member.completedWoOutstanding > 0 ? '#d97706' : 'var(--text-muted)', fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>
                          {fmtMoney(member.completedWoOutstanding)}
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          <button
                            type="button"
                            className="btn btn-secondary"
                            style={{ padding: '5px 10px', fontSize: '11px', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                            onClick={() =>
                              setViewOrdersDoctor({
                                id: member.id,
                                name: member.name,
                                clinicName: member.clinicName,
                              })
                            }
                          >
                            <FileText size={12} />
                            <span>{t('finance.listBreakdown.viewOrders')}</span>
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* Mobile Stacked Cards (< 768px) */}
            <div className="view-wo-mobile-cards">
              {loading ? (
                <div style={{ padding: '32px 16px', textAlign: 'center', color: 'var(--text-muted)' }}>
                  {t('common.loading')}
                </div>
              ) : !data || data.members.length === 0 ? (
                <div style={{ padding: '32px 16px', textAlign: 'center', color: 'var(--text-muted)' }}>
                  {t('common.noData', 'No members found')}
                </div>
              ) : (
                data.members.map((member) => (
                  <div
                    key={`m-member-${member.id}`}
                    style={{
                      padding: '12px 14px',
                      borderRadius: '10px',
                      border: '1px solid var(--border-color)',
                      backgroundColor: 'var(--bg-surface)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '10px',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '8px' }}>
                      <div>
                        <div style={{ fontSize: '13.5px', fontWeight: 700, color: 'var(--text-heading)' }}>{member.name}</div>
                        <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>{member.clinicName || '—'}</div>
                      </div>
                      <span style={{ padding: '2px 8px', borderRadius: '999px', fontSize: '11px', fontWeight: 700, backgroundColor: 'rgba(37, 99, 235, 0.1)', color: '#2563eb' }}>
                        {member.totalOrders}
                      </span>
                    </div>
                    <div className="rg-2" style={{ gap: '8px', fontSize: '12px' }}>
                      <div>
                        <div style={{ fontSize: '10px', color: 'var(--text-muted)', textTransform: 'uppercase' }}>{t('finance.listBreakdown.quoted')}</div>
                        <div style={{ fontWeight: 700 }}>{fmtMoney(member.quoted)}</div>
                      </div>
                      <div>
                        <div style={{ fontSize: '10px', color: 'var(--text-muted)', textTransform: 'uppercase' }}>{t('finance.listBreakdown.collected')}</div>
                        <div style={{ fontWeight: 700, color: '#059669' }}>{fmtMoney(member.collected)}</div>
                      </div>
                      <div>
                        <div style={{ fontSize: '10px', color: 'var(--text-muted)', textTransform: 'uppercase' }}>{t('finance.listBreakdown.outstanding')}</div>
                        <div style={{ fontWeight: 700, color: member.outstanding > 0 ? '#dc2626' : '#059669' }}>{fmtMoney(member.outstanding)}</div>
                      </div>
                      <div>
                        <div style={{ fontSize: '10px', color: 'var(--text-muted)', textTransform: 'uppercase' }}>{t('finance.listBreakdown.completedWoOutstandingCol')}</div>
                        <div style={{ fontWeight: 700, color: member.completedWoOutstanding > 0 ? '#d97706' : 'var(--text-muted)' }}>{fmtMoney(member.completedWoOutstanding)}</div>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      style={{ width: '100%', minHeight: '40px', fontSize: '12.5px', fontWeight: 600, justifyContent: 'center' }}
                      onClick={() =>
                        setViewOrdersDoctor({
                          id: member.id,
                          name: member.name,
                          clinicName: member.clinicName,
                        })
                      }
                    >
                      <FileText size={13} />
                      <span>{t('finance.listBreakdown.viewOrders')}</span>
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Nested: Individual Doctor Orders Modal */}
      {viewOrdersDoctor && (
        <DoctorOrdersModal
          doctorId={viewOrdersDoctor.id}
          doctorName={viewOrdersDoctor.name}
          clinicName={viewOrdersDoctor.clinicName}
          branchId={branchId}
          moduleKey={moduleKey}
          startDate={startDate}
          endDate={endDate}
          onClose={() => setViewOrdersDoctor(null)}
          onRefresh={() => {
            fetchBreakdown();
            onRefresh?.();
          }}
        />
      )}
    </>
  );
};
