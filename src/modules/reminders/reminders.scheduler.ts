import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { NotificationsService } from '../../core/notifications/notifications.service';
import { RemindersService } from './reminders.service';
import {
  DEFAULT_TIMEZONE,
  getDateKeyInTz,
} from '../../shared/common/utils/timezone.util';
import {
  ReminderAlertType,
  ReminderExecutionStatus,
  ReminderRecurrence,
  ReminderEndType,
  UserStatus,
} from '@prisma/client';
import {
  addDaysToDateKey,
  buildOccurrenceKey,
  computeReminderStatus,
  computeScheduledUtcForDateKey,
  generateSchedulePoints,
  isOccurrenceOnDate,
  normalizeReminderTime,
  resolveOccurrenceEffectiveStatus,
} from './utils/reminder-status.util';

@Injectable()
export class RemindersScheduler implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RemindersScheduler.name);
  private checkInterval: NodeJS.Timeout | null = null;
  private isProcessing = false;
  private readonly processingReminderIds = new Set<string>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly notificationsService: NotificationsService,
    private readonly remindersService: RemindersService,
  ) {}

  onModuleInit() {
    this.logger.log('⏰ Starting Reminders 2-Hour, Auto-In-Progress & Overdue Scheduler...');
    this.remindersService.registerImmediateAlertEvaluator((reminderId) =>
      this.processSingleReminderById(reminderId),
    );
    setTimeout(() => {
      this.processPendingReminders();
    }, 10000);

    this.checkInterval = setInterval(() => {
      this.processPendingReminders();
    }, 60000);
  }

  onModuleDestroy() {
    if (this.checkInterval) {
      clearInterval(this.checkInterval);
      this.checkInterval = null;
      this.logger.log('🛑 Reminders Scheduler stopped.');
    }
  }

  private getReminderSchedulerInclude() {
    return {
      assignees: {
        include: {
          doctor: {
            select: {
              id: true,
              name: true,
              phone: true,
              clinicName: true,
              type: true,
            },
          },
        },
      },
      tenant: { select: { id: true, name: true, slug: true, settings: true } },
      occurrences: {
        include: {
          completions: true,
        },
      },
      _count: { select: { notificationLogs: true } },
    };
  }

  /**
   * Immediately evaluates due/2-hour/overdue alerts for a single reminder (e.g. upon creation or edit).
   */
  async processSingleReminderById(reminderId: string) {
    const reminder = await this.prisma.reminder.findFirst({
      where: {
        id: reminderId,
        isActive: true,
        status: { not: ReminderExecutionStatus.CANCELLED },
      },
      include: this.getReminderSchedulerInclude(),
    });
    if (!reminder) return;
    await this.processSingleReminder(reminder, new Date());
  }

  private async processSingleReminder(reminder: any, now: Date) {
    if (this.processingReminderIds.has(reminder.id)) return;
    this.processingReminderIds.add(reminder.id);
    try {
      const tz = (reminder.tenant?.settings as any)?.timezone || DEFAULT_TIMEZONE;
      const statusResult = computeReminderStatus(reminder, tz, now);
      if (statusResult.computedStatus === 'CANCELLED' || statusResult.computedStatus === 'COMPLETED') {
        return;
      }

      await this.activateDueOccurrences(reminder, tz, now);
      await this.evaluateReminderFor2HourAlert(reminder, tz, now);
      await this.evaluateOverdueOccurrences(reminder, tz, now);
    } catch (err: any) {
      this.logger.error(`Error processing reminder ${reminder.id}: ${err.message}`);
    } finally {
      this.processingReminderIds.delete(reminder.id);
    }
  }

  /**
   * Main scheduler cycle:
   * 1. Automatically transitions scheduled occurrences to IN_PROGRESS once scheduled time is reached.
   * 2. Dispatches real-time in-app notifications 2 hours before scheduled occurrences (no email).
   * 3. Sweeps past-due uncompleted occurrences and dispatches single-shot overdue escalation alerts.
   */
  async processPendingReminders() {
    if (this.isProcessing) return;
    this.isProcessing = true;

    try {
      const activeReminders = await this.prisma.reminder.findMany({
        where: {
          isActive: true,
          status: { not: ReminderExecutionStatus.CANCELLED },
        },
        include: this.getReminderSchedulerInclude(),
      });

      const now = new Date();

      for (const reminder of activeReminders) {
        await this.processSingleReminder(reminder, now);
      }
    } catch (error: any) {
      this.logger.error(`Failed to process reminders: ${error.message}`);
    } finally {
      this.isProcessing = false;
    }
  }

  /**
   * Automatically moves occurrences from PENDING -> IN_PROGRESS once scheduled time is reached.
   */
  private async activateDueOccurrences(reminder: any, tz: string, now: Date) {
    const todayKey = getDateKeyInTz(now, tz);
    const horizonKey = addDaysToDateKey(todayKey, 1);
    const { points } = generateSchedulePoints(reminder, tz, horizonKey, 365);

    const occByKey = new Map<string, any>();
    for (const occ of reminder.occurrences || []) {
      occByKey.set(occ.occurrenceKey, occ);
    }

    let transitionedAny = false;

    for (const pt of points) {
      if (pt.scheduledAtUtc.getTime() > now.getTime()) continue;

      const existingOcc = occByKey.get(pt.occurrenceKey);
      const effectiveStatus = resolveOccurrenceEffectiveStatus(
        existingOcc,
        pt.scheduledAtUtc,
        reminder.assignees,
        now,
        false,
      );

      if (effectiveStatus === 'COMPLETED' || effectiveStatus === 'CANCELLED') {
        continue;
      }

      if (!existingOcc) {
        const createdOcc = await this.prisma.reminderOccurrence.upsert({
          where: {
            reminderId_occurrenceKey: {
              reminderId: reminder.id,
              occurrenceKey: pt.occurrenceKey,
            },
          },
          update: {
            status: ReminderExecutionStatus.IN_PROGRESS,
            startedAt: pt.scheduledAtUtc,
          },
          create: {
            reminderId: reminder.id,
            occurrenceKey: pt.occurrenceKey,
            scheduledAt: pt.scheduledAtUtc,
            status: ReminderExecutionStatus.IN_PROGRESS,
            startedAt: pt.scheduledAtUtc,
          },
          include: { completions: true },
        });
        reminder.occurrences.push(createdOcc);
        occByKey.set(pt.occurrenceKey, createdOcc);
        transitionedAny = true;
      } else if (existingOcc.status === ReminderExecutionStatus.PENDING) {
        await this.prisma.reminderOccurrence.update({
          where: { id: existingOcc.id },
          data: {
            status: ReminderExecutionStatus.IN_PROGRESS,
            startedAt: existingOcc.startedAt || pt.scheduledAtUtc,
          },
        });
        existingOcc.status = ReminderExecutionStatus.IN_PROGRESS;
        transitionedAny = true;
      }
    }

    if (transitionedAny && reminder.status === ReminderExecutionStatus.PENDING) {
      await this.prisma.reminder.update({
        where: { id: reminder.id },
        data: { status: ReminderExecutionStatus.IN_PROGRESS },
      });
      reminder.status = ReminderExecutionStatus.IN_PROGRESS;
    }
  }

  /**
   * Dispatches real-time in-app pre-alerts 2 hours before an uncompleted occurrence.
   */
  private async evaluateReminderFor2HourAlert(reminder: any, tz: string, now: Date) {
    const todayKey = getDateKeyInTz(now, tz);
    const tomorrowKey = getDateKeyInTz(new Date(now.getTime() + 24 * 60 * 60 * 1000), tz);
    const candidateDates = todayKey === tomorrowKey ? [todayKey] : [todayKey, tomorrowKey];
    const normTime = normalizeReminderTime(reminder.reminderTime);

    for (const dateKey of candidateDates) {
      if (!isOccurrenceOnDate(reminder, dateKey, tz)) continue;

      if (
        (reminder.endType === ReminderEndType.AFTER_OCCURRENCES ||
          reminder.endType === 'AFTER_OCCURRENCES') &&
        typeof reminder.endOccurrences === 'number' &&
        reminder.endOccurrences > 0
      ) {
        const { points } = generateSchedulePoints(reminder, tz, dateKey, reminder.endOccurrences);
        if (!points.some((p) => p.dateKey === dateKey)) {
          continue;
        }
      }

      const scheduledDateUtc = computeScheduledUtcForDateKey(dateKey, normTime, tz);
      const diffMinutes = (scheduledDateUtc.getTime() - now.getTime()) / (1000 * 60);

      // Alert 2 hours prior (121m window catches exact 2h tick and reminders created < 2h before start)
      if (diffMinutes >= 0 && diffMinutes <= 121) {
        const occurrenceKey = buildOccurrenceKey(dateKey, normTime);

        const existingOcc = (reminder.occurrences || []).find(
          (o: any) => o.occurrenceKey === occurrenceKey,
        );
        const effectiveStatus = resolveOccurrenceEffectiveStatus(
          existingOcc,
          scheduledDateUtc,
          reminder.assignees,
          now,
          false,
        );
        if (effectiveStatus === 'COMPLETED' || existingOcc?.notified2hAt) {
          continue;
        }

        const existingLog = await this.prisma.reminderNotificationLog.findUnique({
          where: {
            reminderId_occurrenceKey_alertType: {
              reminderId: reminder.id,
              occurrenceKey,
              alertType: ReminderAlertType.PRE_2H,
            },
          },
        });
        if (existingLog) continue;

        await this.dispatchInAppAlert(
          reminder,
          occurrenceKey,
          scheduledDateUtc,
          dateKey,
          tz,
          ReminderAlertType.PRE_2H,
          existingOcc,
        );
      }
    }
  }

  /**
   * Sweeps occurrences whose scheduledAt has already passed without full completion
   * and emits one overdue escalation alert.
   */
  private async evaluateOverdueOccurrences(reminder: any, tz: string, now: Date) {
    const todayKey = getDateKeyInTz(now, tz);
    const lookbackMinKey = addDaysToDateKey(todayKey, -30);
    const startKey = getDateKeyInTz(reminder.startDate, tz);
    const effectiveStartFloor =
      reminder.recurrence === ReminderRecurrence.ONE_TIME
        ? startKey
        : startKey > lookbackMinKey
        ? startKey
        : lookbackMinKey;

    const { points } = generateSchedulePoints(reminder, tz, todayKey, 365);
    const occByKey = new Map<string, any>();
    for (const occ of reminder.occurrences || []) {
      occByKey.set(occ.occurrenceKey, occ);
    }

    for (const pt of points) {
      if (pt.dateKey < effectiveStartFloor) continue;
      if (pt.scheduledAtUtc.getTime() >= now.getTime()) continue;

      const existingOcc = occByKey.get(pt.occurrenceKey);
      const effectiveStatus = resolveOccurrenceEffectiveStatus(
        existingOcc,
        pt.scheduledAtUtc,
        reminder.assignees,
        now,
        false,
      );
      if (
        effectiveStatus === 'COMPLETED' ||
        effectiveStatus === 'CANCELLED' ||
        existingOcc?.overdueNotifiedAt
      ) {
        continue;
      }

      const existingLog = await this.prisma.reminderNotificationLog.findUnique({
        where: {
          reminderId_occurrenceKey_alertType: {
            reminderId: reminder.id,
            occurrenceKey: pt.occurrenceKey,
            alertType: ReminderAlertType.OVERDUE,
          },
        },
      });
      if (existingLog) continue;

      await this.dispatchInAppAlert(
        reminder,
        pt.occurrenceKey,
        pt.scheduledAtUtc,
        pt.dateKey,
        tz,
        ReminderAlertType.OVERDUE,
        existingOcc,
      );
    }
  }

  /**
   * Sends real-time in-app WebSocket + DB notifications via NotificationsService (zero emails)
   * and logs deduplicated delivery in ReminderOccurrence + ReminderNotificationLog.
   */
  private async dispatchInAppAlert(
    reminder: any,
    occurrenceKey: string,
    scheduledAt: Date,
    dateKey: string,
    tz: string,
    alertType: ReminderAlertType,
    existingOcc?: any,
  ) {
    const normTime = normalizeReminderTime(reminder.reminderTime);
    const scheduledFormatted = `${dateKey} ${normTime} (${tz})`;
    const isOverdueAlert = alertType === ReminderAlertType.OVERDUE;
    const now = new Date();
    const isDueOrPast = scheduledAt.getTime() <= now.getTime();

    const completedAssigneeIds = new Set<string>(
      (existingOcc?.completions || []).map((c: any) => c.assigneeId),
    );

    const notifiedUsers = new Set<string>();
    let recipientCount = 0;

    // 1. Ensure occurrence record exists with updated notification timestamp
    await this.prisma.reminderOccurrence.upsert({
      where: {
        reminderId_occurrenceKey: {
          reminderId: reminder.id,
          occurrenceKey,
        },
      },
      update: isOverdueAlert ? { overdueNotifiedAt: now } : { notified2hAt: now },
      create: {
        reminderId: reminder.id,
        occurrenceKey,
        scheduledAt,
        status: isDueOrPast
          ? ReminderExecutionStatus.IN_PROGRESS
          : ReminderExecutionStatus.PENDING,
        startedAt: isDueOrPast ? scheduledAt : null,
        ...(isOverdueAlert ? { overdueNotifiedAt: now } : { notified2hAt: now }),
      },
    });

    // 2. Direct in-app notification for uncompleted Portal User assignees
    for (const assignee of reminder.assignees || []) {
      if (completedAssigneeIds.has(assignee.id)) continue;

      if (assignee.userId && !notifiedUsers.has(assignee.userId)) {
        notifiedUsers.add(assignee.userId);
        try {
          await this.notificationsService.create({
            tenantId: reminder.tenantId,
            userId: assignee.userId,
            moduleKey: reminder.moduleKey,
            type: isOverdueAlert ? 'REMINDER_OVERDUE' : 'REMINDER',
            title: isOverdueAlert
              ? `Overdue Reminder: ${reminder.title}`
              : `Reminder in 2 Hours: ${reminder.title}`,
            body: isOverdueAlert
              ? `Was due at ${scheduledFormatted} and is still pending completion.`
              : `Scheduled for ${scheduledFormatted}. ${
                  reminder.description ? reminder.description.substring(0, 100) : ''
                }`.trim(),
            data: {
              reminderId: reminder.id,
              occurrenceKey,
              moduleKey: reminder.moduleKey,
              priority: reminder.priority,
              category: reminder.category,
              scheduledLabel: scheduledFormatted,
              reminderTitle: reminder.title,
            },
          });
          recipientCount++;
        } catch (notifErr: any) {
          this.logger.warn(
            `Failed to push in-app reminder alert to user ${assignee.userId}: ${notifErr.message}`,
          );
        }
      }
    }

    // 3. Proxy In-App Notification for uncompleted LOCAL Lab Doctors (no portal account)
    const externalDoctors = (reminder.assignees || []).filter(
      (a: any) => !a.userId && a.doctorId && !completedAssigneeIds.has(a.id),
    );
    if (externalDoctors.length > 0) {
      const proxyAdmins = await this.remindersService.resolveDoctorProxyRecipients(
        reminder.tenantId,
        reminder.branchId,
        reminder.createdBy,
        reminder.moduleKey,
      );

      for (const docAssignee of externalDoctors) {
        for (const admin of proxyAdmins) {
          const proxyDedupeKey = `${admin.id}:proxy:${docAssignee.doctorId}`;
          if (notifiedUsers.has(proxyDedupeKey)) continue;
          notifiedUsers.add(proxyDedupeKey);

          try {
            await this.notificationsService.create({
              tenantId: reminder.tenantId,
              userId: admin.id,
              moduleKey: reminder.moduleKey,
              type: isOverdueAlert ? 'REMINDER_OVERDUE' : 'REMINDER_DOCTOR_PROXY',
              title: isOverdueAlert
                ? `Overdue Doctor Follow-Up: ${reminder.title}`
                : `Lab Doctor Follow-Up in 2 Hours: ${docAssignee.name}`,
              body: isOverdueAlert
                ? `Reminder "${reminder.title}" for Dr. ${docAssignee.name} (No Portal Access) was due at ${scheduledFormatted}.`
                : `Reminder "${reminder.title}" for Dr. ${docAssignee.name} (No Portal Access) is scheduled at ${scheduledFormatted}.`,
              data: {
                reminderId: reminder.id,
                occurrenceKey,
                moduleKey: reminder.moduleKey,
                priority: reminder.priority,
                scheduledLabel: scheduledFormatted,
                reminderTitle: reminder.title,
                doctorId: docAssignee.doctorId,
                doctorName: docAssignee.name,
                doctorPhone: docAssignee.doctor?.phone || null,
                isProxy: true,
              },
            });
            recipientCount++;
          } catch (proxyErr: any) {
            this.logger.warn(
              `Failed to send doctor proxy notification to ${admin.id}: ${proxyErr.message}`,
            );
          }
        }
      }
    }

    // 4. Supervisor escalation on OVERDUE to Reminder Creator (if active and not already notified)
    if (isOverdueAlert && reminder.createdBy && !notifiedUsers.has(reminder.createdBy)) {
      const creatorActive = await this.prisma.user.findFirst({
        where: {
          id: reminder.createdBy,
          status: UserStatus.ACTIVE,
          memberships: { some: { tenantId: reminder.tenantId, status: UserStatus.ACTIVE } },
        },
        select: { id: true },
      });

      if (creatorActive) {
        notifiedUsers.add(creatorActive.id);
        try {
          await this.notificationsService.create({
            tenantId: reminder.tenantId,
            userId: creatorActive.id,
            moduleKey: reminder.moduleKey,
            type: 'REMINDER_OVERDUE',
            title: `Overdue Reminder Alert: ${reminder.title}`,
            body: `Reminder "${reminder.title}" was due at ${scheduledFormatted} and has not been completed yet.`,
            data: {
              reminderId: reminder.id,
              occurrenceKey,
              moduleKey: reminder.moduleKey,
              priority: reminder.priority,
              scheduledLabel: scheduledFormatted,
              reminderTitle: reminder.title,
              isSupervisorEscalation: true,
            },
          });
          recipientCount++;
        } catch (supErr: any) {
          this.logger.warn(
            `Failed to escalate overdue alert to creator ${creatorActive.id}: ${supErr.message}`,
          );
        }
      }
    }

    // 5. Persist deduplicated delivery log
    await this.prisma.reminderNotificationLog.create({
      data: {
        reminderId: reminder.id,
        occurrenceKey,
        alertType,
        scheduledAt,
        recipientCount,
        status: 'SENT',
      },
    });

    this.logger.log(
      `🔔 In-app reminder [${alertType}] dispatched for "${reminder.title}" (${occurrenceKey}) to ${recipientCount} recipient(s).`,
    );
  }
}
