import { Controller, Get, Inject, Req } from '@nestjs/common';
import type { Request } from 'express';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../shared/guards';
import { ApiProtected } from '../../shared/openapi.decorators';
import { DoctorService } from './doctor.service';

@ApiTags('Doctor')
@ApiProtected()
@Controller('doctor')
@Roles('doctor')
export class DoctorController {
  constructor(@Inject(DoctorService) private readonly doctor: DoctorService) {}

  @Get('overview')
  @ApiOperation({
    summary: 'Doctor Today overview',
    description: 'Queue, counts, results ready, follow-ups and recently seen for the signed-in doctor.',
  })
  @ApiOkResponse({ description: 'Role-scoped OPD dashboard for today.' })
  overview(@Req() req: Request) {
    return this.doctor.overview(req.auth!);
  }
}
