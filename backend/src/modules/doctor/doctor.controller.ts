import { Controller, Get, Inject, Req } from '@nestjs/common';
import type { Request } from 'express';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequirePermissions } from '../../shared/guards';
import { ApiProtected } from '../../shared/openapi.decorators';
import { DoctorService } from './doctor.service';

@ApiTags('Doctor')
@ApiProtected()
@Controller('doctor')
export class DoctorController {
  constructor(@Inject(DoctorService) private readonly doctor: DoctorService) {}

  @Get('overview')
  @RequirePermissions('doctor.dashboard')
  @ApiOperation({
    summary: 'Doctor Today overview',
    description: 'Queue, counts, results ready, follow-ups and recently seen for the signed-in doctor.',
  })
  @ApiOkResponse({ description: 'Role-scoped OPD dashboard for today.' })
  overview(@Req() req: Request) {
    return this.doctor.overview(req.auth!);
  }
}
