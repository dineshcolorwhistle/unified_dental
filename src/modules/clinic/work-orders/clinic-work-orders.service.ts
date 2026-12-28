import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  ConnectionSide,
  DoctorType,
  ExternalVerificationResult,
  LabClinicConnectionStatus,
  PatientStatus,
  Prisma,
  ProcessStatus,
  ProcessType,
  UserStatus,
  WorkOrderStatus,
} from '@prisma/client';
import { PrismaService } from '../../../shared/prisma/prisma.service';
import { ConnectionsService } from '../../../core/connections/connections.service';
import { NotificationsService } from '../../../core/notifications/notifications.service';
import { NotificationsGateway } from '../../../core/notifications/notifications.gateway';
import { AuditService } from '../../../core/audit/audit.service';
import { AuthenticatedUser } from '../../../shared/common/decorators/current-user.decorator';
import {
  resolveActorAssignedBranchId,
  resolveActorRoleMatch,
  resolveActorTenantAdmin,
} from '../../../shared/common/utils/actor-scope.util';
import { parseCalendarDate } from '../../../shared/common/utils/timezone.util';
import { WorkOrdersService } from '../../lab/work-orders/work-orders.service';
import { generateFolioNumber } from '../../lab/work-orders/utils/folio.util';
import { syncWorkOrderFinancials } from '../../lab/work-orders/utils/work-order-financials.util';
import {
  CompleteExternalVerificationDto,
  CreateClinicWorkOrderDto,
  QueryClinicWorkOrdersDto,
} from './dto';

interface ClinicActorContext {
  role: 'CLINIC_ADMIN' | 'CLINIC_DOCTOR';
  branchId: string;
  email: string | null;
}

@Injectable()
export class ClinicWorkOrdersService {
  private readonly logger = new Logger(ClinicWorkOrdersService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly connectionsService: ConnectionsService,
    private readonly notificationsService: NotificationsService,
    private readonly notificationsGateway: NotificationsGateway,
    private readonly auditService: AuditService,
    private readonly workOrdersService: WorkOrdersService,
  ) {}

  /**
   * Resolve whether the authenticated user is a Clinic Admin or Clinic Doctor
   * and determine their assigned CLINIC branch ID.
   */
  private async resolveClinicActorContext(
    actor: AuthenticatedUser,
    tenantId: string,
  ): Promise<ClinicActorContext> {
    if (!tenantId) {
      throw new ForbiddenException('Active organization context is required.');
    }

    const isTenantAdmin = await resolveActorTenantAdmin(this.prisma, actor, tenantId);
    if (isTenantAdmin) {
      throw new ForbiddenException(
        'Only Clinic Administrators and Clinic Doctors can access Clinic Lab Work Orders.',
      );
    }

    const isClinicAdmin = await resolveActorRoleMatch(
      this.prisma,
      actor,
      tenantId,
      ['clinic-admin', 'clinic_admin'],
      ['clinic admin', 'clinic administrator'],
    );

    if (isClinicAdmin) {
      const branchId = await this.connectionsService.assertStrictBranchAdmin(
        actor,
        tenantId,
        ConnectionSide.CLINIC,
      );
      return {
        role: 'CLINIC_ADMIN',
        branchId,
        email: actor.email?.trim().toLowerCase() || null,
      };
    }

    const isClinicDoctor = await resolveActorRoleMatch(
      this.prisma,
      actor,
      tenantId,
      ['clinic-doctor', 'clinic_doctor', 'doctor', 'dentist'],
      ['clinic doctor', 'clinic-doctor'],
    );

    if (isClinicDoctor) {
      const branchId = await resolveActorAssignedBranchId(
        this.prisma,
        actor,
        tenantId,
        'CLINIC',
        ['clinic-doctor', 'clinic_doctor', 'doctor', 'dentist'],
        true,
      );

      if (!branchId) {
        throw new BadRequestException(
          'Your Clinic Doctor account is not assigned to an active Dental Clinic branch.',
        );
      }

      return {
        role: 'CLINIC_DOCTOR',
        branchId,
        email: actor.email?.trim().toLowerCase() || null,
      };
    }

    throw new ForbiddenException(
      'You do not have permission to access Clinic Lab Work Orders.',
    );
  }

  /**
   * Resolve connected Lab and LabClinic metadata from a ClinicLab entry.
   */
  private async resolveConnectedLabContext(
    clinicLabId: string,
    clinicTenantId: string,
    clinicBranchId: string,
  ) {
    const clinicLab = await this.prisma.clinicLab.findFirst({
      where: {
        id: clinicLabId,
        tenantId: clinicTenantId,
        branchId: clinicBranchId,
        moduleKey: 'CLINIC',
      },
    });

    if (!clinicLab) {
      throw new NotFoundException(`Dental lab with ID "${clinicLabId}" was not found.`);
    }

    if (clinicLab.connectionStatus !== LabClinicConnectionStatus.CONNECTED) {
      throw new BadRequestException(
        'Work Orders can only be created for connected dental labs.',
      );
    }

    const connection = clinicLab.connectionId
      ? await this.prisma.labClinicConnection.findUnique({
          where: { id: clinicLab.connectionId },
          include: {
            labTenant: { select: { id: true, name: true, settings: true } },
            labBranch: { select: { id: true, name: true, code: true } },
            clinicBranch: { select: { id: true, name: true, code: true } },
          },
        })
      : clinicLab.remoteBranchId
      ? await this.prisma.labClinicConnection.findUnique({
          where: {
            labBranchId_clinicBranchId: {
              labBranchId: clinicLab.remoteBranchId,
              clinicBranchId,
            },
          },
          include: {
            labTenant: { select: { id: true, name: true, settings: true } },
            labBranch: { select: { id: true, name: true, code: true } },
            clinicBranch: { select: { id: true, name: true, code: true } },
          },
        })
      : null;

    if (!connection || connection.status !== LabClinicConnectionStatus.CONNECTED) {
      throw new BadRequestException(
        'The connection with this dental lab is not active.',
      );
    }

    const labClinic = await this.prisma.labClinic.findFirst({
      where: {
        tenantId: connection.labTenantId,
        branchId: connection.labBranchId,
        moduleKey: 'LAB',
        OR: [
          { connectionId: connection.id },
          { remoteBranchId: clinicBranchId },
        ],
      },
    });

    if (!labClinic) {
      throw new NotFoundException(
        'Corresponding clinic directory record was not found in the connected dental lab.',
      );
    }

    return { clinicLab, connection, labClinic };
  }

  /**
   * Format Patient full display name.
   */
  private formatPatientFullName(p: {
    firstName: string;
    fatherLastName?: string | null;
    motherLastName?: string | null;
  }): string {
    return [p.firstName, p.fatherLastName, p.motherLastName]
      .filter((part) => Boolean(part && part.trim()))
      .join(' ')
      .trim();
  }

  /**
   * Check whether a given Clinic Doctor actor is the assigned doctor on a Work Order.
   */
  private isActorAssignedDoctor(
    actor: AuthenticatedUser,
    actorEmail: string | null,
    wo: {
      doctor?: {
        externalId?: string | null;
        email?: string | null;
        type?: DoctorType | null;
      } | null;
    },
  ): boolean {
    if (!wo?.doctor) return false;
    if (wo.doctor.externalId && wo.doctor.externalId === actor.id) {
      return true;
    }
    if (
      wo.doctor.type === DoctorType.INTEGRATED &&
      actorEmail &&
      wo.doctor.email &&
      wo.doctor.email.trim().toLowerCase() === actorEmail
    ) {
      return true;
    }
    return false;
  }

