import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ReminderExecutionStatus } from '@prisma/client';
import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';

export class UpdateReminderStatusDto {
  @ApiProperty({
    enum: ReminderExecutionStatus,
    example: ReminderExecutionStatus.COMPLETED,
    description: 'Target execution status (COMPLETED, or Admin reopen to PENDING)',
  })
  @IsEnum(ReminderExecutionStatus)
  status: ReminderExecutionStatus;

  @ApiPropertyOptional({
    example: '2026-12-03_09:00',
    description: 'Occurrence key (YYYY-MM-DD_HH:mm) for recurring reminders',
  })
  @IsOptional()
  @IsString()
  occurrenceKey?: string;

  @ApiPropertyOptional({
    example: 'Called Dr. Silva and confirmed wax-up delivery slot.',
    description: 'Optional note logged upon completing or updating progress',
  })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  completionNote?: string;

  @ApiPropertyOptional({
    example: 'assignee-uuid',
    description: 'Optional ReminderAssignee ID when an Admin completes on behalf of a LOCAL Lab Doctor',
  })
  @IsOptional()
  @IsString()
  proxyForAssigneeId?: string;
}
