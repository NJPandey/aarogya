import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { Public, Roles } from '../../shared/guards';
import { ALL_ROLES } from '../../shared/types';
import { AuthService } from './auth.service';

@Controller('auth')
export class AuthController {
  constructor(@Inject(AuthService) private readonly auth: AuthService) {}

  @Public()
  @Get('config')
  config() {
    return this.auth.getConfig();
  }

  @Public()
  @Post('login')
  @HttpCode(200)
  login(
    @Body() body: unknown,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.auth.login(body, res, req.ip ?? 'local');
  }

  @Public()
  @Post('demo')
  @HttpCode(200)
  demo(@Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    return this.auth.demoLogin(body, res);
  }

  @Roles(...ALL_ROLES)
  @Get('me')
  me(@Req() req: Request) {
    return { user: req.auth!.user };
  }

  @Roles(...ALL_ROLES)
  @Post('logout')
  @HttpCode(200)
  logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    this.auth.logout(req.auth!, res);
    return { ok: true };
  }
}
