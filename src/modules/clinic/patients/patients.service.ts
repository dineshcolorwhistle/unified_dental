import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../../shared/prisma/prisma.service';
import { AuthenticatedUser } from '../../../shared/common/decorators/current-user.decorator';
import { CreatePatientDto } from './dto/create-patient.dto';
import { UpdatePatientDto } from './dto/update-patient.dto';
import { QueryPatientDto } from './dto/query-patient.dto';
import { CreatePatientNoteDto } from './dto/create-patient-note.dto';
import { QueryPatientNoteDto } from './dto/query-patient-note.dto';
import { CreatePatientAdvancePaymentDto } from './dto/create-patient-advance-payment.dto';
import { QueryPatientAdvancePaymentDto } from './dto/query-patient-advance-payment.dto';
import { QueryPatientActivityDto } from './dto/query-patient-activity.dto';
import { PatientStatus, Prisma, AdvancePaymentStatus } from '@prisma/client';
import { NotificationsGateway } from '../../../core/notifications/notifications.gateway';

@Injectable()
export class PatientsService {
  private readonly logger = new Logger(PatientsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notificationsGateway: NotificationsGateway,
  ) {}

  /**
   * Format sequential clinical record number (e.g. PAT-2026-0001)
   */
  formatRecordNumber(year: number, seq: number): string {
    return `PAT-${year}-${seq.toString().padStart(4, '0')}`;
  }

  /**
   * Resolve next available sequential clinical record index for a tenant and year
   */
  async getNextRecordSequence(
    txOrPrisma: Prisma.TransactionClient | PrismaService,
    tenantId: string,
    year = new Date().getFullYear(),
  ): Promise<number> {
    const prefix = `PAT-${year}-`;

    const lastPatient = await txOrPrisma.patient.findFirst({
      where: {
        tenantId,
        recordNumber: {
          startsWith: prefix,
        },
      },
      orderBy: {
        recordNumber: 'desc',
      },
      select: {
        recordNumber: true,
      },
    });

    let nextSeq = 1;
    if (lastPatient && lastPatient.recordNumber) {
      const parts = lastPatient.recordNumber.split('-');
      const numPart = parseInt(parts[2], 10);
      if (!isNaN(numPart)) {
        nextSeq = numPart + 1;
      }
    }

    return nextSeq;
  }

  /**
   * Generate an automated clinical record number (e.g. PAT-2026-0001)
   */
  private async generateRecordNumber(tenantId: string): Promise<string> {
    const currentYear = new Date().getFullYear();
    const nextSeq = await this.getNextRecordSequence(this.prisma, tenantId, currentYear);
    return this.formatRecordNumber(currentYear, nextSeq);
  }

  /**
   * Resolve assigned CLINIC branch ID for non-Tenant-Admin users.
   */
  async resolveClinicBranchId(
    actor: AuthenticatedUser,
    tenantId: string,
  ): Promise<string | null> {
    const roleBranch = await this.prisma.userRole.findFirst({
      where: {
        userId: actor.id,
        tenantId,
        branch: { tenantId, moduleKey: 'CLINIC' },
      },
      select: { branchId: true },
    });
    if (roleBranch?.branchId) return roleBranch.branchId;

    const userBranch = await this.prisma.userBranch.findFirst({
      where: {
        userId: actor.id,
        branch: { tenantId, moduleKey: 'CLINIC' },
      },
      orderBy: [{ isDefault: 'desc' }, { id: 'asc' }],
      select: { branchId: true },
    });
    if (userBranch?.branchId) return userBranch.branchId;

    if (actor.activeBranchId && actor.activeBranchId !== 'all') {
      const verified = await this.prisma.branch.findFirst({
        where: {
          id: actor.activeBranchId,
          tenantId,
          moduleKey: 'CLINIC',
          OR: [
            { userBranches: { some: { userId: actor.id } } },
            { userRoles: { some: { userId: actor.id, tenantId } } },
          ],
        },
        select: { id: true },
      });
      if (verified) return verified.id;
    }

    return null;
  }

  /**
   * Get KPI statistics for the clinic patient module
   */
  async getStats(tenantId: string, branchId?: string, actor?: AuthenticatedUser) {
    if (!tenantId) throw new BadRequestException('Tenant ID is required');

    const baseWhere: Prisma.PatientWhereInput = { tenantId };
    if (actor) {
      const isTenantAdminUser = await this.isTenantAdmin(actor, tenantId);
      if (isTenantAdminUser) {
        if (branchId && branchId !== 'all' && branchId !== 'ALL') {
          baseWhere.branchId = branchId;
        }
      } else {
        const assignedBranchId = await this.resolveClinicBranchId(actor, tenantId);
        if (!assignedBranchId) {
          return { total: 0, active: 0, newThisMonth: 0, withAlerts: 0 };
        }
        baseWhere.branchId = assignedBranchId;
      }
    } else if (branchId && branchId !== 'all' && branchId !== 'ALL') {
      baseWhere.branchId = branchId;
    }

    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

    const [total, active, newThisMonth, withAlerts] = await Promise.all([
      this.prisma.patient.count({ where: baseWhere }),
      this.prisma.patient.count({
        where: { ...baseWhere, status: PatientStatus.ACTIVE },
      }),
      this.prisma.patient.count({
        where: {
          ...baseWhere,
          createdAt: { gte: startOfMonth },
        },
      }),
      this.prisma.patient.count({
        where: {
          ...baseWhere,
          allergies: {
            not: null,
            gt: '',
          },
        },
      }),
    ]);

    return {
      total,
      active,
      newThisMonth,
      withAlerts,
    };
  }

