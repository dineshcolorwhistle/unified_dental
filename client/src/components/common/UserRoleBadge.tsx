import React from 'react';
import { useTranslation } from 'react-i18next';
import { AppIcon } from '../ui/AppIcon';
import { StageBadge, type StageVariant } from '../ui/StageBadge';

export type UserRoleType = 'admin' | 'technician' | 'doctor' | 'tenant_admin' | 'super_admin' | string;

export interface UserRoleBadgeProps {
  role?: UserRoleType;
  name?: string;
  subtext?: string;
  showIcon?: boolean;
  showBadge?: boolean;
  size?: 'sm' | 'md';
  className?: string;
  style?: React.CSSProperties;
}

export const UserRoleBadge: React.FC<UserRoleBadgeProps> = ({
  role,
  name,
  subtext,
  showIcon = true,
  showBadge = true,
  size = 'sm',
  className = '',
  style,
}) => {
  const { t } = useTranslation();

  const normalizedRole = (role || '').toLowerCase();
  const isAdmin = normalizedRole.includes('admin');
  const isDoctor = normalizedRole.includes('doc');
  const isTechnician = !isAdmin && !isDoctor && (normalizedRole.includes('tech') || Boolean(role));

  let iconName = 'person';
  let label = t('roles.user', 'User');
  let variant: StageVariant = 'slate';

  if (isAdmin) {
    iconName = 'verified_user';
    label = normalizedRole.includes('tenant')
      ? t('roles.tenantAdmin', 'Tenant Admin')
      : t('roles.labAdmin', 'Lab Admin');
    variant = 'violet';
  } else if (isDoctor) {
    iconName = 'stethoscope';
    label = t('roles.doctor', 'Doctor');
    variant = 'emerald';
  } else if (isTechnician) {
    iconName = 'engineering';
    label = t('roles.technician', 'Technician');
    variant = 'blue';
  }

  return (
    <div
      className={`inline-flex items-center gap-1.5 flex-wrap ${className}`.trim()}
      style={style}
    >
      {name && <span className="font-semibold text-light-on-surface">{name}</span>}
      {subtext && (
        <span className="text-[11px] text-light-on-surface-variant">({subtext})</span>
      )}
      {showBadge && (
        <StageBadge variant={variant} size={size}>
          <span className="inline-flex items-center gap-1">
            {showIcon && <AppIcon name={iconName} size="xs" />}
            <span>{label}</span>
          </span>
        </StageBadge>
      )}
    </div>
  );
};
