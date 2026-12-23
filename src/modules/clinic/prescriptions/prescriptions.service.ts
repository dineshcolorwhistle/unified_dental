import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../shared/prisma/prisma.service';
import { AuthenticatedUser } from '../../../shared/common/decorators/current-user.decorator';
import {
  resolveActorAssignedBranchId,
  resolveActorRoleMatch,
  resolveActorTenantAdmin,
} from '../../../shared/common/utils/actor-scope.util';
import { parseCalendarDate } from '../../../shared/common/utils/timezone.util';
import { NotificationsGateway } from '../../../core/notifications/notifications.gateway';
import {
  CreatePrescriptionDto,
  CreatePrescriptionItemDto,
  QueryPrescriptionsDto,
  UpdatePrescriptionDto,
} from './dto';

@Injectable()
export class PrescriptionsService {
  private readonly logger = new Logger(PrescriptionsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notificationsGateway: NotificationsGateway,
  ) {}

  private async isTenantAdmin(actor: AuthenticatedUser, tenantId: string): Promise<boolean> {
    return resolveActorTenantAdmin(this.prisma, actor, tenantId);
  }

  private async isClinicAdmin(actor: AuthenticatedUser, tenantId: string): Promise<boolean> {
    return resolveActorRoleMatch(
      this.prisma,
      actor,
      tenantId,
      ['clinic-admin', 'clinic_admin'],
      ['clinic admin', 'clinic administrator'],
    );
  }

