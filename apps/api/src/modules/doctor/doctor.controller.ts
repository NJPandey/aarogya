import { Controller, Get, Inject, Req } from '@nestjs/common';
import type { Request } from 'express';
import { Roles } from '../../shared/guards';
import { DoctorService } from './doctor.service';

@Controller('doctor')
@Roles('doctor')
export class DoctorController {
  constructor(@Inject(DoctorService) private readonly doctor: DoctorService) {}

  @Get('overview')
  overview(@Req() req: Request) {
    return this.doctor.overview(req.auth!);
  }
}
