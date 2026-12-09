import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  AuthenticatedUser,
  CurrentUser,
} from '../../shared/common/decorators/current-user.decorator';
import { QuerySidebarMetricsDto } from './dto/query-sidebar-metrics.dto';
import { SidebarMetricsService } from './sidebar-metrics.service';

@ApiTags('Sidebar Metrics')
@ApiBearerAuth()
@Controller('sidebar')
export class SidebarMetricsController {
  constructor(private readonly sidebarMetricsService: SidebarMetricsService) {}

  @Get('metrics')
  @ApiOperation({
    summary:
      'Get role- and branch-scoped count and amount indicators for sidebar navigation menus',
  })
  getMetrics(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: QuerySidebarMetricsDto,
  ) {
    return this.sidebarMetricsService.getMetrics(query, user);
  }
}