  /**
   * Build WorkOrder query scope for the Clinic branch / Clinic Doctor.
   */
  private async buildClinicWorkOrderWhere(
    ctx: ClinicActorContext,
    actor: AuthenticatedUser,
    tenantId: string,
  ): Promise<Prisma.WorkOrderWhereInput> {
    const connections = await this.prisma.labClinicConnection.findMany({
      where: {
        clinicTenantId: tenantId,
        clinicBranchId: ctx.branchId,
      },
      select: { id: true, labTenantId: true, labBranchId: true },
    });

    const connIds = connections.map((c) => c.id);
    const connectedLabTenantIds = Array.from(
      new Set(connections.map((c) => c.labTenantId).filter(Boolean)),
    );
    const labClinics = await this.prisma.labClinic.findMany({
      where: {
        moduleKey: 'LAB',
        OR: [
          ...(connIds.length > 0 ? [{ connectionId: { in: connIds } }] : []),
          { remoteTenantId: tenantId, remoteBranchId: ctx.branchId },
        ],
      },
      select: { id: true },
    });
    const labClinicIds = labClinics.map((lc) => lc.id);

    if (ctx.role === 'CLINIC_ADMIN') {
      const scopeBranches: Prisma.WorkOrderWhereInput[] = [
        { sourceClinicTenantId: tenantId, sourceClinicBranchId: ctx.branchId },
      ];
      if (labClinicIds.length > 0) {
        scopeBranches.push({ doctor: { clinicId: { in: labClinicIds } } });
      }
      return {
        moduleKey: 'LAB',
        OR: scopeBranches,
      };
    }

    // CLINIC_DOCTOR: strictly orders assigned to this doctor (matching externalId or integrated email)
    const doctorMatchers: Prisma.DoctorWhereInput[] = [{ externalId: actor.id }];
    if (ctx.email) {
      doctorMatchers.push({
        type: DoctorType.INTEGRATED,
        email: { equals: ctx.email, mode: 'insensitive' },
      });
    }

    const originScopes: Prisma.WorkOrderWhereInput[] = [
      { sourceClinicTenantId: tenantId, sourceClinicBranchId: ctx.branchId },
    ];
    if (labClinicIds.length > 0) {
      originScopes.push({ doctor: { clinicId: { in: labClinicIds } } });
    }
    if (connectedLabTenantIds.length > 0) {
      originScopes.push({ tenantId: { in: connectedLabTenantIds } });
    }
    if (ctx.email) {
      originScopes.push({
        tenantId,
        doctor: {
          type: DoctorType.INTEGRATED,
          email: { equals: ctx.email, mode: 'insensitive' },
        },
      });
    }

    return {
      moduleKey: 'LAB',
      AND: [
        { doctor: { OR: doctorMatchers } },
        { OR: originScopes },
      ],
    };
  }

  /**
   * Format a doctor display name cleanly without duplicating the "Dr." prefix.
   */
  private formatDoctorTitleName(rawName?: string | null): string {
    const cleaned = (rawName || '').trim().replace(/^(?:dr\.?\s*)+/i, '');
    return cleaned ? `Dr. ${cleaned}` : 'Doctor';
  }

  /**
   * Parse clinical notes written by completeExternalVerification from ProcessActivityLog.notes.
   */
  private parseExternalVerificationLogNotes(rawNotes?: string | null): string | null {
    if (!rawNotes) return null;
    const match = rawNotes.match(
      /with result:\s*(?:SUCCESS|FAILURE)\.(?:\s*Notes:\s*([\s\S]*))?$/i,
    );
    if (match) {
      const extracted = match[1]?.trim();
      return extracted || null;
    }
    return rawNotes.trim() || null;
  }

