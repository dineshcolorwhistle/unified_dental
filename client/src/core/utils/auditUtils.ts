import { TFunction } from 'i18next';

export interface AuditLogFormatResult {
  actionTitle: string;
  dotColor: string;
  notesText: string;
  isRework: boolean;
}

/**
 * Format and localize process activity audit logs for admin and technician modals.
 * Handles English-stored notes strings from DB and dynamically translates them into
 * the current active language (e.g. Spanish).
 */
export function formatAuditLog(
  log: {
    id?: string;
    action?: string;
    notes?: string | null;
    timestamp?: string | Date;
    [key: string]: any;
  },
  t: TFunction,
  language: string = 'en',
  fallbackProcessName?: string,
): AuditLogFormatResult {
  const action = (log.action || '').toUpperCase();
  const rawNotes = (log.notes || '').trim();
  const isSpanish = language?.toLowerCase().startsWith('es');

  // 1. Determine if this entry is a Rework or Repetition event
  const isReworkAction =
    action === 'REWORK_ASSIGNED' ||
    action === 'REWORK' ||
    /rework cycle/i.test(rawNotes) ||
    /rework initiated/i.test(rawNotes) ||
    /flagged for rework/i.test(rawNotes);

  const isRepetitionAction =
    action === 'REPETITION_RESET' ||
    /repetition(?:\s+cycle\s+#\d+)?\s+initiated/i.test(rawNotes);

  const isRework = isReworkAction || isRepetitionAction || action === 'VERIFICATION_RESET';

  const formatDoctorLabel = (rawName: string) => {
    const cleaned = rawName.trim().replace(/^(?:dr\.?\s*)+/i, '');
    return cleaned ? `Dr. ${cleaned}` : 'Doctor';
  };

  // 2. Action Title & Dot Color determination
  let actionTitle = '';
  let dotColor = '#64748b'; // default slate

  if (action === 'VERIFICATION_RESET') {
    dotColor = '#ef4444';
    actionTitle = t('technician.auditLog.verificationReset', { defaultValue: 'Verification Reset' });
  } else if (action === 'EXTERNAL_VERIFICATION_FAILURE') {
    dotColor = '#ef4444';
    actionTitle = t('technician.auditLog.externalVerificationFailed', {
      defaultValue: 'External Verification Failed',
    });
  } else if (action === 'EXTERNAL_VERIFICATION_SUCCESS') {
    dotColor = '#10b981';
    actionTitle = t('technician.auditLog.externalVerificationCompleted', {
      defaultValue: 'External Verification Completed',
    });
  } else if (isReworkAction) {
    dotColor = '#ef4444'; // Red for rework
    actionTitle = t('technician.auditLog.reworkInitiated', { defaultValue: 'Rework Initiated' });
  } else if (isRepetitionAction) {
    dotColor = '#ef4444'; // Red for repetition
    actionTitle = t('technician.auditLog.repetitionInitiated', { defaultValue: 'Repetition Initiated' });
  } else if (action === 'COMPLETE') {
    dotColor = '#10b981'; // Green
    actionTitle = t('technician.auditLog.processCompleted', { defaultValue: 'Process Completed' });
  } else if (action === 'START') {
    dotColor = 'var(--primary-600, #0ea5e9)'; // Blue
    actionTitle = t('technician.auditLog.processStarted', { defaultValue: 'Process Started' });
  } else if (action === 'PAUSE') {
    dotColor = '#f59e0b'; // Amber
    actionTitle = t('technician.auditLog.processPaused', { defaultValue: 'Process Paused' });
  } else if (action === 'RESUME') {
    dotColor = '#8b5cf6'; // Purple
    actionTitle = t('technician.auditLog.processResumed', { defaultValue: 'Process Resumed' });
  } else if (action === 'VERIFICATION_APPROVED') {
    dotColor = '#10b981'; // Green
    actionTitle = t('technician.auditLog.verificationApproved', { defaultValue: 'Verification Approved' });
  } else if (action === 'FAIL') {
    dotColor = '#ef4444'; // Red
    actionTitle = t('technician.auditLog.processFailed', { defaultValue: 'Process Failed' });
  } else if (action === 'TECHNICIAN_REASSIGNED') {
    dotColor = '#f59e0b'; // Amber
    actionTitle = t('technician.auditLog.technicianReassigned', { defaultValue: 'Technician Reassigned' });
  } else {
    actionTitle = log.action || t('technician.auditLog.processActivity', { defaultValue: 'Process Activity' });
  }

  // 3. Notes / Subtitle translation
  let notesText = '';

  if (rawNotes) {
    // A. "Process completed. Active time: 42s." or "Process completed. Active time: 1 minute 17s."
    const completedMatch = rawNotes.match(/^Process completed\.\s*Active time:\s*(.+?)\.?$/i);
    if (completedMatch) {
      let durationStr = completedMatch[1].trim();
      if (isSpanish) {
        durationStr = durationStr
          .replace(/\bhours\b/gi, 'horas')
          .replace(/\bhour\b/gi, 'hora')
          .replace(/\bminutes\b/gi, 'minutos')
          .replace(/\bminute\b/gi, 'minuto')
          .replace(/\bseconds\b/gi, 'segundos')
          .replace(/\bsecond\b/gi, 'segundo');
      }
      notesText = t('technician.auditLog.notes.completedActiveTime', {
        duration: durationStr,
        defaultValue: `Process completed. Active time: ${durationStr}.`,
      });
    }
    // B. "Process started by technician"
    else if (/^Process started by technician\.?$/i.test(rawNotes)) {
      notesText = t('technician.auditLog.notes.startedByTech', {
        defaultValue: 'Process started by technician',
      });
    }
    // C. "Verification started by admin"
    else if (/^Verification started by admin\.?$/i.test(rawNotes)) {
      notesText = t('technician.auditLog.notes.startedByAdmin', {
        defaultValue: 'Verification started by admin',
      });
    }
    // D. "Process paused"
    else if (/^Process paused\.?$/i.test(rawNotes)) {
      notesText = t('technician.auditLog.notes.processPaused', {
        defaultValue: 'Process paused',
      });
    }
    // E. "Process resumed by technician"
    else if (/^Process resumed by technician\.?$/i.test(rawNotes)) {
      notesText = t('technician.auditLog.notes.resumedByTech', {
        defaultValue: 'Process resumed by technician',
      });
    }
    // F. "Process status changed to IN_PROGRESS by Admin"
    else if (/^Process status changed to IN_PROGRESS by Admin\.?$/i.test(rawNotes)) {
      notesText = t('technician.auditLog.notes.statusChangedToInProgressAdmin', {
        defaultValue: 'Process status changed to IN_PROGRESS by Admin',
      });
    }
    // G. "Process status changed to PAUSED by Admin"
    else if (/^Process status changed to PAUSED by Admin\.?$/i.test(rawNotes)) {
      notesText = t('technician.auditLog.notes.statusChangedToPausedAdmin', {
        defaultValue: 'Process status changed to PAUSED by Admin',
      });
    }
    // H. "Process status marked as COMPLETED by Admin"
    else if (/^Process status marked as COMPLETED by Admin\.?$/i.test(rawNotes)) {
      notesText = t('technician.auditLog.notes.statusMarkedCompletedAdmin', {
        defaultValue: 'Process status marked as COMPLETED by Admin',
      });
    }
    // I. "Process status marked as FAILED by Admin"
    else if (/^Process status marked as FAILED by Admin\.?$/i.test(rawNotes)) {
      notesText = t('technician.auditLog.notes.statusMarkedFailedAdmin', {
        defaultValue: 'Process status marked as FAILED by Admin',
      });
    }
    // J. "Rework cycle #1 initiated by Karthi S in stage: Internal. Note: ..."
    else {
      const reworkMatch = rawNotes.match(
        /^Rework cycle #(\d+) initiated by (.*?) in stage:\s*([^\.]+)\.?(?:\s*Note:\s*(.*))?$/i,
      );
      if (reworkMatch) {
        const cycle = reworkMatch[1];
        const initiator = reworkMatch[2].trim();
        let stage = reworkMatch[3].trim();
        const noteExtra = reworkMatch[4] ? reworkMatch[4].trim() : '';

        if (isSpanish) {
          if (/^internal$/i.test(stage)) stage = 'Interna';
          if (/^external$/i.test(stage)) stage = 'Externa';
        }

        const noteFragment = noteExtra
          ? isSpanish
            ? ` Nota: ${noteExtra}`
            : ` Note: ${noteExtra}`
          : '';

        notesText = t('technician.auditLog.notes.reworkCycleInitiated', {
          cycle,
          initiator,
          stage,
          note: noteFragment,
          defaultValue: `Rework cycle #${cycle} initiated by ${initiator} in stage: ${stage}.${noteFragment}`,
        });
      }
      // K. "Repetition initiated by Admin from verification stage: Internal."
      //    or "Repetition cycle #1 initiated by Admin from verification stage: Internal. Note: ..."
      else {
        const repMatch = rawNotes.match(
          /^Repetition(?:\s+cycle\s+#(\d+))?\s+initiated by (.*?) from verification stage:\s*([^\.]+)\.?(?:\s*Responsible Technician:\s*([^\.]+)\.?)?(?:\s*Note:\s*(.*))?$/i,
        );
        if (repMatch) {
          const cycle = repMatch[1];
          const initiator = repMatch[2].trim();
          let stage = repMatch[3].trim();
          const respTech = repMatch[4] ? repMatch[4].trim() : '';
          const noteExtra = repMatch[5] ? repMatch[5].trim() : '';
          if (isSpanish) {
            if (/^internal$/i.test(stage)) stage = 'Interna';
            if (/^external$/i.test(stage)) stage = 'Externa';
          }
          const techFragment = respTech
            ? isSpanish
              ? ` Técnico responsable: ${respTech}.`
              : ` Responsible Technician: ${respTech}.`
            : '';
          const noteFragment = noteExtra
            ? isSpanish
              ? ` Nota: ${noteExtra}`
              : ` Note: ${noteExtra}`
            : '';

          if (cycle) {
            notesText = t('technician.auditLog.notes.repetitionCycleNumbered', {
              cycle,
              initiator,
              stage,
              note: `${techFragment}${noteFragment}`,
              defaultValue: `Repetition cycle #${cycle} initiated by ${initiator} from verification stage: ${stage}.${techFragment}${noteFragment}`,
            });
          } else {
            notesText = t('technician.auditLog.notes.repetitionCycleInitiated', {
              initiator,
              stage,
              defaultValue: `Repetition initiated by ${initiator} from verification stage: ${stage}.`,
            });
          }
        }
        // L. "Verification approved by Admin."
        else {
          const verMatch = rawNotes.match(/^Verification approved by (.*?)\.?$/i);
          if (verMatch) {
            const user = verMatch[1].trim();
            notesText = t('technician.auditLog.notes.verificationApprovedBy', {
              user,
              defaultValue: `Verification approved by ${user}.`,
            });
          }
          // M. "External verification auto-started for local doctor: Dr. Gregory."
          else {
            const extStartMatch = rawNotes.match(
              /^External verification started by\s+(.*?)\.?$/i,
            );
            if (extStartMatch) {
              const doctor = formatDoctorLabel(extStartMatch[1]);
              notesText = t('technician.auditLog.notes.extVerifStartedBy', {
                doctor,
                defaultValue: `External verification started by ${doctor}.`,
              });
            } else {
              const extEndMatch = rawNotes.match(
                /^External verification completed by\s+(.*?)\s+with result:\s*(SUCCESS|FAILURE)\.?(?:\s*Notes:\s*([\s\S]*))?$/i,
              );
              if (extEndMatch) {
                const doctor = formatDoctorLabel(extEndMatch[1]);
                const rawResult = extEndMatch[2].toUpperCase();
                const localizedResult =
                  rawResult === 'FAILURE'
                    ? t('clinicWorkOrders.resultFailure', { defaultValue: 'Failure' })
                    : t('clinicWorkOrders.resultSuccess', { defaultValue: 'Success' });
                const endNotes = extEndMatch[3]?.trim() || '';
                const notesSuffix = endNotes
                  ? t('technician.auditLog.notes.extVerifNoteSuffix', {
                      notes: endNotes,
                      defaultValue: ` Notes: ${endNotes}`,
                    })
                  : '';
                notesText = t('technician.auditLog.notes.extVerifCompletedBy', {
                  doctor,
                  result: localizedResult,
                  notes: notesSuffix,
                  defaultValue: `External verification completed by ${doctor} with result: ${localizedResult}.${notesSuffix}`,
                });
              } else {
                const verResetMatch = rawNotes.match(
                  /^Verification step reset to Not Started due to rework in step\(s\):\s*(.*?)\s*\(triggered from stage:\s*([^\)]+)\)\.?(?:\s*Note:\s*([\s\S]*))?$/i,
                );
                if (verResetMatch) {
                  const steps = verResetMatch[1].trim();
                  const stage = verResetMatch[2].trim();
                  const resetNote = verResetMatch[3]?.trim() || '';
                  const noteFragment = resetNote
                    ? isSpanish
                      ? ` Nota: ${resetNote}`
                      : ` Note: ${resetNote}`
                    : '';
                  notesText = t('technician.auditLog.notes.verificationResetBy', {
                    steps,
                    stage,
                    note: noteFragment,
                    defaultValue: `Verification step reset to Not Started due to rework in step(s): ${steps} (triggered from stage: ${stage}).${noteFragment}`,
                  });
                } else {
                  const extMatch = rawNotes.match(
                    /^External verification auto-started for local doctor:\s*(.*?)\.?$/i,
                  );
                  if (extMatch) {
                    const doctor = extMatch[1].trim();
                    notesText = t('technician.auditLog.notes.extVerifAutoStarted', {
                      doctor,
                      defaultValue: `External verification auto-started for local doctor: ${doctor}.`,
                    });
                  } else {
                    const reassignMatch = rawNotes.match(
                      /^Technician reassigned from (.+?) to (.+?) due to technician deactivation\.?$/i,
                    );
                    if (reassignMatch) {
                      const fromTech = reassignMatch[1].trim();
                      const toTech = reassignMatch[2].trim();
                      notesText = t('technician.auditLog.notes.technicianReassignedDeactivation', {
                        fromTech,
                        toTech,
                        defaultValue: `Technician reassigned from ${fromTech} to ${toTech} due to technician deactivation.`,
                      });
                    } else {
                      // Unrecognized custom note format: display as is
                      notesText = rawNotes;
                    }
                  }
                }
              }
            }
          }
        }
      }
    }
  } else {
    // If notes is empty/null, provide sensible default
    if (action === 'COMPLETE') {
      notesText = t('technician.auditLog.notes.completedDefault', { defaultValue: 'Process completed' });
    } else if (action === 'START') {
      notesText = t('technician.auditLog.notes.startedByTech', { defaultValue: 'Process started by technician' });
    } else if (fallbackProcessName) {
      notesText = `${fallbackProcessName} - ${actionTitle}`;
    } else {
      notesText = actionTitle;
    }
  }

  return {
    actionTitle,
    dotColor,
    notesText,
    isRework,
  };
}

/**
 * Extract or compute structured rework cycle audit trail entries for a work order on the client.
 */
export function extractReworkCycles(workOrder: any) {
  if (!workOrder) return [];
  if (Array.isArray(workOrder.reworkCycles) && workOrder.reworkCycles.length > 0) {
    return workOrder.reworkCycles;
  }
  if (!Array.isArray(workOrder.processes)) return [];

  const cycles: any[] = [];
  const sortedProcs = [...workOrder.processes].sort((a: any, b: any) => (a.sequence || 0) - (b.sequence || 0));

  for (const proc of sortedProcs) {
    const logs = Array.isArray(proc.activityLogs)
      ? [...proc.activityLogs].sort(
          (a: any, b: any) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime(),
        )
      : [];

    for (let i = 0; i < logs.length; i++) {
      const log = logs[i];
      const isReworkAction =
        log.action === 'REWORK_ASSIGNED' ||
        /rework cycle/i.test(log.notes || '') ||
        /rework initiated/i.test(log.notes || '');

      if (!isReworkAction) continue;

      // Parse rework count
      const countMatch = (log.notes || '').match(/rework cycle #?(\d+)/i);
      const reworkCount = countMatch ? parseInt(countMatch[1], 10) : proc.reworkCount || 1;

      // Parse initiator
      const initMatch = (log.notes || '').match(/initiated by (.*?) in stage:/i);
      const initiatedBy = log.user?.name || (initMatch ? initMatch[1].trim() : 'Admin');

      // Parse triggering stage
      const stageMatch = (log.notes || '').match(/in stage:\s*([^\.]+)/i);
      const triggeringStage = stageMatch ? stageMatch[1].trim() : 'External Verification';

      // Find any interrupting boundary (subsequent rework or full repetition) after this rework log
      const logTime = new Date(log.timestamp).getTime();
      const nextBoundaryLog = logs.slice(i + 1).find((l: any) => {
        const lTime = new Date(l.timestamp).getTime();
        return (
          lTime >= logTime &&
          (l.action === 'REWORK_ASSIGNED' ||
            l.action === 'REPETITION_RESET' ||
            /rework cycle/i.test(l.notes || '') ||
            /rework initiated/i.test(l.notes || '') ||
            /repetition(?:\s+cycle\s+#\d+)?\s+initiated/i.test(l.notes || ''))
        );
      });
      const boundaryTime = nextBoundaryLog ? new Date(nextBoundaryLog.timestamp).getTime() : null;

      // Find the next COMPLETE log on this process after this rework log (before any boundary)
      const nextCompleteLog = logs.slice(i + 1).find((l: any) => {
        const lTime = new Date(l.timestamp).getTime();
        return lTime >= logTime && l.action === 'COMPLETE' && (!boundaryTime || lTime <= boundaryTime);
      });

      const isSupersededWithoutComplete = !nextCompleteLog && Boolean(nextBoundaryLog);

      const completionDateTime = nextCompleteLog
        ? nextCompleteLog.timestamp
        : !isSupersededWithoutComplete && proc.status === 'COMPLETED' && !proc.reworkActive && proc.endedAt
        ? proc.endedAt
        : null;

      // Check for subsequent approval in verification steps (before any boundary)
      let approvalDateTime: any = null;
      if (completionDateTime) {
        const compTime = new Date(completionDateTime).getTime();
        for (const vProc of sortedProcs) {
          if (
            (vProc.isVerification ||
              vProc.processType === 'INTERNAL_VERIFICATION' ||
              vProc.processType === 'EXTERNAL_VERIFICATION') &&
            (vProc.sequence || 0) > (proc.sequence || 0)
          ) {
            const vLogs = Array.isArray(vProc.activityLogs) ? vProc.activityLogs : [];
            const approvedLog = vLogs.find((vl: any) => {
              const vTime = new Date(vl.timestamp).getTime();
              return (
                vl.action === 'VERIFICATION_APPROVED' &&
                vTime >= compTime &&
                (!boundaryTime || vTime <= boundaryTime)
              );
            });
            if (approvedLog) {
              approvalDateTime = approvedLog.timestamp;
              break;
            }
          }
        }
      }

      // Determine status
      let status: 'Completed' | 'In Progress' | 'Not Started' | 'Approved' | 'Superseded' = 'Not Started';
      if (isSupersededWithoutComplete) {
        status = 'Superseded';
      } else if (approvalDateTime || completionDateTime) {
        status = 'Completed';
      } else if (proc.status === 'IN_PROGRESS' || proc.status === 'PAUSED') {
        status = 'In Progress';
      } else {
        status = 'Not Started';
      }

      cycles.push({
        processId: proc.id,
        processName: proc.processName,
        reworkCount,
        initiatedBy,
        initiatedById: log.userId || log.user?.id,
        initiationDateTime: log.timestamp,
        triggeringStage,
        assignedTechnician: proc.technician?.name || '—',
        assignedTechnicianId: proc.technicianId,
        completionDateTime: completionDateTime ? new Date(completionDateTime).toISOString() : null,
        approvalDateTime: approvalDateTime ? new Date(approvalDateTime).toISOString() : null,
        status,
      });
    }
  }

  // Fallback: If no activity logs matched but processes have rework flags
  if (cycles.length === 0) {
    for (const proc of sortedProcs) {
      if ((proc.reworkCount && proc.reworkCount > 0) || proc.reworkActive) {
        cycles.push({
          processId: proc.id,
          processName: proc.processName,
          reworkCount: proc.reworkCount || 1,
          initiatedBy: 'Admin',
          initiatedById: null,
          initiationDateTime: proc.updatedAt || new Date().toISOString(),
          triggeringStage: 'Verification',
          assignedTechnician: proc.technician?.name || '—',
          assignedTechnicianId: proc.technicianId,
          completionDateTime: proc.status === 'COMPLETED' ? proc.endedAt : null,
          approvalDateTime: null,
          status:
            proc.status === 'COMPLETED'
              ? 'Completed'
              : proc.status === 'IN_PROGRESS' || proc.status === 'PAUSED'
              ? 'In Progress'
              : 'Not Started',
        });
      }
    }
  }

  cycles.sort(
    (a, b) =>
      new Date(a.initiationDateTime).getTime() - new Date(b.initiationDateTime).getTime(),
  );

  return cycles;
}

/**
 * Extract or compute structured repetition cycle audit trail entries for a work order on the client.
 */
export function extractRepetitionCycles(workOrder: any) {
  if (!workOrder) return [];
  if (Array.isArray(workOrder.repetitionCycles) && workOrder.repetitionCycles.length > 0) {
    return workOrder.repetitionCycles;
  }
  if (!Array.isArray(workOrder.processes)) return [];

  const sortedProcs = [...workOrder.processes].sort(
    (a: any, b: any) => (a.sequence || 0) - (b.sequence || 0),
  );
  const step1 = sortedProcs[0];
  const anyStepActiveOrDone = sortedProcs.some(
    (p: any) => p.status === 'IN_PROGRESS' || p.status === 'PAUSED' || p.status === 'COMPLETED',
  );

  const eventMap = new Map<string, any>();
  for (const proc of sortedProcs) {
    const logs = Array.isArray(proc.activityLogs) ? proc.activityLogs : [];
    for (const log of logs) {
      const rawNotes = (log.notes || '').trim();
      const isRepAction =
        log.action === 'REPETITION_RESET' ||
        /repetition(?:\s+cycle\s+#\d+)?\s+initiated/i.test(rawNotes);
      if (!isRepAction) continue;

      const match = rawNotes.match(
        /^Repetition(?:\s+cycle\s+#(\d+))?\s+initiated by (.*?) from verification stage:\s*([^\.]+)\.?(?:\s*Responsible Technician:\s*[^\.]+)?\.?(?:\s*Note:\s*(.*))?$/i,
      );
      const parsedCycle = match && match[1] ? parseInt(match[1], 10) : null;
      const initiatedBy = log.user?.name || (match ? match[2].trim() : 'Admin');
      const triggeringStage = match ? match[3].trim() : 'Verification';
      const noteExtra = match && match[4] ? match[4].trim() : null;

      const tsBucket = Math.floor(new Date(log.timestamp).getTime() / 1000);
      const dedupeKey = `${tsBucket}|${triggeringStage}`;

      if (!eventMap.has(dedupeKey)) {
        eventMap.set(dedupeKey, {
          parsedCycle,
          initiatedBy,
          initiatedById: log.userId || log.user?.id || null,
          initiationDateTime: new Date(log.timestamp).toISOString(),
          triggeringStage,
          notes: noteExtra,
          timestampMs: new Date(log.timestamp).getTime(),
        });
      }
    }
  }

  const events = Array.from(eventMap.values()).sort((a, b) => a.timestampMs - b.timestampMs);

  if (events.length === 0) {
    if ((workOrder.repetitionCount && workOrder.repetitionCount > 0) || workOrder.repetitionActive) {
      return [
        {
          cycleNumber: workOrder.repetitionCount || 1,
          initiatedBy: 'Admin',
          initiatedById: null,
          initiationDateTime: workOrder.updatedAt || new Date().toISOString(),
          triggeringStage: 'Verification',
          triggeringProcessId: null,
          step1ProcessName: step1?.processName || null,
          step1Technician: step1?.technician?.name || '—',
          step1TechnicianId: step1?.technicianId || null,
          notes: null,
          completionDateTime:
            workOrder.status === 'COMPLETED' && workOrder.updatedAt ? workOrder.updatedAt : null,
          approvalDateTime: null,
          status:
            workOrder.status === 'COMPLETED'
              ? 'Completed'
              : anyStepActiveOrDone
              ? 'In Progress'
              : 'Not Started',
        },
      ];
    }
    return [];
  }

  return events.map((ev, idx) => {
    const nextEvTime = events[idx + 1] ? events[idx + 1].timestampMs : null;

    let approvalDateTime: string | null = null;
    const matchingVerifProcs = sortedProcs.filter(
      (p: any) =>
        (p.isVerification ||
          p.processType === 'INTERNAL_VERIFICATION' ||
          p.processType === 'EXTERNAL_VERIFICATION') &&
        p.processName === ev.triggeringStage,
    );

    for (const vProc of matchingVerifProcs) {
      const vLogs = Array.isArray(vProc.activityLogs)
        ? [...vProc.activityLogs].sort(
            (a: any, b: any) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime(),
          )
        : [];
      const approved = vLogs.find((vl: any) => {
        const t = new Date(vl.timestamp).getTime();
        return vl.action === 'VERIFICATION_APPROVED' && t >= ev.timestampMs && (!nextEvTime || t <= nextEvTime);
      });
      if (approved) {
        approvalDateTime = new Date(approved.timestamp).toISOString();
        break;
      }
    }

    const upperBound = approvalDateTime ? new Date(approvalDateTime).getTime() : nextEvTime;
    let latestCompleteMs: number | null = null;
    for (const proc of sortedProcs) {
      if (
        proc.isVerification ||
        proc.processType === 'INTERNAL_VERIFICATION' ||
        proc.processType === 'EXTERNAL_VERIFICATION'
      ) {
        continue;
      }
      const logs = Array.isArray(proc.activityLogs) ? proc.activityLogs : [];
      for (const l of logs) {
        const t = new Date(l.timestamp).getTime();
        if (l.action === 'COMPLETE' && t >= ev.timestampMs && (!upperBound || t <= upperBound)) {
          if (!latestCompleteMs || t > latestCompleteMs) {
            latestCompleteMs = t;
          }
        }
      }
    }

    let status: 'Completed' | 'In Progress' | 'Not Started' | 'Superseded' = 'Not Started';
    if (approvalDateTime) {
      status = 'Completed';
    } else if (nextEvTime) {
      status = 'Superseded';
    } else if (workOrder.status === 'COMPLETED') {
      status = 'Completed';
    } else if (anyStepActiveOrDone) {
      status = 'In Progress';
    }

    return {
      cycleNumber: ev.parsedCycle || idx + 1,
      initiatedBy: ev.initiatedBy,
      initiatedById: ev.initiatedById,
      initiationDateTime: ev.initiationDateTime,
      triggeringStage: ev.triggeringStage,
      triggeringProcessId: matchingVerifProcs[0]?.id || null,
      step1ProcessName: step1?.processName || null,
      step1Technician: step1?.technician?.name || '—',
      step1TechnicianId: step1?.technicianId || null,
      notes: ev.notes,
      completionDateTime: latestCompleteMs ? new Date(latestCompleteMs).toISOString() : null,
      approvalDateTime,
      status,
    };
  });
}

function parseDurationSecondsFromAuditNote(notes?: string | null): number {
  if (!notes) return 0;
  const match = notes.match(/Active time:\s*(.+?)\.?$/i);
  if (!match) return 0;
  const durationText = match[1].trim();
  let seconds = 0;
  const hMatch = durationText.match(/(\d+)\s*(?:hours?|hrs?|h)\b/i);
  const mMatch = durationText.match(/(\d+)\s*(?:minutes?|mins?|m)\b/i);
  const sMatch = durationText.match(/(\d+)\s*(?:seconds?|secs?|s)\b/i);
  if (hMatch) seconds += parseInt(hMatch[1], 10) * 3600;
  if (mMatch) seconds += parseInt(mMatch[1], 10) * 60;
  if (sMatch) seconds += parseInt(sMatch[1], 10);
  return seconds;
}

function isResetBoundaryAuditLog(log: { action?: string | null; notes?: string | null }): boolean {
  const action = (log.action || '').toUpperCase();
  const notes = log.notes || '';
  return (
    action === 'REPETITION_RESET' ||
    action === 'REWORK_ASSIGNED' ||
    action === 'VERIFICATION_RESET' ||
    /repetition(?:\s+cycle\s+#\d+)?\s+initiated/i.test(notes) ||
    /rework cycle/i.test(notes) ||
    /rework initiated/i.test(notes)
  );
}

/**
 * Compute cumulative completed work seconds and execution count for a single process step,
 * retaining persisted priorActiveDuration/priorCompletedCount across repetitions/reworks
 * (with legacy fallback reconstruction from activityLogs when prior fields are 0).
 */
export function getProcessCompletedWorkStats(proc: {
  status?: string;
  totalActiveDuration?: number;
  priorActiveDuration?: number;
  priorCompletedCount?: number;
  activityLogs?: Array<{ action?: string; notes?: string | null; timestamp: string | Date }>;
}): {
  totalSeconds: number;
  totalCount: number;
} {
  let priorSeconds = proc.priorActiveDuration || 0;
  let priorCount = proc.priorCompletedCount || 0;

  if (priorCount === 0 && priorSeconds === 0 && Array.isArray(proc.activityLogs) && proc.activityLogs.length > 0) {
    const sortedLogs = [...proc.activityLogs].sort(
      (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime(),
    );
    let latestResetMs: number | null = null;
    for (const log of sortedLogs) {
      if (isResetBoundaryAuditLog(log)) {
        const ts = new Date(log.timestamp).getTime();
        if (latestResetMs === null || ts > latestResetMs) {
          latestResetMs = ts;
        }
      }
    }
    if (latestResetMs !== null) {
      for (const log of sortedLogs) {
        const ts = new Date(log.timestamp).getTime();
        if (ts > latestResetMs) continue;
        const action = (log.action || '').toUpperCase();
        if (action === 'COMPLETE' || action === 'VERIFICATION_APPROVED') {
          priorSeconds += parseDurationSecondsFromAuditNote(log.notes);
          priorCount += 1;
        }
      }
    }
  }

  const isCurrentlyCompleted = proc.status === 'COMPLETED';
  const currentSeconds = isCurrentlyCompleted ? proc.totalActiveDuration || 0 : 0;
  const currentCount = isCurrentlyCompleted ? 1 : 0;

  return {
    totalSeconds: priorSeconds + currentSeconds,
    totalCount: priorCount + currentCount,
  };
}
