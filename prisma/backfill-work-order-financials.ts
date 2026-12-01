import { PrismaClient, WorkOrderStatus } from '@prisma/client';

const prisma = new PrismaClient();

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

async function main() {
  console.log('Starting Lab Work Order financial & completion backfill...');

  const workOrders = await prisma.workOrder.findMany({
    select: {
      id: true,
      moduleKey: true,
      status: true,
      totalQuote: true,
      initialPayment: true,
      completedAt: true,
      updatedAt: true,
      payments: {
        select: {
          amount: true,
          status: true,
        },
      },
      processes: {
        select: {
          endedAt: true,
          status: true,
        },
      },
    },
  });

  console.log(`Found ${workOrders.length} work order records to synchronize.`);

  const batchSize = 100;
  let updatedCount = 0;

  for (let i = 0; i < workOrders.length; i += batchSize) {
    const batch = workOrders.slice(i, i + batchSize);
    await prisma.$transaction(
      batch.map((wo) => {
        const quoted = Number(wo.totalQuote || 0);
        const settledPaymentsSum = wo.payments
          .filter((p) => p.status === 'SETTLED')
          .reduce((sum, p) => sum + Number(p.amount || 0), 0);

        const paidAmount = round2(
          wo.payments.length > 0 ? settledPaymentsSum : Number(wo.initialPayment || 0),
        );

        const outstandingBalance =
          wo.status === WorkOrderStatus.CANCELLED
            ? 0
            : Math.max(0, round2(quoted - paidAmount));

        const completedWoOutstanding =
          wo.status === WorkOrderStatus.COMPLETED ? outstandingBalance : 0;

        let resolvedCompletedAt: Date | null = wo.completedAt || null;
        if (wo.status === WorkOrderStatus.COMPLETED && !resolvedCompletedAt) {
          const latestEndedAt = wo.processes
            .filter((p) => p.endedAt)
            .map((p) => new Date(p.endedAt as Date).getTime())
            .sort((a, b) => b - a)[0];

          resolvedCompletedAt = latestEndedAt
            ? new Date(latestEndedAt)
            : wo.updatedAt;
        } else if (wo.status !== WorkOrderStatus.COMPLETED) {
          resolvedCompletedAt = null;
        }

        return prisma.workOrder.update({
          where: { id: wo.id },
          data: {
            paidAmount,
            outstandingBalance,
            completedWoOutstanding,
            completedAt: resolvedCompletedAt,
          },
        });
      }),
    );

    updatedCount += batch.length;
  }

  console.log(`Backfill completed successfully for ${updatedCount} work order records.`);
}

main()
  .catch((err) => {
    console.error('Backfill failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