  /**
   * Reconstruct chronological attempt-by-attempt audit history for an External Verification
   * process step from persistent ProcessActivityLog records (preserving all attempts across
   * Rework and Repetition resets).
   */
  private buildExternalVerificationAuditHistory(proc: any) {
    type AuditAttempt = {
      attemptNumber: number;
      status: 'IN_PROGRESS' | 'SUBMITTED' | 'FAILED' | 'COMPLETED';
      startedAt: string | null;
      startedByName: string | null;
      endedAt: string | null;
      outcome: 'SUCCESS' | 'FAILURE' | null;
      notes: string | null;
      completedByName: string | null;
      resetType: 'REWORK' | 'REPETITION' | null;
      resetAt: string | null;
      resetByName: string | null;
      resetNotes: string | null;
      approvedAt: string | null;
      approvedByName: string | null;
      isLatest: boolean;
    };

    const logs = Array.isArray(proc.activityLogs)
      ? [...proc.activityLogs].sort(
          (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime(),
        )
      : [];

    const attempts: AuditAttempt[] = [];
    let currentAttempt: AuditAttempt | null = null;

    for (const log of logs) {
      const ts = log.timestamp ? new Date(log.timestamp).toISOString() : null;
      const actorName = log.user?.name || null;

      if (log.action === 'START') {
        if (currentAttempt && (currentAttempt.endedAt || currentAttempt.resetAt)) {
          attempts.push(currentAttempt);
          currentAttempt = null;
        }
        if (!currentAttempt) {
          currentAttempt = {
            attemptNumber: attempts.length + 1,
            status: 'IN_PROGRESS',
            startedAt: ts,
            startedByName: actorName || proc.doctor?.name || null,
            endedAt: null,
            outcome: null,
            notes: null,
            completedByName: null,
            resetType: null,
            resetAt: null,
            resetByName: null,
            resetNotes: null,
            approvedAt: null,
            approvedByName: null,
            isLatest: false,
          };
        } else {
          if (!currentAttempt.startedAt) {
            currentAttempt.startedAt = ts;
          }
          if (!currentAttempt.startedByName) {
            currentAttempt.startedByName = actorName || proc.doctor?.name || null;
          }
        }
      } else if (
        log.action === 'EXTERNAL_VERIFICATION_SUCCESS' ||
        log.action === 'EXTERNAL_VERIFICATION_FAILURE'
      ) {
        const outcome: 'SUCCESS' | 'FAILURE' =
          log.action === 'EXTERNAL_VERIFICATION_FAILURE' ? 'FAILURE' : 'SUCCESS';
        if (!currentAttempt) {
          currentAttempt = {
            attemptNumber: attempts.length + 1,
            status: outcome === 'FAILURE' ? 'FAILED' : 'SUBMITTED',
            startedAt: null,
            startedByName: actorName || proc.doctor?.name || null,
            endedAt: ts,
            outcome,
            notes: this.parseExternalVerificationLogNotes(log.notes),
            completedByName: actorName,
            resetType: null,
            resetAt: null,
            resetByName: null,
            resetNotes: null,
            approvedAt: null,
            approvedByName: null,
            isLatest: false,
          };
        } else {
          currentAttempt.endedAt = ts;
          currentAttempt.outcome = outcome;
          currentAttempt.notes = this.parseExternalVerificationLogNotes(log.notes);
          currentAttempt.completedByName =
            actorName || currentAttempt.completedByName;
          currentAttempt.status = outcome === 'FAILURE' ? 'FAILED' : 'SUBMITTED';
        }
      } else if (log.action === 'VERIFICATION_APPROVED') {
        if (currentAttempt) {
          currentAttempt.status = 'COMPLETED';
          currentAttempt.approvedAt = ts;
          currentAttempt.approvedByName = actorName;
          if (!currentAttempt.outcome) {
            currentAttempt.outcome = 'SUCCESS';
          }
          if (!currentAttempt.endedAt) {
            currentAttempt.endedAt = ts;
          }
        }
      } else if (
        log.action === 'VERIFICATION_RESET' ||
        log.action === 'REPETITION_RESET'
      ) {
        if (currentAttempt) {
          currentAttempt.resetType =
            log.action === 'REPETITION_RESET' ? 'REPETITION' : 'REWORK';
          currentAttempt.resetAt = ts;
          currentAttempt.resetByName = actorName;
          currentAttempt.resetNotes = log.notes?.trim() || null;
          attempts.push(currentAttempt);
          currentAttempt = null;
        }
      }
    }

    if (currentAttempt) {
      if (proc.status === ProcessStatus.COMPLETED) {
        currentAttempt.status = 'COMPLETED';
        if (!currentAttempt.endedAt && proc.endedAt) {
          currentAttempt.endedAt = new Date(proc.endedAt).toISOString();
        }
      }
      if (!currentAttempt.startedAt && proc.startedAt) {
        currentAttempt.startedAt = new Date(proc.startedAt).toISOString();
      }
      if (!currentAttempt.endedAt && proc.externalCompletedAt) {
        currentAttempt.endedAt = new Date(proc.externalCompletedAt).toISOString();
      }
      if (!currentAttempt.outcome && proc.externalResult) {
        currentAttempt.outcome =
          proc.externalResult === ExternalVerificationResult.FAILURE
            ? 'FAILURE'
            : 'SUCCESS';
      }
      if (!currentAttempt.notes && proc.externalNotes) {
        currentAttempt.notes = proc.externalNotes;
      }
      if (!currentAttempt.completedByName && proc.externalCompletedBy?.name) {
        currentAttempt.completedByName = proc.externalCompletedBy.name;
      }
      attempts.push(currentAttempt);
    }

    // Legacy fallback if no activityLogs exist yet on an active/completed step
    if (
      attempts.length === 0 &&
      (proc.startedAt || proc.externalCompletedAt || proc.endedAt)
    ) {
      const fallbackOutcome: 'SUCCESS' | 'FAILURE' | null = proc.externalResult
        ? proc.externalResult === ExternalVerificationResult.FAILURE
          ? 'FAILURE'
          : 'SUCCESS'
        : proc.status === ProcessStatus.COMPLETED
        ? 'SUCCESS'
        : null;

      attempts.push({
        attemptNumber: 1,
        status:
          proc.status === ProcessStatus.COMPLETED
            ? 'COMPLETED'
            : fallbackOutcome === 'FAILURE' || proc.status === ProcessStatus.FAILED
            ? 'FAILED'
            : proc.externalCompletedAt
            ? 'SUBMITTED'
            : 'IN_PROGRESS',
        startedAt: proc.startedAt ? new Date(proc.startedAt).toISOString() : null,
        startedByName: proc.doctor?.name || proc.externalCompletedBy?.name || null,
        endedAt: proc.externalCompletedAt
          ? new Date(proc.externalCompletedAt).toISOString()
          : proc.endedAt
          ? new Date(proc.endedAt).toISOString()
          : null,
        outcome: fallbackOutcome,
        notes: proc.externalNotes || null,
        completedByName: proc.externalCompletedBy?.name || null,
        resetType: null,
        resetAt: null,
        resetByName: null,
        resetNotes: null,
        approvedAt:
          proc.status === ProcessStatus.COMPLETED && proc.endedAt
            ? new Date(proc.endedAt).toISOString()
            : null,
        approvedByName: null,
        isLatest: true,
      });
    }

    if (attempts.length > 0) {
      attempts.forEach((att, index) => {
        att.attemptNumber = index + 1;
        att.isLatest = index === attempts.length - 1;
      });
    }

    return attempts;
  }

  /**
   * Shape WorkOrder payload for Clinic consumers, redacting all payment details for Clinic Doctors.
   */
  private formatWorkOrderForClinic(
    wo: any,
    options: { hidePayments: boolean; currentUserId: string; currentUserEmail: string | null },
  ) {
    const labSettings = (wo.tenant?.settings as Record<string, any> | null) || {};
    const currency = labSettings.currency || 'MXN';
    const sortedProcs = Array.isArray(wo.processes)
      ? [...wo.processes].sort((a, b) => a.sequence - b.sequence)
      : [];

    const activeExtVerif = sortedProcs.find(
      (p: any) =>
        p.processType === ProcessType.EXTERNAL_VERIFICATION &&
        p.status !== ProcessStatus.COMPLETED,
    );

    const priorStepsDone = activeExtVerif
      ? sortedProcs
          .filter((p: any) => p.sequence < activeExtVerif.sequence)
          .every((p: any) => p.status === ProcessStatus.COMPLETED)
      : false;

    const woReadyForExtVerif =
      wo.status !== WorkOrderStatus.CREATED &&
      wo.status !== WorkOrderStatus.CANCELLED &&
      wo.status !== WorkOrderStatus.COMPLETED;

    const isActiveExtDoctorAssigned = activeExtVerif
      ? this.isActorAssignedDoctor(
          { id: options.currentUserId } as AuthenticatedUser,
          options.currentUserEmail,
          activeExtVerif.doctor ? { doctor: activeExtVerif.doctor } : wo,
        )
      : false;

    const canDoctorActOnExtVerif = Boolean(
      options.hidePayments &&
        isActiveExtDoctorAssigned &&
        activeExtVerif &&
        priorStepsDone &&
        woReadyForExtVerif &&
        !activeExtVerif.externalCompletedAt &&
        (activeExtVerif.status === ProcessStatus.NOT_STARTED ||
          activeExtVerif.status === ProcessStatus.IN_PROGRESS),
    );

    const woSource: 'CREATED_FROM_CLINIC' | 'ASSIGNED_FROM_LAB' =
      wo.sourceClinicTenantId || wo.sourceConnectionId
        ? 'CREATED_FROM_CLINIC'
        : 'ASSIGNED_FROM_LAB';
    const woType: 'LOCAL' | 'INTEGRATED' =
      woSource === 'CREATED_FROM_CLINIC' ? 'LOCAL' : 'INTEGRATED';

    const base: any = {
      id: wo.id,
      tenantId: wo.tenantId,
      branchId: wo.branchId,
      folioNumber: wo.folioNumber,
      fileNumber: wo.fileNumber || null,
      boxNumber: wo.boxNumber || null,
      patient: wo.patient || null,
      doctorId: wo.doctorId,
      prosthesisTypeId: wo.prosthesisTypeId,
      specification: wo.specification,
      color: wo.color,
      notes: wo.notes || null,
      deliveryDate: wo.deliveryDate || null,
      status: wo.status,
      completedAt: wo.completedAt || null,
      repetitionCount: wo.repetitionCount || 0,
      repetitionActive: Boolean(wo.repetitionActive),
      sourceConnectionId: wo.sourceConnectionId || null,
      sourceClinicTenantId: wo.sourceClinicTenantId || null,
      sourceClinicBranchId: wo.sourceClinicBranchId || null,
      woSource,
      woType,
      createdAt: wo.createdAt,
      updatedAt: wo.updatedAt,
      lab: {
        tenantId: wo.tenant?.id || wo.tenantId,
        tenantName: wo.tenant?.name || null,
        branchId: wo.branch?.id || wo.branchId,
        branchName: wo.branch?.name || null,
        branchCode: wo.branch?.code || null,
      },
      doctor: wo.doctor
        ? {
            id: wo.doctor.id,
            name: wo.doctor.name,
            clinicName: wo.doctor.clinicName || null,
            email: wo.doctor.email || null,
            phone: wo.doctor.phone || null,
            type: wo.doctor.type,
            externalId: wo.doctor.externalId || null,
          }
        : null,
      prosthesisType: wo.prosthesisType
        ? {
            id: wo.prosthesisType.id,
            name: wo.prosthesisType.name,
            ...(options.hidePayments
              ? {}
              : { price: Number(wo.prosthesisType.price || 0) }),
          }
        : null,
      processes: sortedProcs.map((p: any) => {
        const isStepAssigned =
          p.processType === ProcessType.EXTERNAL_VERIFICATION &&
          this.isActorAssignedDoctor(
            { id: options.currentUserId } as AuthenticatedUser,
            options.currentUserEmail,
            p.doctor ? { doctor: p.doctor } : wo,
          );
        const priorIncompleteSteps = sortedProcs.filter(
          (prev: any) =>
            prev.sequence < p.sequence && prev.status !== ProcessStatus.COMPLETED,
        );
        const isStepPriorDone = priorIncompleteSteps.length === 0;
        const isReadyForDoctorAction = woReadyForExtVerif && isStepPriorDone;

        const canDoctorStart = Boolean(
          options.hidePayments &&
            isStepAssigned &&
            activeExtVerif &&
            p.id === activeExtVerif.id &&
            isReadyForDoctorAction &&
            !p.externalCompletedAt &&
            p.status === ProcessStatus.NOT_STARTED,
        );
        const canDoctorEnd = Boolean(
          options.hidePayments &&
            isStepAssigned &&
            activeExtVerif &&
            p.id === activeExtVerif.id &&
            isReadyForDoctorAction &&
            !p.externalCompletedAt &&
            p.status === ProcessStatus.IN_PROGRESS,
        );
        const awaitingPriorSteps = Boolean(
          options.hidePayments &&
            isStepAssigned &&
            p.processType === ProcessType.EXTERNAL_VERIFICATION &&
            !p.externalCompletedAt &&
            p.status === ProcessStatus.NOT_STARTED &&
            (!isStepPriorDone || wo.status === WorkOrderStatus.CREATED),
        );
        const blockingProcessNames = priorIncompleteSteps.map(
          (prev: any) => prev.processName,
        );
        const auditHistory =
          options.hidePayments &&
          isStepAssigned &&
          p.processType === ProcessType.EXTERNAL_VERIFICATION
            ? this.buildExternalVerificationAuditHistory(p)
            : undefined;

        return {
          id: p.id,
          processName: p.processName,
          processType: p.processType,
          sequence: p.sequence,
          isVerification: Boolean(p.isVerification),
          status: p.status,
          startedAt: p.startedAt || null,
          endedAt: p.endedAt || null,
          totalActiveDuration: p.totalActiveDuration || 0,
          reworkCount: p.reworkCount || 0,
          reworkActive: Boolean(p.reworkActive),
          repetitionCount: p.repetitionCount || 0,
          repetitionActive: Boolean(p.repetitionActive),
          externalResult: p.externalResult || null,
          externalNotes: p.externalNotes || null,
          externalCompletedAt: p.externalCompletedAt || null,
          externalCompletedBy: p.externalCompletedBy || null,
          technician: p.technician ? { id: p.technician.id, name: p.technician.name } : null,
          doctor: p.doctor ? { id: p.doctor.id, name: p.doctor.name } : null,
          isAssignedToCurrentDoctor: isStepAssigned,
          canDoctorStart,
          canDoctorEnd,
          awaitingPriorSteps,
          blockingProcessNames,
          ...(auditHistory !== undefined ? { auditHistory } : {}),
        };
      }),
      canDoctorActOnExtVerif,
      activeExternalVerificationProcessId: activeExtVerif?.id || null,
    };

    if (!options.hidePayments) {
      base.currency = currency;
      base.totalQuote = Number(wo.totalQuote || 0);
      base.paidAmount = Number(wo.paidAmount || 0);
      base.outstandingBalance = Number(wo.outstandingBalance || 0);
    }

    if (Array.isArray(wo.notesHistory)) {
      base.notesHistory = wo.notesHistory;
    }

    return base;
  }

  /**
   * Fetch active patients and active clinic doctors for a Clinic branch.
   */
  private async fetchClinicPatientsAndDoctors(
    tenantId: string,
    clinicBranchId: string,
  ) {
    const [patients, doctorUsers, clinicDoctorRecords] = await Promise.all([
      this.prisma.patient.findMany({
        where: {
          tenantId,
          branchId: clinicBranchId,
          status: PatientStatus.ACTIVE,
        },
        orderBy: [{ firstName: 'asc' }, { fatherLastName: 'asc' }],
        select: {
          id: true,
          recordNumber: true,
          firstName: true,
          fatherLastName: true,
          motherLastName: true,
          phoneCountryCode: true,
          phoneNumber: true,
        },
      }),
      this.prisma.user.findMany({
        where: {
          status: UserStatus.ACTIVE,
          memberships: {
            some: { tenantId, status: UserStatus.ACTIVE },
          },
          moduleAccess: {
            some: { tenantId, moduleKey: 'CLINIC', isActive: true },
          },
          userRoles: {
            some: {
              tenantId,
              role: { slug: { in: ['clinic-doctor', 'clinic_doctor', 'doctor'] } },
              OR: [
                { branchId: clinicBranchId },
                {
                  branchId: null,
                  user: { userBranches: { some: { branchId: clinicBranchId } } },
                },
              ],
            },
          },
        },
        orderBy: { name: 'asc' },
        select: {
          id: true,
          name: true,
          email: true,
          phone: true,
        },
      }),
      this.prisma.doctor.findMany({
        where: {
          tenantId,
          branchId: clinicBranchId,
          moduleKey: 'CLINIC',
          isActive: true,
        },
        select: {
          email: true,
          specialization: true,
        },
      }),
    ]);

    const specByEmail = new Map<string, string | null>();
    for (const d of clinicDoctorRecords) {
      if (d.email) {
        specByEmail.set(d.email.trim().toLowerCase(), d.specialization || null);
      }
    }

    return {
      patients: patients.map((p) => ({
        id: p.id,
        recordNumber: p.recordNumber,
        fullName: this.formatPatientFullName(p),
        phone: p.phoneNumber
          ? `${p.phoneCountryCode || '+52'} ${p.phoneNumber}`
          : null,
      })),
      doctors: doctorUsers.map((u) => ({
        id: u.id,
        name: u.name,
        email: u.email,
        phone: u.phone || null,
        specialization: u.email
          ? specByEmail.get(u.email.trim().toLowerCase()) || null
          : null,
      })),
    };
  }

  /**
   * Initialize Create Work Order popup options (connected dental labs + clinic patients & doctors).
   */
  async getCreateInit(tenantId: string, actor: AuthenticatedUser) {
    const clinicBranchId = await this.connectionsService.assertStrictBranchAdmin(
      actor,
      tenantId,
      ConnectionSide.CLINIC,
    );

    const [rawLabs, activeConnections, clinicOptions] = await Promise.all([
      this.prisma.clinicLab.findMany({
        where: {
          tenantId,
          branchId: clinicBranchId,
          moduleKey: 'CLINIC',
          connectionStatus: LabClinicConnectionStatus.CONNECTED,
          isActive: true,
        },
        orderBy: { name: 'asc' },
      }),
      this.prisma.labClinicConnection.findMany({
        where: {
          clinicTenantId: tenantId,
          clinicBranchId,
          status: LabClinicConnectionStatus.CONNECTED,
        },
        include: {
          labTenant: { select: { name: true } },
          labBranch: { select: { name: true, code: true } },
        },
      }),
      this.fetchClinicPatientsAndDoctors(tenantId, clinicBranchId),
    ]);

    const connById = new Map(activeConnections.map((c) => [c.id, c]));
    const connByLabBranchId = new Map(
      activeConnections.map((c) => [c.labBranchId, c]),
    );

    const labs = rawLabs
      .map((lab) => {
        const conn =
          (lab.connectionId ? connById.get(lab.connectionId) : undefined) ||
          (lab.remoteBranchId ? connByLabBranchId.get(lab.remoteBranchId) : undefined);
        if (!conn) return null;

        return {
          id: lab.id,
          name: lab.name,
          partnerCode: lab.partnerCode || null,
          isSameTenant: Boolean(lab.isSameTenant),
          labTenantName: conn.labTenant?.name || null,
          labBranchName: conn.labBranch?.name || null,
          labBranchCode: conn.labBranch?.code || null,
        };
      })
      .filter((item): item is NonNullable<typeof item> => Boolean(item));

    return {
      labs,
      patients: clinicOptions.patients,
      doctors: clinicOptions.doctors,
    };
  }

  /**
   * Preload data for the Clinic -> Connected Lab Create WO popup (Clinic Admin only).
   */
  async getCreateContext(
    clinicLabId: string,
    tenantId: string,
    actor: AuthenticatedUser,
  ) {
    const clinicBranchId = await this.connectionsService.assertStrictBranchAdmin(
      actor,
      tenantId,
      ConnectionSide.CLINIC,
    );

    const { clinicLab, connection, labClinic } = await this.resolveConnectedLabContext(
      clinicLabId,
      tenantId,
      clinicBranchId,
    );

    const [folioNumber, assignedProstheses, clinicOptions] = await Promise.all([
      generateFolioNumber(this.prisma, connection.labTenantId, connection.labBranchId),
      this.prisma.labClinicProsthesis.findMany({
        where: {
          labClinicId: labClinic.id,
          isActive: true,
        },
        include: {
          prosthesisType: {
            select: {
              id: true,
              name: true,
              description: true,
            },
          },
        },
        orderBy: {
          prosthesisType: { name: 'asc' },
        },
      }),
      this.fetchClinicPatientsAndDoctors(tenantId, clinicBranchId),
    ]);

    const labSettings =
      (connection.labTenant?.settings as Record<string, any> | null) || {};

    return {
      lab: {
        clinicLabId: clinicLab.id,
        name: clinicLab.name,
        labTenantId: connection.labTenantId,
        labTenantName: connection.labTenant?.name || null,
        labBranchId: connection.labBranchId,
        labBranchName: connection.labBranch?.name || null,
        currency: labSettings.currency || 'MXN',
      },
      folioNumber,
      prosthesisTypes: assignedProstheses.map((a) => ({
        id: a.prosthesisType.id,
        name: a.prosthesisType.name,
        description: a.prosthesisType.description || null,
        price: Number(a.price || 0),
      })),
      patients: clinicOptions.patients,
      doctors: clinicOptions.doctors,
    };
  }

  /**
   * Create a Work Order under the connected Lab from the Clinic module.
   * Automatically validates/provisions the selected Clinic Doctor as an INTEGRATED doctor in the Lab.
   */
  async createWorkOrder(
    dto: CreateClinicWorkOrderDto,
    tenantId: string,
    actor: AuthenticatedUser,
  ) {
    const clinicBranchId = await this.connectionsService.assertStrictBranchAdmin(
      actor,
      tenantId,
      ConnectionSide.CLINIC,
    );

    const { clinicLab, connection, labClinic } = await this.resolveConnectedLabContext(
      dto.clinicLabId,
      tenantId,
      clinicBranchId,
    );

    const [assignedProsthesis, patient, doctorUser, clinicBranch] = await Promise.all([
      this.prisma.labClinicProsthesis.findFirst({
        where: {
          labClinicId: labClinic.id,
          prosthesisTypeId: dto.prosthesisTypeId,
          isActive: true,
        },
        include: {
          prosthesisType: { select: { id: true, name: true } },
        },
      }),
      this.prisma.patient.findFirst({
        where: {
          id: dto.patientId,
          tenantId,
          branchId: clinicBranchId,
          status: PatientStatus.ACTIVE,
        },
      }),
      this.prisma.user.findFirst({
        where: {
          id: dto.doctorId,
          status: UserStatus.ACTIVE,
          memberships: {
            some: { tenantId, status: UserStatus.ACTIVE },
          },
          moduleAccess: {
            some: { tenantId, moduleKey: 'CLINIC', isActive: true },
          },
          userRoles: {
            some: {
              tenantId,
              role: { slug: { in: ['clinic-doctor', 'clinic_doctor', 'doctor'] } },
              OR: [
                { branchId: clinicBranchId },
                {
                  branchId: null,
                  user: { userBranches: { some: { branchId: clinicBranchId } } },
                },
              ],
            },
          },
        },
        select: {
          id: true,
          name: true,
          email: true,
          phone: true,
          colorCode: true,
        },
      }),
      this.prisma.branch.findUnique({
        where: { id: clinicBranchId },
        select: { id: true, name: true },
      }),
    ]);

    if (!assignedProsthesis) {
      throw new BadRequestException(
        'Selected prosthesis type is not assigned to your clinic by this dental lab.',
      );
    }

    if (!patient) {
      throw new NotFoundException('Selected clinic patient was not found or is inactive.');
    }

    if (!doctorUser) {
      throw new NotFoundException('Selected clinic doctor was not found or is inactive.');
    }

    const clinicDoctorMeta = doctorUser.email
      ? await this.prisma.doctor.findFirst({
          where: {
            tenantId,
            branchId: clinicBranchId,
            moduleKey: 'CLINIC',
            email: { equals: doctorUser.email, mode: 'insensitive' },
          },
          select: {
            address: true,
            specialization: true,
            qualification: true,
            colorCode: true,
          },
        })
      : null;

    let deliveryDate: Date | null = null;
    if (dto.deliveryDate?.trim()) {
      deliveryDate = parseCalendarDate(dto.deliveryDate.trim());
      if (isNaN(deliveryDate.getTime())) {
        throw new BadRequestException('Delivery date is invalid.');
      }
    }

    const cleanColor = dto.color.trim();
    const cleanSpecification = dto.specification.trim();
    const cleanNotes = dto.notes?.trim() || null;
    const patientFullName = this.formatPatientFullName(patient);
    const assignedPrice = Number(assignedProsthesis.price || 0);
    const clinicDisplayName = clinicBranch?.name || clinicLab.name;

    const txResult = await this.prisma.$transaction(async (tx) => {
      // 1. Doctor Validation: Check whether selected Clinic Doctor already exists in the Lab
      let labDoctor =
        (await tx.doctor.findFirst({
          where: {
            tenantId: connection.labTenantId,
            branchId: connection.labBranchId,
            moduleKey: 'LAB',
            externalId: doctorUser.id,
            clinicId: labClinic.id,
          },
        })) ||
        (await tx.doctor.findFirst({
          where: {
            tenantId: connection.labTenantId,
            branchId: connection.labBranchId,
            moduleKey: 'LAB',
            externalId: doctorUser.id,
          },
        })) ||
        (doctorUser.email
          ? await tx.doctor.findFirst({
              where: {
                tenantId: connection.labTenantId,
                branchId: connection.labBranchId,
                moduleKey: 'LAB',
                email: { equals: doctorUser.email, mode: 'insensitive' },
              },
            })
          : null);

      let autoCreatedDoctor = false;

      if (labDoctor) {
        labDoctor = await tx.doctor.update({
          where: { id: labDoctor.id },
          data: {
            type: DoctorType.INTEGRATED,
            externalId: doctorUser.id,
            clinicId: labClinic.id,
            isActive: true,
            name: doctorUser.name,
            clinicName: clinicDisplayName,
            email: doctorUser.email,
            phone: doctorUser.phone || labDoctor.phone,
            specialization:
              clinicDoctorMeta?.specialization ?? labDoctor.specialization,
          },
        });
      } else {
        autoCreatedDoctor = true;
        labDoctor = await tx.doctor.create({
          data: {
            tenantId: connection.labTenantId,
            branchId: connection.labBranchId,
            moduleKey: 'LAB',
            name: doctorUser.name,
            clinicName: clinicDisplayName,
            email: doctorUser.email,
            phone: doctorUser.phone || null,
            address: clinicDoctorMeta?.address || null,
            specialization: clinicDoctorMeta?.specialization || null,
            qualification: clinicDoctorMeta?.qualification || null,
            colorCode: clinicDoctorMeta?.colorCode || doctorUser.colorCode || null,
            type: DoctorType.INTEGRATED,
            clinicId: labClinic.id,
            externalId: doctorUser.id,
            isActive: true,
          },
        });
      }

      // 2. Generate collision-safe sequential Folio Number under the target Lab branch
      let wo: any = null;
      for (let attempt = 0; attempt < 3; attempt++) {
        const folioNumber = await generateFolioNumber(
          tx as unknown as PrismaService,
          connection.labTenantId,
          connection.labBranchId,
        );

        try {
          wo = await tx.workOrder.create({
            data: {
              tenantId: connection.labTenantId,
              branchId: connection.labBranchId,
              moduleKey: 'LAB',
              folioNumber,
              fileNumber: patient.recordNumber,
              patient: patientFullName,
              doctorId: labDoctor.id,
              prosthesisTypeId: dto.prosthesisTypeId,
              specification: cleanSpecification,
              color: cleanColor,
              notes: cleanNotes,
              deliveryDate,
              totalQuote: assignedPrice,
              initialPayment: 0,
              paymentReferenceNumbers: [],
              status: WorkOrderStatus.CREATED,
              createdById: actor.id,
              sourceConnectionId: connection.id,
              sourceClinicTenantId: tenantId,
              sourceClinicBranchId: clinicBranchId,
              sourcePatientId: patient.id,
            },
          });
          break;
        } catch (err) {
          const isFolioUniqueConflict =
            err instanceof Prisma.PrismaClientKnownRequestError &&
            err.code === 'P2002';
          if (isFolioUniqueConflict && attempt < 2) {
            continue;
          }
          throw err;
        }
      }

      if (cleanNotes) {
        await tx.workOrderNote.create({
          data: {
            workOrderId: wo.id,
            userId: actor.id,
            note: cleanNotes,
          },
        });
      }

      await this.workOrdersService.populateDefaultProcessesFromRecipe(
        tx,
        connection.labTenantId,
        connection.labBranchId,
        wo.id,
        dto.prosthesisTypeId,
        labDoctor.id,
      );

      await syncWorkOrderFinancials(tx, wo.id);

      await Promise.all([
        tx.auditLog.create({
          data: {
            tenantId,
            branchId: clinicBranchId,
            moduleKey: 'CLINIC',
            userId: actor.id,
            action: 'CREATE_CLINIC_WORK_ORDER',
            resourceType: 'WORK_ORDER',
            resourceId: wo.id,
            newValues: {
              folioNumber: wo.folioNumber,
              labTenantId: connection.labTenantId,
              labBranchId: connection.labBranchId,
              prosthesisTypeId: dto.prosthesisTypeId,
              patient: patientFullName,
              doctorName: doctorUser.name,
              autoCreatedIntegratedDoctor: autoCreatedDoctor,
              totalQuote: assignedPrice,
            },
          },
        }),
        tx.auditLog.create({
          data: {
            tenantId: connection.labTenantId,
            branchId: connection.labBranchId,
            moduleKey: 'LAB',
            userId: actor.id,
            action: 'CREATE_FROM_CONNECTED_CLINIC',
            resourceType: 'WORK_ORDER',
            resourceId: wo.id,
            newValues: {
              folioNumber: wo.folioNumber,
              clinicName: clinicDisplayName,
              doctorId: labDoctor.id,
              doctorType: DoctorType.INTEGRATED,
              autoCreatedDoctor,
              status: WorkOrderStatus.CREATED,
            },
          },
        }),
      ]);

      return { wo, labDoctor, autoCreatedDoctor };
    });

    // Notify active Lab Admins of the target Lab branch
    try {
      const labAdmins = await this.connectionsService.findActiveBranchAdmins(
        connection.labTenantId,
        connection.labBranchId,
        ConnectionSide.LAB,
      );

      await Promise.all(
        labAdmins.map((admin) =>
          this.notificationsService.create({
            tenantId: connection.labTenantId,
            userId: admin.id,
            moduleKey: 'LAB',
            type: 'WORK_ORDER',
            title: 'New Clinic Work Order',
            body: `${clinicDisplayName} created Work Order "${txResult.wo.folioNumber}" for Dr. ${doctorUser.name}.`,
            data: {
              templateKey: 'NEW_CLINIC_WORK_ORDER',
              workOrderId: txResult.wo.id,
              folioNumber: txResult.wo.folioNumber,
              clinicName: clinicDisplayName,
              doctorName: doctorUser.name,
              targetModule: 'LAB',
            },
          }),
        ),
      );
    } catch (err) {
      this.logger.warn(
        `Failed to notify Lab Admins for new Clinic WO: ${(err as any)?.message || err}`,
      );
    }

    try {
      this.notificationsGateway.sendToTenant(
        connection.labTenantId,
        'work_order:created',
        {
          workOrderId: txResult.wo.id,
          folioNumber: txResult.wo.folioNumber,
          status: WorkOrderStatus.CREATED,
        },
      );
      if (connection.labTenantId !== tenantId) {
        this.notificationsGateway.sendToTenant(tenantId, 'work_order:created', {
          workOrderId: txResult.wo.id,
          folioNumber: txResult.wo.folioNumber,
          status: WorkOrderStatus.CREATED,
        });
      }
    } catch (err) {
      this.logger.warn(
        `Failed to broadcast Clinic WO creation: ${(err as any)?.message || err}`,
      );
    }

    this.logger.log(
      `Clinic WO ${txResult.wo.folioNumber} created under Lab branch ${connection.labBranchId} (autoCreatedDoctor=${txResult.autoCreatedDoctor})`,
    );

    return this.findOne(txResult.wo.id, tenantId, actor);
  }

  /**
   * Shared Prisma include for Clinic Work Order list and detail queries so doctor matching
   * fields (email, type, externalId) stay consistent across both endpoints.
   */
  private readonly clinicWorkOrderInclude = {
    tenant: { select: { id: true, name: true, settings: true } },
    branch: { select: { id: true, name: true, code: true } },
    doctor: {
      select: {
        id: true,
        name: true,
        clinicName: true,
        email: true,
        phone: true,
        type: true,
        externalId: true,
      },
    },
    prosthesisType: { select: { id: true, name: true, price: true } },
    processes: {
      orderBy: { sequence: 'asc' as const },
      include: {
        technician: { select: { id: true, name: true } },
        doctor: {
          select: {
            id: true,
            name: true,
            email: true,
            type: true,
            externalId: true,
          },
        },
        externalCompletedBy: { select: { id: true, name: true } },
      },
    },
  };

  /**
   * List Lab Work Orders scoped to the Clinic Admin's branch or assigned Clinic Doctor.
   */
  async findAll(
    tenantId: string,
    actor: AuthenticatedUser,
    query: QueryClinicWorkOrdersDto,
  ) {
    const ctx = await this.resolveClinicActorContext(actor, tenantId);
    const hidePayments = ctx.role === 'CLINIC_DOCTOR';
    const baseWhere = await this.buildClinicWorkOrderWhere(ctx, actor, tenantId);

    const statsConditions: Prisma.WorkOrderWhereInput[] = [baseWhere];
    const typeFilter =
      query.woType && query.woType !== 'ALL' ? query.woType : query.source;

    if (typeFilter === 'CREATED_FROM_CLINIC' || typeFilter === 'LOCAL') {
      statsConditions.push({
        OR: [
          { sourceClinicTenantId: { not: null } },
          { sourceConnectionId: { not: null } },
        ],
      });
    } else if (typeFilter === 'ASSIGNED_FROM_LAB' || typeFilter === 'INTEGRATED') {
      statsConditions.push({
        sourceClinicTenantId: null,
        sourceConnectionId: null,
      });
    }

    const statsBaseWhere: Prisma.WorkOrderWhereInput =
      statsConditions.length === 1 ? baseWhere : { AND: statsConditions };

    const whereConditions: Prisma.WorkOrderWhereInput[] = [...statsConditions];

    if (query.status && query.status !== 'ALL') {
      whereConditions.push({ status: query.status as WorkOrderStatus });
    }

    if (
      query.pendingVerificationOnly === true ||
      query.pendingVerificationOnly === 'true'
    ) {
      whereConditions.push({
        status: WorkOrderStatus.EXTERNAL_VERIFICATION,
        processes: {
          some: {
            processType: ProcessType.EXTERNAL_VERIFICATION,
            externalCompletedAt: null,
            status: { in: [ProcessStatus.NOT_STARTED, ProcessStatus.IN_PROGRESS] },
          },
        },
      });
    }

    if (query.search && query.search.trim()) {
      const q = query.search.trim();
      whereConditions.push({
        OR: [
          { folioNumber: { contains: q, mode: 'insensitive' } },
          { patient: { contains: q, mode: 'insensitive' } },
          { fileNumber: { contains: q, mode: 'insensitive' } },
          { doctor: { name: { contains: q, mode: 'insensitive' } } },
          { prosthesisType: { name: { contains: q, mode: 'insensitive' } } },
        ],
      });
    }

    const where: Prisma.WorkOrderWhereInput =
      whereConditions.length === 1 ? whereConditions[0] : { AND: whereConditions };

    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 10));
    const skip = (page - 1) * limit;

