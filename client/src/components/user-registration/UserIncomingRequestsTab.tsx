import React from 'react';
import { useTranslation } from 'react-i18next';
import {
  CheckCircle2,
  XCircle,
  Mail,
  Phone,
  Building2,
  Calendar,
  Briefcase,
  Info,
} from 'lucide-react';
import type {
  RegistrationRequestItem,
  RegistrationRequestStatus,
  RegistrationRequestStatusFilter,
  RegistrationTargetRole,
} from '../../services/userRegistrationService';
import { formatDate } from '../../core/utils/dateUtils';
import {
  ActionWellButton,
  DataTableShell,
  StageBadge,
  TableFilterBar,
  type StageFilterOption,
} from '../ui';
import { Tooltip } from '../common/Tooltip';

export interface UserIncomingRequestsTabProps {
  targetRole: RegistrationTargetRole;
  requests: RegistrationRequestItem[];
  loading: boolean;
  canManage: boolean;
  searchValue: string;
  onSearchChange: (val: string) => void;
  statusFilter: RegistrationRequestStatusFilter;
  onStatusFilterChange: (status: RegistrationRequestStatusFilter) => void;
  counts: {
    all: number;
    pending: number;
    approved: number;
    rejected: number;
  };
  branchFilter?: string;
  onBranchFilterChange?: (branchId: string) => void;
  branches?: Array<{ id: string; name: string; code?: string | null }>;
  showBranchFilter?: boolean;
  page: number;
  limit: number;
  totalItems: number;
  totalPages: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
  onApprove: (req: RegistrationRequestItem) => void;
  onReject: (req: RegistrationRequestItem) => void;
}

function getStatusVariant(status: RegistrationRequestStatus): 'amber' | 'emerald' | 'rose' {
  switch (status) {
    case 'APPROVED':
      return 'emerald';
    case 'REJECTED':
      return 'rose';
    default:
      return 'amber';
  }
}