  /**
   * Read access: strictly Clinic Admin (assigned branch) or Tenant Admin.
   */
  private async assertReadAccess(
    actor: AuthenticatedUser,
    tenantId: string,
    patientId: string,
  ) {
    if (!tenantId) throw new BadRequestException('Tenant ID is required');
    if (!patientId) throw new BadRequestException('Patient ID is required');

    const isTenantAdminUser = await this.isTenantAdmin(actor, tenantId);
    const isClinicAdminUser = await this.isClinicAdmin(actor, tenantId);

    if (!isTenantAdminUser && !isClinicAdminUser) {
      throw new ForbiddenException(
        'Only Clinic Administrators and Tenant Administrators can view patient prescriptions.',
      );
    }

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
      },
    });

    if (!patient) {
      throw new NotFoundException(`Patient with ID '${patientId}' not found`);
    }

    if (!isTenantAdminUser) {
      const assignedBranchId = await resolveActorAssignedBranchId(
        this.prisma,
        actor,
        tenantId,
        'CLINIC',
        ['clinic-admin'],
      );
      if (!assignedBranchId || patient.branchId !== assignedBranchId) {
        throw new ForbiddenException(
          'You do not have permission to access prescriptions outside your assigned clinic branch.',
        );
      }
    }

    return { patient, isTenantAdmin: isTenantAdminUser };
  }

  /**
   * Write access (Create / Edit / Update): strictly Clinic Admin only.
   */
  private async assertClinicAdminWriteAccess(
    actor: AuthenticatedUser,
    tenantId: string,
    patientId: string,
  ) {
    if (!tenantId) throw new BadRequestException('Tenant ID is required');
    if (!patientId) throw new BadRequestException('Patient ID is required');

    const isTenantAdminUser = await this.isTenantAdmin(actor, tenantId);
    const isClinicAdminUser = await this.isClinicAdmin(actor, tenantId);

    if (isTenantAdminUser || !isClinicAdminUser) {
      throw new ForbiddenException(
        'Only Clinic Administrators have permission to create, edit, or update prescriptions.',
      );
    }

    const assignedBranchId = await resolveActorAssignedBranchId(
      this.prisma,
      actor,
      tenantId,
      'CLINIC',
      ['clinic-admin'],
    );
    if (!assignedBranchId) {
      throw new ForbiddenException(
        'Your Clinic Administrator account is not assigned to a Dental Clinic branch.',
      );
    }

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
      },
    });

    if (!patient) {
      throw new NotFoundException(`Patient with ID '${patientId}' not found`);
    }

    if (patient.branchId !== assignedBranchId) {
      throw new ForbiddenException(
        'You do not have permission to manage prescriptions for a patient outside your assigned branch.',
      );
    }

    return { patient, assignedBranchId };
  }

  /**
   * Delete access: strictly Tenant Admin only.
   */
  private async assertTenantAdminDeleteAccess(
    actor: AuthenticatedUser,
    tenantId: string,
  ): Promise<void> {
    if (!tenantId) throw new BadRequestException('Tenant ID is required');
    const isTenantAdminUser = await this.isTenantAdmin(actor, tenantId);
    if (!isTenantAdminUser) {
      throw new ForbiddenException(
        'Only Tenant Administrators have permission to delete patient prescriptions.',
      );
    }
  }

  private async generatePrescriptionNumber(tenantId: string): Promise<string> {
    const year = new Date().getFullYear();
    const prefix = `RX-${year}-`;

    const last = await this.prisma.patientPrescription.findFirst({
      where: {
        tenantId,
        prescriptionNumber: { startsWith: prefix },
      },
      orderBy: { prescriptionNumber: 'desc' },
      select: { prescriptionNumber: true },
    });

    let nextSeq = 1;
    if (last?.prescriptionNumber) {
      const parts = last.prescriptionNumber.split('-');
      const numPart = parseInt(parts[2], 10);
      if (!isNaN(numPart)) {
        nextSeq = numPart + 1;
      }
    }

    return `${prefix}${nextSeq.toString().padStart(4, '0')}`;
  }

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
    return {
      tenantName: tenant?.name || '',
      logoUrl: settings.logoUrl || null,
      currency: settings.currency || 'MXN',
      defaultBranch: preferredBranch || fallbackBranch || null,
    };
  }

  private async validateDoctorAndMedicines(
    tenantId: string,
    doctorId: string | null | undefined,
    items: CreatePrescriptionItemDto[],
  ) {
    let resolvedDoctorId: string | null = null;
    if (doctorId && doctorId.trim()) {
      const doc = await this.prisma.user.findFirst({
        where: {
          id: doctorId.trim(),
          memberships: { some: { tenantId } },
        },
        select: { id: true },
      });
      if (!doc) {
        throw new BadRequestException('Selected doctor does not exist or belong to this organization.');
      }
      resolvedDoctorId = doc.id;
    }

    const medicineIds = Array.from(
      new Set(items.map((it) => it.medicineId).filter((id): id is string => Boolean(id))),
    );
    if (medicineIds.length > 0) {
      const found = await this.prisma.medicine.findMany({
        where: { id: { in: medicineIds }, tenantId },
        select: { id: true },
      });
      const validSet = new Set(found.map((m) => m.id));
      for (const mId of medicineIds) {
        if (!validSet.has(mId)) {
          throw new BadRequestException(`Referenced medicine (${mId}) does not belong to this organization.`);
        }
      }
    }

    return resolvedDoctorId;
  }

  private mapItemsPayload(
    tenantId: string,
    items: CreatePrescriptionItemDto[],
  ): Array<Omit<Prisma.PrescriptionItemUncheckedCreateInput, 'prescriptionId'>> {
    return items.map((item, idx) => ({
      tenantId,
      medicineId: item.medicineId || null,
      medicineName: item.medicineName.trim(),
      category: item.category?.trim() || null,
      dosageForm: item.dosageForm?.trim() || null,
      dosage: item.dosage?.trim() || null,
      frequency: item.frequency?.trim() || null,
      duration: item.duration?.trim() || null,
      quantity: item.quantity?.trim() || null,
      instructions: item.instructions?.trim() || null,
      description: item.description?.trim() || null,
      sortOrder: item.sortOrder !== undefined ? item.sortOrder : idx,
    }));
  }

  private async enrichDoctorProfiles<
    T extends { doctorId?: string | null; doctor?: { email?: string | null } | null },
  >(tenantId: string, prescriptions: T[]): Promise<T[]> {
    const doctorEmails = Array.from(
      new Set(
        prescriptions
          .map((p) => p.doctor?.email?.trim())
          .filter((email): email is string => Boolean(email)),
      ),
    );
    if (doctorEmails.length === 0) return prescriptions;

    const docProfiles = await this.prisma.doctor.findMany({
      where: {
        tenantId,
        moduleKey: 'CLINIC',
        OR: doctorEmails.map((email) => ({
          email: { equals: email, mode: 'insensitive' as const },
        })),
      },
      select: {
        email: true,
        specialization: true,
        qualification: true,
        externalId: true,
      },
    });
    const profileMap = new Map<string, (typeof docProfiles)[number]>();
    for (const d of docProfiles) {
      if (d.email) {
        profileMap.set(d.email.toLowerCase(), d);
      }
    }

    return prescriptions.map((rx) => {
      if (!rx.doctor) return rx;
      const meta = rx.doctor.email
        ? profileMap.get(rx.doctor.email.toLowerCase())
        : undefined;
      return {
        ...rx,
        doctor: {
          ...rx.doctor,
          specialization: meta?.specialization || null,
          qualification: meta?.qualification || null,
          licenseNumber: meta?.externalId || null,
        },
      };
    });
  }

  private readonly prescriptionInclude = {
    branch: {
      select: { id: true, name: true, code: true },
    },
    doctor: {
      select: { id: true, name: true, email: true, colorCode: true },
    },
    createdBy: {
      select: { id: true, name: true, email: true },
    },
    items: {
      orderBy: [{ sortOrder: 'asc' as const }, { createdAt: 'asc' as const }],
      include: {
        medicine: {
          select: { id: true, name: true, status: true },
        },
      },
    },
  };

  async findPatientPrescriptions(
    tenantId: string,
    patientId: string,
    query: QueryPrescriptionsDto,
    actor: AuthenticatedUser,
  ) {
    const { patient } = await this.assertReadAccess(actor, tenantId, patientId);

    const page = Math.max(1, Number(query?.page) || 1);
    const limit = Math.max(1, Math.min(100, Number(query?.limit) || 10));
    const skip = (page - 1) * limit;

    const where: Prisma.PatientPrescriptionWhereInput = {
      tenantId,
      patientId,
    };

    if (query?.search && query.search.trim()) {
      const q = query.search.trim();
      where.OR = [
        { prescriptionNumber: { contains: q, mode: 'insensitive' } },
        { diagnosis: { contains: q, mode: 'insensitive' } },
        { notes: { contains: q, mode: 'insensitive' } },
        { doctor: { name: { contains: q, mode: 'insensitive' } } },
        {
          items: {
            some: {
              OR: [
                { medicineName: { contains: q, mode: 'insensitive' } },
                { category: { contains: q, mode: 'insensitive' } },
                { dosage: { contains: q, mode: 'insensitive' } },
                { dosageForm: { contains: q, mode: 'insensitive' } },
                { frequency: { contains: q, mode: 'insensitive' } },
                { duration: { contains: q, mode: 'insensitive' } },
              ],
            },
          },
        },
      ];
    }

    const [total, rawPrescriptions, allCount, totalItemsCount, latestRx, clinic] =
      await Promise.all([
        this.prisma.patientPrescription.count({ where }),
        this.prisma.patientPrescription.findMany({
          where,
          skip,
          take: limit,
          orderBy: [{ prescriptionDate: 'desc' }, { createdAt: 'desc' }],
          include: this.prescriptionInclude,
        }),
        this.prisma.patientPrescription.count({ where: { tenantId, patientId } }),
        this.prisma.prescriptionItem.count({
          where: { tenantId, prescription: { patientId } },
        }),
        this.prisma.patientPrescription.findFirst({
          where: { tenantId, patientId },
          orderBy: [{ prescriptionDate: 'desc' }, { createdAt: 'desc' }],
          select: { prescriptionDate: true },
        }),
        this.resolveClinicInfo(tenantId, patient.branchId),
      ]);

    const prescriptions = await this.enrichDoctorProfiles(tenantId, rawPrescriptions);

    return {
      prescriptions,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1,
      summary: {
        totalPrescriptions: allCount,
        totalMedicinesCount: totalItemsCount,
        lastPrescribedDate: latestRx?.prescriptionDate || null,
      },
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
        allergies: patient.allergies,
        branch: patient.branch,
      },
      clinic,
    };
  }

  async findOne(
    tenantId: string,
    patientId: string,
    prescriptionId: string,
    actor: AuthenticatedUser,
  ) {
    const { patient } = await this.assertReadAccess(actor, tenantId, patientId);

    const record = await this.prisma.patientPrescription.findFirst({
      where: { id: prescriptionId, patientId, tenantId },
      include: this.prescriptionInclude,
    });

    if (!record) {
      throw new NotFoundException('Prescription not found.');
    }

    const [enriched] = await this.enrichDoctorProfiles(tenantId, [record]);
    const clinic = await this.resolveClinicInfo(tenantId, record.branchId || patient.branchId);

    return {
      ...enriched,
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
        allergies: patient.allergies,
        branch: patient.branch,
      },
      clinic,
    };
  }

  async create(
    tenantId: string,
    actor: AuthenticatedUser,
    dto: CreatePrescriptionDto,
    patientIdParam?: string,
  ) {
    const patientId = patientIdParam || dto.patientId;
    if (!patientId) {
      throw new BadRequestException('Patient ID is required');
    }

    const { patient, assignedBranchId } = await this.assertClinicAdminWriteAccess(
      actor,
      tenantId,
      patientId,
    );

    if (!dto.items || dto.items.length === 0) {
      throw new BadRequestException('At least one medicine item is required.');
    }

    const parsedDate = parseCalendarDate(dto.prescriptionDate);
    if (isNaN(parsedDate.getTime())) {
      throw new BadRequestException('Invalid prescription date format.');
    }

    const doctorId = await this.validateDoctorAndMedicines(tenantId, dto.doctorId, dto.items);
    const prescriptionNumber = await this.generatePrescriptionNumber(tenantId);
    const itemsData = this.mapItemsPayload(tenantId, dto.items);

    const created = await this.prisma.$transaction(async (tx) => {
      return tx.patientPrescription.create({
        data: {
          tenantId,
          branchId: patient.branchId || assignedBranchId,
          patientId,
          doctorId,
          createdById: actor.id,
          prescriptionNumber,
          prescriptionDate: parsedDate,
          diagnosis: dto.diagnosis?.trim() || null,
          notes: dto.notes?.trim() || null,
          items: {
            create: itemsData,
          },
        },
        include: this.prescriptionInclude,
      });
    });

    try {
      await this.prisma.auditLog.create({
        data: {
          tenantId,
          branchId: created.branchId,
          moduleKey: 'CLINIC',
          userId: actor.id,
          action: 'CREATE_PATIENT_PRESCRIPTION',
          resourceType: 'PATIENT_PRESCRIPTION',
          resourceId: created.id,
          newValues: {
            prescriptionNumber: created.prescriptionNumber,
            patientId,
            doctorId: created.doctorId,
            prescriptionDate: created.prescriptionDate,
            diagnosis: created.diagnosis,
            itemsCount: created.items.length,
          },
        },
      });
    } catch (err: any) {
      this.logger.warn(`Failed to record audit log for prescription creation: ${err?.message}`);
    }

    this.notificationsGateway.sendToTenant(tenantId, 'clinic:dashboard_updated', {
      type: 'prescription_created',
      patientId,
      prescriptionId: created.id,
    });

    const [enriched] = await this.enrichDoctorProfiles(tenantId, [created]);
    const clinic = await this.resolveClinicInfo(tenantId, created.branchId || patient.branchId);
    return { ...enriched, clinic };
  }

  async update(
    tenantId: string,
    patientId: string,
    prescriptionId: string,
    dto: UpdatePrescriptionDto,
    actor: AuthenticatedUser,
  ) {
    const { patient } = await this.assertClinicAdminWriteAccess(actor, tenantId, patientId);

    const existing = await this.prisma.patientPrescription.findFirst({
      where: { id: prescriptionId, patientId, tenantId },
      include: this.prescriptionInclude,
    });

    if (!existing) {
      throw new NotFoundException('Prescription not found.');
    }

    let parsedDate: Date | undefined;
    if (dto.prescriptionDate !== undefined) {
      parsedDate = parseCalendarDate(dto.prescriptionDate);
      if (isNaN(parsedDate.getTime())) {
        throw new BadRequestException('Invalid prescription date format.');
      }
    }

    const itemsToValidate = dto.items || [];
    const doctorIdToValidate = dto.doctorId !== undefined ? dto.doctorId : existing.doctorId;
    const resolvedDoctorId = await this.validateDoctorAndMedicines(
      tenantId,
      doctorIdToValidate,
      itemsToValidate,
    );

    const updated = await this.prisma.$transaction(async (tx) => {
      if (dto.items !== undefined) {
        await tx.prescriptionItem.deleteMany({
          where: { prescriptionId, tenantId },
        });
      }

      const itemsData = dto.items !== undefined ? this.mapItemsPayload(tenantId, dto.items) : null;

      return tx.patientPrescription.update({
        where: { id: prescriptionId },
        data: {
          ...(parsedDate !== undefined && { prescriptionDate: parsedDate }),
          ...(dto.doctorId !== undefined && { doctorId: resolvedDoctorId }),
          ...(dto.diagnosis !== undefined && { diagnosis: dto.diagnosis?.trim() || null }),
          ...(dto.notes !== undefined && { notes: dto.notes?.trim() || null }),
          ...(itemsData !== null && {
            items: {
              create: itemsData,
            },
          }),
        },
        include: this.prescriptionInclude,
      });
    });

    try {
      await this.prisma.auditLog.create({
        data: {
          tenantId,
          branchId: updated.branchId,
          moduleKey: 'CLINIC',
          userId: actor.id,
          action: 'UPDATE_PATIENT_PRESCRIPTION',
          resourceType: 'PATIENT_PRESCRIPTION',
          resourceId: prescriptionId,
          oldValues: {
            prescriptionDate: existing.prescriptionDate,
            doctorId: existing.doctorId,
            diagnosis: existing.diagnosis,
            itemsCount: existing.items.length,
          },
          newValues: {
            prescriptionDate: updated.prescriptionDate,
            doctorId: updated.doctorId,
            diagnosis: updated.diagnosis,
            itemsCount: updated.items.length,
          },
        },
      });
    } catch (err: any) {
      this.logger.warn(`Failed to record audit log for prescription update: ${err?.message}`);
    }

    this.notificationsGateway.sendToTenant(tenantId, 'clinic:dashboard_updated', {
      type: 'prescription_updated',
      patientId,
      prescriptionId: updated.id,
    });

    const [enriched] = await this.enrichDoctorProfiles(tenantId, [updated]);
    const clinic = await this.resolveClinicInfo(tenantId, updated.branchId || patient.branchId);
    return { ...enriched, clinic };
  }

  async remove(
    tenantId: string,
    patientId: string,
    prescriptionId: string,
    actor: AuthenticatedUser,
  ) {
    await this.assertTenantAdminDeleteAccess(actor, tenantId);

    const existing = await this.prisma.patientPrescription.findFirst({
      where: { id: prescriptionId, patientId, tenantId },
      include: { items: true },
    });

    if (!existing) {
      throw new NotFoundException('Prescription not found.');
    }

    await this.prisma.patientPrescription.delete({
      where: { id: prescriptionId },
    });

    try {
      await this.prisma.auditLog.create({
        data: {
          tenantId,
          branchId: existing.branchId,
          moduleKey: 'CLINIC',
          userId: actor.id,
          action: 'DELETE_PATIENT_PRESCRIPTION',
          resourceType: 'PATIENT_PRESCRIPTION',
          resourceId: prescriptionId,
          oldValues: {
            prescriptionNumber: existing.prescriptionNumber,
            patientId,
            itemsCount: existing.items.length,
          },
        },
      });
    } catch (err: any) {
      this.logger.warn(`Failed to record audit log for prescription deletion: ${err?.message}`);
    }

    this.notificationsGateway.sendToTenant(tenantId, 'clinic:dashboard_updated', {
      type: 'prescription_deleted',
      patientId,
      prescriptionId,
    });

    return {
      success: true,
      message: `Prescription ${existing.prescriptionNumber} deleted successfully.`,
    };
  }
}
