import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { MailService } from '../mail/mail.service';
import { LoginDto, ResetPasswordDto } from './dto/auth.dto';
import * as bcrypt from 'bcrypt';
import * as crypto from 'crypto';
import { v4 as uuidv4 } from 'uuid';
import { DEFAULT_TIMEZONE, DEFAULT_CURRENCY } from '../../shared/common/utils/timezone.util';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly mailService: MailService,
  ) { }

  async validateUser(email: string, pass: string) {
    const user = await this.prisma.user.findUnique({
      where: { email: email.toLowerCase().trim() },
    });

    if (!user) {
      return null;
    }

    const isMatch = await bcrypt.compare(pass, user.passwordHash);
    if (!isMatch) {
      return null;
    }

    return user;
  }

  async login(dto: LoginDto, ipAddress?: string, userAgent?: string) {
    const user = await this.validateUser(dto.email, dto.password);
    if (!user) {
      throw new UnauthorizedException('Invalid email or password');
    }

    if (user.status === 'INACTIVE') {
      throw new ForbiddenException('Account is inactive. Please contact your organization administrator.');
    }

    // 1. Resolve Tenant Context
    let tenantId = undefined;
    let tenantSlug = dto.tenantSlug;

    // Platform-only login enforcement: non-super-admins MUST provide a tenant slug
    if (!tenantSlug && !user.isSuperAdmin) {
      throw new ForbiddenException(
        'This login is for platform administrators only. Please use your organization\'s subdomain URL to sign in.',
      );
    }

    if (tenantSlug) {
      const tenant = await this.prisma.tenant.findUnique({
        where: { slug: tenantSlug.toLowerCase() },
      });
      if (!tenant) {
        throw new NotFoundException(`Tenant organization '${tenantSlug}' not found`);
      }
      tenantId = tenant.id;

      // If not super admin, check membership
      if (!user.isSuperAdmin) {
        const membership = await this.prisma.tenantMembership.findUnique({
          where: {
            userId_tenantId: {
              userId: user.id,
              tenantId: tenant.id,
            },
          },
        });

        if (!membership || membership.status === 'INACTIVE') {
          throw new ForbiddenException(`You do not have active access to organization '${tenant.name}'`);
        }
      }
    }

    // 2. Resolve Active Branch Context
    let branchId = dto.branchId || 'all';

    // 3. Issue Tokens
    const tokenBranchId = branchId === 'all' ? undefined : branchId;
    const tokens = await this.generateTokens(user.id, user.email, user.isSuperAdmin, tenantId, tokenBranchId);

    // 4. Log Audit
    await this.prisma.auditLog.create({
      data: {
        tenantId,
        branchId: tokenBranchId || null,
        userId: user.id,
        action: 'LOGIN',
        resourceType: 'AUTH',
        resourceId: user.id,
        ipAddress,
        userAgent,
      },
    });

    const userProfile = await this.getMe(user.id, tenantId, branchId);

    return {
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      user: userProfile,
    };
  }

  private hashRefreshToken(rawToken: string): string {
    return crypto.createHash('sha256').update(rawToken).digest('hex');
  }

  private async findMatchingLegacyBcryptToken(userId: string, rawToken: string) {
    const legacyTokens = await this.prisma.refreshToken.findMany({
      where: {
        userId,
        revoked: false,
        expiresAt: { gt: new Date() },
        tokenHash: { startsWith: '$2' },
      },
      orderBy: { createdAt: 'desc' },
      take: 5,
    });

    for (const token of legacyTokens) {
      if (await bcrypt.compare(rawToken, token.tokenHash)) {
        return token;
      }
    }
    return null;
  }

  async generateTokens(
    userId: string,
    email: string,
    isSuperAdmin: boolean,
    tenantId?: string,
    branchId?: string,
  ) {
    const payload = {
      sub: userId,
      email,
      isSuperAdmin,
      tenantId,
      branchId,
    };

    const accessToken = this.jwtService.sign(payload, {
      expiresIn: process.env.JWT_EXPIRES_IN || '24h',
    });
    const rawRefreshToken = `${uuidv4()}-${uuidv4()}`;
    const tokenHash = this.hashRefreshToken(rawRefreshToken);

    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 7); // 7 days

    await this.prisma.refreshToken.create({
      data: {
        userId,
        tokenHash,
        expiresAt,
      },
    });

    // Opportunistically purge expired tokens without blocking token issuance
    this.prisma.refreshToken
      .deleteMany({ where: { userId, expiresAt: { lt: new Date() } } })
      .catch(() => {});

    return {
      accessToken,
      refreshToken: `${userId}:${rawRefreshToken}`,
    };
  }

  async refreshToken(refreshTokenStr: string) {
    const [userId, rawToken] = refreshTokenStr.split(':');
    if (!userId || !rawToken) {
      throw new UnauthorizedException('Invalid refresh token format');
    }

    const tokenHash = this.hashRefreshToken(rawToken);
    let matchedTokenRecord = await this.prisma.refreshToken.findFirst({
      where: {
        userId,
        tokenHash,
        revoked: false,
        expiresAt: { gt: new Date() },
      },
    });

    if (!matchedTokenRecord) {
      matchedTokenRecord = await this.findMatchingLegacyBcryptToken(userId, rawToken);
    }

    if (!matchedTokenRecord) {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }

    // Revoke old token
    await this.prisma.refreshToken.update({
      where: { id: matchedTokenRecord.id },
      data: { revoked: true },
    });

    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user || user.status === 'INACTIVE') {
      throw new UnauthorizedException('User account inactive');
    }

    const newTokens = await this.generateTokens(user.id, user.email, user.isSuperAdmin);

    return {
      accessToken: newTokens.accessToken,
      refreshToken: newTokens.refreshToken,
    };
  }

  async logout(userId: string, refreshTokenStr?: string) {
    if (refreshTokenStr) {
      const [, rawToken] = refreshTokenStr.split(':');
      if (rawToken) {
        const tokenHash = this.hashRefreshToken(rawToken);
        const revokedFast = await this.prisma.refreshToken.updateMany({
          where: { userId, tokenHash, revoked: false },
          data: { revoked: true },
        });

        if (revokedFast.count === 0) {
          const legacyToken = await this.findMatchingLegacyBcryptToken(userId, rawToken);
          if (legacyToken) {
            await this.prisma.refreshToken.update({
              where: { id: legacyToken.id },
              data: { revoked: true },
            });
          }
        }
      }
    }

    // Non-blocking cleanup of expired tokens so stale rows never accumulate
    this.prisma.refreshToken
      .deleteMany({ where: { userId, expiresAt: { lt: new Date() } } })
      .catch(() => {});

    return { success: true, message: 'Logged out successfully' };
  }

  async getMe(userId: string, activeTenantId?: string, activeBranchId?: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        memberships: {
          include: {
            tenant: {
              include: {
                modules: { where: { isEnabled: true } },
                branches: { where: { status: 'ACTIVE' } },
                clinicType: true,
              },
            },
          },
        },
        userBranches: {
          include: { branch: true },
        },
        moduleAccess: true,
        userRoles: {
          include: {
            role: {
              include: {
                rolePermissions: {
                  include: { permission: true },
                },
              },
            },
          },
        },
      },
    });

    if (!user) {
      throw new NotFoundException('User profile not found');
    }

    // Determine effective tenant
    const effectiveTenantId = activeTenantId || user.memberships[0]?.tenantId;
    const membership = user.memberships.find((m) => m.tenantId === effectiveTenantId);
    let effectiveTenant = membership?.tenant;

    // If Super Admin is operating in a specific tenant context without an explicit membership row:
    if (!effectiveTenant && effectiveTenantId && user.isSuperAdmin) {
      effectiveTenant = await this.prisma.tenant.findUnique({
        where: { id: effectiveTenantId },
        include: {
          modules: { where: { isEnabled: true } },
          branches: { where: { status: 'ACTIVE' } },
          clinicType: true,
        },
      });
    }

    // Compute roles and permissions scoped to effective tenant
    const permissionKeys = new Set<string>();
    const roleNames: string[] = [];
    const roleSlugs: string[] = [];

    if (user.isSuperAdmin) {
      permissionKeys.add('*');
    }

    for (const ur of user.userRoles) {
      if (user.isSuperAdmin || !effectiveTenantId || ur.tenantId === effectiveTenantId) {
        roleNames.push(ur.role.name);
        roleSlugs.push(ur.role.slug);
        for (const rp of ur.role.rolePermissions) {
          permissionKeys.add(rp.permission.key);
        }
      }
    }

    // Determine if user is a Tenant Administrator
    const isTenantAdmin = user.isSuperAdmin ||
      Boolean(membership?.isOwner) ||
      roleSlugs.some((slug) => {
        const lower = slug.toLowerCase();
        return lower === 'tenant-admin' || lower === 'admin' || lower === 'administrator';
      });

    if (isTenantAdmin && !roleNames.some((r) => r.toLowerCase().includes('admin'))) {
      roleNames.unshift('Tenant Admin');
    } else if (user.isSuperAdmin && !roleNames.length) {
      roleNames.unshift('Super Admin');
    }

    // Determine allowed modules for this user
    const tenantEnabledModules = effectiveTenant
      ? effectiveTenant.modules.map((m) => m.moduleKey)
      : [];

    let allowedModules: string[];
    if (isTenantAdmin) {
      // Tenant Admin can access all enabled modules
      allowedModules = tenantEnabledModules;
    } else {
      // Non-tenant admin: derive from user_module_access + role moduleKeys
      const moduleAccessKeys = user.moduleAccess
        .filter((ma) => ma.tenantId === effectiveTenantId && ma.isActive)
        .map((ma) => ma.moduleKey);
      const roleModuleKeys = user.userRoles
        .filter((ur) => ur.tenantId === effectiveTenantId && ur.role.moduleKey)
        .map((ur) => ur.role.moduleKey as string);
      const userModuleSet = new Set([...moduleAccessKeys, ...roleModuleKeys]);
      // Intersect with tenant enabled modules
      allowedModules = tenantEnabledModules.filter((m) => userModuleSet.has(m));
    }

    // Filter available branches based on role
    let availableBranches: { id: string; name: string; code: string | null; moduleKey: string; isDefault: boolean }[];
    if (isTenantAdmin && effectiveTenant) {
      // Tenant Admin sees all tenant branches
      availableBranches = effectiveTenant.branches.map((b) => ({
        id: b.id,
        name: b.name,
        code: b.code,
        moduleKey: (b as any).moduleKey || 'CLINIC',
        isDefault: b.isDefault,
      }));
    } else {
      // Non-tenant admin: only their assigned branches
      availableBranches = user.userBranches
        .filter((ub) => ub.branch && (ub.branch as any).tenantId === effectiveTenantId)
        .map((ub) => ({
          id: ub.branch.id,
          name: ub.branch.name,
          code: (ub.branch as any).code || null,
          moduleKey: (ub.branch as any).moduleKey || 'CLINIC',
          isDefault: ub.isDefault,
        }));
    }

    // Determine effective branch ID
    let effectiveBranchId: string;
    if (isTenantAdmin) {
      effectiveBranchId = activeBranchId || 'all';
    } else {
      // Non-tenant admin: lock to their assigned branch (single branch for Lab Admin)
      const userDefaultBranch = availableBranches.find((b) => b.isDefault) || availableBranches[0];
      if (activeBranchId && activeBranchId !== 'all' && availableBranches.some((b) => b.id === activeBranchId)) {
        effectiveBranchId = activeBranchId;
      } else if (userDefaultBranch) {
        effectiveBranchId = userDefaultBranch.id;
      } else {
        effectiveBranchId = 'all';
      }
    }

    return {
      id: user.id,
      email: user.email,
      name: user.name,
      phone: user.phone,
      avatarUrl: user.avatarUrl,
      isSuperAdmin: user.isSuperAdmin,
      isTenantAdmin,
      locale: user.locale,
      activeTenant: effectiveTenant
        ? {
          id: effectiveTenant.id,
          name: effectiveTenant.name,
          slug: effectiveTenant.slug,
          settings: {
            timezone: DEFAULT_TIMEZONE,
            currency: DEFAULT_CURRENCY,
            dateFormat: 'DD/MM/YYYY',
            timeFormat: '12h',
            ...((effectiveTenant.settings as Record<string, any>) || {}),
          },
          enabledModules: tenantEnabledModules,
          clinicType: (effectiveTenant as any).clinicType
            ? {
              id: (effectiveTenant as any).clinicType.id,
              code: (effectiveTenant as any).clinicType.code,
              name: (effectiveTenant as any).clinicType.name,
              features: (effectiveTenant as any).clinicType.features,
            }
            : null,
        }
        : null,
      activeBranchId: effectiveBranchId,
      allowedModules,
      availableBranches,
      tenants: user.memberships.map((m) => ({
        id: m.tenant.id,
        name: m.tenant.name,
        slug: m.tenant.slug,
        isOwner: m.isOwner,
        modules: m.tenant.modules.map((mod) => mod.moduleKey),
      })),
      roles: roleNames,
      permissions: Array.from(permissionKeys),
    };
  }

  async switchBranch(userId: string, tenantId: string, branchId?: string) {
    let targetBranchId: string | undefined = branchId;
    if (targetBranchId && targetBranchId !== 'all' && targetBranchId !== 'null') {
      const branch = await this.prisma.branch.findFirst({
        where: { id: targetBranchId, tenantId },
      });

      if (!branch) {
        throw new NotFoundException('Branch not found in this organization');
      }
    } else {
      targetBranchId = undefined;
    }

    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('User not found');

    const tokens = await this.generateTokens(user.id, user.email, user.isSuperAdmin, tenantId, targetBranchId);
    const profile = await this.getMe(user.id, tenantId, targetBranchId ? targetBranchId : 'all');

    return {
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      user: profile,
    };
  }

  /**
   * Generate a password reset token for a user and send the reset email.
   * Returns a generic success message regardless of whether the email exists (to prevent user enumeration).
   */
  async forgotPassword(email: string, locale?: string, tenantSlug?: string) {
    const user = await this.prisma.user.findUnique({
      where: { email: email.toLowerCase().trim() },
      include: {
        memberships: {
          include: { tenant: true },
        },
      },
    });

    if (user) {
      // Invalidate any existing unused reset tokens for this user
      await this.prisma.passwordResetToken.updateMany({
        where: {
          userId: user.id,
          usedAt: null,
        },
        data: { usedAt: new Date() },
      });

      // Generate a new reset token
      const rawToken = uuidv4();
      const tokenHash = await bcrypt.hash(rawToken, 10);

      const expiresAt = new Date();
      expiresAt.setHours(expiresAt.getHours() + 1); // 1 hour expiry

      await this.prisma.passwordResetToken.create({
        data: {
          userId: user.id,
          tokenHash,
          expiresAt,
        },
      });

      // Determine effective tenant slug for subdomain reset URL
      const effectiveSlug =
        tenantSlug ||
        (!user.isSuperAdmin && user.memberships?.length > 0
          ? user.memberships[0]?.tenant?.slug
          : undefined);

      // Send reset email (fire and forget — don't block the response)
      const effectiveLocale = locale || user.locale || 'en';
      this.mailService
        .sendPasswordReset(user.email, user.name, rawToken, effectiveLocale, effectiveSlug)
        .catch(() => {
          // Logged internally by MailService
        });
    }

    // Don't leak user existence
    return {
      success: true,
      message: 'If the email is registered, password reset instructions have been sent.',
    };
  }

  /**
   * Generate a password reset token for a specific user (used internally for welcome emails).
   * Returns the raw token string.
   */
  async generatePasswordResetToken(userId: string): Promise<string> {
    // Invalidate any existing unused reset tokens for this user
    await this.prisma.passwordResetToken.updateMany({
      where: {
        userId,
        usedAt: null,
      },
      data: { usedAt: new Date() },
    });

    const rawToken = uuidv4();
    const tokenHash = await bcrypt.hash(rawToken, 10);

    const expiresAt = new Date();
    expiresAt.setHours(expiresAt.getHours() + 24); // 24 hour expiry for welcome emails

    await this.prisma.passwordResetToken.create({
      data: {
        userId,
        tokenHash,
        expiresAt,
      },
    });

    return rawToken;
  }

  /**
   * Reset password using a valid, non-expired, single-use token.
   */
  async resetPassword(dto: ResetPasswordDto) {
    // Find all non-expired, non-used tokens
    const candidates = await this.prisma.passwordResetToken.findMany({
      where: {
        usedAt: null,
        expiresAt: { gt: new Date() },
      },
      include: { user: true },
      orderBy: { createdAt: 'desc' },
    });

    let matchedToken = null;
    for (const candidate of candidates) {
      const isMatch = await bcrypt.compare(dto.token, candidate.tokenHash);
      if (isMatch) {
        matchedToken = candidate;
        break;
      }
    }

    if (!matchedToken) {
      throw new BadRequestException('Invalid or expired password reset token. Please request a new one.');
    }

    // Hash the new password
    const passwordHash = await bcrypt.hash(dto.newPassword, 10);

    // Update user password and mark token as used in a transaction
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: matchedToken.userId },
        data: { passwordHash },
      }),
      this.prisma.passwordResetToken.update({
        where: { id: matchedToken.id },
        data: { usedAt: new Date() },
      }),
    ]);

    // Revoke all refresh tokens for this user (force re-login)
    await this.prisma.refreshToken.updateMany({
      where: { userId: matchedToken.userId, revoked: false },
      data: { revoked: true },
    });

    return {
      success: true,
      message: 'Password has been updated successfully. You can now log in with your new password.',
    };
  }

  private get portalTokens() {
    return (this.prisma as any).portalExchangeToken;
  }

  /**
   * Generates a secure, short-lived (60s) single-use portal exchange token
   * for a Super Admin to launch directly into a tenant organization's portal
   * on their dedicated subdomain without entering credentials.
   */
  async createPortalToken(
    superAdminUserId: string,
    tenantId: string,
    requestProtocol?: string,
    requestHost?: string,
    clientOrigin?: string,
  ) {
    const user = await this.prisma.user.findUnique({
      where: { id: superAdminUserId },
    });

    if (!user || !user.isSuperAdmin) {
      throw new ForbiddenException('Only platform super administrators can access tenant portals');
    }

    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
    });

    if (!tenant) {
      throw new NotFoundException('Tenant organization not found');
    }

    if (tenant.status !== 'ACTIVE') {
      throw new BadRequestException(`Cannot access organization portal: Organization is ${tenant.status}`);
    }

    // 1. Purge expired or previously used portal tokens for this user
    await this.portalTokens.deleteMany({
      where: {
        userId: user.id,
        OR: [{ used: true }, { expiresAt: { lt: new Date() } }],
      },
    });

    // 2. Generate a secure random token (UUID + random bytes)
    const token = `${uuidv4()}-${uuidv4()}`.replace(/-/g, '');
    const expiresAt = new Date(Date.now() + 60 * 1000); // 60 seconds TTL

    await this.portalTokens.create({
      data: {
        token,
        userId: user.id,
        tenantId: tenant.id,
        expiresAt,
      },
    });

    // 3. Create Audit Log for impersonation
    await this.prisma.auditLog.create({
      data: {
        tenantId: tenant.id,
        userId: user.id,
        action: 'PORTAL_IMPERSONATION',
        resourceType: 'TENANT',
        resourceId: tenant.id,
        newValues: {
          tenantName: tenant.name,
          tenantSlug: tenant.slug,
          timestamp: new Date().toISOString(),
        },
      },
    });

    // 4. Resolve destination Subdomain URL
    let baseUrl = this.mailService.getTenantBaseUrl(tenant.slug);

    if (clientOrigin) {
      try {
        const parsed = new URL(clientOrigin);
        const protocol = parsed.protocol; // e.g. 'http:' or 'https:'
        const port = parsed.port ? `:${parsed.port}` : '';
        const hostname = parsed.hostname.toLowerCase();

        if (hostname === 'localhost' || hostname === '127.0.0.1' || hostname.endsWith('.localhost')) {
          baseUrl = `${protocol}//${tenant.slug}.localhost${port}`;
        } else {
          const baseDomain = process.env.BASE_DOMAIN?.toLowerCase().trim();
          if (baseDomain && !baseDomain.includes('localhost')) {
            baseUrl = `${protocol}//${tenant.slug}.${baseDomain}${port}`;
          } else {
            const strippedHost = hostname.replace(/^(app\.|www\.)/, '');
            baseUrl = `${protocol}//${tenant.slug}.${strippedHost}${port}`;
          }
        }
      } catch {}
    } else if (requestHost) {
      const protocol = requestProtocol || (requestHost.includes('localhost') ? 'http' : 'https');
      const port = requestHost.includes(':') ? `:${requestHost.split(':')[1]}` : '';
      const hostWithoutPort = requestHost.split(':')[0].toLowerCase();

      if (hostWithoutPort === 'localhost' || hostWithoutPort.endsWith('.localhost')) {
        baseUrl = `${protocol}://${tenant.slug}.localhost${port}`;
      } else {
        const baseDomain = process.env.BASE_DOMAIN?.toLowerCase().trim();
        if (baseDomain && !baseDomain.includes('localhost')) {
          baseUrl = `${protocol}://${tenant.slug}.${baseDomain}${port}`;
        }
      }
    }

    const redirectUrl = `${baseUrl.replace(/\/+$/, '')}/auth/portal-callback?token=${token}`;

    return {
      redirectUrl,
      token,
      expiresIn: 60,
      tenant: {
        id: tenant.id,
        name: tenant.name,
        slug: tenant.slug,
      },
    };
  }

  /**
   * Exchanges a single-use portal exchange token on the tenant subdomain
   * for a valid tenant-scoped access token and refresh token with Super Admin privileges.
   */
  async exchangePortalToken(token: string) {
    if (!token) {
      throw new BadRequestException('Exchange token is required');
    }

    // 1. Find and validate the token record
    const tokenRecord = await this.portalTokens.findUnique({
      where: { token },
      include: {
        tenant: {
          include: {
            modules: { where: { isEnabled: true } },
            branches: { where: { status: 'ACTIVE' } },
          },
        },
        user: true,
      },
    });

    if (!tokenRecord) {
      throw new UnauthorizedException('Invalid or expired portal token');
    }

    if (tokenRecord.used) {
      throw new UnauthorizedException('Portal token has already been redeemed');
    }

    if (tokenRecord.expiresAt < new Date()) {
      await this.portalTokens.delete({ where: { id: tokenRecord.id } }).catch(() => {});
      throw new UnauthorizedException('Portal token has expired. Please launch from the admin portal again.');
    }

    // 2. Mark token used immediately (single-use anti-replay)
    await this.portalTokens.update({
      where: { id: tokenRecord.id },
      data: { used: true },
    });

    const { user, tenant } = tokenRecord;

    if (user.status === 'INACTIVE') {
      throw new ForbiddenException('User account is inactive');
    }

    if (tenant.status !== 'ACTIVE') {
      throw new ForbiddenException(`Tenant organization is ${tenant.status}`);
    }

    // 3. Issue full session tokens scoped to this tenant
    const tokens = await this.generateTokens(
      user.id,
      user.email,
      user.isSuperAdmin,
      tenant.id,
      'all',
    );

    // 4. Retrieve complete user profile in the tenant context
    const userProfile = await this.getMe(user.id, tenant.id, 'all');

    return {
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      user: userProfile,
      tenant: {
        id: tenant.id,
        name: tenant.name,
        slug: tenant.slug,
      },
    };
  }
}
