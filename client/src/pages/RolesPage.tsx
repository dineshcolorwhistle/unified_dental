import React, { useState, useEffect } from 'react';
import api from '../services/api';
import { useTranslation } from 'react-i18next';
import {
  AppIcon,
  PageHeader,
  BentoCard,
  StageBadge,
  EmptyState,
} from '../components/ui';

export const RolesPage: React.FC = () => {
  const { t } = useTranslation();
  const [roles, setRoles] = useState<any[]>([]);
  const [permissionsGrouped, setPermissionsGrouped] = useState<Record<string, any[]>>({});
  const [loading, setLoading] = useState(true);

  const fetchRbac = async () => {
    try {
      setLoading(true);
      const [rolesRes, permsRes] = await Promise.allSettled([
        api.get('/rbac/roles'),
        api.get('/rbac/permissions'),
      ]);

      if (rolesRes.status === 'fulfilled') setRoles(rolesRes.value.data || []);
      if (permsRes.status === 'fulfilled') setPermissionsGrouped(permsRes.value.data?.grouped || {});
    } catch (e) {
      console.error('Failed to load RBAC data:', e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRbac();
  }, []);

  const groupEntries = Object.entries(permissionsGrouped);

  return (
    <div className="flex flex-col gap-6 pb-8">
      <PageHeader
        title={t('roles.title')}
        subtitle={t('roles.subtitle')}
        leadingIcon={<AppIcon name="admin_panel_settings" size="lg" />}
        badge={{
          label: t('roles.rolesCountBadge', {
            count: roles.length,
            defaultValue: `${roles.length} roles`,
          }),
          variant: 'blue',
        }}
        onRefresh={fetchRbac}
        refreshing={loading}
      />

      {/* System Roles Section */}
      <section className="flex flex-col gap-3.5">
        <div className="flex items-center gap-2">
          <AppIcon name="verified_user" size="lg" className="text-light-primary" />
          <h2 className="font-headline text-headline-md font-bold text-light-on-surface m-0">
            {t('roles.systemRoles')}
          </h2>
        </div>

        {loading ? (
          <BentoCard padding="lg">
            <div className="py-10 flex items-center justify-center gap-2.5 font-body text-body-md text-light-primary">
              <AppIcon name="progress_activity" size="lg" className="animate-spin" />
              <span>{t('common.loading')}</span>
            </div>
          </BentoCard>
        ) : roles.length === 0 ? (
          <BentoCard padding="lg">
            <EmptyState
              icon="verified_user"
              title={t('roles.noRolesTitle', 'No roles configured')}
            />
          </BentoCard>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {roles.map((r) => (
              <BentoCard
                key={r.id}
                padding="md"
                className="flex flex-col justify-between gap-3.5"
              >
                <div className="flex flex-col gap-2">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-headline text-title-md font-bold text-light-on-surface m-0">
                      {r.name}
                    </h3>
                    <StageBadge variant={r.isSystem ? 'blue' : 'slate'} size="sm">
                      {r.isSystem
                        ? t('common.system', 'System')
                        : t('common.custom', 'Custom')}
                    </StageBadge>
                  </div>

                  <p className="font-body text-body-sm text-light-on-surface-variant m-0 min-h-[36px] leading-relaxed">
                    {r.description || t('roles.defaultDesc', 'Standard role permissions.')}
                  </p>

                  {r.moduleKey && (
                    <div>
                      <StageBadge variant="violet" size="sm">
                        {t('roles.moduleLabel', 'Module')}: {r.moduleKey}
                      </StageBadge>
                    </div>
                  )}
                </div>

                <div className="pt-3 border-t border-hairline-border flex items-center justify-between gap-2 font-label text-label-md text-light-on-surface-variant">
                  <span>
                    {t('roles.permissionsLabel', 'Permissions')}:{' '}
                    <strong className="font-mono text-light-on-surface">
                      {r.rolePermissions?.length || 0}
                    </strong>
                  </span>
                  <span>
                    {t('roles.assignedUsersLabel', 'Assigned Users')}:{' '}
                    <strong className="font-mono text-light-on-surface">
                      {r._count?.userRoles || 0}
                    </strong>
                  </span>
                </div>
              </BentoCard>
            ))}
          </div>
        )}
      </section>

      {/* Permissions Matrix Section */}
      <section className="flex flex-col gap-3.5">
        <div className="flex items-center gap-2">
          <AppIcon name="key" size="lg" className="text-light-primary" />
          <h2 className="font-headline text-headline-md font-bold text-light-on-surface m-0">
            {t('roles.permissionGroups')}
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {groupEntries.map(([group, perms]) => (
            <BentoCard key={group} padding="none" className="overflow-hidden flex flex-col">
              <div className="px-4 py-3 border-b border-hairline-border bg-light-surface-container-low flex items-center justify-between gap-2">
                <span className="font-headline text-body-md font-bold text-light-on-surface truncate">
                  {group}
                </span>
                <StageBadge variant="slate" size="sm" mono>
                  {perms.length}
                </StageBadge>
              </div>

              <div className="p-4 flex flex-col gap-2.5">
                {perms.map((p: any) => (
                  <div key={p.id} className="flex items-start gap-2.5 text-body-sm">
                    <AppIcon
                      name="check_circle"
                      size="sm"
                      className="text-stage-emerald-text shrink-0 mt-0.5"
                    />
                    <div className="min-w-0">
                      <div className="font-semibold text-light-on-surface leading-snug">
                        {p.name}
                      </div>
                      <div className="font-mono text-[11px] text-light-on-surface-variant truncate mt-0.5">
                        {p.key}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </BentoCard>
          ))}
        </div>
      </section>
    </div>
  );
};
