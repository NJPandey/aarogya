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
import { DispenseRequest, RestockRequest } from '../../shared/openapi.models';
import { PharmacyService } from './pharmacy.service';

@ApiTags('Pharmacy')
@ApiProtected()
@Controller('pharmacy')
export class PharmacyController {
  constructor(@Inject(PharmacyService) private readonly pharmacy: PharmacyService) {}

  @Get('prescriptions')
  @RequirePermissions('pharmacy.read')
  @ApiOperation({
    summary: 'Prescription queue (pending and dispensed)',
    description: 'Finalized visits with medicine items, diagnosis and stock availability.',
  })
  @ApiOkResponse({ description: 'Pending and dispensed prescriptions for the clinic.' })
  prescriptions(@Req() req: Request) {
    return this.pharmacy.prescriptions(req.auth!);
  }

  @Post('prescriptions/:visitId/dispense')
  @RequirePermissions('pharmacy.dispense')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Dispense a finalized prescription atomically',
    description:
      'Rolls back on any shortage, decrements matched inventory and records one dispense per visit. Custom untracked lines dispense without stock movement.',
  })
  @ApiParam({ name: 'visitId', example: 'visit-123' })
  @ApiBody({ type: DispenseRequest, required: false })
  @ApiOkResponse({ description: 'The dispensed prescription and stock movement.' })
  @ApiNotFoundError()
  @ApiConflictError('ALREADY_DISPENSED / INSUFFICIENT_STOCK — dispense conflict with details.')
  dispense(
    @Req() req: Request,
    @Param('visitId') visitId: string,
    @Body() body: DispenseRequest,
  ) {
    return this.pharmacy.dispense(req.auth!, visitId, body);
  }

  @Get('inventory')
  @RequirePermissions('inventory.read')
  @ApiOperation({ summary: 'Medicine inventory with stock levels and reorder thresholds' })
  @ApiQuery({ name: 'q', required: false, description: 'Search by name, strength or form.' })
  @ApiOkResponse({ description: 'Inventory rows with lowStock flag.' })
  inventory(@Req() req: Request, @Query('q') q?: string) {
    return this.pharmacy.inventory(req.auth!, q);
  }

  @Post('inventory/:id/restock')
  @RequirePermissions('inventory.manage')
  @HttpCode(200)
  @ApiOperation({ summary: 'Add stock units (never touches dispensed history)' })
  @ApiParam({ name: 'id', example: 'med-azithromycin' })
  @ApiBody({ type: RestockRequest })
  @ApiOkResponse({ description: 'Updated inventory row with the new stock quantity.' })
  @ApiValidationError()
  @ApiNotFoundError()
  restock(@Req() req: Request, @Param('id') id: string, @Body() body: RestockRequest) {
    return this.pharmacy.restock(req.auth!, id, body);
  }
}
