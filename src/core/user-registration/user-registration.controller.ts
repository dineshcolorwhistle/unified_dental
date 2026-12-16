import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserRegistrationService } from './user-registration.service';
import {
  QueryRegistrationQrDto,
  RegenerateRegistrationQrDto,
} from './dto/query-registration-qr.dto';
import { QueryRegistrationRequestsDto } from './dto/query-registration-requests.dto';
import { ApproveRegistrationRequestDto } from './dto/approve-registration-request.dto';
import { RejectRegistrationRequestDto } from './dto/reject-registration-request.dto';
import {
  AuthenticatedUser,
  CurrentUser,
} from '../../shared/common/decorators/current-user.decorator';

@ApiTags('User QR Registration & Approvals')
@ApiBearerAuth()
@Controller('user-registration')
export class UserRegistrationController {
  constructor(private readonly registrationService: UserRegistrationService) {}

  @Get('qr')
  @ApiOperation({ summary: 'Get or auto-provision the registration QR code for a target role' })
  getQr(
    @CurrentUser() actor: AuthenticatedUser,
    @Query() query: QueryRegistrationQrDto,
  ) {
    return this.registrationService.getOrCreateQr(actor, query.targetRole);
  }

  @Post('qr/regenerate')
  @ApiOperation({ summary: 'Regenerate QR token for a target role, invalidating old QR links' })
  regenerateQr(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() dto: RegenerateRegistrationQrDto,
  ) {
    return this.registrationService.regenerateQr(actor, dto.targetRole);
  }

  @Get('requests')
  @ApiOperation({ summary: 'List incoming QR registration requests with pagination and counts' })
  listRequests(
    @CurrentUser() actor: AuthenticatedUser,
    @Query() query: QueryRegistrationRequestsDto,
  ) {
    return this.registrationService.listRequests(actor, query);
  }

  @Post('requests/:id/approve')
  @ApiOperation({ summary: 'Approve a pending registration request, create user account, and send password setup email' })
  approveRequest(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: ApproveRegistrationRequestDto,
  ) {
    return this.registrationService.approveRequest(actor, id, dto);
  }

  @Post('requests/:id/reject')
  @ApiOperation({ summary: 'Reject a pending registration request without creating a user account' })
  rejectRequest(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: RejectRegistrationRequestDto,
  ) {
    return this.registrationService.rejectRequest(actor, id, dto);
  }
}
