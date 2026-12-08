import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { financeService, type DoctorListBreakdownResponse } from '../../services/finance.service';
import { formatCurrency } from '../../core/utils/dateUtils';
import { useToast } from '../../core/context/ToastContext';
import { useAuth } from '../../core/context/AuthContext';
import { DoctorOrdersModal } from './DoctorOrdersModal';
import { Pagination } from '../common/Pagination';
import { AppIcon, EmptyState, ModalShell, StageBadge } from '../ui';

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
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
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
      setPage(1);
    } catch {
      toast.error(t('finance.listBreakdown.loadFailed'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchBreakdown();
  }, [listId]);

  const totalItems = data?.members?.length || 0;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginatedMembers = useMemo(
    () => (data?.members || []).slice((safePage - 1) * pageSize, safePage * pageSize),
    [data?.members, safePage, pageSize],
  );

  return (
    <>
      <ModalShell
        isOpen
        onClose={onClose}
        title={listName}
        subtitle={listDescription || '—'}
        icon={<AppIcon name="list_alt" size="md" />}
        iconVariant="violet"
        size="2xl"
        zIndex={1050}
        footer={
          <div className="flex justify-end w-full">
            <button
              type="button"
              onClick={onClose}
              className="ui-btn-secondary w-full sm:w-auto justify-center min-h-[42px]"
            >
              {t('common.close', 'Close')}
            </button>
          </div>
        }
      >
        <div className="flex flex-col gap-5">
          {/* 4-Card Summary Strip */}
          {data && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-4 rounded-lg bg-stage-slate-bg border border-hairline-border">
              <div>
                <div className="font-label text-label-sm uppercase tracking-wider text-light-on-surface-variant">
                  {t('finance.listBreakdown.quotedRevenue')}
                </div>
                <div className="font-mono text-headline-md font-bold text-light-on-surface tabular-nums mt-1">
                  {fmtMoney(data.summary.quoted)}
                </div>
              </div>
              <div>
                <div className="font-label text-label-sm uppercase tracking-wider text-light-on-surface-variant">
                  {t('finance.listBreakdown.totalCollected')}
                </div>
                <div className="font-mono text-headline-md font-bold text-stage-emerald-text tabular-nums mt-1">
                  {fmtMoney(data.summary.collected)}
                </div>
              </div>
              <div>
                <div className="font-label text-label-sm uppercase tracking-wider text-light-on-surface-variant">
                  {t('finance.listBreakdown.totalOutstandingBalance')}
                </div>
                <div
                  className={`font-mono text-headline-md font-bold tabular-nums mt-1 ${
                    data.summary.outstanding > 0 ? 'text-light-error' : 'text-stage-emerald-text'
                  }`}
                >
                  {fmtMoney(data.summary.outstanding)}
                </div>
              </div>
              <div>
                <div className="font-label text-label-sm uppercase tracking-wider text-light-on-surface-variant">
                  {t('finance.listBreakdown.completedWoOutstanding')}
                </div>
                <div
                  className={`font-mono text-headline-md font-bold tabular-nums mt-1 ${
                    data.summary.completedWoOutstanding > 0
                      ? 'text-stage-amber-text'
                      : 'text-light-on-surface-variant'
                  }`}
                >
                  {fmtMoney(data.summary.completedWoOutstanding)}
                </div>
              </div>
            </div>
          )}

          {/* Member Doctors Section */}
          <div className="rounded-lg border border-hairline-border bg-light-surface overflow-hidden">
            <div className="px-4 py-3 bg-stage-slate-bg border-b border-hairline-border flex items-center justify-between gap-2">
              <h3 className="font-headline text-title-md text-light-on-surface">
                {t('finance.listBreakdown.memberDoctorsTitle', { name: listName })}
              </h3>
              <StageBadge variant="violet" size="sm" className="font-mono">
                {totalItems}
              </StageBadge>
            </div>

            {loading ? (
              <div className="py-12 px-4 flex flex-col items-center justify-center gap-2.5 text-light-on-surface-variant">
                <AppIcon name="progress_activity" size="xl" className="animate-spin text-light-primary" />
                <span className="font-body text-body-sm">{t('common.loading', 'Loading...')}</span>
              </div>
            ) : !data || data.members.length === 0 ? (
              <div className="p-4">
                <EmptyState
                  icon="group"
                  title={t('common.noData', 'No members found')}
                  className="py-6"
                />
              </div>
            ) : (
              <>
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full min-w-[740px] border-collapse text-left">
                    <thead>
                      <tr className="bg-slate-well border-b border-hairline-border">
                        <th className="py-3 px-4 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                          {t('finance.listBreakdown.doctor')}
                        </th>
                        <th className="py-3 px-3 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                          {t('finance.listBreakdown.clinic')}
                        </th>
                        <th className="py-3 px-3 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider text-center">
                          {t('finance.listBreakdown.totalOrders')}
                        </th>
                        <th className="py-3 px-3 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider text-right">
                          {t('finance.listBreakdown.quoted')}
                        </th>
                        <th className="py-3 px-3 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider text-right">
                          {t('finance.listBreakdown.collected')}
                        </th>
                        <th className="py-3 px-3 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider text-right">
                          {t('finance.listBreakdown.outstanding')}
                        </th>
                        <th className="py-3 px-3 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider text-right">
                          {t('finance.listBreakdown.completedWoOutstandingCol')}
                        </th>
                        <th className="py-3 px-4 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider text-right">
                          {t('finance.listBreakdown.actions')}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-hairline-border font-body text-body-sm">
                      {paginatedMembers.map((member) => (
                        <tr
                          key={member.id}
                          className="hover:bg-slate-well/50 transition-colors duration-state-change"
                        >
                          <td className="py-3 px-4 align-middle">
                            <div className="font-semibold text-light-on-surface">{member.name}</div>
                            {member.phone && (
                              <div className="text-label-sm text-light-on-surface-variant mt-0.5">
                                {member.phone}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-3 align-middle text-light-on-surface-variant">
                            {member.clinicName || '—'}
                          </td>
                          <td className="py-3 px-3 align-middle text-center">
                            <StageBadge variant="blue" size="sm" className="font-mono">
                              {member.totalOrders}
                            </StageBadge>
                          </td>
                          <td className="py-3 px-3 align-middle text-right font-mono tabular-nums text-light-on-surface">
                            {fmtMoney(member.quoted)}
                          </td>
                          <td className="py-3 px-3 align-middle text-right font-mono tabular-nums text-stage-emerald-text font-semibold">
                            {fmtMoney(member.collected)}
                          </td>
                          <td
                            className={`py-3 px-3 align-middle text-right font-mono font-semibold tabular-nums ${
                              member.outstanding > 0 ? 'text-light-error' : 'text-stage-emerald-text'
                            }`}
                          >
                            {fmtMoney(member.outstanding)}
                          </td>
                          <td
                            className={`py-3 px-3 align-middle text-right font-mono font-semibold tabular-nums ${
                              member.completedWoOutstanding > 0
                                ? 'text-stage-amber-text'
                                : 'text-light-on-surface-variant'
                            }`}
                          >
                            {fmtMoney(member.completedWoOutstanding)}
                          </td>
                          <td className="py-3 px-4 align-middle text-right">
                            <button
                              type="button"
                              onClick={() =>
                                setViewOrdersDoctor({
                                  id: member.id,
                                  name: member.name,
                                  clinicName: member.clinicName,
                                })
                              }
                              className="ui-btn-secondary !min-h-[36px] !px-3 !py-1.5 !text-[12px]"
                            >
                              <AppIcon name="description" size="xs" />
                              <span>{t('finance.listBreakdown.viewOrders')}</span>
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Stacked Cards (< md) */}
                <div className="md:hidden divide-y divide-hairline-border">
                  {paginatedMembers.map((member) => (
                    <div key={`m-member-${member.id}`} className="p-4 flex flex-col gap-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-headline text-body-md font-bold text-light-on-surface">
                            {member.name}
                          </div>
                          <div className="font-body text-label-sm text-light-on-surface-variant">
                            {member.clinicName || '—'}
                          </div>
                        </div>
                        <StageBadge variant="blue" size="sm" className="font-mono shrink-0">
                          {member.totalOrders}
                        </StageBadge>
                      </div>

                      <div className="grid grid-cols-2 gap-2 p-2.5 rounded-md bg-stage-slate-bg border border-hairline-border text-label-sm">
                        <div>
                          <span className="text-light-on-surface-variant block">
                            {t('finance.listBreakdown.quoted')}
                          </span>
                          <span className="font-mono font-bold text-light-on-surface tabular-nums">
                            {fmtMoney(member.quoted)}
                          </span>
                        </div>
                        <div>
                          <span className="text-light-on-surface-variant block">
                            {t('finance.listBreakdown.collected')}
                          </span>
                          <span className="font-mono font-bold text-stage-emerald-text tabular-nums">
                            {fmtMoney(member.collected)}
                          </span>
                        </div>
                        <div>
                          <span className="text-light-on-surface-variant block">
                            {t('finance.listBreakdown.outstanding')}
                          </span>
                          <span
                            className={`font-mono font-bold tabular-nums ${
                              member.outstanding > 0 ? 'text-light-error' : 'text-stage-emerald-text'
                            }`}
                          >
                            {fmtMoney(member.outstanding)}
                          </span>
                        </div>
                        <div>
                          <span className="text-light-on-surface-variant block">
                            {t('finance.listBreakdown.completedWoOutstandingCol')}
                          </span>
                          <span
                            className={`font-mono font-bold tabular-nums ${
                              member.completedWoOutstanding > 0
                                ? 'text-stage-amber-text'
                                : 'text-light-on-surface-variant'
                            }`}
                          >
                            {fmtMoney(member.completedWoOutstanding)}
                          </span>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          setViewOrdersDoctor({
                            id: member.id,
                            name: member.name,
                            clinicName: member.clinicName,
                          })
                        }
                        className="ui-btn-secondary w-full !min-h-[42px]"
                      >
                        <AppIcon name="description" size="sm" />
                        <span>{t('finance.listBreakdown.viewOrders')}</span>
                      </button>
                    </div>
                  ))}
                </div>
              </>
            )}

            {totalItems > 0 && (
              <Pagination
                currentPage={safePage}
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
            )}
          </div>
        </div>
      </ModalShell>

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
          zIndex={1065}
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
