import { WorkOrderStatus } from '@prisma/client';

export interface WorkOrderFinancialInput {
  totalQuote?: any;
  initialPayment?: any;
  status?: WorkOrderStatus | string;
  payments?: Array<{ amount?: any; status?: string }> | null;
}

export interface ComputedWorkOrderFinancials {
  quoted: number;
  collected: number;
  outstanding: number;
  completedWoOutstanding: number;
  isPaid: boolean;
}

export function roundCurrency2(value: number): number {
  return Math.round((Number(value) || 0) * 100) / 100;
}

/**
 * Single source of truth for computing Work Order financial metrics.
 * Cancelled orders carry zero revenue/collected/outstanding receivables.
 */
export function computeWorkOrderFinancials(
  wo: WorkOrderFinancialInput,
): ComputedWorkOrderFinancials {
  if (wo.status === WorkOrderStatus.CANCELLED) {
    return {
      quoted: 0,
      collected: 0,
      outstanding: 0,
      completedWoOutstanding: 0,
      isPaid: true,
    };
  }

  const quoted = Math.max(0, roundCurrency2(Number(wo.totalQuote || 0)));
  const payments = Array.isArray(wo.payments) ? wo.payments : [];
  const settledPaymentsSum = payments
    .filter((p) => p.status === 'SETTLED')
    .reduce((sum, p) => sum + Number(p.amount || 0), 0);

  const collected = Math.max(
    0,
    roundCurrency2(
      payments.length > 0 ? settledPaymentsSum : Number(wo.initialPayment || 0),
    ),
  );

  const outstanding = Math.max(0, roundCurrency2(quoted - collected));
  const completedWoOutstanding =
    wo.status === WorkOrderStatus.COMPLETED && outstanding > 0 ? outstanding : 0;

  return {
    quoted,
    collected,
    outstanding,
    completedWoOutstanding,
    isPaid: outstanding <= 0,
  };
}

/**
 * Atomically recalculates and persists `paidAmount`, `outstandingBalance`,
 * `completedWoOutstanding`, and `completedAt` on a `WorkOrder` record.
 */
export async function syncWorkOrderFinancials(
  tx: any,
  workOrderId: string,
  options?: { completedAt?: Date | null },
): Promise<ComputedWorkOrderFinancials | null> {
  const wo = await tx.workOrder.findUnique({
    where: { id: workOrderId },
    select: {
      id: true,
      totalQuote: true,
      initialPayment: true,
      status: true,
      completedAt: true,
      payments: {
        select: { amount: true, status: true },
      },
    },
  });

  if (!wo) return null;

  const financials = computeWorkOrderFinancials(wo);

  let resolvedCompletedAt: Date | null = null;
  if (wo.status === WorkOrderStatus.COMPLETED) {
    resolvedCompletedAt = options?.completedAt ?? wo.completedAt ?? new Date();
  }

  await tx.workOrder.update({
    where: { id: workOrderId },
    data: {
      paidAmount: financials.collected,
      outstandingBalance: financials.outstanding,
      completedWoOutstanding: financials.completedWoOutstanding,
      completedAt: resolvedCompletedAt,
    },
  });

  return financials;
}
