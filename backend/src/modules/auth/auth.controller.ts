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
import {
  ApiBody,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Public } from '../../shared/guards';
import {
  ApiProtected,
  ApiValidationError,
} from '../../shared/openapi.decorators';
import { ApiErrorResponse, DemoLoginRequest, LoginRequest, SignupRequest } from '../../shared/openapi.models';
import { AuthService } from './auth.service';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(@Inject(AuthService) private readonly auth: AuthService) {}

  @Public()
  @Get('config')
  @ApiOperation({
    summary: 'Public login-page configuration (demo mode flag, clinic identity)',
  })
  @ApiOkResponse({ description: 'Auth configuration safe to expose before sign-in.' })
  config() {
    return this.auth.getConfig();
  }

  @Public()
  @Post('signup')
  @HttpCode(201)
  @ApiOperation({
    summary: 'Request an account (public signup)',
    description:
      'Creates a pending, inactive account with no permissions. An admin/doctor/assistant must assign a role in Team & roles before sign-in is allowed. Duplicate email → 409 EMAIL_TAKEN.',
  })
  @ApiBody({ type: SignupRequest })
  @ApiCreatedResponse({ description: 'Signup received; status is pending role assignment.' })
  @ApiValidationError()
  signup(@Body() body: SignupRequest) {
    return this.auth.signup(body);
  }

  @Public()
  @Post('login')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Sign in with email + password',
    description: 'Sets the HttpOnly, SameSite=Lax aarogya_session cookie and returns the user profile.',
  })
  @ApiBody({ type: LoginRequest })
  @ApiOkResponse({ description: 'Signed-in user and clinic context.' })
  @ApiValidationError()
  @ApiUnauthorizedResponse({
    description: 'INVALID_CREDENTIALS — email or password is incorrect.',
    type: ApiErrorResponse,
  })
  login(
    @Body() body: LoginRequest,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.auth.login(body, res, req.ip ?? 'local');
  }

  @Public()
  @Post('demo')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Demo login for one role',
    description: 'Available only when DEMO_MODE is enabled. Uses the first active seeded user for that role.',
  })
  @ApiBody({ type: DemoLoginRequest })
  @ApiOkResponse({ description: 'Signed-in demo user and Set-Cookie aarogya_session.' })
  @ApiValidationError()
  demo(@Body() body: DemoLoginRequest, @Res({ passthrough: true }) res: Response) {
    return this.auth.demoLogin(body, res);
  }

  @Get('me')
  @ApiProtected()
  @ApiOperation({ summary: 'Return the signed-in user' })
  @ApiOkResponse({ description: 'The user and clinic context attached to the session cookie.' })
  me(@Req() req: Request) {
    return { user: req.auth!.user };
  }

  @Post('logout')
  @HttpCode(200)
  @ApiProtected()
  @ApiOperation({ summary: 'Revoke the current session and clear the cookie' })
  @ApiOkResponse({ description: 'The session is deleted; returns { ok: true }.' })
  logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    this.auth.logout(req.auth!, res);
    return { ok: true };
  }
}
