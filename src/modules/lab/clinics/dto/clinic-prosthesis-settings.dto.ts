import {
  IsArray,
  IsNumber,
  IsUUID,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty } from '@nestjs/swagger';

export class ClinicProsthesisAssignmentItemDto {
  @ApiProperty({
    example: '123e4567-e89b-12d3-a456-426614174000',
    description: 'Prosthesis Type ID from the Lab branch catalog',
  })
  @IsUUID()
  prosthesisTypeId: string;

  @ApiProperty({
    example: 1500,
    description: 'Custom price assigned to this connected clinic',
  })
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  price: number;
}

export class UpdateClinicProsthesisSettingsDto {
  @ApiProperty({
    type: [ClinicProsthesisAssignmentItemDto],
    description: 'List of assigned prosthesis types and their clinic-specific amounts',
  })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ClinicProsthesisAssignmentItemDto)
  assignments: ClinicProsthesisAssignmentItemDto[];
}
