import { IsEnum, IsOptional, IsUUID } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { TeethModel } from '@prisma/client';

export class UpdateLabOdontogramConfigDto {
  @ApiProperty({
    enum: TeethModel,
    description: 'Default teeth model for the Lab odontogram (ADULT or CHILD)',
    example: TeethModel.ADULT,
  })
  @IsEnum(TeethModel)
  defaultTeethModel: TeethModel;

  @ApiPropertyOptional({
    description: 'Selected Lab branch ID',
  })
  @IsOptional()
  @IsUUID()
  branchId?: string;
}
