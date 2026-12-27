import { Controller, Get, Inject } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Db } from '../../database/db';
import { nowIso } from '../../database/db';
import { Public } from '../../shared/guards';
import { HealthResponse } from '../../shared/openapi.models';
import { DB_TOKEN } from '../../shared/tokens';

@ApiTags('Meta')
@Controller()
export class MetaController {
  constructor(@Inject(DB_TOKEN) private readonly db: Db) {}

  @Public()
  @Get('health')
  @ApiOperation({ summary: 'Public health check (also used by Docker and smoke tests)' })
  @ApiOkResponse({ type: HealthResponse })
  health() {
    try {
      this.db.prepare('SELECT 1 AS ok').get();
      return { status: 'ok', db: 'ok', time: nowIso(), service: 'aarogya-os' };
    } catch {
      return { status: 'degraded', db: 'error', time: nowIso() };
    }
  }
}
