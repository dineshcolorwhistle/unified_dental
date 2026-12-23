import { BadRequestException } from '@nestjs/common';
import { BranchStatus, Prisma, PrismaClient, UserStatus } from '@prisma/client';

export type PrismaLikeClient = PrismaClient | Prisma.TransactionClient;

export const OWNER_ASSIGNABLE_ROLE_SLUGS = [
  'clinic-admin',
  'clinic-doctor',
  'lab-admin',
] as const;

export type OwnerAssignableRoleSlug = (typeof OWNER_ASSIGNABLE_ROLE_SLUGS)[number];

const TENANT_OWNER_ROLE_SLUGS = ['tenant-admin', 'admin', 'administrator'];

export interface TenantRoleBreakdownItem {
  role: string;
  count: number;
  ownerCount?: number;
}

export interface TenantMemberUsageResult {
  uniqueMembers: number;
  ownerExtraRolesCount: number;
  totalUsed: number;
  effectiveMaxMembers: number;
  remaining: number;
  percentage: number;
  breakdown: TenantRoleBreakdownItem[];
  orphanedMembershipIds: string[];
}

function isTenantAdminSlug(slug: string): boolean {
  const lower = slug.toLowerCase();
  return TENANT_OWNER_ROLE_SLUGS.includes(lower);
}

function isAssignableOwnerSlug(slug: string): slug is OwnerAssignableRoleSlug {
  return (OWNER_ASSIGNABLE_ROLE_SLUGS as readonly string[]).includes(slug.toLowerCase());
}

/**
 * Compute unified tenant member & seat usage:
 * - Each active/valid TenantMembership counts as 1 unique base member.
 * - Each additional branch-scoped role assigned to an Owner / Tenant Admin
 *   (clinic-admin, clinic-doctor, lab-admin) counts as +1 operational seat.
 */
export async function computeTenantMemberUsage(
  prisma: PrismaLikeClient,
  tenantId: string,
): Promise<TenantMemberUsageResult> {
  const tenant = await prisma.tenant.findUnique({
    where: { id: tenantId },
    include: {
      plan: { select: { memberCount: true } },
      memberships: {
        include: {
          user: {
            select: {
              id: true,
              status: true,
              userRoles: {
                where: { tenantId },
                include: {
                  role: { select: { slug: true, name: true } },
                  branch: { select: { id: true, status: true } },
                },
              },
            },
          },
        },
      },
    },
  });

  const effectiveMaxMembers =
    tenant?.maxMembers !== null && tenant?.maxMembers !== undefined
      ? Number(tenant.maxMembers)
      : tenant?.plan?.memberCount !== null && tenant?.plan?.memberCount !== undefined
      ? Number(tenant.plan.memberCount)
      : 10;

  const memberships = tenant?.memberships || [];
  const orphanedMembershipIds: string[] = [];

  let uniqueMembers = 0;
  let ownerExtraRolesCount = 0;

  let ownerCount = 0;
  let labAdminCount = 0;
  let labAdminOwnerCount = 0;
  let technicianCount = 0;
  let clinicAdminCount = 0;
  let clinicAdminOwnerCount = 0;
  let doctorCount = 0;
  let doctorOwnerCount = 0;
  let explicitStaffCount = 0;

  for (const m of memberships) {
    const userRoles = m.user?.userRoles || [];

    if (!m.isOwner && userRoles.length === 0) {
      orphanedMembershipIds.push(m.id);
      continue;
    }

    if (m.status === UserStatus.INACTIVE || m.user?.status === UserStatus.INACTIVE) {
      continue;
    }

    const roleSlugs = userRoles.map((ur) => ur.role?.slug?.toLowerCase() || '');
    const roleNames = userRoles.map((ur) => ur.role?.name?.toLowerCase() || '');

    const isOwnerOrTenantAdmin =
      Boolean(m.isOwner) ||
      roleSlugs.some((s) => isTenantAdminSlug(s)) ||
      roleNames.some((n) => n.includes('tenant admin'));

    if (isOwnerOrTenantAdmin) {
      uniqueMembers++;
      ownerCount++;

      // Count each active branch-scoped assignable role held by the Owner as +1
      const countedOwnerBranchKeys = new Set<string>();
      for (const ur of userRoles) {
        const slug = ur.role?.slug?.toLowerCase() || '';
        if (!ur.branchId || !ur.branch || ur.branch.status !== BranchStatus.ACTIVE) {
          continue;
        }
        if (!isAssignableOwnerSlug(slug)) {
          continue;
        }
        const dedupeKey = `${ur.branchId}:${slug}`;
        if (countedOwnerBranchKeys.has(dedupeKey)) {
          continue;
        }
        countedOwnerBranchKeys.add(dedupeKey);
        ownerExtraRolesCount++;

        if (slug === 'lab-admin') {
          labAdminCount++;
          labAdminOwnerCount++;
        } else if (slug === 'clinic-admin') {
          clinicAdminCount++;
          clinicAdminOwnerCount++;
        } else if (slug === 'clinic-doctor') {
          doctorCount++;
          doctorOwnerCount++;
        }
      }
      continue;
    }

    // Non-owner operational member: count once by primary role
    if (roleSlugs.some((s) => s === 'lab-admin') || roleNames.some((n) => n.includes('lab admin'))) {
      uniqueMembers++;
      labAdminCount++;
    } else if (
      roleSlugs.some((s) => s === 'technician' || s === 'lab-technician') ||
      roleNames.some((n) => n.includes('technician'))
    ) {
      uniqueMembers++;
      technicianCount++;
    } else if (
      roleSlugs.some((s) => s === 'clinic-admin') ||
      roleNames.some((n) => n.includes('clinic admin'))
    ) {
      uniqueMembers++;
      clinicAdminCount++;
    } else if (
      roleSlugs.some((s) => s === 'doctor' || s === 'dentist' || s === 'clinic-doctor') ||
      roleNames.some((n) => n.includes('doctor') || n.includes('dentist'))
    ) {
      uniqueMembers++;
      doctorCount++;
    } else if (
      roleSlugs.some((s) => s === 'staff' || s === 'clinic-staff') ||
      roleNames.some((n) => n.includes('staff'))
    ) {
      uniqueMembers++;
      explicitStaffCount++;
    }
  }

  const breakdown: TenantRoleBreakdownItem[] = [];
  if (ownerCount > 0) {
    breakdown.push({ role: 'Tenant Owner', count: ownerCount });
  }
  if (labAdminCount > 0) {
    breakdown.push({
      role: 'Lab Admin',
      count: labAdminCount,
      ...(labAdminOwnerCount > 0 ? { ownerCount: labAdminOwnerCount } : {}),
    });
  }
  if (technicianCount > 0) {
    breakdown.push({ role: 'Technician', count: technicianCount });
  }
  if (clinicAdminCount > 0) {
    breakdown.push({
      role: 'Clinic Admin',
      count: clinicAdminCount,
      ...(clinicAdminOwnerCount > 0 ? { ownerCount: clinicAdminOwnerCount } : {}),
    });
  }
  if (doctorCount > 0) {
    breakdown.push({
      role: 'Doctor',
      count: doctorCount,
      ...(doctorOwnerCount > 0 ? { ownerCount: doctorOwnerCount } : {}),
    });
  }
  if (explicitStaffCount > 0) {
    breakdown.push({ role: 'Staff', count: explicitStaffCount });
  }

  const totalUsed = uniqueMembers + ownerExtraRolesCount;
  const remaining = Math.max(0, effectiveMaxMembers - totalUsed);
  const percentage =
    effectiveMaxMembers > 0
      ? Math.min(100, Math.round((totalUsed / effectiveMaxMembers) * 100))
      : 100;

  return {
    uniqueMembers,
    ownerExtraRolesCount,
    totalUsed,
    effectiveMaxMembers,
    remaining,
    percentage,
    breakdown,
    orphanedMembershipIds,
  };
}

