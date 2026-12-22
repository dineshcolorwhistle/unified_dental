import { createParamDecorator, ExecutionContext } from '@nestjs/common';

export interface ActiveRoleSessionContext {
  mode: 'OWNER' | 'SCOPED_ROLE';
  userRoleId?: string;
  roleSlug?: string;
  moduleKey?: 'CLINIC' | 'LAB';
  branchId?: string;
}

export interface AuthenticatedUser {
  id: string;
  email: string;
  name: string;
  isSuperAdmin: boolean;
  isActualOwner?: boolean;
  isRoleScopedSession?: boolean;
  activeUserRoleId?: string;
  activeRoleSlug?: string;
  activeModuleKey?: 'CLINIC' | 'LAB';
  activeContext?: ActiveRoleSessionContext;
  activeTenantId?: string;
  activeBranchId?: string;
  permissions?: string[];
  roles?: string[];
  locale?: string;
}

export const CurrentUser = createParamDecorator(
  (data: keyof AuthenticatedUser | undefined, ctx: ExecutionContext) => {
    const request = ctx.switchToHttp().getRequest();
    const user = request.user;
    return data ? user?.[data] : user;
  },
);
