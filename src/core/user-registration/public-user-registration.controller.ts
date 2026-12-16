import { Body, Controller, Get, Param, Post, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Request } from 'express';
import { Public } from '../../shared/common/decorators/public.decorator';
import { CurrentTenant } from '../../shared/common/decorators/current-tenant.decorator';
import { UserRegistrationService } from './user-registration.service';
import { SubmitPublicRegistrationDto } from './dto/submit-public-registration.dto';

@ApiTags('Public User QR Registration')
@Controller('public/user-registration')
export class PublicUserRegistrationController {
  constructor(private readonly registrationService: UserRegistrationService) {}

  @Public()
  @Get(':qrToken')
  @ApiOperation({ summary: 'Resolve public QR registration form metadata (No auth required)' })
  getRegistrationContext(
    @Param('qrToken') qrToken: string,
    @CurrentTenant() tenant: any,
  ) {
    return this.registrationService.getPublicRegistrationContext(qrToken, tenant?.id);
  }

  @Public()
  @Post(':qrToken')
  @ApiOperation({ summary: 'Submit a public QR registration request for administrator approval (No auth required)' })
  submitRegistration(
    @Param('qrToken') qrToken: string,
    @Body() dto: SubmitPublicRegistrationDto,
    @CurrentTenant() tenant: any,
    @Req() req: Request,
  ) {
    const forwardedFor = req.headers['x-forwarded-for'];
    const clientIp =
      (Array.isArray(forwardedFor) ? forwardedFor[0] : forwardedFor?.split(',')[0])?.trim() ||
      req.ip;

    return this.registrationService.submitPublicRegistration(
      qrToken,
      dto,
      tenant?.id,
      clientIp,
    );
  }
}