/**
 * Enforce maxMembers quota using unified member + Owner extra branch role usage.
 */
export async function assertTenantMemberQuotaAvailable(
  prisma: PrismaLikeClient,
  tenantId: string,
  incomingCount = 1,
  customLimitMessage?: string,
): Promise<TenantMemberUsageResult> {
  const usage = await computeTenantMemberUsage(prisma, tenantId);
  if (usage.totalUsed + incomingCount > usage.effectiveMaxMembers) {
    throw new BadRequestException(
      customLimitMessage ||
        `Organization has reached the maximum allowed limit of ${usage.effectiveMaxMembers} team member(s). Please upgrade your subscription plan or contact support.`,
    );
  }
  return usage;
}

/**
 * Batch-compute effective member counts (unique memberships + active Owner branch roles)
 * for multiple tenants (used in Super Admin Tenants list).
 */
export async function computeBatchEffectiveMemberCounts(
  prisma: PrismaLikeClient,
  tenantIds: string[],
): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  if (tenantIds.length === 0) return counts;

  const memberships = await prisma.tenantMembership.findMany({
    where: {
      tenantId: { in: tenantIds },
      status: { not: UserStatus.INACTIVE },
      user: { status: { not: UserStatus.INACTIVE } },
    },
    select: {
      tenantId: true,
      userId: true,
      isOwner: true,
      user: {
        select: {
          userRoles: {
            where: { tenantId: { in: tenantIds } },
            select: {
              tenantId: true,
              branchId: true,
              role: { select: { slug: true } },
              branch: { select: { status: true } },
            },
          },
        },
      },
    },
  });

  for (const m of memberships) {
    const tenantRoles = (m.user?.userRoles || []).filter((ur) => ur.tenantId === m.tenantId);
    const isOwnerOrTenantAdmin =
      Boolean(m.isOwner) ||
      tenantRoles.some((ur) => isTenantAdminSlug(ur.role?.slug || ''));

    if (!m.isOwner && tenantRoles.length === 0) {
      continue;
    }

    let add = 1;
    if (isOwnerOrTenantAdmin) {
      const seenOwnerBranchRoles = new Set<string>();
      for (const ur of tenantRoles) {
        const slug = ur.role?.slug?.toLowerCase() || '';
        if (
          ur.branchId &&
          ur.branch?.status === BranchStatus.ACTIVE &&
          isAssignableOwnerSlug(slug)
        ) {
          const key = `${ur.branchId}:${slug}`;
          if (!seenOwnerBranchRoles.has(key)) {
            seenOwnerBranchRoles.add(key);
            add++;
          }
        }
      }
    }

    counts.set(m.tenantId, (counts.get(m.tenantId) || 0) + add);
  }

  return counts;
}
