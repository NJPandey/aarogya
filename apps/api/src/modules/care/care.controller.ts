import { Body, Controller, Get, Inject, Param, Patch, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { Roles } from '../../shared/guards';
import { CareService } from './care.service';

@Controller('nurse')
@Roles('nurse')
export class CareController {
  constructor(@Inject(CareService) private readonly care: CareService) {}

  @Get('daycare')
  daycare(@Req() req: Request, @Query('date') date?: string) {
    return this.care.list(req.auth!, date);
  }

  @Patch('daycare/:id')
  update(@Req() req: Request, @Param('id') id: string, @Body() body: unknown) {
    return this.care.update(req.auth!, id, body);
  }
}
