import {
  Body,
  Controller,
  Get,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthService } from './auth.service';
import {
  ForgotPasswordDto,
  LoginDto,
  LogoutDto,
  RefreshTokenDto,
  ResetPasswordDto,
  CreatePortalTokenDto,
  ExchangePortalTokenDto,
  SelectRoleContextDto,
  SwitchRoleContextDto,
} from './dto/auth.dto';
import { Public } from '../../shared/common/decorators/public.decorator';
import { CurrentUser, AuthenticatedUser } from '../../shared/common/decorators/current-user.decorator';
import { Request } from 'express';

@ApiTags('Authentication')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Post('login')
  @ApiOperation({ summary: 'Login with email and password' })
  login(@Body() loginDto: LoginDto, @Req() req: Request) {
    const ip = req.ip || req.socket.remoteAddress;
    const userAgent = req.headers['user-agent'];
    return this.authService.login(loginDto, ip, userAgent);
  }

  @Public()
  @Post('select-role')
  @ApiOperation({ summary: 'Select an assigned Owner role/module/branch context to complete login' })
  selectRoleContext(@Body() dto: SelectRoleContextDto, @Req() req: Request) {
    const ip = req.ip || req.socket.remoteAddress;
    const userAgent = req.headers['user-agent'];
    return this.authService.selectRoleContext(dto, ip, userAgent);
  }

  @Post('switch-role')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Switch active Owner role/module/branch workspace' })
  switchRoleContext(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: SwitchRoleContextDto,
  ) {
    return this.authService.switchRoleContext(user, dto);
  }

  @Public()
  @Post('refresh')
  @ApiOperation({ summary: 'Refresh access token with valid refresh token' })
  refreshToken(@Body() dto: RefreshTokenDto) {
    return this.authService.refreshToken(dto.refreshToken);
  }

  @Post('logout')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Logout and revoke refresh token' })
  logout(@CurrentUser() user: AuthenticatedUser, @Body() dto: LogoutDto) {
    return this.authService.logout(user.id, dto?.refreshToken);
  }

  @Get('me')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get current authenticated user session details' })
  getProfile(@CurrentUser() user: AuthenticatedUser, @Req() req: Request) {
    const effectiveTenantId = user.activeTenantId || req.tenant?.id;
    return this.authService.getMe(
      user.id,
      effectiveTenantId,
      user.activeBranchId,
      user.activeContext,
    );
  }

  @Post('switch-branch')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Switch active branch context' })
  switchBranch(
    @CurrentUser() user: AuthenticatedUser,
    @Body('tenantId') tenantId: string,
    @Body('branchId') branchId: string,
  ) {
    return this.authService.switchBranch(user.id, tenantId || user.activeTenantId, branchId, user);
  }

  @Public()
  @Post('forgot-password')
  @ApiOperation({ summary: 'Request password reset email' })
  forgotPassword(@Body() dto: ForgotPasswordDto, @Req() req: Request) {
    const locale = dto.locale || (req.headers['x-custom-lang'] as string) || (req.headers['accept-language'] as string);
    return this.authService.forgotPassword(dto.email, locale, dto.tenantSlug);
  }

  @Public()
  @Post('reset-password')
  @ApiOperation({ summary: 'Reset password with reset token' })
  resetPassword(@Body() dto: ResetPasswordDto) {
    return this.authService.resetPassword(dto);
  }

  @Post('portal-token')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Generate one-time portal exchange token for Super Admin tenant access' })
  createPortalToken(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreatePortalTokenDto,
    @Req() req: Request,
  ) {
    const clientOrigin = dto.origin || (req.headers.origin as string) || (req.headers.referer as string);
    const protocol = (req.headers['x-forwarded-proto'] as string) || req.protocol;
    const host = (req.headers['x-forwarded-host'] as string) || req.headers.host;
    return this.authService.createPortalToken(user.id, dto.tenantId, protocol, host, clientOrigin);
  }

  @Public()
  @Post('exchange-portal-token')
  @ApiOperation({ summary: 'Exchange one-time portal token for active tenant session tokens' })
  exchangePortalToken(@Body() dto: ExchangePortalTokenDto) {
    return this.authService.exchangePortalToken(dto.token);
  }
}
