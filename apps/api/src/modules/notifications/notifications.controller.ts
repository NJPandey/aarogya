import {
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import { Roles } from '../../shared/guards';
import { ALL_ROLES } from '../../shared/types';
import { NotificationsService } from './notifications.service';

@Controller('notifications')
@Roles(...ALL_ROLES)
export class NotificationsController {
  constructor(
    @Inject(NotificationsService) private readonly notifications: NotificationsService,
  ) {}

  @Get()
  list(@Req() req: Request, @Query('limit') limit?: string) {
    return this.notifications.list(req.auth!, limit);
  }

  @Patch(':id/read')
  read(@Req() req: Request, @Param('id') id: string) {
    return this.notifications.markRead(req.auth!, id);
  }

  @Post('read-all')
  @HttpCode(200)
  readAll(@Req() req: Request) {
    return this.notifications.readAll(req.auth!);
  }
}