export const UserIncomingRequestsTab: React.FC<UserIncomingRequestsTabProps> = ({
  targetRole,
  requests,
  loading,
  canManage,
  searchValue,
  onSearchChange,
  statusFilter,
  onStatusFilterChange,
  counts,
  branchFilter = 'all',
  onBranchFilterChange,
  branches = [],
  showBranchFilter = false,
  page,
  limit,
  totalItems,
  totalPages,
  onPageChange,
  onPageSizeChange,
  onApprove,
  onReject,
}) => {
  const { t } = useTranslation();

  const stageFilters: StageFilterOption<RegistrationRequestStatusFilter>[] = [
    {
      key: 'PENDING',
      label: t('userRegistration.incoming.stagePending'),
      count: counts.pending,
      variant: 'amber',
    },
    {
      key: 'REJECTED',
      label: t('userRegistration.incoming.stageRejected'),
      count: counts.rejected,
      variant: 'rose',
    },
    {
      key: 'APPROVED',
      label: t('userRegistration.incoming.stageApproved'),
      count: counts.approved,
      variant: 'emerald',
    },
    {
      key: 'ALL',
      label: t('userRegistration.incoming.stageAll'),
      count: counts.all,
      variant: 'slate',
    },
  ];

  const showRoleTitleColumn = targetRole === 'CLINIC_STAFF';

  const isFilteredEmpty = Boolean(searchValue.trim() || statusFilter !== 'PENDING' || branchFilter !== 'all');

  const renderStatusBadge = (status: RegistrationRequestStatus) => (
    <StageBadge variant={getStatusVariant(status)} showDot size="sm">
      {t(`userRegistration.status.${status}`)}
    </StageBadge>
  );

  const renderReviewSummary = (req: RegistrationRequestItem) => {
    if (req.status === 'PENDING') {
      return <span className="text-body-sm text-light-on-surface-variant">—</span>;
    }

    return (
      <div className="flex flex-col gap-0.5 text-[12px] text-light-on-surface-variant">
        {req.reviewedBy && (
          <span className="font-medium text-light-on-surface">
            {t('userRegistration.incoming.reviewedBy', {
              name: req.reviewedBy.name || req.reviewedBy.email,
            })}
          </span>
        )}
        {req.reviewedAt && (
          <span className="text-[11px]">{formatDate(req.reviewedAt, { format: 'medium' })}</span>
        )}
        {req.status === 'REJECTED' && req.rejectionReason && (
          <span className="text-[11.5px] text-stage-rose-text break-words">
            <strong>{t('userRegistration.incoming.rejectionReasonPrefix')}</strong>{' '}
            {req.rejectionReason}
          </span>
        )}
        {req.status === 'APPROVED' && req.createdUser && (
          <span className="text-[11.5px] text-stage-emerald-text font-medium">
            {t('userRegistration.incoming.userAccountCreated')}
          </span>
        )}
      </div>
    );
  };

  return (
    <div className="flex flex-col gap-4">
      {!canManage && (
        <div className="rounded-xl border border-stage-blue-border bg-stage-blue-bg px-4 py-3 flex items-start gap-2.5 text-[13px] text-stage-blue-text">
          <Info size={17} className="shrink-0 mt-0.5" />
          <span>{t('userRegistration.incoming.readOnlyNotice')}</span>
        </div>
      )}

      <TableFilterBar<RegistrationRequestStatusFilter>
        searchValue={searchValue}
        onSearchChange={onSearchChange}
        searchPlaceholder={t('userRegistration.incoming.searchPlaceholder')}
        stageFilters={stageFilters}
        activeStage={statusFilter}
        onStageChange={onStatusFilterChange}
        dropdownFilters={
          showBranchFilter && onBranchFilterChange && branches.length > 0 ? (
            <select
              className="ui-select min-w-[180px]"
              value={branchFilter}
              onChange={(e) => onBranchFilterChange(e.target.value)}
              aria-label={t('userRegistration.incoming.filterBranch')}
            >
              <option value="all">{t('userRegistration.incoming.allBranches')}</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          ) : undefined
        }
      />

      <DataTableShell
        loading={loading}
        isEmpty={!loading && requests.length === 0}
        disableHorizontalScroll
        tableBreakpoint="lg"
        emptyState={{
          icon: 'move_to_inbox',
          title: isFilteredEmpty
            ? t('userRegistration.incoming.empty.filteredTitle')
            : t('userRegistration.incoming.empty.pendingTitle'),
          description: isFilteredEmpty
            ? t('userRegistration.incoming.empty.filteredDesc')
            : t('userRegistration.incoming.empty.pendingDesc'),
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
        mobileCards={requests.map((req) => (
          <div key={req.id} className="p-4 bg-light-surface flex flex-col gap-3">
            <div className="flex items-start justify-between gap-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-10 h-10 rounded-full bg-light-primary-container text-light-on-primary-container font-bold text-body-md flex items-center justify-center shrink-0">
                  {req.firstName?.charAt(0)?.toUpperCase() || 'U'}
                </div>
                <div className="min-w-0">
                  <div className="font-label text-[14px] font-bold text-light-on-surface truncate">
                    {req.fullName}
                  </div>
                  <div className="flex items-center gap-1 text-[12px] text-light-on-surface-variant truncate">
                    <Mail size={12} className="shrink-0 opacity-70" />
                    <span className="truncate">{req.email}</span>
                  </div>
                </div>
              </div>
              <div className="shrink-0">{renderStatusBadge(req.status)}</div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[12.5px] text-light-on-surface-variant">
              <div className="flex items-center gap-1.5">
                <Phone size={13} className="shrink-0 opacity-70" />
                <span>{req.phone || t('userRegistration.incoming.noPhone')}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <Building2 size={13} className="shrink-0 opacity-70" />
                <span>{req.branch?.name || '—'}</span>
              </div>
              {showRoleTitleColumn && (
                <div className="flex items-center gap-1.5">
                  <Briefcase size={13} className="shrink-0 opacity-70" />
                  <span>{req.roleTitle || t('userRegistration.incoming.noRoleTitle')}</span>
                </div>
              )}
              <div className="flex items-center gap-1.5">
                <Calendar size={13} className="shrink-0 opacity-70" />
                <span>{formatDate(req.createdAt, { format: 'medium' })}</span>
              </div>
            </div>

            {req.status !== 'PENDING' && (
              <div className="rounded-lg border border-hairline-border bg-light-surface-container-low px-3 py-2">
                {renderReviewSummary(req)}
              </div>
            )}

            {canManage && req.status === 'PENDING' && (
              <div className="flex items-center gap-2 pt-2 border-t border-hairline-border">
                <button
                  type="button"
                  onClick={() => onApprove(req)}
                  className="flex-1 min-h-[42px] px-3 py-2 rounded-lg bg-stage-emerald-bg border border-stage-emerald-border text-stage-emerald-text font-label text-[12.5px] font-bold inline-flex items-center justify-center gap-1.5 hover:brightness-95 transition-all cursor-pointer"
                >
                  <CheckCircle2 size={15} />
                  <span>{t('userRegistration.incoming.actions.approve')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onReject(req)}
                  className="flex-1 min-h-[42px] px-3 py-2 rounded-lg bg-stage-rose-bg border border-stage-rose-border text-stage-rose-text font-label text-[12.5px] font-bold inline-flex items-center justify-center gap-1.5 hover:brightness-95 transition-all cursor-pointer"
                >
                  <XCircle size={15} />
                  <span>{t('userRegistration.incoming.actions.reject')}</span>
                </button>
              </div>
            )}
          </div>
        ))}
      >
        <table className="w-full border-collapse">
          <thead>
            <tr className="bg-slate-well border-b border-hairline-border text-left">
              <th className="px-4 py-3 font-label text-label-sm font-bold uppercase tracking-wider text-light-on-surface-variant">
                {t('userRegistration.incoming.columns.applicant')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm font-bold uppercase tracking-wider text-light-on-surface-variant">
                {t('userRegistration.incoming.columns.phone')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm font-bold uppercase tracking-wider text-light-on-surface-variant">
                {t('userRegistration.incoming.columns.branch')}
              </th>
              {showRoleTitleColumn && (
                <th className="px-4 py-3 font-label text-label-sm font-bold uppercase tracking-wider text-light-on-surface-variant">
                  {t('userRegistration.incoming.columns.roleTitle')}
                </th>
              )}
              <th className="px-4 py-3 font-label text-label-sm font-bold uppercase tracking-wider text-light-on-surface-variant">
                {t('userRegistration.incoming.columns.submitted')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm font-bold uppercase tracking-wider text-light-on-surface-variant">
                {t('userRegistration.incoming.columns.status')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm font-bold uppercase tracking-wider text-light-on-surface-variant">
                {t('userRegistration.incoming.columns.reviewDetails')}
              </th>
              {canManage && (
                <th className="px-4 py-3 text-right font-label text-label-sm font-bold uppercase tracking-wider text-light-on-surface-variant">
                  {t('userRegistration.incoming.columns.actions')}
                </th>
              )}
            </tr>
          </thead>
          <tbody className="divide-y divide-hairline-border bg-light-surface">
            {requests.map((req) => (
              <tr
                key={req.id}
                className="hover:bg-light-surface-container-low transition-colors"
              >
                <td className="px-4 py-3.5 align-middle">
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-full bg-light-primary-container text-light-on-primary-container font-bold text-body-sm flex items-center justify-center shrink-0">
                      {req.firstName?.charAt(0)?.toUpperCase() || 'U'}
                    </div>
                    <div className="min-w-0">
                      <div className="font-label text-body-md font-semibold text-light-on-surface truncate">
                        {req.fullName}
                      </div>
                      <div className="font-body text-[12px] text-light-on-surface-variant truncate">
                        {req.email}
                      </div>
                    </div>
                  </div>
                </td>
                <td className="px-4 py-3.5 align-middle font-body text-body-sm text-light-on-surface-variant whitespace-nowrap">
                  {req.phone || t('userRegistration.incoming.noPhone')}
                </td>
                <td className="px-4 py-3.5 align-middle">
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-stage-slate-bg border border-stage-slate-border font-label text-[12px] font-medium text-light-on-surface">
                    {req.branch?.name || '—'}
                  </span>
                </td>
                {showRoleTitleColumn && (
                  <td className="px-4 py-3.5 align-middle font-body text-body-sm text-light-on-surface-variant">
                    {req.roleTitle || t('userRegistration.incoming.noRoleTitle')}
                  </td>
                )}
                <td className="px-4 py-3.5 align-middle font-body text-body-sm text-light-on-surface-variant whitespace-nowrap">
                  {formatDate(req.createdAt, { format: 'medium' })}
                </td>
                <td className="px-4 py-3.5 align-middle">{renderStatusBadge(req.status)}</td>
                <td className="px-4 py-3.5 align-middle max-w-[240px]">
                  {renderReviewSummary(req)}
                </td>
                {canManage && (
                  <td className="px-4 py-3.5 align-middle text-right">
                    {req.status === 'PENDING' ? (
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <Tooltip content={t('userRegistration.incoming.actions.approve')}>
                          <ActionWellButton
                            icon={<CheckCircle2 size={15} />}
                            variant="emerald"
                            label={t('userRegistration.incoming.actions.approve')}
                            onClick={() => onApprove(req)}
                          />
                        </Tooltip>
                        <Tooltip content={t('userRegistration.incoming.actions.reject')}>
                          <ActionWellButton
                            icon={<XCircle size={15} />}
                            variant="rose"
                            label={t('userRegistration.incoming.actions.reject')}
                            onClick={() => onReject(req)}
                          />
                        </Tooltip>
                      </div>
                    ) : (
                      <span className="text-body-sm text-light-on-surface-variant">—</span>
                    )}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </DataTableShell>
    </div>
  );
};
