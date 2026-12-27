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
import {
  ApiBody,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import { RequirePermissions } from '../../shared/guards';
import {
  ApiConflictError,
  ApiNotFoundError,
  ApiProtected,
  ApiValidationError,
} from '../../shared/openapi.decorators';
import {
  BookAppointmentRequest,
  CancelAppointmentRequest,
} from '../../shared/openapi.models';
import { AppointmentsService } from './appointments.service';

@ApiTags('Reception & appointments')
@ApiProtected()
@Controller('reception')
export class ReceptionController {
  constructor(@Inject(AppointmentsService) private readonly appointments: AppointmentsService) {}

  @RequirePermissions('appointments.read')
  @Get('overview')
  @ApiOperation({
    summary: 'Reception board for a clinic date',
    description: 'Returns appointments, doctors on duty and aggregate counts. Role: receptionist.',
  })
  @ApiQuery({ name: 'date', required: false, format: 'date', example: '2026-12-27' })
  @ApiOkResponse({ description: 'Role-projected board with no clinical fields.' })
  @ApiValidationError()
  overview(@Req() req: Request, @Query('date') date?: string) {
    return this.appointments.receptionOverview(req.auth!, date);
  }
}

@ApiTags('Reception & appointments')
@ApiProtected()
@Controller('appointments')
export class AppointmentsController {
  constructor(@Inject(AppointmentsService) private readonly appointments: AppointmentsService) {}

  @RequirePermissions('appointments.manage')
  @Post()
  @ApiOperation({
    summary: 'Book a 15-minute slot and allocate the next token',
    description:
      'Rejects past dates, unavailable slots and overlapping active appointments. Day-care bookings also create a nursing session.',
  })
  @ApiBody({ type: BookAppointmentRequest })
  @ApiCreatedResponse({ description: 'The booked appointment including its allocated token.' })
  @ApiValidationError()
  @ApiConflictError('SLOT_TAKEN — another active appointment already uses this doctor + date + slot.')
  book(@Req() req: Request, @Body() body: BookAppointmentRequest) {
    return this.appointments.book(req.auth!, body);
  }

  @RequirePermissions('appointments.manage')
  @Post(':id/check-in')
  @HttpCode(200)
  @ApiOperation({ summary: 'Check a booked appointment into the doctor queue' })
  @ApiParam({ name: 'id', example: 'apt-today-01' })
  @ApiOkResponse({ description: 'The appointment is checked_in; a token already exists.' })
  @ApiNotFoundError()
  @ApiConflictError('INVALID_STATE — only a booked appointment can be checked in.')
  checkIn(@Req() req: Request, @Param('id') id: string) {
    return this.appointments.checkIn(req.auth!, id);
  }

  @RequirePermissions('appointments.manage')
  @Post(':id/cancel')
  @HttpCode(200)
  @ApiOperation({ summary: 'Cancel a booked or checked-in appointment' })
  @ApiParam({ name: 'id', example: 'apt-today-01' })
  @ApiBody({ type: CancelAppointmentRequest, required: false })
  @ApiOkResponse({ description: 'Appointment (and any scheduled day-care session) is cancelled.' })
  @ApiNotFoundError()
  @ApiConflictError()
  cancel(@Req() req: Request, @Param('id') id: string, @Body() body: CancelAppointmentRequest) {
    return this.appointments.cancel(req.auth!, id, body);
  }

  @RequirePermissions('appointments.consult')
  @Post(':id/start-consult')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Start (or resume) the doctor consultation for a checked-in appointment',
    description: 'Idempotent for an in-consult appointment; verified against the signed-in doctor.',
  })
  @ApiParam({ name: 'id', example: 'apt-today-01' })
  @ApiOkResponse({ description: 'The visit draft, appointment and previous-visit context.' })
  @ApiNotFoundError()
  @ApiConflictError('INVALID_STATE — the appointment must be checked_in before starting.')
  startConsult(@Req() req: Request, @Param('id') id: string) {
    return this.appointments.startConsult(req.auth!, id);
  }
}
