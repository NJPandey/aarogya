import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  Put,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import { Roles } from '../../shared/guards';
import { VisitsService } from './visits.service';

@Controller('visits')
@Roles('doctor', 'nurse', 'pharmacist')
export class VisitsController {
  constructor(@Inject(VisitsService) private readonly visits: VisitsService) {}

  @Get(':id')
  get(@Req() req: Request, @Param('id') id: string) {
    return this.visits.get(req.auth!, id);
  }

  @Roles('doctor')
  @Put(':id')
  saveDraft(@Req() req: Request, @Param('id') id: string, @Body() body: unknown) {
    return this.visits.saveDraft(req.auth!, id, body);
  }

  @Roles('doctor')
  @Post(':id/finalize')
  @HttpCode(200)
  finalize(@Req() req: Request, @Param('id') id: string, @Body() body: unknown) {
    return this.visits.finalize(req.auth!, id, body);
  }
}
