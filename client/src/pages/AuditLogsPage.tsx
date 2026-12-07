import React, { useState, useEffect, useCallback } from 'react';
import api from '../services/api';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../core/context/AuthContext';
import { formatDateTime } from '../core/utils/dateUtils';
import {
  AppIcon,
  PageHeader,
  DataTableShell,
  StageBadge,
  ModalShell,
} from '../components/ui';

export const AuditLogsPage: React.FC = () => {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const tenantTz = user?.activeTenant?.settings?.timezone;

  const [logs, setLogs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [totalItems, setTotalItems] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [selectedLog, setSelectedLog] = useState<any | null>(null);

  const fetchLogs = useCallback(async (p = 1, limit = pageSize) => {
    try {
      setLoading(true);
      const res = await api.get('/audit-logs', { params: { page: p, limit } });
      const receivedLogs = res.data?.logs || (Array.isArray(res.data) ? res.data : []);
      const total = res.data?.meta?.total ?? receivedLogs.length;
      const pages = res.data?.meta?.totalPages || Math.max(1, Math.ceil(total / limit));
      setLogs(receivedLogs);
      setTotalItems(total);
      setTotalPages(pages);
      setPage(p);
    } catch (e) {
      console.error('Failed to load audit logs:', e);
    } finally {
      setLoading(false);
    }
  }, [pageSize]);

  useEffect(() => {
    fetchLogs(1, pageSize);
  }, [pageSize, fetchLogs]);

  const handlePageChange = (newPage: number) => {
    fetchLogs(newPage, pageSize);
  };

  const handlePageSizeChange = (newSize: number) => {
    setPageSize(newSize);
    setPage(1);
  };

  return (
    <div className="flex flex-col gap-5 pb-8">
      <PageHeader
        title={t('audit.title')}
        subtitle={t('audit.subtitle')}
        leadingIcon={<AppIcon name="history" size="lg" />}
        badge={{
          label: String(totalItems),
          variant: 'slate',
        }}
        onRefresh={() => fetchLogs(page, pageSize)}
        refreshing={loading}
      />

      <DataTableShell
        loading={loading}
        isEmpty={logs.length === 0}
        emptyState={{
          icon: 'history',
          title: t('audit.noRecords', 'No audit records found.'),
        }}
        pagination={{
          currentPage: page,
          totalPages,
          totalItems,
          pageSize,
          pageSizeOptions: [10, 25, 50, 100],
          onPageChange: handlePageChange,
          onPageSizeChange: handlePageSizeChange,
        }}
        mobileCards={logs.map((log) => (
          <div key={log.id} className="p-4 flex flex-col gap-2.5">
            <div className="flex items-start justify-between gap-2">
              <div className="flex flex-col gap-1 min-w-0">
                <div>
                  <StageBadge variant="blue" size="sm" mono>
                    {log.action}
                  </StageBadge>
                </div>
                <div className="font-body text-body-sm font-semibold text-light-on-surface truncate">
                  {log.resourceType}{' '}
                  {log.resourceId ? (
                    <span className="font-mono text-label-sm text-light-on-surface-variant">
                      (#{String(log.resourceId).substring(0, 6)})
                    </span>
                  ) : null}
                </div>
              </div>

              <button
                type="button"
                onClick={() => setSelectedLog(log)}
                className="ui-btn-secondary !min-h-[38px] !px-3 !py-1.5 text-label-md shrink-0"
              >
                <AppIcon name="visibility" size="sm" />
                <span>{t('audit.inspectBtn', 'Inspect')}</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-label-md text-light-on-surface-variant">
              <span className="inline-flex items-center gap-1">
                <AppIcon name="person" size="xs" />
                <span>{log.user?.name || log.user?.email || t('common.system', 'System')}</span>
              </span>
              <span>{log.branch?.name || t('audit.tenantScope', 'Tenant Scope')}</span>
            </div>

            <div className="inline-flex items-center gap-1.5 font-mono text-label-sm text-light-on-surface-variant">
              <AppIcon name="schedule" size="xs" />
              <span>
                {formatDateTime(log.createdAt, { locale: i18n.language, timeZone: tenantTz })}
              </span>
            </div>
          </div>
        ))}
      >
        <table className="w-full min-w-[820px] border-collapse text-left text-body-sm">
          <thead>
            <tr className="bg-slate-well border-b border-hairline-border">
              <th className="px-4 py-3 font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant">
                {t('audit.action')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant">
                {t('audit.resource')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant">
                {t('audit.performedBy')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant">
                {t('audit.branch')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant">
                {t('audit.timestamp')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant text-right">
                {t('audit.details')}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-hairline-border">
            {logs.map((log) => (
              <tr key={log.id} className="hover:bg-light-surface-container-low transition-colors">
                <td className="px-4 py-3.5 align-middle">
                  <StageBadge variant="blue" size="sm" mono>
                    {log.action}
                  </StageBadge>
                </td>
                <td className="px-4 py-3.5 align-middle font-body text-light-on-surface">
                  <span>{log.resourceType}</span>{' '}
                  {log.resourceId && (
                    <span className="font-mono text-label-sm text-light-on-surface-variant">
                      (#{String(log.resourceId).substring(0, 6)})
                    </span>
                  )}
                </td>
                <td className="px-4 py-3.5 align-middle">
                  <div className="flex items-center gap-1.5 text-light-on-surface">
                    <AppIcon
                      name="person"
                      size="sm"
                      className="text-light-on-surface-variant shrink-0"
                    />
                    <span className="truncate max-w-[200px]">
                      {log.user?.name || log.user?.email || t('common.system', 'System')}
                    </span>
                  </div>
                </td>
                <td className="px-4 py-3.5 align-middle text-light-on-surface-variant">
                  {log.branch?.name || t('audit.tenantScope', 'Tenant Scope')}
                </td>
                <td className="px-4 py-3.5 align-middle whitespace-nowrap">
                  <div className="inline-flex items-center gap-1.5 font-mono text-label-md text-light-on-surface-variant">
                    <AppIcon name="schedule" size="xs" />
                    <span>
                      {formatDateTime(log.createdAt, { locale: i18n.language, timeZone: tenantTz })}
                    </span>
                  </div>
                </td>
                <td className="px-4 py-3.5 align-middle text-right">
                  <button
                    type="button"
                    onClick={() => setSelectedLog(log)}
                    className="ui-btn-secondary !min-h-[34px] !px-2.5 !py-1 text-label-md"
                  >
                    <AppIcon name="visibility" size="xs" />
                    <span>{t('audit.inspectBtn', 'Inspect')}</span>
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </DataTableShell>

      {/* Inspect Log Details Modal */}
      <ModalShell
        isOpen={Boolean(selectedLog)}
        onClose={() => setSelectedLog(null)}
        title={
          selectedLog
            ? `${t('audit.detailPrefix', 'Audit Detail')}: ${selectedLog.action} (${selectedLog.resourceType})`
            : ''
        }
        icon={<AppIcon name="fact_check" size="md" />}
        iconVariant="blue"
        size="lg"
        footer={
          <div className="flex justify-end w-full">
            <button
              type="button"
              onClick={() => setSelectedLog(null)}
              className="ui-btn-secondary w-full sm:w-auto justify-center min-h-[42px]"
            >
              {t('common.close', 'Close')}
            </button>
          </div>
        }
      >
        {selectedLog && (
          <div className="flex flex-col gap-4">
            <div className="p-4 rounded-xl bg-light-surface-container-low border border-hairline-border grid grid-cols-1 sm:grid-cols-2 gap-3 text-body-sm">
              <div>
                <span className="font-semibold text-light-on-surface-variant">
                  {t('audit.performedBy')}:{' '}
                </span>
                <span className="font-semibold text-light-on-surface">
                  {selectedLog.user?.name || t('common.system', 'System')}
                </span>
              </div>
              <div>
                <span className="font-semibold text-light-on-surface-variant">
                  {t('audit.branch')}:{' '}
                </span>
                <span className="font-semibold text-light-on-surface">
                  {selectedLog.branch?.name || t('audit.tenantScope', 'Tenant Scope')}
                </span>
              </div>
              <div>
                <span className="font-semibold text-light-on-surface-variant">
                  {t('audit.ipAddress', 'IP Address')}:{' '}
                </span>
                <span className="font-mono text-light-on-surface">
                  {selectedLog.ipAddress || t('audit.internalIp', 'Internal')}
                </span>
              </div>
              <div>
                <span className="font-semibold text-light-on-surface-variant">
                  {t('audit.timestamp')}:{' '}
                </span>
                <span className="font-mono text-light-on-surface">
                  {formatDateTime(selectedLog.createdAt, {
                    locale: i18n.language,
                    timeZone: tenantTz,
                  })}
                </span>
              </div>
            </div>

            {selectedLog.oldValues && (
              <div className="flex flex-col gap-1.5">
                <div className="font-label text-label-md font-bold text-stage-rose-text">
                  {t('audit.oldValuesLabel', 'Old Values (Before):')}
                </div>
                <pre className="m-0 p-3 rounded-lg bg-stage-rose-bg text-stage-rose-text border border-stage-rose-border text-xs font-mono overflow-x-auto">
                  {JSON.stringify(selectedLog.oldValues, null, 2)}
                </pre>
              </div>
            )}

            {selectedLog.newValues && (
              <div className="flex flex-col gap-1.5">
                <div className="font-label text-label-md font-bold text-stage-emerald-text">
                  {t('audit.newValuesLabel', 'New Values (After):')}
                </div>
                <pre className="m-0 p-3 rounded-lg bg-stage-emerald-bg text-stage-emerald-text border border-stage-emerald-border text-xs font-mono overflow-x-auto">
                  {JSON.stringify(selectedLog.newValues, null, 2)}
                </pre>
              </div>
            )}
          </div>
        )}
      </ModalShell>
    </div>
  );
};
