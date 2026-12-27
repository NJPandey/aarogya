import { Body, Controller, Get, Inject, Param, Patch, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { Roles } from '../../shared/guards';
import { LabService } from './lab.service';

@Controller('lab')
@Roles('lab')
export class LabController {
  constructor(@Inject(LabService) private readonly lab: LabService) {}

  @Get('orders')
  orders(@Req() req: Request, @Query('status') status?: string) {
    return this.lab.list(req.auth!, status);
  }

  @Patch('orders/:id')
  update(@Req() req: Request, @Param('id') id: string, @Body() body: unknown) {
    return this.lab.update(req.auth!, id, body);
  }
}
