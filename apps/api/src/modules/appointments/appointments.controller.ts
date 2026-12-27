import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import { Roles } from '../../shared/guards';
import { AppointmentsService } from './appointments.service';

@Controller('reception')
export class ReceptionController {
  constructor(@Inject(AppointmentsService) private readonly appointments: AppointmentsService) {}

  @Roles('receptionist')
  @Get('overview')
  overview(@Req() req: Request, @Query('date') date?: string) {
    return this.appointments.receptionOverview(req.auth!, date);
  }
}

@Controller('appointments')
export class AppointmentsController {
  constructor(@Inject(AppointmentsService) private readonly appointments: AppointmentsService) {}

  @Roles('receptionist')
  @Post()
  book(@Req() req: Request, @Body() body: unknown) {
    return this.appointments.book(req.auth!, body);
  }

  @Roles('receptionist')
  @Post(':id/check-in')
  @HttpCode(200)
  checkIn(@Req() req: Request, @Param('id') id: string) {
    return this.appointments.checkIn(req.auth!, id);
  }

  @Roles('receptionist')
  @Post(':id/cancel')
  @HttpCode(200)
  cancel(@Req() req: Request, @Param('id') id: string, @Body() body: unknown) {
    return this.appointments.cancel(req.auth!, id, body);
  }

  @Roles('doctor')
  @Post(':id/start-consult')
  @HttpCode(200)
  startConsult(@Req() req: Request, @Param('id') id: string) {
    return this.appointments.startConsult(req.auth!, id);
  }
}
