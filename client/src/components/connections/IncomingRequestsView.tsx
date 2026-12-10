import React from 'react';
import { useTranslation } from 'react-i18next';
import {
  Building2,
  Calendar,
  Check,
  Globe,
  KeyRound,
  MapPin,
  Phone,
  UserCheck,
  X,
} from 'lucide-react';
import { DataTableShell, StageBadge, TableFilterBar } from '../ui';
import { formatDate } from '../../core/utils/dateUtils';
import { getDisplayHost } from './connectionStatusUtils';
import type { IncomingConnectionRequest } from '../../services/labClinicService';

interface IncomingRequestsViewProps {
  requests: IncomingConnectionRequest[];
  loading: boolean;
  searchValue: string;
  onSearchChange: (val: string) => void;
  page: number;
  limit: number;
  totalItems: number;
  totalPages: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (limit: number) => void;
  processingConnectionId: string | null;
  onAccept: (req: IncomingConnectionRequest) => void;
  onReject: (req: IncomingConnectionRequest) => void;
}

export const IncomingRequestsView: React.FC<IncomingRequestsViewProps> = ({
  requests,
  loading,
  searchValue,
  onSearchChange,
  page,
  limit,
  totalItems,
  totalPages,
  onPageChange,
  onPageSizeChange,
  processingConnectionId,
  onAccept,
  onReject,
}) => {
  const { t } = useTranslation();

  return (
    <div className="flex flex-col gap-4">
      <TableFilterBar
        searchValue={searchValue}
        onSearchChange={onSearchChange}
        searchPlaceholder={t('partnerConnections.incomingSearchPlaceholder')}
      />

      <DataTableShell
        loading={loading}
        isEmpty={!loading && requests.length === 0}
        disableHorizontalScroll
        tableBreakpoint="lg"
        emptyState={{
          icon: 'inbox',
          title: t('partnerConnections.incomingEmptyTitle'),
          description: t('partnerConnections.incomingEmptyDesc'),
        }}
        pagination={
          totalItems > 0
            ? {
                currentPage: page,
                totalPages,
                totalItems,
                pageSize: limit,
                pageSizeOptions: [10, 25, 50, 100],
                onPageChange,
                onPageSizeChange,
              }
            : undefined
        }
        mobileCards={requests.map((req) => {
          const isBusy = processingConnectionId === req.connectionId;
          return (
            <div
              key={req.connectionId}
              className="rounded-xl border border-hairline-border bg-light-surface p-4 flex flex-col gap-3 shadow-bento"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <Building2 size={15} className="text-sky-500 shrink-0" />
                    <span className="text-[14.5px] font-bold text-light-on-surface">
                      {req.partnerBranchName}
                    </span>
                  </div>
                  <div className="text-[12px] font-medium text-light-on-surface-variant mt-0.5">
                    {req.partnerTenantName}
                  </div>
                </div>
                <StageBadge variant={req.isSameTenant ? 'blue' : 'violet'} size="sm">
                  {req.isSameTenant
                    ? t('partnerConnections.sameOrgBadge')
                    : t('partnerConnections.crossTenantBadge')}
                </StageBadge>
              </div>

              <div className="flex flex-col gap-1.5 text-[12px] text-light-on-surface-variant bg-light-surface-container-low p-2.5 rounded-lg border border-hairline-border">
                <div className="flex items-center gap-1.5">
                  <Globe size={12} className="shrink-0 opacity-75" />
                  <span className="break-all">{getDisplayHost(req.websiteUrl)}</span>
                </div>
                {req.partnerCode && (
                  <div className="flex items-center gap-1.5 font-mono font-semibold text-light-primary">
                    <KeyRound size={12} className="shrink-0" />
                    <span>{req.partnerCode}</span>
                  </div>
                )}
                {req.address && (
                  <div className="flex items-center gap-1.5">
                    <MapPin size={12} className="shrink-0 opacity-75" />
                    <span>{req.address}</span>
                  </div>
                )}
                {req.phone && (
                  <div className="flex items-center gap-1.5">
                    <Phone size={12} className="shrink-0 opacity-75" />
                    <span>{req.phone}</span>
                  </div>
                )}
                <div className="flex items-center justify-between gap-2 pt-1 border-t border-hairline-border">
                  <span className="inline-flex items-center gap-1">
                    <UserCheck size={12} />
                    {t('partnerConnections.requestedBy', { name: req.initiatedByName })}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Calendar size={12} />
                    {formatDate(req.requestedAt, { format: 'medium' })}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => onAccept(req)}
                  className="min-h-[42px] px-3 py-2 rounded-xl border border-stage-emerald-border bg-stage-emerald-bg text-stage-emerald-text text-[12.5px] font-bold inline-flex items-center justify-center gap-1.5 hover:brightness-95 transition-all cursor-pointer disabled:opacity-60"
                >
                  <Check size={15} />
                  <span>{t('partnerConnections.actionAccept')}</span>
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => onReject(req)}
                  className="min-h-[42px] px-3 py-2 rounded-xl border border-stage-rose-border bg-stage-rose-bg text-stage-rose-text text-[12.5px] font-bold inline-flex items-center justify-center gap-1.5 hover:brightness-95 transition-all cursor-pointer disabled:opacity-60"
                >
                  <X size={15} />
                  <span>{t('partnerConnections.actionReject')}</span>
                </button>
              </div>
            </div>
          );
        })}
      >
        <table className="w-full border-collapse">
          <thead>
            <tr className="bg-slate-well border-b border-hairline-border text-left">
              <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                {t('partnerConnections.tabIncomingRequests')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                {t('partnerConnections.portalUrlLabel')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                {t('partnerConnections.scopeLabel')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant whitespace-nowrap">
                {t('partnerConnections.requestedOnLabel')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant text-right">
                {t('common.actions', 'Actions')}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-hairline-border">
            {requests.map((req) => {
              const isBusy = processingConnectionId === req.connectionId;
              return (
                <tr
                  key={req.connectionId}
                  className="hover:bg-slate-well/60 transition-colors duration-state-change"
                >
                  <td className="px-4 py-3.5 align-middle">
                    <div className="flex flex-col gap-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <Building2 size={14} className="text-sky-500 shrink-0" />
                        <span className="font-bold text-[13.5px] text-light-on-surface">
                          {req.partnerBranchName}
                        </span>
                        {req.partnerCode && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-light-surface-container-low border border-hairline-border font-mono text-[11px] font-bold text-light-primary">
                            <KeyRound size={11} />
                            {req.partnerCode}
                          </span>
                        )}
                      </div>
                      <span className="text-[12px] text-light-on-surface-variant">
                        {req.partnerTenantName} ·{' '}
                        {t('partnerConnections.requestedBy', { name: req.initiatedByName })}
                      </span>
                      {(req.address || req.phone) && (
                        <span className="text-[11.5px] text-light-on-surface-variant">
                          {[req.address, req.phone].filter(Boolean).join(' · ')}
                        </span>
                      )}
                    </div>
                  </td>

                  <td className="px-4 py-3.5 align-middle">
                    <a
                      href={req.websiteUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[12.5px] font-semibold text-light-primary hover:underline break-all"
                    >
                      {getDisplayHost(req.websiteUrl)}
                    </a>
                  </td>

                  <td className="px-4 py-3.5 align-middle">
                    <StageBadge variant={req.isSameTenant ? 'blue' : 'violet'} size="sm">
                      {req.isSameTenant
                        ? t('partnerConnections.sameOrgBadge')
                        : t('partnerConnections.crossTenantBadge')}
                    </StageBadge>
                  </td>

                  <td className="px-4 py-3.5 align-middle whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5 text-[12.5px] text-light-on-surface-variant">
                      <Calendar size={13} className="opacity-65 shrink-0" />
                      <span>{formatDate(req.requestedAt, { format: 'medium' })}</span>
                    </div>
                  </td>

                  <td className="px-4 py-3.5 align-middle text-right">
                    <div className="inline-flex items-center justify-end gap-2">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => onAccept(req)}
                        className="min-h-[34px] px-3 py-1 rounded-lg border border-stage-emerald-border bg-stage-emerald-bg text-stage-emerald-text text-[12px] font-bold inline-flex items-center gap-1.5 hover:brightness-95 transition-all cursor-pointer disabled:opacity-60 whitespace-nowrap"
                      >
                        <Check size={13} />
                        <span>{t('partnerConnections.actionAccept')}</span>
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => onReject(req)}
                        className="min-h-[34px] px-3 py-1 rounded-lg border border-stage-rose-border bg-stage-rose-bg text-stage-rose-text text-[12px] font-bold inline-flex items-center gap-1.5 hover:brightness-95 transition-all cursor-pointer disabled:opacity-60 whitespace-nowrap"
                      >
                        <X size={13} />
                        <span>{t('partnerConnections.actionReject')}</span>
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </DataTableShell>
    </div>
  );
};
