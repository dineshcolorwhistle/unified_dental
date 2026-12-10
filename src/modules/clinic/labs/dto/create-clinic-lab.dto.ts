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

export class CreateClinicLabDto {
  @ApiProperty({
    example: 'Precision Dental Lab',
    description: 'Name of the dental laboratory',
  })
  @ValidateIf((o) => o.actionMode !== 'CONNECT_NOW')
  @IsString()
  @IsNotEmpty()
  @MinLength(2)
  @MaxLength(120)
  name?: string;

  @ApiProperty({
    example: 'https://precision-lab.app.example.com',
    description: 'Website or organization portal URL of the dental lab',
  })
  @ValidateIf((o) => o.actionMode !== 'CONNECT_NOW' || o.connectionScope !== 'SAME_TENANT')
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  @IsUrl({ require_protocol: false, require_tld: false })
  websiteUrl?: string;

  @ApiPropertyOptional({
    example: '450 Lab Park Ave, Suite 200',
    description: 'Physical address of the dental lab',
  })
  @IsString()
  @IsOptional()
  @MaxLength(500)
  address?: string;

  @ApiPropertyOptional({
    example: '+52 55 9876 5432',
    description: 'Contact phone number of the dental lab',
  })
  @IsString()
  @IsOptional()
  @MaxLength(40)
  phone?: string;

  @ApiPropertyOptional({
    example: 'LAB-7K9P2M',
    description: 'Optional Partner Branch Code of the lab branch',
  })
  @IsString()
  @IsOptional()
  @MaxLength(40)
  partnerCode?: string;

  @ApiPropertyOptional({
    example: 'Primary crown & zirconia lab',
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
    description: 'Target Lab branch ID when connecting within the same organization',
  })
  @ValidateIf((o) => o.actionMode === 'CONNECT_NOW' && o.connectionScope === 'SAME_TENANT')
  @IsUUID()
  @IsNotEmpty()
  targetBranchId?: string;
}