  /**
   * List patients with search, filters, and pagination
   */
  async findAll(tenantId: string, query: QueryPatientDto, actor: AuthenticatedUser) {
    if (!tenantId) throw new BadRequestException('Tenant ID is required');

    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.max(1, Math.min(100, Number(query.limit) || 10));
    const skip = (page - 1) * limit;

    const where: Prisma.PatientWhereInput = {
      tenantId,
    };

    const isTenantAdminUser = await this.isTenantAdmin(actor, tenantId);
    if (isTenantAdminUser) {
      if (query.branchId && query.branchId !== 'all' && query.branchId !== 'ALL') {
        where.branchId = query.branchId;
      }
    } else {
      const assignedBranchId = await this.resolveClinicBranchId(actor, tenantId);
      if (!assignedBranchId) {
        return { patients: [], total: 0, page, limit, totalPages: 1 };
      }
      where.branchId = assignedBranchId;
    }

    if (query.status && query.status !== 'ALL') {
      where.status = query.status as PatientStatus;
    }

    if (query.gender && query.gender !== 'ALL') {
      where.gender = { equals: query.gender, mode: 'insensitive' };
    }

    if (query.search && query.search.trim()) {
      const q = query.search.trim();
      where.OR = [
        { firstName: { contains: q, mode: 'insensitive' } },
        { fatherLastName: { contains: q, mode: 'insensitive' } },
        { motherLastName: { contains: q, mode: 'insensitive' } },
        { recordNumber: { contains: q, mode: 'insensitive' } },
        { phoneNumber: { contains: q, mode: 'insensitive' } },
        { email: { contains: q, mode: 'insensitive' } },
      ];
    }

    const [total, patients] = await Promise.all([
      this.prisma.patient.count({ where }),
      this.prisma.patient.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          branch: {
            select: {
              id: true,
              name: true,
              code: true,
            },
          },
        },
      }),
    ]);

    return {
      patients,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1,
    };
  }

  /**
   * Verify that the patient exists in tenant and the actor has branch access.
   */
  private async assertPatientAccess(
    tenantId: string,
    patientId: string,
    actor?: AuthenticatedUser,
  ) {
    if (!tenantId) throw new BadRequestException('Tenant ID is required');
    if (!patientId) throw new BadRequestException('Patient ID is required');

    const patient = await this.prisma.patient.findFirst({
      where: { id: patientId, tenantId },
      include: {
        branch: {
          select: {
            id: true,
            name: true,
            code: true,
            address: true,
            phone: true,
            email: true,
          },
        },
        createdBy: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
        tenant: {
          select: {
            id: true,
            name: true,
            settings: true,
          },
        },
      },
    });

    if (!patient) {
      throw new NotFoundException(`Patient with ID '${patientId}' not found`);
    }

    if (actor) {
      const isTenantAdminUser = await this.isTenantAdmin(actor, tenantId);
      if (!isTenantAdminUser) {
        const assignedBranchId = await this.resolveClinicBranchId(actor, tenantId);
        if (!assignedBranchId || patient.branchId !== assignedBranchId) {
          throw new ForbiddenException(
            'You do not have permission to access this patient record outside your assigned branch.',
          );
        }
      }
    }

    return patient;
  }

  /**
   * Resolve clinic name, logo, and contact branch info for receipts & patient views.
   */
  private async resolveClinicInfo(tenantId: string, preferredBranchId?: string | null) {
    const [tenant, preferredBranch, fallbackBranch] = await Promise.all([
      this.prisma.tenant.findUnique({
        where: { id: tenantId },
        select: { id: true, name: true, settings: true },
      }),
      preferredBranchId
        ? this.prisma.branch.findFirst({
            where: { id: preferredBranchId, tenantId },
            select: {
              id: true,
              name: true,
              code: true,
              address: true,
              phone: true,
              email: true,
            },
          })
        : Promise.resolve(null),
      this.prisma.branch.findFirst({
        where: { tenantId, moduleKey: 'CLINIC' },
        orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
        select: {
          id: true,
          name: true,
          code: true,
          address: true,
          phone: true,
          email: true,
        },
      }),
    ]);

    const settings = (tenant?.settings as Record<string, any>) || {};
    const resolvedBranch = preferredBranch || fallbackBranch || null;

    return {
      tenantName: tenant?.name || '',
      logoUrl: settings.logoUrl || null,
      currency: settings.currency || 'MXN',
      defaultBranch: resolvedBranch,
    };
  }

  /**
   * Active income scope for a patient (excludes cancelled income records and cancelled appointments).
   */
  private buildActivePatientIncomeWhere(
    tenantId: string,
    patientId: string,
  ): Prisma.IncomeRecordWhereInput {
    return {
      tenantId,
      patientId,
      status: { not: 'CANCELLED' },
      OR: [
        { appointmentId: null },
        { appointment: { status: { not: 'CANCELLED' } } },
      ],
    };
  }

  /**
   * Get single patient record by ID
   */
  async findOne(id: string, tenantId: string, actor?: AuthenticatedUser) {
    const patient = await this.assertPatientAccess(tenantId, id, actor);
    return patient;
  }

  /**
   * Helper to verify if actor has Tenant Administrator or Super Admin privileges
   */
  async isTenantAdmin(actor: AuthenticatedUser, tenantId: string): Promise<boolean> {
    if (actor.isSuperAdmin) return true;

    const isOwnerMem = (actor as any).memberships?.some(
      (m: any) => m.tenantId === tenantId && m.isOwner,
    );
    if (isOwnerMem) return true;

    const hasAdminRole = actor.roles?.some((r: string) => {
      const lower = r.toLowerCase();
      return (
        lower === 'tenant-admin' ||
        lower.includes('tenant administrator') ||
        lower.includes('tenant admin')
      );
    });
    if (hasAdminRole) return true;

    const membership = await this.prisma.tenantMembership.findUnique({
      where: { userId_tenantId: { userId: actor.id, tenantId } },
    });
    if (membership?.isOwner) return true;

    const userAdminRole = await this.prisma.userRole.findFirst({
      where: {
        userId: actor.id,
        tenantId,
        role: { slug: { in: ['tenant-admin', 'admin', 'administrator'] } },
      },
    });

    return Boolean(userAdminRole);
  }

  /**
   * Helper to verify if actor has Clinic operational privileges (Clinic Admin, Doctor, Staff)
   */
  async isClinicOperational(actor: AuthenticatedUser, tenantId: string): Promise<boolean> {
    const hasRole = actor.roles?.some((r: string) => {
      const lower = r.toLowerCase();
      return (
        lower.includes('clinic-admin') ||
        lower.includes('clinic admin') ||
        lower.includes('clinic doctor') ||
        lower.includes('clinic-doctor') ||
        lower.includes('clinic staff') ||
        lower.includes('clinic-staff') ||
        lower === 'doctor'
      );
    });
    if (hasRole) return true;

    const userRole = await this.prisma.userRole.findFirst({
      where: {
        userId: actor.id,
        tenantId,
        role: {
          slug: { in: ['clinic-admin', 'clinic-doctor', 'clinic-staff', 'doctor', 'staff'] },
        },
      },
    });

    return Boolean(userRole);
  }

  /**
   * Create a new patient
   */
  async create(dto: CreatePatientDto, tenantId: string, actor: AuthenticatedUser) {
    if (!tenantId) throw new BadRequestException('Tenant ID is required');

    const isTenantAdminUser = await this.isTenantAdmin(actor, tenantId);
    const isOperational = await this.isClinicOperational(actor, tenantId);
    if (isTenantAdminUser && !isOperational && !actor.isSuperAdmin) {
      throw new ForbiddenException(
        'Tenant Administrators do not have permission to register new patients. Patient registration is reserved for Clinic staff and administrators.',
      );
    }

    const recordNumber = await this.generateRecordNumber(tenantId);

    let parsedDob: Date | null = null;
    if (dto.dateOfBirth) {
      const d = new Date(dto.dateOfBirth);
      if (!isNaN(d.getTime())) {
        parsedDob = d;
      }
    }

    const resolvedBranchId = isTenantAdminUser
      ? dto.branchId || null
      : (await this.resolveClinicBranchId(actor, tenantId)) || dto.branchId || null;

    const patient = await this.prisma.patient.create({
      data: {
        tenantId,
        branchId: resolvedBranchId,
        recordNumber,
        firstName: dto.firstName.trim(),
        fatherLastName: dto.fatherLastName?.trim() || null,
        motherLastName: dto.motherLastName?.trim() || null,
        gender: dto.gender || null,
        dateOfBirth: parsedDob,
        height: dto.height !== undefined && dto.height !== null ? Number(dto.height) : null,
        weight: dto.weight !== undefined && dto.weight !== null ? Number(dto.weight) : null,
        email: dto.email?.trim().toLowerCase() || null,
        phoneCountryCode: dto.phoneCountryCode || '+52',
        phoneNumber: dto.phoneNumber?.trim() || null,
        address: dto.address?.trim() || null,
        emergencyContactName: dto.emergencyContactName?.trim() || null,
        emergencyContactRelation: dto.emergencyContactRelation?.trim() || null,
        emergencyContactCountryCode: dto.emergencyContactCountryCode || '+52',
        emergencyContactPhone: dto.emergencyContactPhone?.trim() || null,
        medications: dto.medications?.trim() || null,
        allergies: dto.allergies?.trim() || null,
        referralSource: dto.referralSource || null,
        status: dto.status || PatientStatus.ACTIVE,
        notes: dto.notes?.trim() || null,
        createdById: actor.id,
      },
      include: {
        branch: {
          select: {
            id: true,
            name: true,
            code: true,
          },
        },
      },
    });

    this.notificationsGateway.sendToTenant(tenantId, 'clinic:dashboard_updated', {
      type: 'patient_created',
      patientId: patient.id,
    });

    return patient;
  }

  /**
   * Update an existing patient
   */
  async update(id: string, dto: UpdatePatientDto, tenantId: string, actor: AuthenticatedUser) {
    if (!tenantId) throw new BadRequestException('Tenant ID is required');

    const isTenantAdminUser = await this.isTenantAdmin(actor, tenantId);
    const isOperational = await this.isClinicOperational(actor, tenantId);
    if (isTenantAdminUser && !isOperational && !actor.isSuperAdmin) {
      throw new ForbiddenException(
        'Tenant Administrators do not have permission to edit patient details. Editing is reserved for Clinic staff and administrators.',
      );
    }

    const existing = await this.prisma.patient.findFirst({
      where: { id, tenantId },
    });

    if (!existing) {
      throw new NotFoundException(`Patient with ID '${id}' not found`);
    }

    const updateData: Prisma.PatientUpdateInput = {};

    if (dto.firstName !== undefined) updateData.firstName = dto.firstName.trim();
    if (dto.fatherLastName !== undefined) updateData.fatherLastName = dto.fatherLastName?.trim() || null;
    if (dto.motherLastName !== undefined) updateData.motherLastName = dto.motherLastName?.trim() || null;
    if (dto.gender !== undefined) updateData.gender = dto.gender || null;
    if (dto.height !== undefined) updateData.height = dto.height !== null ? Number(dto.height) : null;
    if (dto.weight !== undefined) updateData.weight = dto.weight !== null ? Number(dto.weight) : null;
    if (dto.email !== undefined) updateData.email = dto.email?.trim().toLowerCase() || null;
    if (dto.phoneCountryCode !== undefined) updateData.phoneCountryCode = dto.phoneCountryCode || '+52';
    if (dto.phoneNumber !== undefined) updateData.phoneNumber = dto.phoneNumber?.trim() || null;
    if (dto.address !== undefined) updateData.address = dto.address?.trim() || null;
    if (dto.emergencyContactName !== undefined) updateData.emergencyContactName = dto.emergencyContactName?.trim() || null;
    if (dto.emergencyContactRelation !== undefined) updateData.emergencyContactRelation = dto.emergencyContactRelation?.trim() || null;
    if (dto.emergencyContactCountryCode !== undefined) updateData.emergencyContactCountryCode = dto.emergencyContactCountryCode || '+52';
    if (dto.emergencyContactPhone !== undefined) updateData.emergencyContactPhone = dto.emergencyContactPhone?.trim() || null;
    if (dto.medications !== undefined) updateData.medications = dto.medications?.trim() || null;
    if (dto.allergies !== undefined) updateData.allergies = dto.allergies?.trim() || null;
    if (dto.referralSource !== undefined) updateData.referralSource = dto.referralSource || null;
    if (dto.status !== undefined) updateData.status = dto.status;
    if (dto.notes !== undefined) updateData.notes = dto.notes?.trim() || null;

    if (dto.dateOfBirth !== undefined) {
      if (dto.dateOfBirth) {
        const d = new Date(dto.dateOfBirth);
        updateData.dateOfBirth = !isNaN(d.getTime()) ? d : null;
      } else {
        updateData.dateOfBirth = null;
      }
    }

    if (dto.branchId !== undefined) {
      updateData.branch = dto.branchId ? { connect: { id: dto.branchId } } : { disconnect: true };
    }

    const updated = await this.prisma.patient.update({
      where: { id },
      data: updateData,
      include: {
        branch: {
          select: {
            id: true,
            name: true,
            code: true,
          },
        },
      },
    });

    this.notificationsGateway.sendToTenant(tenantId, 'clinic:dashboard_updated', {
      type: 'patient_updated',
      patientId: updated.id,
    });

    return updated;
  }

  /**
   * Verify that the actor has Tenant Administrator or Super Admin privileges
   */
  private async assertTenantAdmin(actor: AuthenticatedUser, tenantId: string): Promise<void> {
    if (actor.isSuperAdmin) {
      return;
    }

    const isOwnerMem = (actor as any).memberships?.some(
      (m: any) => m.tenantId === tenantId && m.isOwner,
    );
    const hasAdminRole = actor.roles?.some((r: string) => {
      const lower = r.toLowerCase();
      return (
        lower === 'tenant-admin' ||
        lower.includes('tenant administrator') ||
        lower.includes('tenant admin')
      );
    });

    if (isOwnerMem || hasAdminRole) {
      return;
    }

    throw new ForbiddenException(
      'Only Tenant Administrators have permission to delete patient records',
    );
  }

  /**
   * Delete a patient record (Strictly restricted to Tenant Admin)
   */
  async remove(id: string, tenantId: string, actor: AuthenticatedUser) {
    if (!tenantId) throw new BadRequestException('Tenant ID is required');

    // Strict Tenant Admin authorization check
    await this.assertTenantAdmin(actor, tenantId);

    const existing = await this.prisma.patient.findFirst({
      where: { id, tenantId },
    });

    if (!existing) {
      throw new NotFoundException(`Patient with ID '${id}' not found`);
    }

    await this.prisma.patient.delete({
      where: { id },
    });

    this.notificationsGateway.sendToTenant(tenantId, 'clinic:dashboard_updated', {
      type: 'patient_deleted',
      patientId: id,
    });

    return { success: true, message: 'Patient removed successfully' };
  }

  /**
   * Create a new clinical note for a patient
   */
  async createNote(
    tenantId: string,
    actor: AuthenticatedUser,
    dto: CreatePatientNoteDto,
    patientIdParam?: string,
  ) {
    if (!tenantId) throw new BadRequestException('Tenant ID is required');

    const isTenantAdminUser = await this.isTenantAdmin(actor, tenantId);
    const isOperational = await this.isClinicOperational(actor, tenantId);
    if (isTenantAdminUser && !isOperational && !actor.isSuperAdmin) {
      throw new ForbiddenException(
        'Tenant Administrators do not have permission to create clinical notes.',
      );
    }

    const patientId = patientIdParam || dto.patientId;
    if (!patientId) {
      throw new BadRequestException('Patient ID is required');
    }

    // Verify patient exists and belongs to current tenant
    const patient = await this.prisma.patient.findFirst({
      where: { id: patientId, tenantId },
    });

    if (!patient) {
      throw new NotFoundException(`Patient with ID '${patientId}' not found`);
    }

    const noteDate = dto.noteDate ? new Date(dto.noteDate) : new Date();
    if (isNaN(noteDate.getTime())) {
      throw new BadRequestException('Invalid note date format');
    }

    const createdNote = await this.prisma.patientNote.create({
      data: {
        tenantId,
        patientId,
        createdById: actor.id,
        noteDate,
        topic: dto.topic ? dto.topic.trim() : null,
        note: dto.note.trim(),
      },
      include: {
        createdBy: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
      },
    });

    // Optional audit log recording
    try {
      await this.prisma.auditLog.create({
        data: {
          tenantId,
          userId: actor.id,
          action: 'CREATE',
          resourceType: 'PATIENT_NOTE',
          resourceId: createdNote.id,
          newValues: {
            patientId,
            topic: createdNote.topic,
            noteDate: createdNote.noteDate,
          },
        },
      });
    } catch (auditErr) {
      // Non-blocking
    }

    return createdNote;
  }

  /**
   * List clinical history notes for a patient with search and pagination
   */
  async findPatientNotes(
    tenantId: string,
    patientId: string,
    query?: QueryPatientNoteDto,
    actor?: AuthenticatedUser,
  ) {
    const patient = await this.assertPatientAccess(tenantId, patientId, actor);

    const page = Math.max(1, Number(query?.page) || 1);
    const limit = Math.max(1, Math.min(100, Number(query?.limit) || 10));
    const skip = (page - 1) * limit;

    const where: Prisma.PatientNoteWhereInput = {
      tenantId,
      patientId,
    };

    if (query?.search && query.search.trim()) {
      const q = query.search.trim();
      where.OR = [
        { topic: { contains: q, mode: 'insensitive' } },
        { note: { contains: q, mode: 'insensitive' } },
      ];
    }

    const [total, notes] = await Promise.all([
      this.prisma.patientNote.count({ where }),
      this.prisma.patientNote.findMany({
        where,
        skip,
        take: limit,
        orderBy: [
          { noteDate: 'desc' },
          { createdAt: 'desc' },
        ],
        include: {
          createdBy: {
            select: {
              id: true,
              name: true,
              email: true,
            },
          },
        },
      }),
    ]);

    return {
      notes,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1,
      patient: {
        id: patient.id,
        recordNumber: patient.recordNumber,
        firstName: patient.firstName,
        fatherLastName: patient.fatherLastName,
        motherLastName: patient.motherLastName,
        phoneCountryCode: patient.phoneCountryCode,
        phoneNumber: patient.phoneNumber,
        email: patient.email,
        dateOfBirth: patient.dateOfBirth,
        gender: patient.gender,
        branch: patient.branch,
      },
    };
  }

  /**
   * Delete a clinical note (Author or Tenant Admin)
   */
  async deletePatientNote(
    tenantId: string,
    patientId: string,
    noteId: string,
    actor: AuthenticatedUser,
  ) {
    if (!tenantId) throw new BadRequestException('Tenant ID is required');

    const note = await this.prisma.patientNote.findFirst({
      where: { id: noteId, patientId, tenantId },
    });

    if (!note) {
      throw new NotFoundException(`Patient note not found`);
    }

    // Check if actor is author or tenant admin
    const isAuthor = note.createdById === actor.id;
    let isAdmin = false;
    try {
      await this.assertTenantAdmin(actor, tenantId);
      isAdmin = true;
    } catch {
      isAdmin = false;
    }

    if (!isAuthor && !isAdmin) {
      throw new ForbiddenException(
        'You do not have permission to delete this clinical note',
      );
    }

    await this.prisma.patientNote.delete({
      where: { id: noteId },
    });

    return { success: true, message: 'Clinical note deleted successfully' };
  }

  /**
   * Generate an automated advance payment receipt number (e.g. ADV-2026-0001)
   */
  private async generateAdvancePaymentReceiptNumber(tenantId: string): Promise<string> {
    const currentYear = new Date().getFullYear();
    const prefix = `ADV-${currentYear}-`;

    const lastPayment = await this.prisma.patientAdvancePayment.findFirst({
      where: {
        tenantId,
        receiptNumber: {
          startsWith: prefix,
        },
      },
      orderBy: {
        receiptNumber: 'desc',
      },
      select: {
        receiptNumber: true,
      },
    });

    let sequence = 1;
    if (lastPayment?.receiptNumber) {
      const match = lastPayment.receiptNumber.match(/ADV-\d{4}-(\d+)/);
      if (match && match[1]) {
        sequence = parseInt(match[1], 10) + 1;
      }
    }

    return `${prefix}${sequence.toString().padStart(4, '0')}`;
  }

  /**
   * Resolve treatment plan doctor context for a patient
   */
  async getTreatmentPlanDoctorContext(tenantId: string, patientId: string) {
    if (!tenantId) throw new BadRequestException('Tenant ID is required');

    const [odontogram, patient] = await Promise.all([
      this.prisma.patientOdontogram.findUnique({
        where: { patientId },
        select: {
          id: true,
          proposedPlan: true,
        },
      }),
      this.prisma.patient.findFirst({
        where: { id: patientId, tenantId },
        select: { id: true, branchId: true },
      }),
    ]);

    const proposedPlan = odontogram?.proposedPlan as any;
    const groups = Array.isArray(proposedPlan?.groups) ? proposedPlan.groups : [];

    const doctorIdsSet = new Set<string>();
    groups.forEach((g: any) => {
      if (Array.isArray(g.items)) {
        g.items.forEach((it: any) => {
          if (it.doctorId && typeof it.doctorId === 'string' && it.doctorId !== 'unassigned') {
            doctorIdsSet.add(it.doctorId);
          }
        });
      }
    });

    const doctorIds = Array.from(doctorIdsSet);
    let doctors: Array<{ id: string; name: string; specialization?: string; email?: string }> = [];

    if (doctorIds.length > 0) {
      const dbDoctors = await this.prisma.user.findMany({
        where: {
          id: { in: doctorIds },
          memberships: {
            some: { tenantId },
          },
        },
        select: {
          id: true,
          name: true,
          email: true,
          userRoles: {
            where: { tenantId },
            select: {
              role: {
                select: {
                  name: true,
                },
              },
            },
          },
        },
      });

      doctors = dbDoctors.map((doc) => ({
        id: doc.id,
        name: doc.name,
        email: doc.email,
        specialization: doc.userRoles?.map((ur) => ur.role?.name).filter(Boolean).join(', ') || undefined,
      }));
    }

    const hasTreatmentPlan = groups.length > 0;

    return {
      hasTreatmentPlan,
      treatmentPlanCount: groups.length,
      doctors,
      branchId: patient?.branchId || null,
    };
  }

  /**
   * Create an advance payment record with audit tracking
   */
  async createAdvancePayment(
    tenantId: string,
    actor: AuthenticatedUser,
    dto: CreatePatientAdvancePaymentDto,
    patientIdParam?: string,
    reqMetadata?: { ip?: string; userAgent?: string },
  ) {
    if (!tenantId) throw new BadRequestException('Tenant ID is required');

    const patientId = patientIdParam || dto.patientId;
    if (!patientId) {
      throw new BadRequestException('Patient ID is required');
    }

    const patient = await this.prisma.patient.findFirst({
      where: { id: patientId, tenantId },
      include: { branch: true },
    });

    if (!patient) {
      throw new NotFoundException(`Patient with ID ${patientId} not found`);
    }

    const amountNum = Number(dto.amount);
    if (isNaN(amountNum) || amountNum <= 0) {
      throw new BadRequestException('Advance payment amount must be greater than zero');
    }

    // Doctor validation (optional: only if doctorId is provided)
    let doctorId: string | null = null;
    let doctorName: string | null = null;
    if (dto.doctorId && dto.doctorId.trim()) {
      const doc = await this.prisma.user.findFirst({
        where: {
          id: dto.doctorId.trim(),
          memberships: { some: { tenantId } },
        },
        select: { id: true, name: true },
      });
      if (!doc) {
        throw new BadRequestException('Selected doctor does not exist or belong to this tenant');
      }
      doctorId = doc.id;
      doctorName = doc.name;
    }

    const receiptNumber = await this.generateAdvancePaymentReceiptNumber(tenantId);
    const paymentDate = dto.paymentDate ? new Date(dto.paymentDate) : new Date();
    const resolvedBranchId =
      actor.activeBranchId && actor.activeBranchId !== 'all'
        ? actor.activeBranchId
        : patient.branchId;

    const advancePayment = await this.prisma.patientAdvancePayment.create({
      data: {
        tenantId,
        branchId: resolvedBranchId,
        patientId: patient.id,
        doctorId,
        receiptNumber,
        amount: new Prisma.Decimal(amountNum),
        balanceRemaining: new Prisma.Decimal(amountNum),
        paymentMethod: dto.paymentMethod?.trim() || 'CASH',
        paymentDate,
        status: AdvancePaymentStatus.AVAILABLE,
        notes: dto.notes?.trim() || null,
        createdById: actor.id,
      },
      include: {
        patient: {
          select: {
            id: true,
            recordNumber: true,
            firstName: true,
            fatherLastName: true,
            motherLastName: true,
            phoneCountryCode: true,
            phoneNumber: true,
            email: true,
          },
        },
        branch: {
          select: {
            id: true,
            name: true,
            code: true,
            address: true,
            phone: true,
            email: true,
          },
        },
        tenant: {
          select: {
            id: true,
            name: true,
            settings: true,
          },
        },
        doctor: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
        createdBy: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
      },
    });

    const clinicInfo = await this.resolveClinicInfo(tenantId, resolvedBranchId);

    // Audit Tracking (Requirement 5)
    try {
      await this.prisma.auditLog.create({
        data: {
          tenantId,
          branchId: advancePayment.branchId,
          moduleKey: 'CLINIC',
          userId: actor.id,
          action: 'CREATE_ADVANCE_PAYMENT',
          resourceType: 'PATIENT_ADVANCE_PAYMENT',
          resourceId: advancePayment.id,
          newValues: {
            receiptNumber,
            patientId: patient.id,
            patientName: `${patient.firstName} ${patient.fatherLastName || ''}`.trim(),
            doctorId,
            doctorName,
            amount: amountNum,
            balanceRemaining: amountNum,
            paymentMethod: advancePayment.paymentMethod,
            paymentDate: advancePayment.paymentDate,
            status: advancePayment.status,
            notes: advancePayment.notes,
            createdByName: actor.name,
            createdByEmail: actor.email,
          },
          ipAddress: reqMetadata?.ip || null,
          userAgent: reqMetadata?.userAgent || null,
        },
      });
    } catch (auditErr) {
      this.logger.warn('Failed to record audit log for advance payment creation', auditErr);
    }

    return {
      ...advancePayment,
      clinic: clinicInfo,
    };
  }

  /**
   * List advance payments for a patient with pagination and search
   */
  async findPatientAdvancePayments(
    tenantId: string,
    patientId: string,
    query?: QueryPatientAdvancePaymentDto,
    actor?: AuthenticatedUser,
  ) {
    const patient = await this.assertPatientAccess(tenantId, patientId, actor);

    const page = Math.max(1, Number(query?.page) || 1);
    const limit = Math.max(1, Math.min(100, Number(query?.limit) || 10));
    const skip = (page - 1) * limit;

    const where: Prisma.PatientAdvancePaymentWhereInput = {
      tenantId,
      patientId,
    };

    const scopedTotalsBase: Prisma.PatientAdvancePaymentWhereInput = {
      tenantId,
      patientId,
    };

    // Enforce income-type eligibility scope
    if (query?.scope === 'INVENTORY') {
      where.doctorId = null;
      scopedTotalsBase.doctorId = null;
    } else if (query?.scope === 'APPOINTMENT') {
      if (!query?.doctorId) {
        throw new BadRequestException(
          'Doctor ID is required when querying appointment-scoped advance payments.',
        );
      }
      where.doctorId = query.doctorId;
      scopedTotalsBase.doctorId = query.doctorId;
    } else if (query?.doctorId) {
      where.doctorId = query.doctorId;
      scopedTotalsBase.doctorId = query.doctorId;
    }

    if (query?.usableOnly) {
      where.status = {
        in: [AdvancePaymentStatus.AVAILABLE, AdvancePaymentStatus.PARTIALLY_USED],
      };
      where.balanceRemaining = { gt: 0 };
    } else if (query?.status) {
      const statuses = query.status
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean) as AdvancePaymentStatus[];
      if (statuses.length > 1) {
        where.status = { in: statuses };
      } else if (statuses.length === 1) {
        where.status = statuses[0];
      }
    }

    if (query?.search && query.search.trim()) {
      const keyword = query.search.trim();
      where.OR = [
        { receiptNumber: { contains: keyword, mode: 'insensitive' } },
        { notes: { contains: keyword, mode: 'insensitive' } },
        { paymentMethod: { contains: keyword, mode: 'insensitive' } },
        { doctor: { name: { contains: keyword, mode: 'insensitive' } } },
      ];
    }

    const effectiveSortOrder: 'asc' | 'desc' =
      query?.sortOrder || (query?.usableOnly ? 'asc' : 'desc');

    const [total, payments, totalDepositedAggregate, usableBalanceAggregate] = await Promise.all([
      this.prisma.patientAdvancePayment.count({ where }),
      (this.prisma.patientAdvancePayment as any).findMany({
        where,
        skip,
        take: limit,
        orderBy: [
          { paymentDate: effectiveSortOrder },
          { createdAt: effectiveSortOrder },
        ],
        include: {
          branch: {
            select: {
              id: true,
              name: true,
              code: true,
              address: true,
              phone: true,
              email: true,
            },
          },
          doctor: {
            select: {
              id: true,
              name: true,
              email: true,
            },
          },
          createdBy: {
            select: {
              id: true,
              name: true,
              email: true,
            },
          },
          advanceUsages: {
            orderBy: { createdAt: 'desc' },
            select: {
              id: true,
              incomeRecordId: true,
              incomePaymentId: true,
              amountUsed: true,
              balanceBefore: true,
              balanceAfter: true,
              createdAt: true,
              incomeRecord: {
                select: {
                  id: true,
                  incomeType: true,
                  incomeNumber: true,
                  incomeDate: true,
                  grandTotal: true,
                  status: true,
                  doctor: {
                    select: {
                      id: true,
                      name: true,
                    },
                  },
                  appointment: {
                    select: {
                      id: true,
                      appointmentNumber: true,
                      date: true,
                    },
                  },
                },
              },
              incomePayment: {
                select: {
                  id: true,
                  paymentDate: true,
                },
              },
            },
          },
          incomePayments: {
            where: { advanceUsed: { gt: 0 } },
            orderBy: { createdAt: 'desc' },
            select: {
              id: true,
              incomeRecordId: true,
              advanceUsed: true,
              paymentDate: true,
              incomeRecord: {
                select: {
                  id: true,
                  incomeType: true,
                  incomeNumber: true,
                  incomeDate: true,
                  grandTotal: true,
                  status: true,
                  doctor: {
                    select: {
                      id: true,
                      name: true,
                    },
                  },
                  appointment: {
                    select: {
                      id: true,
                      appointmentNumber: true,
                      date: true,
                    },
                  },
                },
              },
            },
          },
        },
      }),
      this.prisma.patientAdvancePayment.aggregate({
        where: {
          ...scopedTotalsBase,
          status: {
            notIn: [AdvancePaymentStatus.CANCELLED, AdvancePaymentStatus.REFUNDED],
          },
        },
        _sum: {
          amount: true,
        },
      }),
      this.prisma.patientAdvancePayment.aggregate({
        where: {
          ...scopedTotalsBase,
          status: {
            in: [AdvancePaymentStatus.AVAILABLE, AdvancePaymentStatus.PARTIALLY_USED],
          },
          balanceRemaining: { gt: 0 },
        },
        _sum: {
          balanceRemaining: true,
        },
      }),
    ]);

    const clinic = await this.resolveClinicInfo(tenantId, patient.branchId);

    return {
      payments,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1,
      totalAdvancesAmount: Number(totalDepositedAggregate._sum.amount || 0),
      totalAvailableBalance: Number(usableBalanceAggregate._sum.balanceRemaining || 0),
      patient: {
        id: patient.id,
        recordNumber: patient.recordNumber,
        firstName: patient.firstName,
        fatherLastName: patient.fatherLastName,
        motherLastName: patient.motherLastName,
        phoneCountryCode: patient.phoneCountryCode,
        phoneNumber: patient.phoneNumber,
        email: patient.email,
        branchId: patient.branchId,
        branch: patient.branch || null,
      },
      clinic,
    };
  }

  /**
   * Dedicated Patient Profile Dashboard Overview (Basic Info + All Activity KPIs)
   */
  async getProfileOverview(
    tenantId: string,
    patientId: string,
    actor: AuthenticatedUser,
  ) {
    const patient = await this.assertPatientAccess(tenantId, patientId, actor);
    const activeIncomeWhere = this.buildActivePatientIncomeWhere(tenantId, patientId);

    const [
      appointmentGroups,
      productAggregate,
      serviceAllAggregate,
      serviceCompletedAggregate,
      notesCount,
      odontogramSummary,
      advanceTotalCount,
      advanceDepositedAgg,
      advanceAvailableAgg,
      incomeAgg,
      incomePaymentAgg,
      clinicInfo,
    ] = await Promise.all([
      this.prisma.appointment.groupBy({
        by: ['status'],
        where: { tenantId, patientId },
        _count: { _all: true },
      }),
      this.prisma.incomeProductLine.aggregate({
        where: {
          tenantId,
          incomeRecord: activeIncomeWhere,
        },
        _sum: { quantity: true, lineTotal: true },
        _count: { _all: true },
      }),
      this.prisma.incomeServiceLine.aggregate({
        where: {
          tenantId,
          incomeRecord: activeIncomeWhere,
        },
        _sum: { quantity: true },
        _count: { _all: true },
      }),
      this.prisma.incomeServiceLine.aggregate({
        where: {
          tenantId,
          isCompleted: true,
          incomeRecord: activeIncomeWhere,
        },
        _sum: { quantity: true, lineTotal: true },
        _count: { _all: true },
      }),
      this.prisma.patientNote.count({
        where: { tenantId, patientId },
      }),
      this.prisma.patientOdontogram.findUnique({
        where: { patientId },
        select: {
          id: true,
          teethModel: true,
          proposedPlan: true,
          _count: {
            select: {
              diagnostics: true,
              treatments: true,
            },
          },
        },
      }),
      this.prisma.patientAdvancePayment.count({
        where: {
          tenantId,
          patientId,
          status: { notIn: [AdvancePaymentStatus.CANCELLED, AdvancePaymentStatus.REFUNDED] },
        },
      }),
      this.prisma.patientAdvancePayment.aggregate({
        where: {
          tenantId,
          patientId,
          status: { notIn: [AdvancePaymentStatus.CANCELLED, AdvancePaymentStatus.REFUNDED] },
        },
        _sum: { amount: true },
      }),
      this.prisma.patientAdvancePayment.aggregate({
        where: {
          tenantId,
          patientId,
          status: { in: [AdvancePaymentStatus.AVAILABLE, AdvancePaymentStatus.PARTIALLY_USED] },
          balanceRemaining: { gt: 0 },
        },
        _sum: { balanceRemaining: true },
      }),
      this.prisma.incomeRecord.aggregate({
        where: activeIncomeWhere,
        _sum: { grandTotal: true, totalPaid: true, balanceDue: true },
        _count: { _all: true },
      }),
      this.prisma.incomePayment.aggregate({
        where: {
          tenantId,
          incomeRecord: activeIncomeWhere,
        },
        _sum: { amount: true, advanceUsed: true },
        _count: { _all: true },
      }),
      this.resolveClinicInfo(tenantId, patient.branchId),
    ]);

    const apptCounts = {
      total: 0,
      scheduled: 0,
      inProgress: 0,
      completed: 0,
      cancelled: 0,
    };
    for (const grp of appointmentGroups) {
      const cnt = grp._count._all;
      apptCounts.total += cnt;
      if (grp.status === 'SCHEDULED') apptCounts.scheduled += cnt;
      else if (grp.status === 'IN_PROGRESS') apptCounts.inProgress += cnt;
      else if (grp.status === 'COMPLETED') apptCounts.completed += cnt;
      else if (grp.status === 'CANCELLED') apptCounts.cancelled += cnt;
    }

    const totalLinesCount = serviceAllAggregate._count._all || 0;
    const completedCount = serviceCompletedAggregate._count._all || 0;
    const proposedGroups = Array.isArray((odontogramSummary?.proposedPlan as any)?.groups)
      ? (odontogramSummary?.proposedPlan as any).groups
      : [];

    const totalDeposited = Number(advanceDepositedAgg._sum.amount || 0);
    const availableBalance = Number(advanceAvailableAgg._sum.balanceRemaining || 0);

    return {
      patient,
      clinic: clinicInfo,
      stats: {
        appointments: apptCounts,
        products: {
          totalQuantity: Number(productAggregate._sum.quantity || 0),
          totalRecordsCount: productAggregate._count._all || 0,
          totalSpent: Number(productAggregate._sum.lineTotal || 0),
        },
        services: {
          totalLinesCount,
          completedCount,
          pendingCount: Math.max(0, totalLinesCount - completedCount),
          totalQuantity: Number(serviceCompletedAggregate._sum.quantity || 0),
          totalAllQuantity: Number(serviceAllAggregate._sum.quantity || 0),
          completedAmount: Number(serviceCompletedAggregate._sum.lineTotal || 0),
        },
        clinical: {
          notesCount,
          odontogramDiagnosticsCount: odontogramSummary?._count?.diagnostics || 0,
          odontogramTreatmentsCount: odontogramSummary?._count?.treatments || 0,
          treatmentPlansCount: proposedGroups.length,
        },
        advances: {
          totalCount: advanceTotalCount,
          totalDeposited,
          availableBalance,
          totalUsed: Math.max(0, totalDeposited - availableBalance),
        },
        financials: {
          totalBilled: Number(incomeAgg._sum.grandTotal || 0),
          totalPaid: Number(incomeAgg._sum.totalPaid || 0),
          pendingBalance: Number(incomeAgg._sum.balanceDue || 0),
          directPaid: Number(incomePaymentAgg._sum.amount || 0),
          advanceApplied: Number(incomePaymentAgg._sum.advanceUsed || 0),
          paymentsCount: incomePaymentAgg._count._all || 0,
          invoicesCount: incomeAgg._count._all || 0,
        },
      },
    };
  }

  /**
   * Paginated appointment history for a specific patient
   */
  async findPatientAppointments(
    tenantId: string,
    patientId: string,
    query: QueryPatientActivityDto,
    actor: AuthenticatedUser,
  ) {
    await this.assertPatientAccess(tenantId, patientId, actor);

    const page = Math.max(1, Number(query?.page) || 1);
    const limit = Math.max(1, Math.min(100, Number(query?.limit) || 10));
    const skip = (page - 1) * limit;

    const where: Prisma.AppointmentWhereInput = {
      tenantId,
      patientId,
    };

    if (query?.status && query.status !== 'ALL') {
      where.status = query.status;
    }

    if (query?.search?.trim()) {
      const q = query.search.trim();
      where.OR = [
        { appointmentNumber: { contains: q, mode: 'insensitive' } },
        { reason: { contains: q, mode: 'insensitive' } },
        { notes: { contains: q, mode: 'insensitive' } },
        { treatmentPlanGroupName: { contains: q, mode: 'insensitive' } },
        { doctor: { name: { contains: q, mode: 'insensitive' } } },
      ];
    }

    const [total, appointments] = await Promise.all([
      this.prisma.appointment.count({ where }),
      this.prisma.appointment.findMany({
        where,
        skip,
        take: limit,
        orderBy: [{ date: 'desc' }, { startTime: 'desc' }, { createdAt: 'desc' }],
        include: {
          doctor: {
            select: {
              id: true,
              name: true,
              email: true,
              colorCode: true,
            },
          },
          branch: {
            select: {
              id: true,
              name: true,
              code: true,
            },
          },
          appointmentServices: {
            select: {
              id: true,
              serviceId: true,
              serviceName: true,
              unitPrice: true,
              quantity: true,
            },
          },
          incomeRecord: {
            select: {
              id: true,
              incomeNumber: true,
              status: true,
              grandTotal: true,
              totalPaid: true,
              balanceDue: true,
            },
          },
        },
      }),
    ]);

    return {
      appointments,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1,
    };
  }

  /**
   * Paginated product purchase history for a specific patient
   */
  async findPatientProducts(
    tenantId: string,
    patientId: string,
    query: QueryPatientActivityDto,
    actor: AuthenticatedUser,
  ) {
    await this.assertPatientAccess(tenantId, patientId, actor);

    const page = Math.max(1, Number(query?.page) || 1);
    const limit = Math.max(1, Math.min(100, Number(query?.limit) || 10));
    const skip = (page - 1) * limit;

    const baseIncomeWhere = this.buildActivePatientIncomeWhere(tenantId, patientId);
    const where: Prisma.IncomeProductLineWhereInput = {
      tenantId,
      incomeRecord: baseIncomeWhere,
    };

    if (query?.status && query.status !== 'ALL') {
      where.paymentStatus = query.status;
    }

    if (query?.search?.trim()) {
      const q = query.search.trim();
      where.OR = [
        { productName: { contains: q, mode: 'insensitive' } },
        { inventoryItem: { sku: { contains: q, mode: 'insensitive' } } },
        { incomeRecord: { incomeNumber: { contains: q, mode: 'insensitive' } } },
        { incomeRecord: { appointment: { appointmentNumber: { contains: q, mode: 'insensitive' } } } },
        { incomeRecord: { doctor: { name: { contains: q, mode: 'insensitive' } } } },
      ];
    }

    const [total, items, summaryAgg] = await Promise.all([
      this.prisma.incomeProductLine.count({ where }),
      this.prisma.incomeProductLine.findMany({
        where,
        skip,
        take: limit,
        orderBy: [{ createdAt: 'desc' }],
        include: {
          inventoryItem: {
            select: {
              id: true,
              name: true,
              sku: true,
              brand: true,
              category: {
                select: {
                  id: true,
                  name: true,
                },
              },
            },
          },
          incomeRecord: {
            select: {
              id: true,
              incomeNumber: true,
              incomeType: true,
              incomeDate: true,
              status: true,
              appointmentId: true,
              appointment: {
                select: {
                  id: true,
                  appointmentNumber: true,
                  date: true,
                },
              },
              doctor: {
                select: {
                  id: true,
                  name: true,
                  colorCode: true,
                },
              },
            },
          },
        },
      }),
      this.prisma.incomeProductLine.aggregate({
        where: { tenantId, incomeRecord: baseIncomeWhere },
        _sum: { quantity: true, lineTotal: true },
        _count: { _all: true },
      }),
    ]);

    return {
      items,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1,
      summary: {
        totalQuantity: Number(summaryAgg._sum.quantity || 0),
        totalItems: summaryAgg._count._all || 0,
        totalAmount: Number(summaryAgg._sum.lineTotal || 0),
      },
    };
  }

  /**
   * Paginated services history for a specific patient
   */
  async findPatientServices(
    tenantId: string,
    patientId: string,
    query: QueryPatientActivityDto,
    actor: AuthenticatedUser,
  ) {
    await this.assertPatientAccess(tenantId, patientId, actor);

    const page = Math.max(1, Number(query?.page) || 1);
    const limit = Math.max(1, Math.min(100, Number(query?.limit) || 10));
    const skip = (page - 1) * limit;

    const baseIncomeWhere = this.buildActivePatientIncomeWhere(tenantId, patientId);
    const where: Prisma.IncomeServiceLineWhereInput = {
      tenantId,
      incomeRecord: baseIncomeWhere,
    };

    if (query?.status === 'COMPLETED') {
      where.isCompleted = true;
    } else if (query?.status === 'PENDING') {
      where.isCompleted = false;
    } else if (query?.status === 'PAID') {
      where.paymentStatus = 'PAID';
    }

    if (query?.search?.trim()) {
      const q = query.search.trim();
      where.OR = [
        { serviceName: { contains: q, mode: 'insensitive' } },
        { doctor: { name: { contains: q, mode: 'insensitive' } } },
        { incomeRecord: { incomeNumber: { contains: q, mode: 'insensitive' } } },
        { incomeRecord: { appointment: { appointmentNumber: { contains: q, mode: 'insensitive' } } } },
      ];
    }

    const [total, items, allAgg, completedAgg] = await Promise.all([
      this.prisma.incomeServiceLine.count({ where }),
      this.prisma.incomeServiceLine.findMany({
        where,
        skip,
        take: limit,
        orderBy: [{ completedAt: 'desc' }, { createdAt: 'desc' }],
        include: {
          service: {
            select: {
              id: true,
              name: true,
            },
          },
          doctor: {
            select: {
              id: true,
              name: true,
              colorCode: true,
            },
          },
          completedBy: {
            select: {
              id: true,
              name: true,
            },
          },
          incomeRecord: {
            select: {
              id: true,
              incomeNumber: true,
              incomeType: true,
              incomeDate: true,
              status: true,
              appointmentId: true,
              appointment: {
                select: {
                  id: true,
                  appointmentNumber: true,
                  date: true,
                },
              },
            },
          },
        },
      }),
      this.prisma.incomeServiceLine.aggregate({
        where: { tenantId, incomeRecord: baseIncomeWhere },
        _sum: { quantity: true },
        _count: { _all: true },
      }),
      this.prisma.incomeServiceLine.aggregate({
        where: { tenantId, isCompleted: true, incomeRecord: baseIncomeWhere },
        _sum: { quantity: true, lineTotal: true },
        _count: { _all: true },
      }),
    ]);

    const totalLines = allAgg._count._all || 0;
    const completedCount = completedAgg._count._all || 0;

    return {
      items,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1,
      summary: {
        totalLines,
        completedCount,
        pendingCount: Math.max(0, totalLines - completedCount),
        totalQuantity: Number(completedAgg._sum.quantity || 0),
        completedAmount: Number(completedAgg._sum.lineTotal || 0),
      },
    };
  }

  /**
   * Paginated payment history (transactions or invoices summary) for a specific patient
   */
  async findPatientPayments(
    tenantId: string,
    patientId: string,
    query: QueryPatientActivityDto,
    actor: AuthenticatedUser,
  ) {
    await this.assertPatientAccess(tenantId, patientId, actor);

    const page = Math.max(1, Number(query?.page) || 1);
    const limit = Math.max(1, Math.min(100, Number(query?.limit) || 10));
    const skip = (page - 1) * limit;
    const view: 'transactions' | 'invoices' =
      query?.view === 'invoices' ? 'invoices' : 'transactions';

    const baseIncomeWhere = this.buildActivePatientIncomeWhere(tenantId, patientId);

    const [incomeAgg, paymentAgg, invoicesCount, transactionsCount] = await Promise.all([
      this.prisma.incomeRecord.aggregate({
        where: baseIncomeWhere,
        _sum: { grandTotal: true, totalPaid: true, balanceDue: true },
      }),
      this.prisma.incomePayment.aggregate({
        where: { tenantId, incomeRecord: baseIncomeWhere },
        _sum: { amount: true, advanceUsed: true },
      }),
      this.prisma.incomeRecord.count({ where: baseIncomeWhere }),
      this.prisma.incomePayment.count({ where: { tenantId, incomeRecord: baseIncomeWhere } }),
    ]);

    const summary = {
      totalBilled: Number(incomeAgg._sum.grandTotal || 0),
      totalPaid: Number(incomeAgg._sum.totalPaid || 0),
      directPaid: Number(paymentAgg._sum.amount || 0),
      advanceApplied: Number(paymentAgg._sum.advanceUsed || 0),
      pendingBalance: Number(incomeAgg._sum.balanceDue || 0),
      invoicesCount,
      transactionsCount,
    };

    if (view === 'invoices') {
      const andConditions: Prisma.IncomeRecordWhereInput[] = [baseIncomeWhere];

      if (query?.incomeType === 'APPOINTMENT' || query?.incomeType === 'INVENTORY') {
        andConditions.push({ incomeType: query.incomeType });
      }

      if (query?.status && query.status !== 'ALL') {
        if (query.status === 'PAID') {
          andConditions.push({ totalPaid: { gt: 0 }, balanceDue: { lte: 0 } });
        } else if (query.status === 'PARTIAL') {
          andConditions.push({ totalPaid: { gt: 0 }, balanceDue: { gt: 0 } });
        } else if (query.status === 'PENDING') {
          andConditions.push({ totalPaid: { equals: 0 }, grandTotal: { gt: 0 } });
        }
      }

      if (query?.search?.trim()) {
        const q = query.search.trim();
        andConditions.push({
          OR: [
            { incomeNumber: { contains: q, mode: 'insensitive' } },
            { notes: { contains: q, mode: 'insensitive' } },
            { appointment: { appointmentNumber: { contains: q, mode: 'insensitive' } } },
            { doctor: { name: { contains: q, mode: 'insensitive' } } },
          ],
        });
      }

      const invoiceWhere: Prisma.IncomeRecordWhereInput = { AND: andConditions };

      const [total, items] = await Promise.all([
        this.prisma.incomeRecord.count({ where: invoiceWhere }),
        this.prisma.incomeRecord.findMany({
          where: invoiceWhere,
          skip,
          take: limit,
          orderBy: [{ incomeDate: 'desc' }, { createdAt: 'desc' }],
          include: {
            appointment: {
              select: {
                id: true,
                appointmentNumber: true,
                date: true,
                status: true,
              },
            },
            doctor: {
              select: {
                id: true,
                name: true,
                colorCode: true,
              },
            },
            _count: {
              select: {
                serviceLines: true,
                productLines: true,
                payments: true,
              },
            },
          },
        }),
      ]);

      return {
        view,
        items,
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit) || 1,
        summary,
      };
    }

    // Default: Payment Transactions (IncomePayment)
    const payAndConditions: Prisma.IncomePaymentWhereInput[] = [
      { tenantId, incomeRecord: baseIncomeWhere },
    ];

    if (query?.incomeType === 'APPOINTMENT' || query?.incomeType === 'INVENTORY') {
      payAndConditions.push({
        incomeRecord: { incomeType: query.incomeType },
      });
    }

    if (query?.status === 'DIRECT') {
      payAndConditions.push({ amount: { gt: 0 } });
    } else if (query?.status === 'ADVANCE_USED') {
      payAndConditions.push({ advanceUsed: { gt: 0 } });
    }

    if (query?.search?.trim()) {
      const q = query.search.trim();
      payAndConditions.push({
        OR: [
          { paymentMethodName: { contains: q, mode: 'insensitive' } },
          { notes: { contains: q, mode: 'insensitive' } },
          { incomeRecord: { incomeNumber: { contains: q, mode: 'insensitive' } } },
          { incomeRecord: { appointment: { appointmentNumber: { contains: q, mode: 'insensitive' } } } },
          { incomeRecord: { doctor: { name: { contains: q, mode: 'insensitive' } } } },
          { advancePayment: { receiptNumber: { contains: q, mode: 'insensitive' } } },
          {
            advanceUsages: {
              some: {
                advancePayment: { receiptNumber: { contains: q, mode: 'insensitive' } },
              },
            },
          },
        ],
      });
    }

    const payWhere: Prisma.IncomePaymentWhereInput = { AND: payAndConditions };

    const [total, items] = await Promise.all([
      this.prisma.incomePayment.count({ where: payWhere }),
      this.prisma.incomePayment.findMany({
        where: payWhere,
        skip,
        take: limit,
        orderBy: [{ paymentDate: 'desc' }, { createdAt: 'desc' }],
        include: {
          incomeRecord: {
            select: {
              id: true,
              incomeNumber: true,
              incomeType: true,
              incomeDate: true,
              grandTotal: true,
              balanceDue: true,
              appointmentId: true,
              appointment: {
                select: {
                  id: true,
                  appointmentNumber: true,
                  date: true,
                },
              },
              doctor: {
                select: {
                  id: true,
                  name: true,
                  colorCode: true,
                },
              },
            },
          },
          advancePayment: {
            select: {
              id: true,
              receiptNumber: true,
            },
          },
          advanceUsages: {
            select: {
              id: true,
              amountUsed: true,
              advancePayment: {
                select: {
                  id: true,
                  receiptNumber: true,
                },
              },
            },
          },
          createdBy: {
            select: {
              id: true,
              name: true,
            },
          },
        },
      }),
    ]);

    return {
      view,
      items,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1,
      summary,
    };
  }

  /**
   * Read-only clinical history (odontogram diagnostics, treatments, proposed treatment plans)
   */
  async findPatientClinicalHistory(
    tenantId: string,
    patientId: string,
    actor: AuthenticatedUser,
  ) {
    await this.assertPatientAccess(tenantId, patientId, actor);

    const odontogram = await this.prisma.patientOdontogram.findUnique({
      where: { patientId },
      include: {
        diagnostics: {
          include: {
            diagnostic: {
              select: { id: true, name: true, color: true },
            },
            diagnosedBy: {
              select: { id: true, name: true, email: true },
            },
          },
          orderBy: [{ diagnosedAt: 'desc' }, { createdAt: 'desc' }],
        },
        treatments: {
          include: {
            treatment: {
              select: { id: true, name: true, color: true },
            },
            createdBy: {
              select: { id: true, name: true, email: true },
            },
          },
          orderBy: [{ createdAt: 'desc' }],
        },
      },
    });

    const proposedPlan = (odontogram?.proposedPlan as any) || null;
    const planGroups = Array.isArray(proposedPlan?.groups) ? proposedPlan.groups : [];

    // Resolve doctor & service names for proposed treatment plan items
    const doctorIds = new Set<string>();
    const serviceIds = new Set<string>();
    for (const grp of planGroups) {
      for (const it of Array.isArray(grp?.items) ? grp.items : []) {
        if (it?.doctorId && it.doctorId !== 'unassigned') doctorIds.add(it.doctorId);
        if (it?.serviceId) serviceIds.add(it.serviceId);
      }
    }

    const [docs, srvs] = await Promise.all([
      doctorIds.size > 0
        ? this.prisma.user.findMany({
            where: { id: { in: Array.from(doctorIds) } },
            select: { id: true, name: true },
          })
        : Promise.resolve([]),
      serviceIds.size > 0
        ? this.prisma.service.findMany({
            where: { id: { in: Array.from(serviceIds) } },
            select: { id: true, name: true },
          })
        : Promise.resolve([]),
    ]);

    const doctorMap = new Map(docs.map((d) => [d.id, d.name]));
    const serviceMap = new Map(srvs.map((s) => [s.id, s.name]));

    const enrichedPlans = planGroups.map((grp: any) => {
      const items = (Array.isArray(grp.items) ? grp.items : []).map((it: any) => ({
        ...it,
        doctorName: it.doctorId ? doctorMap.get(it.doctorId) || null : null,
        serviceName: it.serviceId ? serviceMap.get(it.serviceId) || null : null,
      }));
      const totalAmount = items.reduce(
        (sum: number, it: any) => sum + Number(it.subtotal || 0),
        0,
      );
      return {
        id: grp.id,
        name: grp.name,
        status: grp.status || (grp.confirmed ? 'ACCEPTED' : 'CREATED'),
        confirmed: Boolean(grp.confirmed),
        itemsCount: items.length,
        totalAmount,
        items,
      };
    });

    return {
      odontogram: odontogram
        ? {
            id: odontogram.id,
            teethModel: odontogram.teethModel,
            notes: odontogram.notes,
            updatedAt: odontogram.updatedAt,
          }
        : null,
      diagnostics: odontogram?.diagnostics || [],
      treatments: odontogram?.treatments || [],
      treatmentPlans: enrichedPlans,
    };
  }
}
