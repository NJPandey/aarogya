import { Body, Controller, Get, Inject, Param, Patch, Query, Req } from '@nestjs/common';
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
import { LabResultUpdateRequest } from '../../shared/openapi.models';
import { LabService } from './lab.service';

@ApiTags('Lab')
@ApiProtected()
@Controller('lab')
export class LabController {
  constructor(@Inject(LabService) private readonly lab: LabService) {}

  @Get('orders')
  @RequirePermissions('labs.read')
  @ApiOperation({
    summary: 'Lab worklist',
    description: 'Ordered → sample_collected → processing → completed rows, with patient and doctor context.',
  })
  @ApiQuery({
    name: 'status',
    required: false,
    example: 'ordered',
    description: 'Optional status filter (ordered, sample_collected, processing, completed).',
  })
  @ApiOkResponse({ description: 'Lab worklist sorted for triage; urgent and oldest first.' })
  orders(@Req() req: Request, @Query('status') status?: string) {
    return this.lab.list(req.auth!, status);
  }

  @Patch('orders/:id')
  @RequirePermissions('labs.manage')
  @ApiOperation({
    summary: 'Advance or complete a lab order',
    description:
      'The action must match the next valid state. complete requires resultValue + resultFlag and notifies the treating doctor.',
  })
  @ApiParam({ name: 'id', example: 'lab-order-id' })
  @ApiBody({ type: LabResultUpdateRequest })
  @ApiOkResponse({ description: 'The updated lab order. Completed results are immutable.' })
  @ApiValidationError()
  @ApiNotFoundError()
  @ApiConflictError('INVALID_TRANSITION / LOCKED — invalid state change or already released.')
  update(@Req() req: Request, @Param('id') id: string, @Body() body: LabResultUpdateRequest) {
    return this.lab.update(req.auth!, id, body);
  }
}
