import { Controller, Get, Inject, Req } from '@nestjs/common';
import type { Request } from 'express';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequirePermissions } from '../../shared/guards';
import { ApiProtected } from '../../shared/openapi.decorators';
import { PortalService } from './portal.service';

@ApiTags('Patient portal')
@ApiProtected()
@Controller('portal')
export class PortalController {
  constructor(@Inject(PortalService) private readonly portal: PortalService) {}

  @Get('overview')
  @RequirePermissions('patient.portal')
  @ApiOperation({
    summary: 'The signed-in patient’s own health record',
    description:
      'Only final prescriptions, completed lab reports and this patient’s receipts. The patient id always comes from the server session, never from a query parameter.',
  })
  @ApiOkResponse({
    description: 'Patient summary, prescriptions, released lab reports and payment receipts.',
  })
  overview(@Req() req: Request) {
    return this.portal.overview(req.auth!);
  }
}
