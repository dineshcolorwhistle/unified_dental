import React from 'react';
import { useTranslation } from 'react-i18next';
import { AppIcon } from '../ui/AppIcon';
import { StageBadge } from '../ui/StageBadge';

export type ProcessTypeVariant =
  | 'PRODUCTION'
  | 'INTERNAL_VERIFICATION'
  | 'EXTERNAL_VERIFICATION'
  | string;

export interface VerificationBadgeProps {
  type?: ProcessTypeVariant;
  isVerification?: boolean;
  size?: 'sm' | 'md';
  className?: string;
  style?: React.CSSProperties;
}

export const VerificationBadge: React.FC<VerificationBadgeProps> = ({
  type,
  isVerification,
  size = 'sm',
  className = '',
  style,
}) => {
  const { t } = useTranslation();

  const isExt =
    type === 'EXTERNAL_VERIFICATION' ||
    (typeof type === 'string' && type.toLowerCase().includes('external'));
  const isInt =
    type === 'INTERNAL_VERIFICATION' ||
    Boolean(isVerification) ||
    (typeof type === 'string' && type.toLowerCase().includes('internal'));

  if (!isExt && !isInt) {
    return null;
  }

  if (isExt) {
    return (
      <span style={style} className={`inline-flex shrink-0 ${className}`.trim()}>
        <StageBadge variant="violet" size={size}>
          <span className="inline-flex items-center gap-1">
            <AppIcon name="stethoscope" size="xs" />
            <span>{t('labProcesses.types.EXTERNAL_VERIFICATION', 'External Verification')}</span>
          </span>
        </StageBadge>
      </span>
    );
  }

  return (
    <span style={style} className={`inline-flex shrink-0 ${className}`.trim()}>
      <StageBadge variant="amber" size={size}>
        <span className="inline-flex items-center gap-1">
          <AppIcon name="verified_user" size="xs" />
          <span>{t('labProcesses.types.INTERNAL_VERIFICATION', 'Internal Verification')}</span>
        </span>
      </StageBadge>
    </span>
  );
};
