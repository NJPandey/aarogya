import { Body, Controller, Get, Inject, Param, Post, Query, Req } from '@nestjs/common';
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
import { CreatePatientRequest } from '../../shared/openapi.models';
import { PatientsService } from './patients.service';

@ApiTags('Patients')
@ApiProtected()
@Controller('patients')
export class PatientsController {
  constructor(@Inject(PatientsService) private readonly patients: PatientsService) {}

  @Get()
  @RequirePermissions('patients.read')
  @ApiOperation({
    summary: 'List / search patients with role-projected fields',
    description:
      'Doctor and nurse receive clinical flags; reception receives demographics and appointments only.',
  })
  @ApiQuery({ name: 'q', required: false, description: 'Name, phone or patient code.' })
  @ApiOkResponse({ description: 'Patient list tailored to the signed-in role.' })
  list(@Req() req: Request, @Query('q') q?: string) {
    return this.patients.list(req.auth!, q);
  }

  @Post()
  @RequirePermissions('patients.create')
  @ApiOperation({
    summary: 'Register a patient (doctor or receptionist)',
    description:
      'Allocates the next A1-nnnn code and detects duplicate mobile numbers. Use force=true only for a genuinely different person.',
  })
  @ApiBody({ type: CreatePatientRequest })
  @ApiCreatedResponse({ description: 'The new patient record with its allocated code.' })
  @ApiValidationError()
  @ApiConflictError('DUPLICATE_PHONE — details.existing lists matching patients.')
  create(@Req() req: Request, @Body() body: CreatePatientRequest) {
    return this.patients.create(req.auth!, body);
  }

  @Get(':id')
  @RequirePermissions('patients.read')
  @ApiOperation({
    summary: 'Patient 360 (role-projected)',
    description:
      'Reception gets demographics + appointments and an explicit privacy boundary; clinical arrays are omitted server-side.',
  })
  @ApiParam({ name: 'id', example: 'pat-01' })
  @ApiOkResponse({ description: 'Patient profile, visits, prescriptions, labs and timeline for permitted roles.' })
  @ApiNotFoundError()
  get(@Req() req: Request, @Param('id') id: string) {
    return this.patients.get(req.auth!, id);
  }
}

@ApiTags('Patients')
@ApiProtected()
@Controller('search')
export class SearchController {
  constructor(@Inject(PatientsService) private readonly patients: PatientsService) {}

  @Get()
  @RequirePermissions('patients.read')
  @ApiOperation({
    summary: 'Quick patient lookup for the command palette',
    description: 'Role-scoped: only doctor, nurse and receptionist may search patients.',
  })
  @ApiQuery({ name: 'q', required: false, description: 'Name, phone or patient code.' })
  @ApiOkResponse({ description: 'Matching patients for the signed-in role.' })
  search(@Req() req: Request, @Query('q') q?: string) {
    return this.patients.search(req.auth!, q);
  }
}
