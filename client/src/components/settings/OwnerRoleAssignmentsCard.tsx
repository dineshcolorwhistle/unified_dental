import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Building2, FlaskConical, Plus, ShieldCheck, Stethoscope, Trash2 } from 'lucide-react';
import { useAuth } from '../../core/context/AuthContext';
import { useToast } from '../../core/context/ToastContext';
import { getApiErrorMessage } from '../../core/utils/apiError';
import {
  ownerRoleService,
  type OwnerRoleAssignment,
  type OwnerRolesOverviewResponse,
} from '../../services/ownerRoleService';
import { SearchableSelect, type SearchableSelectOption } from '../common/SearchableSelect';
import { Tooltip } from '../common/Tooltip';
import {
  ActionWellButton,
  AlertBanner,
  AppIcon,
  BentoCard,
  DataTableShell,
  ModalShell,
  StageBadge,
} from '../ui';

interface DisplayAssignmentRow {
  id: string;
  isBaseOwner: boolean;
  moduleKey: 'TENANT' | 'CLINIC' | 'LAB';
  moduleLabel: string;
  branchName: string | null;
  branchCode?: string | null;
  roleName: string;
  displayLabel: string;
  raw?: OwnerRoleAssignment;
}

export const OwnerRoleAssignmentsCard: React.FC = () => {
  const { t } = useTranslation();
  const { user, refreshProfile } = useAuth();
  const { toast } = useToast();

  const [overview, setOverview] = useState<OwnerRolesOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [deletingTarget, setDeletingTarget] = useState<OwnerRoleAssignment | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [selectedModule, setSelectedModule] = useState<'CLINIC' | 'LAB' | ''>('');
  const [selectedBranchId, setSelectedBranchId] = useState<string>('');
  const [selectedRoleSlug, setSelectedRoleSlug] = useState<
    'clinic-admin' | 'clinic-doctor' | 'lab-admin' | ''
  >('');

  // Rule 11 Pagination state
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const loadOverview = useCallback(async () => {
    try {
      setLoading(true);
      const data = await ownerRoleService.getOverview();
      setOverview(data);

      setSelectedModule((prev) => {
        if (prev && data.enabledModules.includes(prev)) return prev;
        return data.enabledModules[0] || '';
      });
    } catch (err: any) {
      toast.error(
        getApiErrorMessage(err, t('tenantSettings.ownerRoles.assignError', 'Failed to load role assignments.')),
      );
    } finally {
      setLoading(false);
    }
  }, [toast, t]);

  useEffect(() => {
    if (user?.isActualOwner && !user?.isRoleScopedSession) {
      loadOverview();
    }
  }, [user?.activeTenant?.id, user?.isActualOwner, user?.isRoleScopedSession, loadOverview]);

  // Synchronize default role & branch whenever module changes
  useEffect(() => {
    if (!overview || !selectedModule) {
      setSelectedBranchId('');
      setSelectedRoleSlug('');
      return;
    }

    const moduleBranches = overview.branches.filter((b) => b.moduleKey === selectedModule);
    setSelectedBranchId((prev) => {
      if (prev && moduleBranches.some((b) => b.id === prev)) return prev;
      return moduleBranches[0]?.id || '';
    });

    const moduleRoles = overview.availableRolesByModule[selectedModule] || [];
    setSelectedRoleSlug(
      (prev) =>
        (moduleRoles.some((r) => r.slug === prev)
          ? prev
          : moduleRoles[0]?.slug || '') as 'clinic-admin' | 'clinic-doctor' | 'lab-admin' | '',
    );
  }, [overview, selectedModule]);

  const getLocalizedRoleLabel = useCallback(
    (slug: string) => {
      if (slug === 'clinic-admin') {
        return t('tenantSettings.ownerRoles.clinicAdminRole', 'Clinic Admin');
      }
      if (slug === 'clinic-doctor') {
        return t('tenantSettings.ownerRoles.clinicDoctorRole', 'Clinic Doctor');
      }
      return t('tenantSettings.ownerRoles.labAdminRole', 'Lab Admin');
    },
    [t],
  );

  const moduleOptions: SearchableSelectOption[] = useMemo(() => {
    if (!overview) return [];
    return overview.enabledModules.map((mod) => ({
      value: mod,
      label:
        mod === 'CLINIC'
          ? t('tenantSettings.ownerRoles.clinicModule', 'Clinic')
          : t('tenantSettings.ownerRoles.labModule', 'Lab'),
    }));
  }, [overview, t]);

  const branchOptions: SearchableSelectOption[] = useMemo(() => {
    if (!overview || !selectedModule) return [];
    return overview.branches
      .filter((b) => b.moduleKey === selectedModule)
      .map((b) => ({
        value: b.id,
        label: b.code ? `${b.name} (${b.code})` : b.name,
        badge: b.isDefault ? 'MAIN' : undefined,
      }));
  }, [overview, selectedModule]);

  const roleOptions: SearchableSelectOption[] = useMemo(() => {
    if (!overview || !selectedModule) return [];
    return (overview.availableRolesByModule[selectedModule] || []).map((r) => ({
      value: r.slug,
      label: getLocalizedRoleLabel(r.slug),
    }));
  }, [overview, selectedModule, getLocalizedRoleLabel]);

  const allRows: DisplayAssignmentRow[] = useMemo(() => {
    const tenantLabel = t('tenantSettings.ownerRoles.tenantModule', 'Tenant');
    const ownerLabel = t('tenantSettings.ownerRoles.ownerRole', 'Owner');
    const rows: DisplayAssignmentRow[] = [
      {
        id: 'OWNER',
        isBaseOwner: true,
        moduleKey: 'TENANT',
        moduleLabel: tenantLabel,
        branchName: null,
        roleName: ownerLabel,
        displayLabel: `${tenantLabel} – ${ownerLabel}`,
      },
    ];

    for (const item of overview?.assignments || []) {
      const modLabel =
        item.moduleKey === 'CLINIC'
          ? t('tenantSettings.ownerRoles.clinicModule', 'Clinic')
          : t('tenantSettings.ownerRoles.labModule', 'Lab');
      const roleLabel = getLocalizedRoleLabel(item.roleSlug);
      rows.push({
        id: item.id,
        isBaseOwner: false,
        moduleKey: item.moduleKey,
        moduleLabel: modLabel,
        branchName: item.branchName,
        branchCode: item.branchCode,
        roleName: roleLabel,
        displayLabel: `${modLabel} – ${item.branchName} – ${roleLabel}`,
        raw: item,
      });
    }

    return rows;
  }, [overview, t, getLocalizedRoleLabel]);

  const totalPages = Math.max(1, Math.ceil(allRows.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedRows = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return allRows.slice(start, start + pageSize);
  }, [allRows, safePage, pageSize]);

  const handleAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedModule || !selectedBranchId || !selectedRoleSlug) return;

    try {
      setSubmitting(true);
      const created = await ownerRoleService.assignRole({
        moduleKey: selectedModule,
        branchId: selectedBranchId,
        roleSlug: selectedRoleSlug,
      });
      toast.success(
        t('tenantSettings.ownerRoles.assignSuccess', {
          label: created.displayLabel,
          defaultValue: `Role "${created.displayLabel}" assigned to your account.`,
        }),
      );
      await Promise.all([loadOverview(), refreshProfile()]);
    } catch (err: any) {
      toast.error(
        getApiErrorMessage(err, t('tenantSettings.ownerRoles.assignError', 'Failed to assign role.')),
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmRemove = async () => {
    if (!deletingTarget) return;
    try {
      setDeleting(true);
      await ownerRoleService.removeRole(deletingTarget.id);
      toast.success(
        t('tenantSettings.ownerRoles.removeSuccess', 'Role assignment removed successfully.'),
      );
      setDeletingTarget(null);
      await Promise.all([loadOverview(), refreshProfile()]);
    } catch (err: any) {
      toast.error(
        getApiErrorMessage(err, t('tenantSettings.ownerRoles.removeError', 'Failed to remove role assignment.')),
      );
    } finally {
      setDeleting(false);
    }
  };

  const getModuleBadge = (row: DisplayAssignmentRow) => {
    if (row.moduleKey === 'TENANT') {
      return (
        <StageBadge variant="blue" size="sm">
          <ShieldCheck size={11} className="inline shrink-0" />
          <span>{row.moduleLabel}</span>
        </StageBadge>
      );
    }
    if (row.moduleKey === 'CLINIC') {
      return (
        <StageBadge variant="emerald" size="sm">
          <Stethoscope size={11} className="inline shrink-0" />
          <span>{row.moduleLabel}</span>
        </StageBadge>
      );
    }
    return (
      <StageBadge variant="violet" size="sm">
        <FlaskConical size={11} className="inline shrink-0" />
        <span>{row.moduleLabel}</span>
      </StageBadge>
    );
  };

  const noBranchesForSelectedModule = Boolean(selectedModule && branchOptions.length === 0);

  return (
    <>
      <BentoCard padding="none">
        <div className="px-5 py-4 border-b border-hairline-border flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-headline text-title-md font-bold text-light-on-surface m-0">
              {t('tenantSettings.ownerRoles.cardTitle', 'Owner Multi-Role & Branch Access')}
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant m-0 mt-0.5">
              {t(
                'tenantSettings.ownerRoles.cardSubtitle',
                'Assign yourself operational branch roles across enabled Clinic and Lab modules to choose your workspace at sign-in.',
              )}
            </p>
          </div>
          <StageBadge variant="blue" size="md">
            <AppIcon name="admin_panel_settings" size="xs" />
            <span>{t('tenantSettings.ownerRoles.ownerOnlyBadge', 'Owner Only')}</span>
          </StageBadge>
        </div>

        <div className="p-5 sm:p-6 flex flex-col gap-5">
          {/* Assignment Controls */}
          <form
            onSubmit={handleAssign}
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end"
          >
            <div className="lg:col-span-3 flex flex-col gap-1.5">
              <label className="font-label text-label-sm font-semibold text-light-on-surface-variant uppercase tracking-wider">
                {t('tenantSettings.ownerRoles.moduleLabel', 'Module')}
              </label>
              <SearchableSelect
                options={moduleOptions}
                value={selectedModule}
                onChange={(val) => setSelectedModule(val as 'CLINIC' | 'LAB')}
                placeholder={t('tenantSettings.ownerRoles.modulePlaceholder', 'Select Module')}
                disabled={loading || moduleOptions.length === 0}
              />
            </div>

            <div className="lg:col-span-4 flex flex-col gap-1.5">
              <label className="font-label text-label-sm font-semibold text-light-on-surface-variant uppercase tracking-wider">
                {t('tenantSettings.ownerRoles.branchLabel', 'Branch')}
              </label>
              <SearchableSelect
                options={branchOptions}
                value={selectedBranchId}
                onChange={setSelectedBranchId}
                placeholder={t('tenantSettings.ownerRoles.branchPlaceholder', 'Select Branch')}
                icon={<Building2 size={15} />}
                disabled={loading || branchOptions.length === 0}
              />
            </div>

            <div className="lg:col-span-3 flex flex-col gap-1.5">
              <label className="font-label text-label-sm font-semibold text-light-on-surface-variant uppercase tracking-wider">
                {t('tenantSettings.ownerRoles.roleLabel', 'Role')}
              </label>
              <SearchableSelect
                options={roleOptions}
                value={selectedRoleSlug}
                onChange={(val) =>
                  setSelectedRoleSlug(val as 'clinic-admin' | 'clinic-doctor' | 'lab-admin')
                }
                placeholder={t('tenantSettings.ownerRoles.rolePlaceholder', 'Select Role')}
                disabled={loading || roleOptions.length === 0}
              />
            </div>

            <div className="lg:col-span-2">
              <button
                type="submit"
                disabled={
                  loading ||
                  submitting ||
                  !selectedModule ||
                  !selectedBranchId ||
                  !selectedRoleSlug
                }
                className="ui-btn-primary w-full justify-center min-h-[42px]"
              >
                <Plus size={16} />
                <span>
                  {submitting
                    ? t('tenantSettings.ownerRoles.assigningBtn', 'Assigning...')
                    : t('tenantSettings.ownerRoles.assignBtn', 'Assign Role')}
                </span>
              </button>
            </div>
          </form>

          {!loading && noBranchesForSelectedModule && (
            <AlertBanner
              variant="amber"
              message={t(
                'tenantSettings.ownerRoles.noBranchesWarning',
                'No active branches found for the selected module. Create an active branch first.',
              )}
            />
          )}

          {/* Assigned Roles Table + Mobile Cards + Mandatory Pagination */}
          <DataTableShell
            loading={loading}
            isEmpty={!loading && allRows.length === 0}
            emptyState={{
              icon: 'badge',
              title: t('tenantSettings.ownerRoles.emptyTitle', 'No extra branch roles assigned'),
              description: t(
                'tenantSettings.ownerRoles.emptyDesc',
                'Select a module, branch, and role above to enable multi-role login selection.',
              ),
            }}
            pagination={
              allRows.length > 0
                ? {
                    currentPage: safePage,
                    totalPages,
                    totalItems: allRows.length,
                    pageSize,
                    pageSizeOptions: [10, 25, 50, 100],
                    onPageChange: setCurrentPage,
                    onPageSizeChange: (sz) => {
                      setPageSize(sz);
                      setCurrentPage(1);
                    },
                  }
                : undefined
            }
            mobileCards={paginatedRows.map((row) => (
              <div key={row.id} className="p-4 space-y-2.5 bg-light-surface">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-headline text-body-md font-bold text-light-on-surface break-words">
                      {row.displayLabel}
                    </div>
                    {row.isBaseOwner && (
                      <div className="font-body text-label-sm text-light-on-surface-variant mt-0.5">
                        {t(
                          'tenantSettings.ownerRoles.permanentOwnerDesc',
                          'Full tenant-wide governance & settings',
                        )}
                      </div>
                    )}
                  </div>
                  {getModuleBadge(row)}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {row.branchName ? (
                      <StageBadge variant="slate" size="sm">
                        <Building2 size={11} className="inline shrink-0" />
                        <span>
                          {row.branchName}
                          {row.branchCode ? ` (${row.branchCode})` : ''}
                        </span>
                      </StageBadge>
                    ) : (
                      <StageBadge variant="slate" size="sm">
                        {t('tenantSettings.ownerRoles.permanentOwnerLabel', 'Permanent Base Role')}
                      </StageBadge>
                    )}
                  </div>

                  {!row.isBaseOwner && row.raw && (
                    <ActionWellButton
                      icon={<Trash2 size={14} />}
                      variant="rose"
                      label={t('common.delete', 'Delete')}
                      onClick={() => setDeletingTarget(row.raw!)}
                      className="!min-h-[40px] !min-w-[40px]"
                    />
                  )}
                </div>
              </div>
            ))}
          >
            <table className="w-full min-w-[680px] border-collapse text-left">
              <thead>
                <tr className="bg-slate-well border-b border-hairline-border">
                  <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                    {t('tenantSettings.ownerRoles.colContext', 'Login Display Label')}
                  </th>
                  <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                    {t('tenantSettings.ownerRoles.colModule', 'Module')}
                  </th>
                  <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                    {t('tenantSettings.ownerRoles.colBranch', 'Branch')}
                  </th>
                  <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                    {t('tenantSettings.ownerRoles.colRole', 'Assigned Role')}
                  </th>
                  <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant text-right">
                    {t('tenantSettings.ownerRoles.colActions', 'Actions')}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline-border">
                {paginatedRows.map((row) => (
                  <tr
                    key={row.id}
                    className="hover:bg-slate-well/60 transition-colors duration-state-change"
                  >
                    <td className="px-4 py-3">
                      <div className="font-body text-body-md font-semibold text-light-on-surface">
                        {row.displayLabel}
                      </div>
                      {row.isBaseOwner && (
                        <div className="font-body text-label-sm text-light-on-surface-variant mt-0.5">
                          {t(
                            'tenantSettings.ownerRoles.permanentOwnerDesc',
                            'Full tenant-wide governance & settings',
                          )}
                        </div>
                      )}
                    </td>

                    <td className="px-4 py-3">{getModuleBadge(row)}</td>

                    <td className="px-4 py-3">
                      {row.branchName ? (
                        <div className="inline-flex items-center gap-1.5 flex-wrap">
                          <Building2 size={14} className="text-light-primary shrink-0" />
                          <span className="font-body text-body-sm font-medium text-light-on-surface">
                            {row.branchName}
                          </span>
                          {row.branchCode && (
                            <StageBadge variant="slate" size="sm" mono>
                              {row.branchCode}
                            </StageBadge>
                          )}
                        </div>
                      ) : (
                        <span className="font-body text-body-sm text-light-on-surface-variant">
                          {t('header.allBranches', 'All Branches')}
                        </span>
                      )}
                    </td>

                    <td className="px-4 py-3">
                      <span className="font-body text-body-sm font-semibold text-light-on-surface">
                        {row.roleName}
                      </span>
                    </td>

                    <td className="px-4 py-3 text-right">
                      {row.isBaseOwner ? (
                        <StageBadge variant="slate" size="sm">
                          {t('tenantSettings.ownerRoles.permanentOwnerLabel', 'Permanent Base Role')}
                        </StageBadge>
                      ) : (
                        row.raw && (
                          <Tooltip content={t('common.delete', 'Delete')}>
                            <ActionWellButton
                              icon={<Trash2 size={14} />}
                              variant="rose"
                              label={t('common.delete', 'Delete')}
                              onClick={() => setDeletingTarget(row.raw!)}
                            />
                          </Tooltip>
                        )
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </DataTableShell>
        </div>
      </BentoCard>

      {/* Remove Assignment Confirmation Modal */}
      <ModalShell
        isOpen={Boolean(deletingTarget)}
        onClose={() => !deleting && setDeletingTarget(null)}
        title={t('tenantSettings.ownerRoles.removeConfirmTitle', 'Remove Branch Role Assignment?')}
        icon={<AppIcon name="warning" size="md" />}
        iconVariant="danger"
        size="sm"
        disableClose={deleting}
        footer={
          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 w-full">
            <button
              type="button"
              onClick={() => setDeletingTarget(null)}
              disabled={deleting}
              className="ui-btn-secondary w-full sm:w-auto justify-center min-h-[42px]"
            >
              {t('common.cancel', 'Cancel')}
            </button>
            <button
              type="button"
              onClick={handleConfirmRemove}
              disabled={deleting}
              className="ui-btn-danger w-full sm:w-auto justify-center min-h-[42px]"
            >
              {deleting
                ? t('common.loading', 'Loading...')
                : t('tenantSettings.ownerRoles.removeConfirmBtn', 'Remove Role')}
            </button>
          </div>
        }
      >
        <p className="font-body text-body-md text-light-on-surface-variant m-0 leading-relaxed">
          {t('tenantSettings.ownerRoles.removeConfirmMsg', {
            label: deletingTarget?.displayLabel || '',
            defaultValue: `Are you sure you want to remove "${deletingTarget?.displayLabel || ''}"? Your Organization Owner privileges will remain intact.`,
          })}
        </p>
      </ModalShell>
    </>
  );
};
