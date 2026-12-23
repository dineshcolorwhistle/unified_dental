import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Building2,
  CalendarCheck,
  Check,
  FlaskConical,
  ShieldCheck,
  Stethoscope,
} from 'lucide-react';
import { ModalShell, AppIcon, StageBadge, AlertBanner } from '../ui';
import type { RoleContextOption } from '../../services/ownerRoleService';

interface RoleSelectionModalProps {
  isOpen: boolean;
  onClose: () => void;
  contexts: RoleContextOption[];
  activeContextKey?: string | null;
  mode?: 'login' | 'switch';
  submitting?: boolean;
  error?: string;
  onConfirm: (contextKey: string) => Promise<void> | void;
}

export const RoleSelectionModal: React.FC<RoleSelectionModalProps> = ({
  isOpen,
  onClose,
  contexts,
  activeContextKey = null,
  mode = 'login',
  submitting = false,
  error = '',
  onConfirm,
}) => {
  const { t } = useTranslation();
  const [selectedKey, setSelectedKey] = useState<string>('');

  useEffect(() => {
    if (!isOpen) return;
    if (activeContextKey && contexts.some((c) => c.contextKey === activeContextKey)) {
      setSelectedKey(activeContextKey);
    } else if (contexts.length > 0) {
      setSelectedKey(contexts[0].contextKey);
    } else {
      setSelectedKey('');
    }
  }, [isOpen, activeContextKey, contexts]);

  const getLocalizedRoleMeta = (ctx: RoleContextOption) => {
    if (ctx.mode === 'OWNER') {
      const moduleLabel = t('auth.roleSelect.tenantScopeLabel', 'Tenant');
      const roleLabel = t('auth.roleSelect.ownerRoleLabel', 'Owner');
      return {
        displayTitle: `${moduleLabel} – ${roleLabel}`,
        description: t(
          'auth.roleSelect.ownerDesc',
          'Full organization dashboard, branches, and tenant-wide configuration',
        ),
        badgeLabel: moduleLabel,
        badgeVariant: 'blue' as const,
        icon: <ShieldCheck size={20} strokeWidth={1.85} />,
        wellClasses: 'bg-stage-blue-bg border-stage-blue-border text-stage-blue-text',
      };
    }

    if (ctx.moduleKey === 'CLINIC') {
      const moduleLabel = t('auth.roleSelect.clinicScopeLabel', 'Clinic');
      if (ctx.roleSlug === 'clinic-doctor') {
        const roleLabel = t('auth.roleSelect.clinicDoctorRoleLabel', 'Clinic Doctor');
        return {
          displayTitle: `${moduleLabel} – ${ctx.branchName || ''} – ${roleLabel}`,
          description: t(
            'auth.roleSelect.clinicDoctorDesc',
            'Branch-scoped clinical schedule, appointments, and assigned reminders',
          ),
          badgeLabel: moduleLabel,
          badgeVariant: 'emerald' as const,
          icon: <CalendarCheck size={20} strokeWidth={1.85} />,
          wellClasses: 'bg-stage-amber-bg border-stage-amber-border text-stage-amber-text',
        };
      }
      const roleLabel = t('auth.roleSelect.clinicAdminRoleLabel', 'Clinic Admin');
      return {
        displayTitle: `${moduleLabel} – ${ctx.branchName || ''} – ${roleLabel}`,
        description: t(
          'auth.roleSelect.clinicAdminDesc',
          'Branch-scoped clinical operations, appointments, and staff management',
        ),
        badgeLabel: moduleLabel,
        badgeVariant: 'emerald' as const,
        icon: <Stethoscope size={20} strokeWidth={1.85} />,
        wellClasses: 'bg-stage-emerald-bg border-stage-emerald-border text-stage-emerald-text',
      };
    }

    const moduleLabel = t('auth.roleSelect.labScopeLabel', 'Lab');
    const roleLabel = t('auth.roleSelect.labAdminRoleLabel', 'Lab Admin');
    return {
      displayTitle: `${moduleLabel} – ${ctx.branchName || ''} – ${roleLabel}`,
      description: t(
        'auth.roleSelect.labAdminDesc',
        'Branch-scoped dental lab work orders, processes, and technician control',
      ),
      badgeLabel: moduleLabel,
      badgeVariant: 'violet' as const,
      icon: <FlaskConical size={20} strokeWidth={1.85} />,
      wellClasses: 'bg-stage-violet-bg border-stage-violet-border text-stage-violet-text',
    };
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedKey || submitting) return;
    await onConfirm(selectedKey);
  };

  const title =
    mode === 'switch'
      ? t('header.switchRole.modalTitle', 'Switch Role & Workspace')
      : t('auth.roleSelect.title', 'Select Role to Continue');

  const subtitle =
    mode === 'switch'
      ? t(
          'header.switchRole.modalSubtitle',
          'Choose which assigned role and branch workspace you want to operate in.',
        )
      : t(
          'auth.roleSelect.subtitle',
          'Choose the module, branch, and role workspace for this session.',
        );

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={onClose}
      title={title}
      subtitle={subtitle}
      icon={<AppIcon name="badge" size="md" />}
      iconVariant="blue"
      size="md"
      disableClose={submitting}
      footer={
        <div className="flex flex-col-reverse sm:flex-row sm:justify-between sm:items-center gap-2.5 w-full">
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="ui-btn-secondary w-full sm:w-auto justify-center min-h-[44px]"
          >
            {mode === 'login'
              ? t('auth.roleSelect.backToLogin', 'Use another account')
              : t('common.cancel', 'Cancel')}
          </button>

          <button
            type="submit"
            form="role-selection-form"
            disabled={!selectedKey || submitting}
            className="ui-btn-primary w-full sm:w-auto justify-center min-h-[44px]"
          >
            {submitting ? (
              <>
                <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                <span>
                  {t('auth.roleSelect.signingInWorkspace', 'Entering workspace...')}
                </span>
              </>
            ) : (
              <>
                <AppIcon name="arrow_forward" size="md" />
                <span>{t('auth.roleSelect.continueBtn', 'Continue to Workspace')}</span>
              </>
            )}
          </button>
        </div>
      }
    >
      <form id="role-selection-form" onSubmit={handleSubmit} className="space-y-3">
        {error && <AlertBanner variant="rose" message={error} />}

        <div className="space-y-2.5" role="radiogroup" aria-label={title}>
          {contexts.map((ctx) => {
            const isSelected = selectedKey === ctx.contextKey;
            const isCurrent = Boolean(activeContextKey && activeContextKey === ctx.contextKey);
            const meta = getLocalizedRoleMeta(ctx);

            return (
              <button
                key={ctx.contextKey}
                type="button"
                role="radio"
                aria-checked={isSelected}
                disabled={submitting}
                onClick={() => setSelectedKey(ctx.contextKey)}
                className={`w-full text-left rounded-xl border p-3.5 sm:p-4 transition-all duration-state-change min-h-[64px] flex items-start gap-3.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-light-primary/40 ${
                  isSelected
                    ? 'border-light-primary bg-light-primary-container/35 shadow-bento'
                    : 'border-hairline-border bg-light-surface hover:bg-slate-well hover:border-light-primary/35'
                }`}
              >
                <span
                  className={`w-10 h-10 rounded-lg border flex items-center justify-center shrink-0 mt-0.5 ${meta.wellClasses}`}
                >
                  {meta.icon}
                </span>

                <span className="flex-1 min-w-0">
                  <span className="flex flex-wrap items-center gap-1.5 mb-1">
                    <StageBadge variant={meta.badgeVariant} size="sm">
                      {meta.badgeLabel}
                    </StageBadge>
                    {ctx.branchName && (
                      <StageBadge variant="slate" size="sm">
                        <Building2 size={11} className="inline shrink-0" />
                        <span>
                          {ctx.branchName}
                          {ctx.branchCode ? ` (${ctx.branchCode})` : ''}
                        </span>
                      </StageBadge>
                    )}
                    {isCurrent && (
                      <StageBadge variant="emerald" size="sm" showDot>
                        {t('header.switchRole.activeBadge', 'Active')}
                      </StageBadge>
                    )}
                  </span>

                  <span className="block font-headline text-title-sm sm:text-title-md font-bold text-light-on-surface leading-snug break-words">
                    {meta.displayTitle}
                  </span>
                  <span className="block font-body text-body-sm text-light-on-surface-variant mt-0.5 leading-snug">
                    {meta.description}
                  </span>
                </span>

                <span
                  className={`w-5 h-5 rounded-full border flex items-center justify-center shrink-0 mt-1 transition-colors ${
                    isSelected
                      ? 'bg-light-primary border-light-primary text-white'
                      : 'border-hairline-border bg-light-surface'
                  }`}
                >
                  {isSelected && <Check size={12} strokeWidth={2.5} />}
                </span>
              </button>
            );
          })}
        </div>
      </form>
    </ModalShell>
  );
};
