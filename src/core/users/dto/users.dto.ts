import {
  IsArray,
  IsEmail,
  IsEnum,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  MinLength,
} from 'class-validator';
import { UserStatus } from '@prisma/client';

export class CreateUserDto {
  @IsNotEmpty()
  @IsEmail()
  email: string;

  @IsNotEmpty()
  @IsString()
  name: string;

  @IsOptional()
  @IsString()
  phone?: string;

  @IsOptional()
  @IsString()
  @MinLength(6)
  password?: string;

  @IsOptional()
  @IsString()
  tenantId?: string;

  @IsOptional()
  @IsString()
  branchId?: string;

  @IsOptional()
  @IsString()
  roleId?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  moduleKeys?: string[];
}

export class UpdateUserDto {
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsString()
  phone?: string;

  @IsOptional()
  @IsEnum(UserStatus)
  status?: UserStatus;

  @IsOptional()
  @IsString()
  locale?: string;
}

export class AssignUserRolesDto {
  @IsNotEmpty()
  @IsString()
  userId: string;

  @IsNotEmpty()
  @IsString()
  tenantId: string;

  @IsOptional()
  @IsString()
  branchId?: string;

  @IsNotEmpty()
  @IsArray()
  roleIds: string[];
}

export class AssignUserModulesDto {
  @IsNotEmpty()
  @IsString()
  userId: string;

  @IsNotEmpty()
  @IsString()
  tenantId: string;

  @IsNotEmpty()
  @IsArray()
  modules: {
    moduleKey: string;
    isActive: boolean;
  }[];
}

export class AssignOwnerRoleDto {
  @IsNotEmpty()
  @IsIn(['CLINIC', 'LAB'])
  moduleKey: 'CLINIC' | 'LAB';

  @IsNotEmpty()
  @IsString()
  branchId: string;

  @IsNotEmpty()
  @IsIn(['clinic-admin', 'clinic-doctor', 'lab-admin'])
  roleSlug: 'clinic-admin' | 'clinic-doctor' | 'lab-admin';
}
