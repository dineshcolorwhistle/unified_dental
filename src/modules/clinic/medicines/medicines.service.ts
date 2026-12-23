import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { MedicineStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../../../shared/prisma/prisma.service';
import { AuthenticatedUser } from '../../../shared/common/decorators/current-user.decorator';
import {
  resolveActorAssignedBranchId,
  resolveActorRoleMatch,
  resolveActorTenantAdmin,
} from '../../../shared/common/utils/actor-scope.util';
import { CreateMedicineDto, QueryMedicinesDto, UpdateMedicineDto } from './dto';

@Injectable()
export class MedicinesService {
  private readonly logger = new Logger(MedicinesService.name);

  constructor(private readonly prisma: PrismaService) {}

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
   * View/Read access: strictly Clinic Admin (assigned branch) or Tenant Admin (all/filtered branches).
   */
  private async assertReadScope(
    actor: AuthenticatedUser,
    tenantId: string,
    requestedBranchId?: string,
  ): Promise<{ isTenantAdmin: boolean; branchId: string | null }> {
    if (!tenantId) throw new BadRequestException('Tenant ID is required');

    const isTenantAdminUser = await this.isTenantAdmin(actor, tenantId);
    if (isTenantAdminUser) {
      if (requestedBranchId && requestedBranchId !== 'all' && requestedBranchId !== 'ALL') {
        const branch = await this.prisma.branch.findFirst({
          where: { id: requestedBranchId, tenantId, moduleKey: 'CLINIC' },
          select: { id: true },
        });
        if (!branch) {
          throw new BadRequestException('Specified clinic branch is invalid.');
        }
        return { isTenantAdmin: true, branchId: branch.id };
      }
      return { isTenantAdmin: true, branchId: null };
    }

    const isClinicAdminUser = await this.isClinicAdmin(actor, tenantId);
    if (!isClinicAdminUser) {
      throw new ForbiddenException(
        'Only Clinic Administrators and Tenant Administrators can view clinic medicines.',
      );
    }

    const branchId = await resolveActorAssignedBranchId(
      this.prisma,
      actor,
      tenantId,
      'CLINIC',
      ['clinic-admin'],
    );
    if (!branchId) {
      throw new ForbiddenException(
        'Your Clinic Administrator account is not assigned to a Dental Clinic branch.',
      );
    }

    return { isTenantAdmin: false, branchId };
  }

  /**
   * Write access (Create / Edit / Update): strictly Clinic Admin only.
   */
  private async assertClinicAdminWriteScope(
    actor: AuthenticatedUser,
    tenantId: string,
  ): Promise<string> {
    if (!tenantId) throw new BadRequestException('Tenant ID is required');

    const isTenantAdminUser = await this.isTenantAdmin(actor, tenantId);
    const isClinicAdminUser = await this.isClinicAdmin(actor, tenantId);

    if (isTenantAdminUser || !isClinicAdminUser) {
      throw new ForbiddenException(
        'Only Clinic Administrators can create, edit, or update clinic medicines.',
      );
    }

    const branchId = await resolveActorAssignedBranchId(
      this.prisma,
      actor,
      tenantId,
      'CLINIC',
      ['clinic-admin'],
    );
    if (!branchId) {
      throw new ForbiddenException(
        'Your Clinic Administrator account is not assigned to a Dental Clinic branch.',
      );
    }

    return branchId;
  }

  /**
   * Delete access: strictly Tenant Admin only.
   */
  private async assertTenantAdminDeleteScope(
    actor: AuthenticatedUser,
    tenantId: string,
  ): Promise<void> {
    if (!tenantId) throw new BadRequestException('Tenant ID is required');
    const isTenantAdminUser = await this.isTenantAdmin(actor, tenantId);
    if (!isTenantAdminUser) {
      throw new ForbiddenException(
        'Only Tenant Administrators have permission to delete clinic medicines.',
      );
    }
  }

  async getStats(tenantId: string, actor: AuthenticatedUser, branchId?: string) {
    const scope = await this.assertReadScope(actor, tenantId, branchId);
    const baseWhere: Prisma.MedicineWhereInput = {
      tenantId,
      ...(scope.branchId ? { branchId: scope.branchId } : {}),
    };

    const [total, active, inactive, distinctCategories] = await Promise.all([
      this.prisma.medicine.count({ where: baseWhere }),
      this.prisma.medicine.count({ where: { ...baseWhere, status: MedicineStatus.ACTIVE } }),
      this.prisma.medicine.count({ where: { ...baseWhere, status: MedicineStatus.INACTIVE } }),
      this.prisma.medicine.findMany({
        where: { ...baseWhere, category: { not: null } },
        distinct: ['category'],
        select: { category: true },
      }),
    ]);

    const categories = distinctCategories
      .map((c) => c.category?.trim())
      .filter((c): c is string => Boolean(c));

    return {
      total,
      active,
      inactive,
      categoriesCount: categories.length,
      categories,
    };
  }

  async findAll(tenantId: string, actor: AuthenticatedUser, query: QueryMedicinesDto) {
    const scope = await this.assertReadScope(actor, tenantId, query?.branchId);

    const page = Math.max(1, Number(query?.page) || 1);
    const limit = Math.max(1, Math.min(100, Number(query?.limit) || 10));
    const skip = (page - 1) * limit;

    const where: Prisma.MedicineWhereInput = {
      tenantId,
      ...(scope.branchId ? { branchId: scope.branchId } : {}),
    };

    if (query?.status && query.status !== 'ALL') {
      if (query.status === MedicineStatus.ACTIVE || query.status === MedicineStatus.INACTIVE) {
        where.status = query.status;
      }
    }

    if (query?.category && query.category !== 'ALL') {
      where.category = { equals: query.category.trim(), mode: 'insensitive' };
    }

    if (query?.dosageForm && query.dosageForm !== 'ALL') {
      where.dosageForm = { equals: query.dosageForm.trim(), mode: 'insensitive' };
    }

    if (query?.search && query.search.trim()) {
      const q = query.search.trim();
      where.OR = [
        { name: { contains: q, mode: 'insensitive' } },
        { category: { contains: q, mode: 'insensitive' } },
        { dosage: { contains: q, mode: 'insensitive' } },
        { dosageForm: { contains: q, mode: 'insensitive' } },
        { defaultFrequency: { contains: q, mode: 'insensitive' } },
        { defaultDuration: { contains: q, mode: 'insensitive' } },
        { instructions: { contains: q, mode: 'insensitive' } },
        { description: { contains: q, mode: 'insensitive' } },
      ];
    }

    const [total, medicines] = await Promise.all([
      this.prisma.medicine.count({ where }),
      this.prisma.medicine.findMany({
        where,
        skip,
        take: limit,
        orderBy: [{ name: 'asc' }, { createdAt: 'desc' }],
        include: {
          branch: { select: { id: true, name: true, code: true } },
          createdBy: { select: { id: true, name: true, email: true } },
        },
      }),
    ]);

    return {
      medicines,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1,
    };
  }

  async findOne(tenantId: string, id: string, actor: AuthenticatedUser) {
    const scope = await this.assertReadScope(actor, tenantId);

    const record = await this.prisma.medicine.findFirst({
      where: { id, tenantId },
      include: {
        branch: { select: { id: true, name: true, code: true } },
        createdBy: { select: { id: true, name: true, email: true } },
      },
    });

    if (!record) {
      throw new NotFoundException('Medicine not found.');
    }

    if (!scope.isTenantAdmin && record.branchId !== scope.branchId) {
      throw new ForbiddenException(
        'You do not have permission to view a medicine outside your assigned branch.',
      );
    }

    return record;
  }

  async create(dto: CreateMedicineDto, tenantId: string, actor: AuthenticatedUser) {
    const branchId = await this.assertClinicAdminWriteScope(actor, tenantId);

    if (dto.branchId && dto.branchId !== branchId) {
      throw new ForbiddenException(
        'Clinic Administrators can only create medicines in their assigned clinic branch.',
      );
    }

    const trimmedName = dto.name.trim();
    const trimmedDosage = dto.dosage?.trim() || null;

    const duplicate = await this.prisma.medicine.findFirst({
      where: {
        tenantId,
        branchId,
        name: { equals: trimmedName, mode: 'insensitive' },
        ...(trimmedDosage
          ? { dosage: { equals: trimmedDosage, mode: 'insensitive' } }
          : { OR: [{ dosage: null }, { dosage: '' }] }),
      },
      select: { id: true },
    });

    if (duplicate) {
      throw new ConflictException(
        trimmedDosage
          ? `A medicine named "${trimmedName}" (${trimmedDosage}) already exists in this branch.`
          : `A medicine named "${trimmedName}" already exists in this branch.`,
      );
    }

    const created = await this.prisma.medicine.create({
      data: {
        tenantId,
        branchId,
        name: trimmedName,
        category: dto.category?.trim() || null,
        dosageForm: dto.dosageForm?.trim() || null,
        dosage: trimmedDosage,
        defaultFrequency: dto.defaultFrequency?.trim() || null,
        defaultDuration: dto.defaultDuration?.trim() || null,
        instructions: dto.instructions?.trim() || null,
        description: dto.description?.trim() || null,
        status: MedicineStatus.ACTIVE,
        createdById: actor.id,
      },
      include: {
        branch: { select: { id: true, name: true, code: true } },
        createdBy: { select: { id: true, name: true, email: true } },
      },
    });

    try {
      await this.prisma.auditLog.create({
        data: {
          tenantId,
          branchId,
          moduleKey: 'CLINIC',
          userId: actor.id,
          action: 'CREATE_MEDICINE',
          resourceType: 'MEDICINE',
          resourceId: created.id,
          newValues: created as any,
        },
      });
    } catch (err: any) {
      this.logger.warn(`Failed to write audit log for medicine creation: ${err?.message}`);
    }

    return created;
  }

  async update(id: string, dto: UpdateMedicineDto, tenantId: string, actor: AuthenticatedUser) {
    const branchId = await this.assertClinicAdminWriteScope(actor, tenantId);

    const existing = await this.prisma.medicine.findFirst({
      where: { id, tenantId },
    });

    if (!existing) {
      throw new NotFoundException('Medicine not found.');
    }

    if (existing.branchId !== branchId) {
      throw new ForbiddenException(
        'You do not have permission to edit medicines outside your assigned branch.',
      );
    }

    const nextName = dto.name !== undefined ? dto.name.trim() : existing.name;
    const nextDosage =
      dto.dosage !== undefined ? dto.dosage?.trim() || null : existing.dosage || null;

    const duplicate = await this.prisma.medicine.findFirst({
      where: {
        tenantId,
        branchId: existing.branchId,
        id: { not: id },
        name: { equals: nextName, mode: 'insensitive' },
        ...(nextDosage
          ? { dosage: { equals: nextDosage, mode: 'insensitive' } }
          : { OR: [{ dosage: null }, { dosage: '' }] }),
      },
      select: { id: true },
    });

    if (duplicate) {
      throw new ConflictException(
        nextDosage
          ? `A medicine named "${nextName}" (${nextDosage}) already exists in this branch.`
          : `A medicine named "${nextName}" already exists in this branch.`,
      );
    }

    const updated = await this.prisma.medicine.update({
      where: { id },
      data: {
        ...(dto.name !== undefined && { name: nextName }),
        ...(dto.category !== undefined && { category: dto.category?.trim() || null }),
        ...(dto.dosageForm !== undefined && { dosageForm: dto.dosageForm?.trim() || null }),
        ...(dto.dosage !== undefined && { dosage: nextDosage }),
        ...(dto.defaultFrequency !== undefined && {
          defaultFrequency: dto.defaultFrequency?.trim() || null,
        }),
        ...(dto.defaultDuration !== undefined && {
          defaultDuration: dto.defaultDuration?.trim() || null,
        }),
        ...(dto.instructions !== undefined && { instructions: dto.instructions?.trim() || null }),
        ...(dto.description !== undefined && { description: dto.description?.trim() || null }),
        ...(dto.status !== undefined && { status: dto.status }),
      },
      include: {
        branch: { select: { id: true, name: true, code: true } },
        createdBy: { select: { id: true, name: true, email: true } },
      },
    });

    try {
      await this.prisma.auditLog.create({
        data: {
          tenantId,
          branchId: existing.branchId,
          moduleKey: 'CLINIC',
          userId: actor.id,
          action: 'UPDATE_MEDICINE',
          resourceType: 'MEDICINE',
          resourceId: id,
          oldValues: existing as any,
          newValues: updated as any,
        },
      });
    } catch (err: any) {
      this.logger.warn(`Failed to write audit log for medicine update: ${err?.message}`);
    }

    return updated;
  }

  async remove(id: string, tenantId: string, actor: AuthenticatedUser) {
    await this.assertTenantAdminDeleteScope(actor, tenantId);

    const existing = await this.prisma.medicine.findFirst({
      where: { id, tenantId },
    });

    if (!existing) {
      throw new NotFoundException('Medicine not found.');
    }

    await this.prisma.medicine.delete({ where: { id } });

    try {
      await this.prisma.auditLog.create({
        data: {
          tenantId,
          branchId: existing.branchId,
          moduleKey: 'CLINIC',
          userId: actor.id,
          action: 'DELETE_MEDICINE',
          resourceType: 'MEDICINE',
          resourceId: id,
          oldValues: existing as any,
        },
      });
    } catch (err: any) {
      this.logger.warn(`Failed to write audit log for medicine deletion: ${err?.message}`);
    }

    return { success: true, message: `Medicine "${existing.name}" has been deleted.` };
  }
}
