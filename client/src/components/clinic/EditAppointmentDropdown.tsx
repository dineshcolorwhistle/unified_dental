import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { LinkedPlanAppointment } from '../../services/clinicOdontogramService';
import { AppIcon, StageBadge } from '../ui';

export interface EditAppointmentDropdownProps {
  appointments: LinkedPlanAppointment[];
  isOpen: boolean;
  onToggle: () => void;
  onClose: () => void;
  onSelectAppointment: (appointmentId: string) => void;
  unscheduledCount?: number;
  canScheduleRemaining?: boolean;
  onScheduleRemaining?: () => void;
}

const STATUS_BADGE_VARIANT: Record<string, 'blue' | 'amber' | 'violet' | 'rose' | 'slate'> = {
  SCHEDULED: 'blue',
  IN_PROGRESS: 'amber',
  COMPLETED: 'violet',
  CANCELLED: 'rose',
};

export const EditAppointmentDropdown: React.FC<EditAppointmentDropdownProps> = ({
  appointments,
  isOpen,
  onToggle,
  onClose,
  onSelectAppointment,
  unscheduledCount = 0,
  canScheduleRemaining = false,
  onScheduleRemaining,
}) => {
  const { t, i18n } = useTranslation();
  const isSpanish = i18n.language?.startsWith('es');
  const wrapperRef = useRef<HTMLDivElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 640 : false,
  );
  const [isPositioned, setIsPositioned] = useState(false);
  const [coords, setCoords] = useState<{
    top?: number;
    bottom?: number;
    left: number;
    width: number;
    maxListHeight: number;
  }>({
    left: 0,
    width: 360,
    maxListHeight: 300,
  });

  useEffect(() => {
    const onResize = () => setIsMobileViewport(window.innerWidth < 640);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const calculatePosition = useCallback(() => {
    if (!wrapperRef.current || isMobileViewport) return;
    const rect = wrapperRef.current.getBoundingClientRect();

    if (
      rect.bottom < 0 ||
      rect.top > window.innerHeight ||
      rect.right < 0 ||
      rect.left > window.innerWidth
    ) {
      onClose();
      return;
    }

    const width = Math.min(360, Math.max(240, window.innerWidth - 24));
    let left = rect.right - width;
    left = Math.max(12, Math.min(left, window.innerWidth - width - 12));

    const spaceBelow = Math.max(0, window.innerHeight - rect.bottom - 12);
    const spaceAbove = Math.max(0, rect.top - 12);
    const shouldDropUp = spaceBelow < 240 && spaceAbove > spaceBelow;
    const availableSpace = shouldDropUp ? spaceAbove : spaceBelow;
    const maxListHeight = Math.max(120, Math.min(300, availableSpace - 96));

    setCoords({
      top: shouldDropUp ? undefined : rect.bottom + 6,
      bottom: shouldDropUp ? window.innerHeight - rect.top + 6 : undefined,
      left,
      width,
      maxListHeight,
    });
    setIsPositioned(true);
  }, [isMobileViewport, onClose]);

  useLayoutEffect(() => {
    if (isOpen && !isMobileViewport) {
      calculatePosition();
    } else {
      setIsPositioned(false);
    }
  }, [isOpen, isMobileViewport, calculatePosition]);

  useEffect(() => {
    if (!isOpen || isMobileViewport) return;

    const handleScroll = (e: Event) => {
      if (dropdownRef.current && dropdownRef.current.contains(e.target as Node)) {
        return;
      }
      calculatePosition();
    };

    window.addEventListener('scroll', handleScroll, true);
    window.addEventListener('resize', calculatePosition);
    return () => {
      window.removeEventListener('scroll', handleScroll, true);
      window.removeEventListener('resize', calculatePosition);
    };
  }, [isOpen, isMobileViewport, calculatePosition]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        wrapperRef.current &&
        !wrapperRef.current.contains(target) &&
        (!dropdownRef.current || !dropdownRef.current.contains(target))
      ) {
        onClose();
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    if (isOpen) {
      document.addEventListener('mousedown', handleOutside);
      window.addEventListener('keydown', handleKey);
    }
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleKey);
    };
  }, [isOpen, onClose]);

  const handlePrimaryClick = () => {
    if (appointments.length === 1 && unscheduledCount === 0) {
      onSelectAppointment(appointments[0].id);
      return;
    }
    onToggle();
  };

  return (
    <div ref={wrapperRef} className="relative inline-block">
      <button
        type="button"
        onClick={handlePrimaryClick}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[40px] rounded-lg text-label-md font-bold text-violet-700 dark:text-violet-300 bg-violet-500/10 border border-violet-500/35 hover:bg-violet-500/15 shadow-xs cursor-pointer transition-colors"
        aria-expanded={isOpen}
        aria-label={t('patientTreatmentPlan.editAppointment', 'Edit Appointment')}
      >
        <AppIcon name="edit" size="xs" />
        <span>
          {appointments.length > 1
            ? t('patientTreatmentPlan.editAppointmentsCount', 'Edit Appointment ({{count}})', {
                count: appointments.length,
              })
            : t('patientTreatmentPlan.editAppointment', 'Edit Appointment')}
        </span>
        {(appointments.length > 1 || unscheduledCount > 0) && (
          <AppIcon
            name="expand_more"
            size="xs"
            className={`transition-transform duration-150 ${isOpen ? 'rotate-180' : ''}`}
          />
        )}
      </button>

      {isOpen &&
        (() => {
          const popoverContent = (
            <>
              {isMobileViewport && (
                <div
                  onClick={onClose}
                  className="fixed inset-0 bg-slate-900/45 z-[99999]"
                />
              )}
              <div
                ref={dropdownRef}
                style={
                  isMobileViewport
                    ? {
                        position: 'fixed',
                        left: '12px',
                        right: '12px',
                        bottom: '16px',
                        zIndex: 100000,
                      }
                    : {
                        position: 'fixed',
                        top: coords.top !== undefined ? `${coords.top}px` : 'auto',
                        bottom: coords.bottom !== undefined ? `${coords.bottom}px` : 'auto',
                        left: `${coords.left}px`,
                        width: `${coords.width}px`,
                        zIndex: 100000,
                        visibility: isPositioned ? 'visible' : 'hidden',
                      }
                }
                className="bg-light-surface border border-hairline-border rounded-xl shadow-2xl overflow-hidden"
              >
                <div className="px-3.5 py-2.5 border-b border-hairline-border bg-light-surface-container-low flex items-center justify-between gap-2">
                  <span className="text-label-md font-bold text-light-on-surface">
                    {t(
                      'patientTreatmentPlan.selectDoctorAppointmentPrompt',
                      "Select a doctor's appointment to edit",
                    )}
                  </span>
                  <button
                    type="button"
                    onClick={onClose}
                    className="p-1 text-light-on-surface-variant hover:text-light-on-surface bg-transparent border-0 cursor-pointer inline-flex items-center"
                    aria-label={t('common.close', 'Close')}
                  >
                    <AppIcon name="close" size="xs" />
                  </button>
                </div>

                <div
                  style={{
                    maxHeight: isMobileViewport ? '60vh' : `${coords.maxListHeight}px`,
                  }}
                  className="overflow-y-auto bento-thin-scroll p-2 flex flex-col gap-1.5"
                >
                  {appointments.map((apt) => {
                    const docColor = apt.doctor?.colorCode || '#0d9488';
                    const badgeVariant = STATUS_BADGE_VARIANT[apt.status] || 'slate';
                    const statusLabel =
                      apt.status === 'IN_PROGRESS'
                        ? isSpanish
                          ? 'En Progreso'
                          : 'In Progress'
                        : apt.status === 'COMPLETED'
                          ? isSpanish
                            ? 'Completada'
                            : 'Completed'
                          : isSpanish
                            ? 'Programada'
                            : 'Scheduled';

                    return (
                      <div
                        key={apt.id}
                        className="p-2.5 rounded-lg border border-hairline-border bg-light-surface-container-low flex items-center justify-between gap-2.5"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ backgroundColor: docColor }}
                            />
                            <span className="text-body-sm font-bold text-light-on-surface truncate">
                              Dr. {apt.doctor?.name || 'Doctor'}
                            </span>
                          </div>
                          <div className="text-[11px] text-light-on-surface-variant mt-1 flex flex-wrap items-center gap-1.5">
                            <span className="font-mono font-bold">#{apt.appointmentNumber}</span>
                            <span>·</span>
                            <span>
                              {apt.date?.substring(0, 10)} {apt.startTime}
                            </span>
                            <StageBadge variant={badgeVariant} size="sm">
                              {statusLabel}
                            </StageBadge>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onSelectAppointment(apt.id);
                          }}
                          className="min-h-[38px] px-2.5 py-1.5 rounded-lg border border-violet-500/35 bg-light-surface text-violet-700 dark:text-violet-300 text-label-sm font-bold inline-flex items-center gap-1 hover:bg-violet-500/10 cursor-pointer shrink-0 transition-colors"
                        >
                          <AppIcon name="edit" size="xs" />
                          <span>{t('patientTreatmentPlan.editAppointment', 'Edit Appointment')}</span>
                        </button>
                      </div>
                    );
                  })}
                </div>

                {unscheduledCount > 0 && onScheduleRemaining && (
                  <div className="p-2.5 border-t border-hairline-border bg-light-surface">
                    <button
                      type="button"
                      disabled={!canScheduleRemaining}
                      onClick={() => {
                        onClose();
                        onScheduleRemaining();
                      }}
                      className={`w-full min-h-[40px] rounded-lg border text-label-md font-bold inline-flex items-center justify-center gap-1.5 transition-colors ${
                        canScheduleRemaining
                          ? 'border-teal-500 bg-teal-500/10 text-teal-700 dark:text-teal-300 hover:bg-teal-500/15 cursor-pointer'
                          : 'border-hairline-border bg-light-surface-container-low text-light-on-surface-variant opacity-60 cursor-not-allowed'
                      }`}
                    >
                      <AppIcon name="calendar_today" size="xs" />
                      <AppIcon name="add" size="xs" />
                      <span>
                        {t(
                          'patientTreatmentPlan.scheduleRemainingServices',
                          'Schedule Remaining Services ({{count}})',
                          { count: unscheduledCount },
                        )}
                      </span>
                    </button>
                  </div>
                )}
              </div>
            </>
          );

          return typeof document !== 'undefined'
            ? createPortal(popoverContent, document.body)
            : popoverContent;
        })()}
    </div>
  );
};
