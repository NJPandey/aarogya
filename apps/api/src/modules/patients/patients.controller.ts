import { Body, Controller, Get, Inject, Param, Post, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { Roles } from '../../shared/guards';
import { PatientsService } from './patients.service';

const PATIENT_ROLES = ['doctor', 'receptionist', 'nurse'] as const;

@Controller('patients')
@Roles(...PATIENT_ROLES)
export class PatientsController {
  constructor(@Inject(PatientsService) private readonly patients: PatientsService) {}

  @Get()
  list(@Req() req: Request, @Query('q') q?: string) {
    return this.patients.list(req.auth!, q);
  }

  @Post()
  @Roles('doctor', 'receptionist')
  create(@Req() req: Request, @Body() body: unknown) {
    return this.patients.create(req.auth!, body);
  }

  @Get(':id')
  get(@Req() req: Request, @Param('id') id: string) {
    return this.patients.get(req.auth!, id);
  }
}

@Controller('search')
@Roles(...PATIENT_ROLES)
export class SearchController {
  constructor(@Inject(PatientsService) private readonly patients: PatientsService) {}

  @Get()
  search(@Req() req: Request, @Query('q') q?: string) {
    return this.patients.search(req.auth!, q);
  }
}
