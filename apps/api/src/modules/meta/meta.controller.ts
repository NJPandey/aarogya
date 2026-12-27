import { Controller, Get, Inject } from '@nestjs/common';
import type { Db } from '../../database/db';
import { nowIso } from '../../database/db';
import { Public } from '../../shared/guards';
import { DB_TOKEN } from '../../shared/tokens';

@Controller()
export class MetaController {
  constructor(@Inject(DB_TOKEN) private readonly db: Db) {}

  @Public()
  @Get('health')
  health() {
    try {
      this.db.prepare('SELECT 1 AS ok').get();
      return { status: 'ok', db: 'ok', time: nowIso(), service: 'aarogya-os' };
    } catch {
      return { status: 'degraded', db: 'error', time: nowIso() };
    }
  }
}
