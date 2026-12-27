import {
  Body,
  Controller,
  Get,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import { Roles } from '../../shared/guards';
import { AdminService } from './admin.service';

@Controller('admin')
@Roles('admin')
export class AdminController {
  constructor(@Inject(AdminService) private readonly admin: AdminService) {}

  @Get('overview')
  overview(@Req() req: Request) {
    return this.admin.overview(req.auth!);
  }

  @Get('users')
  users(@Req() req: Request) {
    return this.admin.users(req.auth!);
  }

  @Post('users')
  createUser(@Req() req: Request, @Body() body: unknown) {
    return this.admin.createUser(req.auth!, body);
  }

  @Patch('users/:id')
  updateUser(@Req() req: Request, @Param('id') id: string, @Body() body: unknown) {
    return this.admin.updateUser(req.auth!, id, body);
  }

  @Get('audit')
  audit(@Req() req: Request, @Query('limit') limit?: string) {
    return this.admin.audit(req.auth!, limit);
  }
}
