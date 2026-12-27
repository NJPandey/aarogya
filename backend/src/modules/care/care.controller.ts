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
import { CareUpdateRequest } from '../../shared/openapi.models';
import { CareService } from './care.service';

@ApiTags('Care')
@ApiProtected()
@Controller('nurse')
export class CareController {
  constructor(@Inject(CareService) private readonly care: CareService) {}

  @Get('daycare')
  @RequirePermissions('care.read')
  @ApiOperation({ summary: 'Day-care floor sessions for a clinic date' })
  @ApiQuery({ name: 'date', required: false, format: 'date', example: '2026-12-27' })
  @ApiOkResponse({ description: 'Day-care sessions and summary counts with finalized clinical plan access.' })
  daycare(@Req() req: Request, @Query('date') date?: string) {
    return this.care.list(req.auth!, date);
  }

  @Patch('daycare/:id')
  @RequirePermissions('care.manage')
  @ApiOperation({
    summary: 'Save observation or move a day-care session forward',
    description: 'scheduled → in_progress → completed. Completed sessions are read-only.',
  })
  @ApiParam({ name: 'id', example: 'care-session-1' })
  @ApiBody({ type: CareUpdateRequest })
  @ApiOkResponse({ description: 'Updated session with saved vitals, notes and status timestamp.' })
  @ApiValidationError()
  @ApiNotFoundError()
  @ApiConflictError('INVALID_TRANSITION / SESSION_LOCKED — invalid move or completed session.')
  update(@Req() req: Request, @Param('id') id: string, @Body() body: CareUpdateRequest) {
    return this.care.update(req.auth!, id, body);
  }
}