    const [
      total,
      orders,
      kpiTotal,
      kpiPendingExtVerif,
      kpiInProgress,
      kpiCompleted,
    ] = await Promise.all([
      this.prisma.workOrder.count({ where }),
      this.prisma.workOrder.findMany({
        where,
        include: this.clinicWorkOrderInclude,
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      this.prisma.workOrder.count({ where: statsBaseWhere }),
      this.prisma.workOrder.count({
        where: {
          AND: [
            statsBaseWhere,
            {
              status: WorkOrderStatus.EXTERNAL_VERIFICATION,
              processes: {
                some: {
                  processType: ProcessType.EXTERNAL_VERIFICATION,
                  externalCompletedAt: null,
                  status: { in: [ProcessStatus.NOT_STARTED, ProcessStatus.IN_PROGRESS] },
                },
              },
            },
          ],
        },
      }),
      this.prisma.workOrder.count({
        where: {
          AND: [
            statsBaseWhere,
            {
              status: {
                in: [
                  WorkOrderStatus.ASSIGNED,
                  WorkOrderStatus.IN_PROGRESS,
                  WorkOrderStatus.INTERNAL_VERIFICATION,
                ],
              },
            },
          ],
        },
      }),
      this.prisma.workOrder.count({
        where: {
          AND: [
            statsBaseWhere,
            { status: WorkOrderStatus.COMPLETED },
          ],
        },
      }),
    ]);

    return {
      items: orders.map((wo) =>
        this.formatWorkOrderForClinic(wo, {
          hidePayments,
          currentUserId: actor.id,
          currentUserEmail: ctx.email,
        }),
      ),
      meta: {
        total,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
      stats: {
        total: kpiTotal,
        pendingExternalVerification: kpiPendingExtVerif,
        inProgress: kpiInProgress,
        completed: kpiCompleted,
      },
    };
  }

  /**
   * Fetch single Work Order details in the Clinic module (payment redacted for Clinic Doctors).
   */
  async findOne(id: string, tenantId: string, actor: AuthenticatedUser) {
    const ctx = await this.resolveClinicActorContext(actor, tenantId);
    const hidePayments = ctx.role === 'CLINIC_DOCTOR';
    const baseWhere = await this.buildClinicWorkOrderWhere(ctx, actor, tenantId);

    const wo = await this.prisma.workOrder.findFirst({
      where: {
        AND: [{ id }, baseWhere],
      },
      include: {
        ...this.clinicWorkOrderInclude,
        processes: {
          orderBy: { sequence: 'asc' as const },
          include: {
            ...this.clinicWorkOrderInclude.processes.include,
            activityLogs: {
              orderBy: { timestamp: 'asc' as const },
              include: {
                user: { select: { id: true, name: true } },
              },
            },
          },
        },
        notesHistory: {
          orderBy: { createdAt: 'desc' },
          include: {
            user: { select: { id: true, name: true } },
            doctor: { select: { id: true, name: true } },
          },
        },
      },
    });

    if (!wo) {
      throw new NotFoundException(`Work Order with ID "${id}" was not found.`);
    }

    return this.formatWorkOrderForClinic(wo, {
      hidePayments,
      currentUserId: actor.id,
      currentUserEmail: ctx.email,
    });
  }

  /**
   * External Doctor clicks "Start" on the External Verification step.
   */
  async startExternalVerification(
    workOrderId: string,
    processId: string,
    tenantId: string,
    actor: AuthenticatedUser,
  ) {
    const ctx = await this.resolveClinicActorContext(actor, tenantId);
    if (ctx.role !== 'CLINIC_DOCTOR') {
      throw new ForbiddenException(
        'Only the assigned External Doctor can start External Verification from the Clinic module.',
      );
    }

    const baseWhere = await this.buildClinicWorkOrderWhere(ctx, actor, tenantId);
    const wo = await this.prisma.workOrder.findFirst({
      where: { AND: [{ id: workOrderId }, baseWhere] },
      include: {
        doctor: true,
        processes: {
          include: { doctor: true },
          orderBy: { sequence: 'asc' },
        },
      },
    });

    if (!wo) {
      throw new NotFoundException(`Work Order with ID "${workOrderId}" was not found.`);
    }

    const currentProcess = wo.processes.find((p) => p.id === processId);
    if (!currentProcess) {
      throw new NotFoundException(`Process step "${processId}" not found.`);
    }

    if (currentProcess.processType !== ProcessType.EXTERNAL_VERIFICATION) {
      throw new BadRequestException('Selected process step is not an External Verification step.');
    }

    const stepDoctorCandidate = currentProcess.doctor
      ? { doctor: currentProcess.doctor }
      : wo;
    if (!this.isActorAssignedDoctor(actor, ctx.email, stepDoctorCandidate)) {
      throw new ForbiddenException('You are not the assigned external doctor for this process step.');
    }

    const assignedDoctorRecord = currentProcess.doctor || wo.doctor;
    if (assignedDoctorRecord?.type !== DoctorType.INTEGRATED) {
      throw new BadRequestException('External verification actions apply only to Integrated doctors.');
    }

    if (currentProcess.externalCompletedAt) {
      throw new BadRequestException('External verification has already been submitted for this step.');
    }

    if (wo.status === WorkOrderStatus.CREATED) {
      throw new BadRequestException(
        'Cannot start External Verification while the Work Order is still in Created status.',
      );
    }

    if (
      wo.status === WorkOrderStatus.CANCELLED ||
      wo.status === WorkOrderStatus.COMPLETED
    ) {
      throw new BadRequestException(
        `Cannot start External Verification because the Work Order is ${wo.status.toLowerCase()}.`,
      );
    }

    if (currentProcess.status === ProcessStatus.IN_PROGRESS) {
      return this.findOne(workOrderId, tenantId, actor);
    }

    if (currentProcess.status !== ProcessStatus.NOT_STARTED) {
      throw new BadRequestException(
        `Cannot start External Verification from status "${currentProcess.status}".`,
      );
    }

    const priorIncomplete = wo.processes.find(
      (p) => p.sequence < currentProcess.sequence && p.status !== ProcessStatus.COMPLETED,
    );
    if (priorIncomplete) {
      throw new BadRequestException(
        `Cannot start External Verification before prior step "${priorIncomplete.processName}" is completed.`,
      );
    }

    const now = new Date();

    await this.prisma.$transaction(async (tx) => {
      await tx.workOrderProcess.update({
        where: { id: processId },
        data: {
          status: ProcessStatus.IN_PROGRESS,
          startedAt: currentProcess.startedAt || now,
          lastPausedAt: null,
        },
      });

      await tx.workOrder.update({
        where: { id: workOrderId },
        data: { status: WorkOrderStatus.EXTERNAL_VERIFICATION },
      });

      await tx.processActivityLog.create({
        data: {
          workOrderProcessId: processId,
          userId: actor.id,
          action: 'START',
          notes: `External verification started by ${this.formatDoctorTitleName(actor.name || wo.doctor?.name)}.`,
          timestamp: now,
        },
      });

      await tx.workOrderRepetition.updateMany({
        where: {
          workOrderId,
          status: 'Not Started',
        },
        data: { status: 'In Progress' },
      });

      await tx.auditLog.create({
        data: {
          tenantId: wo.tenantId,
          branchId: wo.branchId,
          moduleKey: 'LAB',
          userId: actor.id,
          action: 'EXTERNAL_VERIFICATION_STARTED_BY_DOCTOR',
          resourceType: 'WORK_ORDER_PROCESS',
          resourceId: processId,
          newValues: {
            workOrderId,
            folioNumber: wo.folioNumber,
            status: ProcessStatus.IN_PROGRESS,
          },
        },
      });
    });

    try {
      this.notificationsGateway.sendToTenant(wo.tenantId, 'work_order:updated', {
        workOrderId,
        folioNumber: wo.folioNumber,
        status: WorkOrderStatus.EXTERNAL_VERIFICATION,
        processId,
        processStatus: ProcessStatus.IN_PROGRESS,
      });
      this.notificationsGateway.sendToTenant(wo.tenantId, 'work_order:process_updated', {
        workOrderId,
        folioNumber: wo.folioNumber,
        processId,
        processName: currentProcess.processName,
        processStatus: ProcessStatus.IN_PROGRESS,
        workOrderStatus: WorkOrderStatus.EXTERNAL_VERIFICATION,
      });
      if (wo.tenantId !== tenantId) {
        this.notificationsGateway.sendToTenant(tenantId, 'work_order:updated', {
          workOrderId,
          folioNumber: wo.folioNumber,
          status: WorkOrderStatus.EXTERNAL_VERIFICATION,
          processId,
          processStatus: ProcessStatus.IN_PROGRESS,
        });
      }
    } catch (err) {
      this.logger.warn(
        `Failed to broadcast external verification start: ${(err as any)?.message || err}`,
      );
    }

    return this.findOne(workOrderId, tenantId, actor);
  }

  /**
   * External Doctor clicks "End", selects Success or Failure (with mandatory Notes on Failure),
   * and notifies the Lab Admin for final review & approval/rework/repetition.
   */
  async completeExternalVerification(
    workOrderId: string,
    processId: string,
    dto: CompleteExternalVerificationDto,
    tenantId: string,
    actor: AuthenticatedUser,
  ) {
    const ctx = await this.resolveClinicActorContext(actor, tenantId);
    if (ctx.role !== 'CLINIC_DOCTOR') {
      throw new ForbiddenException(
        'Only the assigned External Doctor can complete External Verification from the Clinic module.',
      );
    }

    const cleanNotes = dto.notes?.trim() || '';
    if (dto.result === 'FAILURE' && !cleanNotes) {
      throw new BadRequestException(
        'Notes are mandatory when selecting Failure for External Verification.',
      );
    }

    const baseWhere = await this.buildClinicWorkOrderWhere(ctx, actor, tenantId);
    const wo = await this.prisma.workOrder.findFirst({
      where: { AND: [{ id: workOrderId }, baseWhere] },
      include: {
        doctor: true,
        processes: {
          include: { doctor: true },
          orderBy: { sequence: 'asc' },
        },
      },
    });

    if (!wo) {
      throw new NotFoundException(`Work Order with ID "${workOrderId}" was not found.`);
    }

    const currentProcess = wo.processes.find((p) => p.id === processId);
    if (!currentProcess) {
      throw new NotFoundException(`Process step "${processId}" not found.`);
    }

    if (currentProcess.processType !== ProcessType.EXTERNAL_VERIFICATION) {
      throw new BadRequestException('Selected process step is not an External Verification step.');
    }

    const stepDoctorCandidate = currentProcess.doctor
      ? { doctor: currentProcess.doctor }
      : wo;
    if (!this.isActorAssignedDoctor(actor, ctx.email, stepDoctorCandidate)) {
      throw new ForbiddenException('You are not the assigned external doctor for this process step.');
    }

    const assignedDoctorRecord = currentProcess.doctor || wo.doctor;
    if (assignedDoctorRecord?.type !== DoctorType.INTEGRATED) {
      throw new BadRequestException('External verification actions apply only to Integrated doctors.');
    }

    if (currentProcess.externalCompletedAt) {
      throw new BadRequestException('External verification has already been completed.');
    }

    if (currentProcess.status !== ProcessStatus.IN_PROGRESS) {
      throw new BadRequestException(
        'Please click Start on External Verification before ending verification.',
      );
    }

    const now = new Date();
    const elapsedSeconds = currentProcess.startedAt
      ? Math.max(
          0,
          Math.floor((now.getTime() - new Date(currentProcess.startedAt).getTime()) / 1000),
        )
      : 0;
    const totalActiveDuration = (currentProcess.totalActiveDuration || 0) + elapsedSeconds;
    const nextProcessStatus =
      dto.result === 'FAILURE' ? ProcessStatus.FAILED : ProcessStatus.IN_PROGRESS;
    const externalOutcomeEnum =
      dto.result === 'FAILURE'
        ? ExternalVerificationResult.FAILURE
        : ExternalVerificationResult.SUCCESS;

    await this.prisma.$transaction(async (tx) => {
      await tx.workOrderProcess.update({
        where: { id: processId },
        data: {
          status: nextProcessStatus,
          endedAt: now,
          lastPausedAt: null,
          totalActiveDuration,
          externalResult: externalOutcomeEnum,
          externalNotes: cleanNotes || null,
          externalCompletedAt: now,
          externalCompletedById: actor.id,
        },
      });

      await tx.processActivityLog.create({
        data: {
          workOrderProcessId: processId,
          userId: actor.id,
          action:
            dto.result === 'FAILURE'
              ? 'EXTERNAL_VERIFICATION_FAILURE'
              : 'EXTERNAL_VERIFICATION_SUCCESS',
          notes: `External verification completed by ${this.formatDoctorTitleName(actor.name || wo.doctor?.name)} with result: ${dto.result}.${cleanNotes ? ` Notes: ${cleanNotes}` : ''}`,
          timestamp: now,
        },
      });

      if (cleanNotes) {
        await tx.workOrderNote.create({
          data: {
            workOrderId,
            userId: actor.id,
            doctorId: wo.doctorId,
            note: `[External Verification — ${dto.result === 'FAILURE' ? 'Failure' : 'Success'}] ${cleanNotes}`,
          },
        });
      }

      await tx.auditLog.create({
        data: {
          tenantId: wo.tenantId,
          branchId: wo.branchId,
          moduleKey: 'LAB',
          userId: actor.id,
          action: `EXTERNAL_VERIFICATION_${dto.result}_SUBMITTED`,
          resourceType: 'WORK_ORDER_PROCESS',
          resourceId: processId,
          newValues: {
            workOrderId,
            folioNumber: wo.folioNumber,
            externalResult: dto.result,
            externalNotes: cleanNotes || null,
          },
        },
      });
    });

    // Notify Lab Admins for review & approval / rework / repetition
    try {
      const labAdmins = await this.connectionsService.findActiveBranchAdmins(
        wo.tenantId,
        wo.branchId,
        ConnectionSide.LAB,
      );
      const recipientIds = new Set(labAdmins.map((a) => a.id));
      if (recipientIds.size === 0) {
        const fallbackAdmin = await this.workOrdersService.findBranchDefaultAdmin(
          wo.tenantId,
          wo.branchId,
        );
        if (fallbackAdmin?.id) {
          recipientIds.add(fallbackAdmin.id);
        }
      }

      const doctorLabel = actor.name || wo.doctor?.name || 'Doctor';
      const resultLabel = dto.result === 'FAILURE' ? 'Failure' : 'Success';

      await Promise.all(
        Array.from(recipientIds).map((adminId) =>
          this.notificationsService.create({
            tenantId: wo.tenantId,
            userId: adminId,
            moduleKey: 'LAB',
            type: 'WORK_ORDER',
            title: 'External Verification Completed',
            body: `Dr. ${doctorLabel} completed External Verification (${currentProcess.processName}) on Work Order "${wo.folioNumber}" with result: ${resultLabel}. Ready for review.`,
            data: {
              templateKey: 'EXTERNAL_VERIFICATION_DOCTOR_COMPLETED',
              workOrderId: wo.id,
              processId,
              folioNumber: wo.folioNumber,
              doctorName: doctorLabel,
              processName: currentProcess.processName,
              result: dto.result,
              notes: cleanNotes || '',
              targetModule: 'LAB',
            },
          }),
        ),
      );
    } catch (err) {
      this.logger.warn(
        `Failed to notify Lab Admin of external verification completion: ${(err as any)?.message || err}`,
      );
    }

    try {
      this.notificationsGateway.sendToTenant(wo.tenantId, 'work_order:updated', {
        workOrderId,
        folioNumber: wo.folioNumber,
        status: WorkOrderStatus.EXTERNAL_VERIFICATION,
        processId,
        externalResult: dto.result,
      });
      this.notificationsGateway.sendToTenant(wo.tenantId, 'work_order:process_updated', {
        workOrderId,
        folioNumber: wo.folioNumber,
        processId,
        processName: currentProcess.processName,
        processStatus: nextProcessStatus,
        externalResult: dto.result,
        workOrderStatus: WorkOrderStatus.EXTERNAL_VERIFICATION,
      });
      if (wo.tenantId !== tenantId) {
        this.notificationsGateway.sendToTenant(tenantId, 'work_order:updated', {
          workOrderId,
          folioNumber: wo.folioNumber,
          status: WorkOrderStatus.EXTERNAL_VERIFICATION,
          processId,
          externalResult: dto.result,
        });
      }
    } catch (err) {
      this.logger.warn(
        `Failed to broadcast external verification completion: ${(err as any)?.message || err}`,
      );
    }

    return this.findOne(workOrderId, tenantId, actor);
  }
}
