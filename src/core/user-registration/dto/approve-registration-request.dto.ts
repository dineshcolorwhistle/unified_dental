import { IsBoolean, IsOptional, IsString, MaxLength } from 'class-validator';

export class ApproveRegistrationRequestDto {
  @IsOptional()
  @IsString()
  branchId?: string;

  @IsOptional()
  @IsBoolean()
  isDefaultAdmin?: boolean;

  @IsOptional()
  @IsBoolean()
  isDefaultTechnician?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  roleTitle?: string;
}
