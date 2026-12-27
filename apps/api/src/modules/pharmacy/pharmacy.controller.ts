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
import { PharmacyService } from './pharmacy.service';

@Controller('pharmacy')
@Roles('pharmacist')
export class PharmacyController {
  constructor(@Inject(PharmacyService) private readonly pharmacy: PharmacyService) {}

  @Get('prescriptions')
  prescriptions(@Req() req: Request) {
    return this.pharmacy.prescriptions(req.auth!);
  }

  @Post('prescriptions/:visitId/dispense')
  @HttpCode(200)
  dispense(
    @Req() req: Request,
    @Param('visitId') visitId: string,
    @Body() body: unknown,
  ) {
    return this.pharmacy.dispense(req.auth!, visitId, body);
  }

  @Get('inventory')
  inventory(@Req() req: Request, @Query('q') q?: string) {
    return this.pharmacy.inventory(req.auth!, q);
  }

  @Post('inventory/:id/restock')
  @HttpCode(200)
  restock(@Req() req: Request, @Param('id') id: string, @Body() body: unknown) {
    return this.pharmacy.restock(req.auth!, id, body);
  }
}
