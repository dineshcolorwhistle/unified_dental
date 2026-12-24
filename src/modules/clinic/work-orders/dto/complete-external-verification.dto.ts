import { IsEnum, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CompleteExternalVerificationDto {
  @ApiProperty({
    enum: ['SUCCESS', 'FAILURE'],
    example: 'SUCCESS',
    description: 'External verification result selected by the integrated doctor',
  })
  @IsString()
  @IsNotEmpty()
  @IsEnum(['SUCCESS', 'FAILURE'] as const)
  result: 'SUCCESS' | 'FAILURE';

  @ApiPropertyOptional({
    example: 'Margin fit looks good; approved for glazing.',
    description: 'Verification notes (mandatory when result is FAILURE)',
  })
  @IsString()
  @IsOptional()
  @MaxLength(2000)
  notes?: string;
}
