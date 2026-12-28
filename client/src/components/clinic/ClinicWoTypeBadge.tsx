import React from 'react';
import { useTranslation } from 'react-i18next';
import { Link2 } from 'lucide-react';
import type { ClinicWorkOrderItem } from '../../services/clinicWorkOrderService';
import { StageBadge } from '../ui';

interface ClinicWoTypeBadgeProps {
  workOrder: Pick<
    ClinicWorkOrderItem,
    'woType' | 'woSource' | 'sourceClinicTenantId' | 'sourceConnectionId'
  >;
}

/**
 * Determine whether a Clinic-module Work Order is Local (created in Clinic)
 * vs Integrated (created through a connected Dental Lab).
 */
export function isClinicWorkOrderLocal(
  workOrder: ClinicWoTypeBadgeProps['workOrder'],
): boolean {
  if (workOrder.woType) {
    return workOrder.woType === 'LOCAL';
  }
  if (workOrder.woSource) {
    return workOrder.woSource === 'CREATED_FROM_CLINIC';
  }
  return Boolean(workOrder.sourceClinicTenantId || workOrder.sourceConnectionId);
}

/**
 * Semantic badge distinguishing Local (Clinic-created) vs Integrated (Lab-created) Work Orders.
 */
export const ClinicWoTypeBadge: React.FC<ClinicWoTypeBadgeProps> = ({
  workOrder,
}) => {
  const { t } = useTranslation();

  if (isClinicWorkOrderLocal(workOrder)) {
    return (
      <StageBadge variant="emerald" size="sm" showDot>
        {t('clinicWorkOrders.woType.local')}
      </StageBadge>
    );
  }

  return (
    <StageBadge variant="violet" size="sm">
      <span className="inline-flex items-center gap-1">
        <Link2 size={11} />
        <span>{t('clinicWorkOrders.woType.integrated')}</span>
      </span>
    </StageBadge>
  );
};
