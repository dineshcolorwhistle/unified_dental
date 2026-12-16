import { IsEnum } from 'class-validator';
import { RegistrationTargetRole } from '@prisma/client';

export class QueryRegistrationQrDto {
  @IsEnum(RegistrationTargetRole)
  targetRole: RegistrationTargetRole;
}

export class RegenerateRegistrationQrDto {
  @IsEnum(RegistrationTargetRole)
  targetRole: RegistrationTargetRole;
}
