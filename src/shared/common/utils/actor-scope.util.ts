import { BranchStatus, Prisma, PrismaClient } from '@prisma/client';
import { AuthenticatedUser } from '../decorators/current-user.decorator';

type PrismaLike = PrismaClient | Prisma.TransactionClient;

const TENANT_ADMIN_SLUGS = ['tenant-admin', 'admin', 'administrator'];

function normalizeRoleToken(token: string): string {
  return token.toLowerCase().trim().replace(/_/g, '-');
}

/**
 * Returns true when the authenticated session is a Tenant Owner operating
 * inside a role- and branch-scoped persona (e.g., Clinic Admin or Lab Admin).
 */
export function isScopedRoleSession(actor?: AuthenticatedUser | null): boolean {
  return Boolean(actor?.isRoleScopedSession);
}

/**
 * Centralized check for Tenant Admin privileges.
 * When the actor is operating in a scoped branch role session, Tenant Admin
 * escalation via membership.isOwner or tenant-wide UserRole rows is suppressed
 * so the session obeys strict branch/module RBAC.
 */
export async function resolveActorTenantAdmin(
  prisma: PrismaLike,
  actor: AuthenticatedUser | undefined | null,
  tenantId?: string | null,
): Promise<boolean> {
  if (!actor) return false;

  if (actor.isRoleScopedSession) {
    return false;
  }

  if (actor.isSuperAdmin) return true;

  const memberships = (actor as any).memberships as
    | Array<{ tenantId: string; isOwner?: boolean }>
    | undefined;
  if (tenantId && memberships?.some((m) => m.tenantId === tenantId && m.isOwner)) {
    return true;
  }

  const hasAdminRole = actor.roles?.some((r) => {
    const lower = normalizeRoleToken(r);
    return (
      TENANT_ADMIN_SLUGS.includes(lower) ||
      lower.includes('tenant-admin') ||
      lower.includes('tenant administrator') ||
      lower.includes('tenant admin')
    );
  });
  if (hasAdminRole) return true;

  if (tenantId) {
    const membership = await prisma.tenantMembership.findUnique({
      where: { userId_tenantId: { userId: actor.id, tenantId } },
      select: { isOwner: true },
    });
    if (membership?.isOwner) return true;
  }

  const userAdminRole = await prisma.userRole.findFirst({
    where: {
      userId: actor.id,
      ...(tenantId ? { tenantId } : {}),
      role: { slug: { in: TENANT_ADMIN_SLUGS } },
    },
    select: { id: true },
  });

  return Boolean(userAdminRole);
}

/**
 * Centralized check for a specific operational role (e.g., clinic-admin, lab-admin, clinic-doctor).
 * In scoped role sessions, ONLY the active session role slug is checked—preventing cross-role
 * leakage when an Owner holds multiple branch roles across modules.
 */
export async function resolveActorRoleMatch(
  prisma: PrismaLike,
  actor: AuthenticatedUser | undefined | null,
  tenantId: string | undefined | null,
  slugMatches: string[],
  nameIncludes: string[] = [],
): Promise<boolean> {
  if (!actor) return false;

  const normalizedSlugs = new Set(slugMatches.map(normalizeRoleToken));

  if (actor.isRoleScopedSession) {
    const activeSlug = actor.activeRoleSlug
      ? normalizeRoleToken(actor.activeRoleSlug)
      : '';
    if (activeSlug && normalizedSlugs.has(activeSlug)) {
      return true;
    }
    return Boolean(
      actor.roles?.some((r) => {
        const lower = normalizeRoleToken(r);
        return (
          normalizedSlugs.has(lower) ||
          nameIncludes.some((inc) => lower.includes(normalizeRoleToken(inc)))
        );
      }),
    );
  }

  const matchedInMemory = actor.roles?.some((r) => {
    const lower = normalizeRoleToken(r);
    return (
      normalizedSlugs.has(lower) ||
      nameIncludes.some((inc) => lower.includes(normalizeRoleToken(inc)))
    );
  });
  if (matchedInMemory) return true;

  if (!tenantId) return false;

  const dbRole = await prisma.userRole.findFirst({
    where: {
      userId: actor.id,
      tenantId,
      role: {
        slug: { in: slugMatches },
      },
    },
    select: { id: true },
  });

  return Boolean(dbRole);
}

/**
 * Resolve the effective branch ID for non-Tenant-Admin operational actors (including
 * Owners operating inside a scoped Clinic Admin / Lab Admin session).
 * In scoped sessions, strictly returns the JWT-bound activeBranchId verified against
 * the tenant and module rather than falling back to userRole.findFirst().
 */
export async function resolveActorAssignedBranchId(
  prisma: PrismaLike,
  actor: AuthenticatedUser | undefined | null,
  tenantId: string,
  moduleKey?: 'CLINIC' | 'LAB',
  preferredRoleSlugs: string[] = [],
  requireActiveBranch = false,
): Promise<string | null> {
  if (!actor || !tenantId) return null;

  if (actor.isRoleScopedSession) {
    if (!actor.activeBranchId || actor.activeBranchId === 'all') {
      return null;
    }
    if (moduleKey && actor.activeModuleKey && actor.activeModuleKey !== moduleKey) {
      return null;
    }

    const scopedBranch = await prisma.branch.findFirst({
      where: {
        id: actor.activeBranchId,
        tenantId,
        ...(moduleKey ? { moduleKey } : {}),
        ...(requireActiveBranch ? { status: BranchStatus.ACTIVE } : {}),
      },
      select: { id: true },
    });

    return scopedBranch?.id || null;
  }

  if (preferredRoleSlugs.length > 0) {
    const roleBranch = await prisma.userRole.findFirst({
      where: {
        userId: actor.id,
        tenantId,
        role: { slug: { in: preferredRoleSlugs } },
        branch: {
          tenantId,
          ...(moduleKey ? { moduleKey } : {}),
          ...(requireActiveBranch ? { status: BranchStatus.ACTIVE } : {}),
        },
      },
      select: { branchId: true },
    });
    if (roleBranch?.branchId) {
      return roleBranch.branchId;
    }
  }

  const anyModuleRoleBranch = await prisma.userRole.findFirst({
    where: {
      userId: actor.id,
      tenantId,
      branch: {
        tenantId,
        ...(moduleKey ? { moduleKey } : {}),
        ...(requireActiveBranch ? { status: BranchStatus.ACTIVE } : {}),
      },
    },
    select: { branchId: true },
  });
  if (anyModuleRoleBranch?.branchId) {
    return anyModuleRoleBranch.branchId;
  }

  const userBranch = await prisma.userBranch.findFirst({
    where: {
      userId: actor.id,
      branch: {
        tenantId,
        ...(moduleKey ? { moduleKey } : {}),
        ...(requireActiveBranch ? { status: BranchStatus.ACTIVE } : {}),
      },
    },
    orderBy: [{ isDefault: 'desc' }, { id: 'asc' }],
    select: { branchId: true },
  });
  if (userBranch?.branchId) {
    return userBranch.branchId;
  }

  if (actor.activeBranchId && actor.activeBranchId !== 'all') {
    const verified = await prisma.branch.findFirst({
      where: {
        id: actor.activeBranchId,
        tenantId,
        ...(moduleKey ? { moduleKey } : {}),
        ...(requireActiveBranch ? { status: BranchStatus.ACTIVE } : {}),
        OR: [
          { userBranches: { some: { userId: actor.id } } },
          { userRoles: { some: { userId: actor.id, tenantId } } },
        ],
      },
      select: { id: true },
    });
    if (verified) {
      return verified.id;
    }
  }

  return null;
}
