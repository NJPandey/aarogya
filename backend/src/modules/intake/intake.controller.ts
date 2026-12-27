import { Body, Controller, Get, Inject, Param, Put, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import {
  ApiBody,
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
import { IntakeVitalsRequest } from '../../shared/openapi.models';
import { IntakeService } from './intake.service';

@ApiTags('Intake vitals')
@ApiProtected()
@Controller('intake')
export class IntakeController {
  constructor(@Inject(IntakeService) private readonly intake: IntakeService) {}

  @Get()
  @RequirePermissions('intake.read')
  @ApiOperation({ summary: 'Reception initial vitals for a clinic date' })
  @ApiQuery({ name: 'date', required: false, format: 'date', example: '2026-12-27' })
  @ApiOkResponse({ description: 'Intake records joined to appointment/patient name; includes computed BMI.' })
  list(@Req() req: Request, @Query('date') date?: string) {
    return this.intake.list(req.auth!, date);
  }

  @Get('appointment/:appointmentId')
  @RequirePermissions('intake.read')
  @ApiOperation({ summary: 'Get the intake vitals for one appointment' })
  @ApiParam({ name: 'appointmentId', example: 'apt-today-1' })
  @ApiOkResponse({ description: '{record} or {record:null} before reception records them.' })
  @ApiNotFoundError()
  get(@Req() req: Request, @Param('appointmentId') appointmentId: string) {
    return this.intake.get(req.auth!, appointmentId);
  }

  @Put('appointment/:appointmentId')
  @RequirePermissions('intake.record')
  @ApiOperation({
    summary: 'Record or update pre-consult vitals instantly',
    description:
      'Reception/nurse/admin accept: weight, height, BP pair, pulse, temperature, SpO2, blood sugar (mg/dL) and notes. Notify the treating doctor on first save.',
  })
  @ApiParam({ name: 'appointmentId', example: 'apt-today-1' })
  @ApiBody({ type: IntakeVitalsRequest })
  @ApiOkResponse({ description: 'Upserted intake record with BMI.' })
  @ApiValidationError()
  @ApiNotFoundError()
  @ApiConflictError('INVALID_STATE / VISIT_LOCKED — cancelled or completed appointment.')
  record(
    @Req() req: Request,
    @Param('appointmentId') appointmentId: string,
    @Body() body: IntakeVitalsRequest,
  ) {
    return this.intake.record(req.auth!, appointmentId, body);
  }
}
