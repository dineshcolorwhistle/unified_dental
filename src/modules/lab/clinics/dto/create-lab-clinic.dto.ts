import {
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUrl,
  IsUUID,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateLabClinicDto {
  @ApiProperty({
    example: 'Smile Dental Clinic',
    description: 'Name of the clinic',
  })
  @ValidateIf((o) => o.actionMode !== 'CONNECT_NOW')
  @IsString()
  @IsNotEmpty()
  @MinLength(2)
  @MaxLength(120)
  name?: string;

  @ApiProperty({
    example: 'https://smile-clinic.app.example.com',
    description: 'Website or organization portal URL of the clinic',
  })
  @ValidateIf((o) => o.actionMode !== 'CONNECT_NOW' || o.connectionScope !== 'SAME_TENANT')
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  @IsUrl({ require_protocol: false, require_tld: false })
  websiteUrl?: string;

  @ApiPropertyOptional({
    example: '123 Main St, Suite 400',
    description: 'Physical address of the clinic',
  })
  @IsString()
  @IsOptional()
  @MaxLength(500)
  address?: string;

  @ApiPropertyOptional({
    example: '+52 55 1234 5678',
    description: 'Contact phone number of the clinic',
  })
  @IsString()
  @IsOptional()
  @MaxLength(40)
  phone?: string;

  @ApiPropertyOptional({
    example: 'CLN-7M2P8W',
    description: 'Optional Partner Branch Code of the clinic branch',
  })
  @IsString()
  @IsOptional()
  @MaxLength(40)
  partnerCode?: string;

  @ApiPropertyOptional({
    example: 'Preferred morning courier pickup',
    description: 'Optional operational notes',
  })
  @IsString()
  @IsOptional()
  @MaxLength(1000)
  notes?: string;

  @ApiPropertyOptional({
    enum: ['CONNECT_NOW', 'SAVE_FOR_LATER'],
    default: 'SAVE_FOR_LATER',
  })
  @IsOptional()
  @IsIn(['CONNECT_NOW', 'SAVE_FOR_LATER'])
  actionMode?: 'CONNECT_NOW' | 'SAVE_FOR_LATER' = 'SAVE_FOR_LATER';

  @ApiPropertyOptional({
    enum: ['SAME_TENANT', 'CROSS_TENANT'],
  })
  @ValidateIf((o) => o.actionMode === 'CONNECT_NOW')
  @IsIn(['SAME_TENANT', 'CROSS_TENANT'])
  connectionScope?: 'SAME_TENANT' | 'CROSS_TENANT';

  @ApiPropertyOptional({
    description: 'Target Clinic branch ID when connecting within the same organization',
  })
  @ValidateIf((o) => o.actionMode === 'CONNECT_NOW' && o.connectionScope === 'SAME_TENANT')
  @IsUUID()
  @IsNotEmpty()
  targetBranchId?: string;
}
