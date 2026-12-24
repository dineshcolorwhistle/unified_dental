import React, { useState, useRef, useEffect } from 'react';
import { useNotifications, NotificationItem } from '../../core/context/NotificationContext';
import { useAuth } from '../../core/context/AuthContext';
import { useModule } from '../../core/context/ModuleContext';
import { Bell, CheckCheck, Clock, Eye, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { formatTime } from '../../core/utils/dateUtils';
import { AppIcon } from '../ui/AppIcon';
import { Tooltip } from '../common/Tooltip';
import { ViewWorkOrderModal } from '../lab/ViewWorkOrderModal';
import { TechnicianWorkOrderDetailModal } from '../lab/TechnicianWorkOrderDetailModal';
import api from '../../services/api';

export const NotificationDropdown: React.FC = () => {
  const { notifications, unreadCount, markAsRead, markAllAsRead, removeNotification, removeAllRead } = useNotifications();
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { user, isTenantAdmin, isLabAdmin, isClinicDoctor } = useAuth();
  const { activeModuleMode, setActiveModuleMode, canSwitchModules } = useModule();
  const tenantTz = user?.activeTenant?.settings?.timezone;
  const [open, setOpen] = useState(false);
  const [selectedWorkOrderId, setSelectedWorkOrderId] = useState<string | null>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const isTechnician = Boolean(
    user?.roles?.some((r: string) => r.toLowerCase().includes('technician')) ||
    (!isLabAdmin && !isTenantAdmin && !user?.isSuperAdmin)
  );

  const readCount = notifications.filter((n) => n.readAt).length;

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const formatNotificationTimestamp = (dateStr: string) => {
    try {
      const d = new Date(dateStr);
      return new Intl.DateTimeFormat(i18n.language === 'es' ? 'es-MX' : 'en-US', {
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
        hour12: true,
        timeZone: tenantTz || undefined,
      }).format(d);
    } catch {
      return formatTime(dateStr, { locale: i18n.language, timeZone: tenantTz });
    }
  };

  const isWorkOrderNotification = (n: NotificationItem) => {
    return Boolean(
      n.data?.workOrderId ||
      n.data?.work_order_id ||
      n.data?.folioNumber ||
      n.type === 'WORK_ORDER' ||
      n.title?.toLowerCase().includes('work order') ||
      n.title?.toLowerCase().includes('wo ') ||
      n.title?.toLowerCase().includes('rework') ||
      n.title?.toLowerCase().includes('process') ||
      n.title?.toLowerCase().includes('verification') ||
      n.body?.toLowerCase().includes('work order') ||
      n.body?.toLowerCase().includes('wo "')
    );
  };

  const handleViewWorkOrder = async (notification: NotificationItem) => {
    if (!notification.readAt) {
      markAsRead(notification.id);
    }
    setOpen(false);

    const targetMod = notification.data?.targetModule?.toUpperCase?.();
    const templateKey = notification.data?.templateKey;

    if (
      canSwitchModules &&
      (targetMod === 'LAB' || targetMod === 'CLINIC') &&
      targetMod !== activeModuleMode
    ) {
      setActiveModuleMode(targetMod);
    }

    let woId = notification.data?.workOrderId || notification.data?.work_order_id;

    const isClinicWorkOrderFlow = Boolean(
      isClinicDoctor ||
        targetMod === 'CLINIC' ||
        templateKey === 'EXTERNAL_VERIFICATION_DOCTOR_READY' ||
        templateKey === 'EXTERNAL_VERIFICATION_CLINIC_ADMIN_READY',
    );

    if (isClinicWorkOrderFlow) {
      if (woId) {
        navigate(`/clinic/labs/work-orders/${woId}`);
      } else {
        navigate('/clinic/labs/work-orders');
      }
      return;
    }

    if (!woId) {
      const folio =
        notification.data?.folioNumber ||
        notification.body?.match(/["']([A-Za-z0-9_-]+)["']/)?.[1];
      if (folio) {
        try {
          const res = await api.get('/lab/work-orders', { params: { search: folio, limit: 1 } });
          const items = res.data?.data || res.data || [];
          if (items.length > 0) {
            woId = items[0].id;
          }
        } catch (e) {
          console.error('Failed to lookup work order by folio:', e);
        }
      }
    }

    if (woId) {
      setSelectedWorkOrderId(woId);
    }
  };

  const isReminderNotification = (n: NotificationItem) => {
    return Boolean(
      n.type === 'REMINDER' ||
        n.type === 'REMINDER_ASSIGNED' ||
        n.type === 'REMINDER_OVERDUE' ||
        n.type === 'REMINDER_DOCTOR_PROXY' ||
        n.data?.reminderId,
    );
  };

  const handleViewReminder = (notification: NotificationItem) => {
    if (!notification.readAt) {
      markAsRead(notification.id);
    }
    setOpen(false);

    const targetMod = notification.data?.moduleKey?.toUpperCase?.();
    if (
      canSwitchModules &&
      (targetMod === 'LAB' || targetMod === 'CLINIC') &&
      targetMod !== activeModuleMode
    ) {
      setActiveModuleMode(targetMod);
    }

    const reminderId = notification.data?.reminderId;
    if (!reminderId) {
      navigate('/reminders');
      return;
    }

    const params = new URLSearchParams();
    params.set('view', reminderId);
    if (notification.data?.occurrenceKey) {
      params.set('occurrence', notification.data.occurrenceKey);
    }
    navigate(`/reminders?${params.toString()}`);
  };

  const isConnectionNotification = (n: NotificationItem) => {
    return Boolean(
      n.type === 'CONNECTION_REQUEST' ||
        n.type === 'CONNECTION_ACCEPTED' ||
        n.type === 'CONNECTION_REJECTED' ||
        n.type === 'CONNECTION_DISCONNECTED' ||
        n.type === 'CONNECTION_REMOVED' ||
        n.data?.templateKey?.startsWith?.('LAB_CLINIC_'),
    );
  };

  const isUserRegistrationNotification = (n: NotificationItem) => {
    return Boolean(
      n.type === 'USER_REGISTRATION_REQUEST' ||
        n.data?.templateKey === 'USER_REGISTRATION_REQUEST',
    );
  };

  const handleViewUserRegistrationNotification = (notification: NotificationItem) => {
    if (!notification.readAt) {
      markAsRead(notification.id);
    }
    setOpen(false);

    const targetMod = notification.data?.moduleKey?.toUpperCase?.();
    if (
      canSwitchModules &&
      (targetMod === 'LAB' || targetMod === 'CLINIC') &&
      targetMod !== activeModuleMode
    ) {
      setActiveModuleMode(targetMod);
    }

    const roleRouteMap: Record<string, string> = {
      LAB_ADMIN: '/lab/users/admin?tab=incoming',
      CLINIC_ADMIN: '/clinic/users/admin?tab=incoming',
      LAB_TECHNICIAN: '/lab/users/technicians?tab=incoming',
      CLINIC_STAFF: '/clinic/users/staff?tab=incoming',
    };
    const destination =
      roleRouteMap[String(notification.data?.targetRole || '').toUpperCase()] ||
      (targetMod === 'CLINIC' ? '/clinic/users/staff?tab=incoming' : '/lab/users/technicians?tab=incoming');

    navigate(destination);
  };

  const handleViewConnectionNotification = (notification: NotificationItem) => {
    if (!notification.readAt) {
      markAsRead(notification.id);
    }
    setOpen(false);

    const targetMod = notification.data?.targetModule?.toUpperCase?.();
    if (
      canSwitchModules &&
      (targetMod === 'LAB' || targetMod === 'CLINIC') &&
      targetMod !== activeModuleMode
    ) {
      setActiveModuleMode(targetMod);
    }

    const basePath = targetMod === 'CLINIC' ? '/clinic/labs' : '/lab/clinics';
    const isIncoming = notification.type === 'CONNECTION_REQUEST';
    navigate(isIncoming ? `${basePath}?tab=incoming` : basePath);
  };

  const handleRemove = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    removeNotification(id);
  };

  const formatLocalizedNotification = (n: NotificationItem) => {
    const templateKey = n.data?.templateKey;
    if (templateKey) {
      switch (templateKey) {
        case 'WORK_ORDER_ASSIGNED':
          return {
            displayTitle: t('notifications.titles.workOrderAssigned', 'Work Order Assigned'),
            displayBody: t('notifications.messages.workOrderAssigned', {
              processName: n.data?.processName || '',
              folioNumber: n.data?.folioNumber || '',
              defaultValue: n.body,
            }),
          };
        case 'PROCESS_READY':
          return {
            displayTitle: t('notifications.titles.processReady', 'Process Ready to Start'),
            displayBody: t('notifications.messages.processReady', {
              prevProcess: n.data?.prevProcess || '',
              nextProcess: n.data?.nextProcess || '',
              folioNumber: n.data?.folioNumber || '',
              defaultValue: n.body,
            }),
          };
        case 'VERIFICATION_READY':
          return {
            displayTitle: t('notifications.titles.verificationReady', 'Verification Ready'),
            displayBody: t('notifications.messages.verificationReady', {
              actorName: n.data?.actorName || 'Staff',
              processName: n.data?.processName || '',
              nextProcess: n.data?.nextProcessName || n.data?.nextProcess || '',
              folioNumber: n.data?.folioNumber || '',
              defaultValue: n.body,
            }),
          };
        case 'REWORK_REQUIRED':
          return {
            displayTitle: t('notifications.titles.reworkRequired', 'Rework Required'),
            displayBody: t('notifications.messages.reworkRequired', {
              processName: n.data?.processName || '',
              folioNumber: n.data?.folioNumber || '',
              actorName: n.data?.actorName || 'Admin',
              defaultValue: n.body,
            }),
          };
        case 'WORK_ORDER_COMPLETED':
          return {
            displayTitle: t('notifications.titles.workOrderCompleted', 'Work Order Completed'),
            displayBody: t('notifications.messages.workOrderCompleted', {
              folioNumber: n.data?.folioNumber || '',
              actorName: n.data?.actorName || 'Staff',
              defaultValue: n.body,
            }),
          };
        case 'REPETITION_INITIATED':
          return {
            displayTitle: t('notifications.titles.repetition', 'Work Order Restarted (Repetition)'),
            displayBody: t('notifications.messages.repetition', {
              folioNumber: n.data?.folioNumber || '',
              actorName: n.data?.actorName || 'Admin',
              step1: n.data?.step1 || '',
              defaultValue: n.body,
            }),
          };
        case 'REPETITION_STEP_RESET':
          return {
            displayTitle: t('notifications.titles.repetitionStepReset', 'Repetition Assigned (Step Reset)'),
            displayBody: t('notifications.messages.repetitionStepReset', {
              folioNumber: n.data?.folioNumber || '',
              actorName: n.data?.actorName || 'Admin',
              processName: n.data?.processName || '',
              cycleNumber: n.data?.cycleNumber || 1,
              defaultValue: n.body,
            }),
          };
        case 'EXT_VERIF_AUTO_STARTED':
          return {
            displayTitle: t('notifications.titles.extVerifAuto', 'External Verification Auto-Started'),
            displayBody: t('notifications.messages.extVerifAuto', {
              folioNumber: n.data?.folioNumber || '',
              doctorName: n.data?.doctorName || 'Doctor',
              defaultValue: n.body,
            }),
          };
        case 'NEW_WORK_ORDER_REQUEST':
          return {
            displayTitle: t('notifications.titles.newRequest', 'New Work Order Request'),
            displayBody: t('notifications.messages.newRequest', {
              folioNumber: n.data?.folioNumber || '',
              actorName: n.data?.actorName || 'Staff',
              defaultValue: n.body,
            }),
          };
        case 'NEW_PUBLIC_DOCTOR_WORK_ORDER':
          return {
            displayTitle: t(
              'notifications.titles.newPublicDoctorWo',
              'New Work Order from Doctor',
            ),
            displayBody: t('notifications.messages.newPublicDoctorWo', {
              folioNumber: n.data?.folioNumber || '',
              doctorName: n.data?.doctorName || 'Doctor',
              defaultValue: n.body,
            }),
          };
        case 'EXTERNAL_VERIFICATION_DOCTOR_READY':
          return {
            displayTitle: t(
              'notifications.titles.extVerifDoctorReady',
              'External Verification Ready',
            ),
            displayBody: t('notifications.messages.extVerifDoctorReady', {
              folioNumber: n.data?.folioNumber || '',
              processName: n.data?.processName || '',
              defaultValue: n.body,
            }),
          };
        case 'EXTERNAL_VERIFICATION_CLINIC_ADMIN_READY':
          return {
            displayTitle: t(
              'notifications.titles.extVerifClinicAdminReady',
              'External Verification Started',
            ),
            displayBody: t('notifications.messages.extVerifClinicAdminReady', {
              folioNumber: n.data?.folioNumber || '',
              processName: n.data?.processName || '',
              doctorName: n.data?.doctorName || 'Doctor',
              defaultValue: n.body,
            }),
          };
        case 'EXTERNAL_VERIFICATION_DOCTOR_COMPLETED':
          return {
            displayTitle: t(
              'notifications.titles.extVerifDoctorCompleted',
              'External Verification Completed',
            ),
            displayBody: t('notifications.messages.extVerifDoctorCompleted', {
              doctorName: n.data?.doctorName || 'Doctor',
              processName: n.data?.processName || '',
              folioNumber: n.data?.folioNumber || '',
              result:
                n.data?.result === 'FAILURE'
                  ? t('clinicWorkOrders.resultFailure', 'Failure')
                  : t('clinicWorkOrders.resultSuccess', 'Success'),
              defaultValue: n.body,
            }),
          };
        case 'NEW_CLINIC_WORK_ORDER':
          return {
            displayTitle: t(
              'notifications.titles.newClinicWorkOrder',
              'New Clinic Work Order',
            ),
            displayBody: t('notifications.messages.newClinicWorkOrder', {
              clinicName: n.data?.clinicName || '',
              folioNumber: n.data?.folioNumber || '',
              doctorName: n.data?.doctorName || '',
              defaultValue: n.body,
            }),
          };
        case 'NEW_CHAT_MESSAGE':
          return {
            displayTitle: t('notifications.titles.newChatMessage', 'New Message'),
            displayBody: t('notifications.messages.newChatMessage', {
              folioNumber: n.data?.folioNumber || '',
              senderName: n.data?.senderName || 'Staff',
              defaultValue: n.body,
            }),
          };
        case 'LAB_CLINIC_CONNECTION_REQUEST':
          return {
            displayTitle: t('notifications.titles.connectionRequest', 'New Connection Request'),
            displayBody: t('notifications.messages.connectionRequest', {
              partnerName: n.data?.partnerName || '',
              partnerTenantName: n.data?.partnerTenantName || '',
              branchName: n.data?.branchName || '',
              defaultValue: n.body,
            }),
          };
        case 'LAB_CLINIC_CONNECTION_ACCEPTED':
          return {
            displayTitle: t('notifications.titles.connectionAccepted', 'Connection Request Accepted'),
            displayBody: t('notifications.messages.connectionAccepted', {
              partnerName: n.data?.partnerName || '',
              partnerTenantName: n.data?.partnerTenantName || '',
              defaultValue: n.body,
            }),
          };
        case 'LAB_CLINIC_CONNECTION_REJECTED':
          return {
            displayTitle: t('notifications.titles.connectionRejected', 'Connection Request Rejected'),
            displayBody: t('notifications.messages.connectionRejected', {
              partnerName: n.data?.partnerName || '',
              partnerTenantName: n.data?.partnerTenantName || '',
              defaultValue: n.body,
            }),
          };
        case 'LAB_CLINIC_DISCONNECTED':
          return {
            displayTitle: t('notifications.titles.connectionDisconnected', 'Partner Disconnected'),
            displayBody: t('notifications.messages.connectionDisconnected', {
              partnerName: n.data?.partnerName || '',
              partnerTenantName: n.data?.partnerTenantName || '',
              branchName: n.data?.branchName || '',
              defaultValue: n.body,
            }),
          };
        case 'LAB_CLINIC_PARTNER_REMOVED':
          return {
            displayTitle: t('notifications.titles.connectionRemoved', 'Partner Removed'),
            displayBody: t('notifications.messages.connectionRemoved', {
              partnerName: n.data?.partnerName || '',
              partnerTenantName: n.data?.partnerTenantName || '',
              branchName: n.data?.branchName || '',
              defaultValue: n.body,
            }),
          };
        case 'USER_REGISTRATION_REQUEST':
          return {
            displayTitle: t(
              'notifications.titles.userRegistrationRequest',
              'New Registration Request',
            ),
            displayBody: t('notifications.messages.userRegistrationRequest', {
              applicantName: n.data?.applicantName || '',
              applicantEmail: n.data?.applicantEmail || '',
              branchName: n.data?.branchName || '',
              defaultValue: n.body,
            }),
          };
        default:
          break;
      }
    }

    // Dynamic Reminder Notification localization
    if (isReminderNotification(n)) {
      const remTitle = n.data?.reminderTitle || n.title;
      const scheduled = n.data?.scheduledLabel || '';
      if (n.type === 'REMINDER_ASSIGNED') {
        return {
          displayTitle: t('notifications.titles.reminderAssigned', 'New Reminder Assigned'),
          displayBody: scheduled
            ? t('notifications.messages.reminderAssigned', {
                title: remTitle,
                scheduled,
                defaultValue: n.body,
              })
            : n.body,
        };
      }
      if (n.type === 'REMINDER_OVERDUE') {
        return {
          displayTitle: t('notifications.titles.reminderOverdue', 'Overdue Reminder'),
          displayBody: scheduled
            ? t('notifications.messages.reminderOverdue', {
                title: remTitle,
                scheduled,
                defaultValue: n.body,
              })
            : n.body,
        };
      }
      if (n.type === 'REMINDER_DOCTOR_PROXY') {
        return {
          displayTitle: t('notifications.titles.reminderDoctorProxy', 'Lab Doctor Follow-Up Reminder'),
          displayBody: scheduled
            ? t('notifications.messages.reminderDoctorProxy', {
                doctorName: n.data?.doctorName || 'Doctor',
                title: remTitle,
                scheduled,
                defaultValue: n.body,
              })
            : n.body,
        };
      }
      return {
        displayTitle: t('notifications.titles.reminder2h', 'Reminder in 2 Hours'),
        displayBody: scheduled
          ? t('notifications.messages.reminder2h', {
              title: remTitle,
              scheduled,
              defaultValue: n.body,
            })
          : n.body,
      };
    }

    // Pattern matching fallback for existing database notifications
    const title = n.title || '';
    const body = n.body || '';

    if (/Work Order Assigned/i.test(title)) {
      const match = body.match(/process "(.*?)" on Work Order "(.*?)"/i);
      return {
        displayTitle: t('notifications.titles.workOrderAssigned', 'Work Order Assigned'),
        displayBody: match
          ? t('notifications.messages.workOrderAssigned', { processName: match[1], folioNumber: match[2], defaultValue: body })
          : body,
      };
    }

    if (/Process Ready to Start/i.test(title)) {
      const match = body.match(/Previous process "(.*?)" has completed on Work Order "(.*?)". Step "(.*?)" is now ready/i) ||
                    body.match(/Previous step "(.*?)" completed. You can now start "(.*?)" on Work Order "(.*?)"/i);
      if (match) {
        return {
          displayTitle: t('notifications.titles.processReady', 'Process Ready to Start'),
          displayBody: t('notifications.messages.processReady', {
            prevProcess: match[1],
            folioNumber: match[2] || match[3],
            nextProcess: match[3] || match[2],
            defaultValue: body,
          }),
        };
      }
      return {
        displayTitle: t('notifications.titles.processReady', 'Process Ready to Start'),
        displayBody: body,
      };
    }

    if (/Verification Ready/i.test(title)) {
      const match = body.match(/completed step "(.*?)". Verification step "(.*?)" on Work Order "(.*?)"/i) ||
                    body.match(/Previous step "(.*?)" completed. Verification "(.*?)" is now ready on Work Order "(.*?)"/i);
      if (match) {
        return {
          displayTitle: t('notifications.titles.verificationReady', 'Verification Ready'),
          displayBody: t('notifications.messages.verificationReady', {
            processName: match[1],
            nextProcess: match[2],
            folioNumber: match[3],
            actorName: 'Staff',
            defaultValue: body,
          }),
        };
      }
      return {
        displayTitle: t('notifications.titles.verificationReady', 'Verification Ready'),
        displayBody: body,
      };
    }

    if (/Rework Required/i.test(title)) {
      const match = body.match(/Step "(.*?)" on Work Order "(.*?)" has been flagged for rework by (.*?)\.?$/i);
      return {
        displayTitle: t('notifications.titles.reworkRequired', 'Rework Required'),
        displayBody: match
          ? t('notifications.messages.reworkRequired', { processName: match[1], folioNumber: match[2], actorName: match[3], defaultValue: body })
          : body,
      };
    }

    if (/Repetition Assigned/i.test(title)) {
      const match = body.match(/Work Order "(.*?)" entered Repetition Cycle #(\d+) \(initiated by (.*?)\)\. Your assigned step\(s\) \((.*?)\) have been reset/i);
      return {
        displayTitle: t('notifications.titles.repetitionStepReset', 'Repetition Assigned (Step Reset)'),
        displayBody: match
          ? t('notifications.messages.repetitionStepReset', {
              folioNumber: match[1],
              cycleNumber: match[2],
              actorName: match[3],
              processName: match[4],
              defaultValue: body,
            })
          : body,
      };
    }

    if (/Work Order Restarted|Repetition/i.test(title)) {
      const match = body.match(/Work Order "(.*?)" has been flagged for (?:full )?repetition by (.*?)\. Please restart from Step (?:\d+|1): "(.*?)"/i);
      return {
        displayTitle: t('notifications.titles.repetition', 'Work Order Restarted (Repetition)'),
        displayBody: match
          ? t('notifications.messages.repetition', { folioNumber: match[1], actorName: match[2], step1: match[3], defaultValue: body })
          : body,
      };
    }

    if (/External Verification Auto-Started/i.test(title)) {
      const match = body.match(/Work Order "(.*?)" has automatically started external verification for local Dr\. "(.*?)"/i);
      return {
        displayTitle: t('notifications.titles.extVerifAuto', 'External Verification Auto-Started'),
        displayBody: match
          ? t('notifications.messages.extVerifAuto', { folioNumber: match[1], doctorName: match[2], defaultValue: body })
          : body,
      };
    }

    if (/New Work Order Request/i.test(title)) {
      const match = body.match(/Technician (.*?) submitted a new Work Order request "(.*?)"/i);
      return {
        displayTitle: t('notifications.titles.newRequest', 'New Work Order Request'),
        displayBody: match
          ? t('notifications.messages.newRequest', { actorName: match[1], folioNumber: match[2], defaultValue: body })
          : body,
      };
    }

    if (/New Message/i.test(title)) {
      return {
        displayTitle: t('notifications.titles.newChatMessage', 'New Message'),
        displayBody: body,
      };
    }

    return { displayTitle: title, displayBody: body };
  };

  return (
    <div className="relative" ref={dropdownRef}>
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        title={t('header.notifications')}
        aria-label={t('header.notifications')}
        aria-expanded={open}
        aria-haspopup="menu"
        className="relative w-9 h-9 rounded-full border border-hairline-border bg-light-surface text-light-on-surface-variant hover:bg-slate-well hover:text-light-on-surface flex items-center justify-center transition-colors duration-state-change shrink-0"
      >
        <AppIcon name="notifications" size="lg" />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-light-error text-light-on-error font-mono text-[10px] font-bold flex items-center justify-center tabular-nums leading-none border-2 border-light-surface">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="menu"
          className="absolute top-[calc(100%+8px)] right-0 w-[360px] max-w-[calc(100vw-24px)] bg-bento-dropdown rounded-xl border border-hairline-border shadow-bento-lg p-3 z-[1100]"
        >
          <div className="flex items-center justify-between gap-2 pb-2.5 mb-2 border-b border-hairline-border">
            <div className="font-headline text-body-sm font-bold text-light-on-surface flex items-center gap-2">
              <span>{t('header.notifications')}</span>
              <span className="px-2 py-0.5 rounded-full bg-light-primary-container text-light-on-primary-container font-mono text-[11px] font-semibold tabular-nums">
                {unreadCount}
              </span>
            </div>
            <div className="flex items-center gap-2">
              {readCount > 0 && (
                <button
                  type="button"
                  onClick={removeAllRead}
                  title={t('header.removeAllRead')}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-sm text-[11px] font-semibold text-light-error hover:bg-light-error-container transition-colors"
                >
                  <AppIcon name="delete_sweep" size="xs" />
                  <span>{t('header.removeAllRead')}</span>
                </button>
              )}
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={markAllAsRead}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-sm text-[11px] font-semibold text-light-primary hover:bg-light-primary-container transition-colors"
                >
                  <AppIcon name="done_all" size="xs" />
                  <span>{t('header.markAllRead')}</span>
                </button>
              )}
            </div>
          </div>

          <div className="max-h-80 overflow-y-auto flex flex-col gap-1.5 pr-0.5">
            {notifications.length === 0 ? (
              <div className="py-8 px-4 text-center font-body text-body-sm text-light-on-surface-variant">
                {t('header.noNotifications')}
              </div>
            ) : (
              notifications.map((n) => {
                const { displayTitle, displayBody } = formatLocalizedNotification(n);
                return (
                  <div
                    key={n.id}
                    onClick={() => {
                      if (isConnectionNotification(n)) {
                        handleViewConnectionNotification(n);
                      } else if (isUserRegistrationNotification(n)) {
                        handleViewUserRegistrationNotification(n);
                      } else if (isReminderNotification(n)) {
                        handleViewReminder(n);
                      } else if (!n.readAt) {
                        markAsRead(n.id);
                      }
                    }}
                    className={`p-2.5 rounded-lg border cursor-pointer flex items-center justify-between gap-2.5 transition-colors duration-state-change ${
                      n.readAt
                        ? 'bg-light-surface border-hairline-border hover:bg-slate-well'
                        : 'bg-stage-blue-bg border-stage-blue-border border-l-4 border-l-light-primary'
                    }`}
                  >
                    <div className="flex-1 min-w-0">
                      <div className="font-label text-label-md font-bold text-light-on-surface mb-0.5 truncate">
                        {displayTitle}
                      </div>
                      <div className="font-body text-[11.5px] text-light-on-surface-variant leading-snug mb-1 break-words">
                        {displayBody}
                      </div>
                      <div className="font-mono text-[10px] text-light-on-surface-variant/80 tabular-nums">
                        {formatNotificationTimestamp(n.createdAt)}
                      </div>
                    </div>

                    <div
                      className="shrink-0 flex items-center gap-1"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {isReminderNotification(n) && (
                        <Tooltip content={t('reminders.actions.viewReminder', 'View Reminder')}>
                          <button
                            type="button"
                            onClick={() => handleViewReminder(n)}
                            aria-label={t('reminders.actions.viewReminder', 'View Reminder')}
                            className="ui-action-well-blue !w-7 !h-7"
                          >
                            <AppIcon name="visibility" size="sm" />
                          </button>
                        </Tooltip>
                      )}

                      {isWorkOrderNotification(n) && (
                        <Tooltip
                          content={t('common.viewWorkOrder', { defaultValue: 'View Work Order' })}
                        >
                          <button
                            type="button"
                            onClick={() => handleViewWorkOrder(n)}
                            aria-label={t('common.viewWorkOrder', {
                              defaultValue: 'View Work Order',
                            })}
                            className="ui-action-well-blue !w-7 !h-7"
                          >
                            <AppIcon name="visibility" size="sm" />
                          </button>
                        </Tooltip>
                      )}

                      <Tooltip content={t('header.removeNotification')}>
                        <button
                          type="button"
                          onClick={(e) => handleRemove(e, n.id)}
                          aria-label={t('header.removeNotification')}
                          className="ui-action-well-rose !w-7 !h-7"
                        >
                          <AppIcon name="delete" size="sm" />
                        </button>
                      </Tooltip>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* Respective Work Order Modal based on User Role */}
      {selectedWorkOrderId &&
        (isTechnician ? (
          <TechnicianWorkOrderDetailModal
            workOrderId={selectedWorkOrderId}
            onClose={() => setSelectedWorkOrderId(null)}
          />
        ) : (
          <ViewWorkOrderModal
            workOrderId={selectedWorkOrderId}
            isOpen={Boolean(selectedWorkOrderId)}
            onClose={() => setSelectedWorkOrderId(null)}
          />
        ))}
    </div>
  );
};
