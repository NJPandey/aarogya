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
import { CreateReceiptRequest } from '../../shared/openapi.models';
import {
  ApiNotFoundError,
  ApiProtected,
  ApiValidationError,
} from '../../shared/openapi.decorators';
import { BillingService } from './billing.service';

@ApiTags('Billing & receipts')
@ApiProtected()
@Controller('billing')
export class BillingController {
  constructor(@Inject(BillingService) private readonly billing: BillingService) {}

  @Get('receipts')
  @RequirePermissions('billing.read')
  @ApiOperation({
    summary: 'List payment receipts (clinic-wide, optionally filtered by patient)',
    description:
      'Reception/assistant/doctor/admin with billing.read. Patient login uses /portal/overview instead and only sees its own receipts.',
  })
  @ApiQuery({ name: 'patientId', required: false, example: 'pat-01' })
  @ApiOkResponse({ description: 'Receipts with patient, amount, category, method and issuer.' })
  list(@Req() req: Request, @Query('patientId') patientId?: string) {
    return this.billing.list(req.auth!, patientId);
  }

  @Get('receipts/:id')
  @RequirePermissions('billing.read')
  @ApiOperation({ summary: 'Read one receipt by id' })
  @ApiParam({ name: 'id', example: 'rcpt-seed-1' })
  @ApiOkResponse({ description: 'Receipt detail.' })
  @ApiNotFoundError()
  get(@Req() req: Request, @Param('id') id: string) {
    return this.billing.get(req.auth!, id);
  }

  @Post('receipts')
  @RequirePermissions('billing.manage')
  @ApiOperation({
    summary: 'Issue a payment receipt',
    description:
      'Generates R-000xx per clinic. Requires a registered patient in the clinic and optionally a visit belonging to that patient.',
  })
  @ApiBody({ type: CreateReceiptRequest })
  @ApiCreatedResponse({ description: 'Issued receipt.' })
  @ApiValidationError()
  create(@Req() req: Request, @Body() body: CreateReceiptRequest) {
    return this.billing.create(req.auth!, body);
  }
}
