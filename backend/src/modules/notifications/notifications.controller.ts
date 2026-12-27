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
import {
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import { Roles } from '../../shared/guards';
import { ALL_ROLES } from '../../shared/types';
import { ApiNotFoundError, ApiProtected } from '../../shared/openapi.decorators';
import { NotificationsService } from './notifications.service';

@ApiTags('Notifications')
@ApiProtected()
@Controller('notifications')
@Roles(...ALL_ROLES)
export class NotificationsController {
  constructor(
    @Inject(NotificationsService) private readonly notifications: NotificationsService,
  ) {}

  @Get()
  @ApiOperation({
    summary: 'List only the signed-in user’s notifications',
    description: 'Newest first. Handoffs and result alerts link to the relevant role screen.',
  })
  @ApiQuery({ name: 'limit', required: false, example: '20', description: '1–100; default 20.' })
  @ApiOkResponse({ description: 'Notification rows plus unreadCount.' })
  list(@Req() req: Request, @Query('limit') limit?: string) {
    return this.notifications.list(req.auth!, limit);
  }

  @Patch(':id/read')
  @ApiOperation({ summary: 'Mark one of your notifications as read (idempotent)' })
  @ApiParam({ name: 'id', example: 'note-01' })
  @ApiOkResponse({ description: 'Updated unreadCount.' })
  @ApiNotFoundError()
  read(@Req() req: Request, @Param('id') id: string) {
    return this.notifications.markRead(req.auth!, id);
  }

  @Post('read-all')
  @HttpCode(200)
  @ApiOperation({ summary: 'Mark all your notifications as read' })
  @ApiOkResponse({ description: 'The remaining unreadCount (zero).' })
  readAll(@Req() req: Request) {
    return this.notifications.readAll(req.auth!);
  }
}
