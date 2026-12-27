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
import {
  ApiBody,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { Roles } from '../../shared/guards';
import {
  ApiConflictError,
  ApiNotFoundError,
  ApiProtected,
  ApiValidationError,
} from '../../shared/openapi.decorators';
import { VisitDraftRequest } from '../../shared/openapi.models';
import { VisitsService } from './visits.service';

@ApiTags('Visits')
@ApiProtected()
@Controller('visits')
@Roles('doctor', 'nurse', 'pharmacist')
export class VisitsController {
  constructor(@Inject(VisitsService) private readonly visits: VisitsService) {}

  @Get(':id')
  @ApiOperation({
    summary: 'Read a visit',
    description:
      'Doctors can read any visit in their clinic; nurse/pharmacist can read finalized records only. Drafts are not exposed to them.',
  })
  @ApiParam({ name: 'id', example: 'visit-123' })
  @ApiOkResponse({ description: 'Full visit, patient header and previous-visit context.' })
  @ApiNotFoundError()
  get(@Req() req: Request, @Param('id') id: string) {
    return this.visits.get(req.auth!, id);
  }

  @Roles('doctor')
  @Put(':id')
  @ApiOperation({
    summary: 'Autosave an in-progress consultation draft',
    description:
      'Only the owning doctor can update a draft. Incomplete medicine rows and a one-sided BP pair are allowed while drafting; finalize validates them.',
  })
  @ApiParam({ name: 'id', example: 'visit-123' })
  @ApiBody({ type: VisitDraftRequest })
  @ApiOkResponse({ description: 'Saved draft with computed BMI and server timestamps.' })
  @ApiValidationError()
  @ApiNotFoundError()
  @ApiConflictError('VISIT_LOCKED — the visit is finalized and read-only.')
  saveDraft(@Req() req: Request, @Param('id') id: string, @Body() body: VisitDraftRequest) {
    return this.visits.saveDraft(req.auth!, id, body);
  }

  @Roles('doctor')
  @Post(':id/finalize')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Atomically finalize the consultation and fan out handoffs',
    description:
      'Validates the full VisitDraftRequest, locks the visit, completes the appointment and creates pharmacy/lab/nurse notifications + audit in one transaction.',
  })
  @ApiParam({ name: 'id', example: 'visit-123' })
  @ApiBody({ type: VisitDraftRequest })
  @ApiOkResponse({ description: 'The finalized, read-only visit.' })
  @ApiValidationError()
  @ApiNotFoundError()
  @ApiConflictError('VISIT_LOCKED — a second finalize is not allowed.')
  finalize(@Req() req: Request, @Param('id') id: string, @Body() body: VisitDraftRequest) {
    return this.visits.finalize(req.auth!, id, body);
  }
}
