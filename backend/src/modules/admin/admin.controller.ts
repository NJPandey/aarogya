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
import {
  ApiBody,
  ApiCreatedResponse,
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
import {
  AdminCreateUserRequest,
  AdminUpdateUserAccessRequest,
} from '../../shared/openapi.models';
import { AccessService } from '../access/access.service';
import { AdminService } from './admin.service';

@ApiTags('Admin')
@ApiProtected()
@Controller('admin')
export class AdminController {
  constructor(
    @Inject(AdminService) private readonly admin: AdminService,
    @Inject(AccessService) private readonly access: AccessService,
  ) {}

  @Get('overview')
  @RequirePermissions('admin.overview')
  @ApiOperation({
    summary: 'Founder overview: plan, seats, appointment rhythm and safe aggregates',
    description: 'Never returns patient names, clinical notes, diagnoses or prescriptions.',
  })
  @ApiOkResponse({ description: 'Aggregate business overview and plan usage for the clinic.' })
  overview(@Req() req: Request) {
    return this.admin.overview(req.auth!);
  }

  @Get('users')
  @RequirePermissions('staff.read')
  @ApiOperation({ summary: 'Team directory (role, activity, last sign-in — no clinical data)' })
  @ApiOkResponse({ description: 'Clinic staff accounts and access state.' })
  users(@Req() req: Request) {
    return this.access.users(req.auth!);
  }

  @Post('users')
  @RequirePermissions('staff.manage')
  @ApiOperation({
    summary: 'Create a staff account',
    description: 'Allowed roles: doctor, receptionist, nurse, pharmacist, lab. Admin role cannot be created here.',
  })
  @ApiBody({ type: AdminCreateUserRequest })
  @ApiCreatedResponse({ description: 'The created staff account (without password hash).' })
  @ApiValidationError()
  @ApiConflictError('EMAIL_TAKEN — an account with this email already exists.')
  createUser(@Req() req: Request, @Body() body: AdminCreateUserRequest) {
    return this.access.createUser(req.auth!, body);
  }

  @Patch('users/:id')
  @RequirePermissions('staff.manage')
  @ApiOperation({
    summary: 'Pause or restore staff access',
    description: 'Pausing ends active sessions immediately. Self-deactivation is refused.',
  })
  @ApiParam({ name: 'id', example: 'usr-nisha' })
  @ApiBody({ type: AdminUpdateUserAccessRequest })
  @ApiOkResponse({ description: 'Updated staff account with isActive state.' })
  @ApiValidationError()
  @ApiNotFoundError()
  @ApiConflictError('SELF_ACTION_NOT_ALLOWED — the founder cannot deactivate themselves.')
  updateUser(@Req() req: Request, @Param('id') id: string, @Body() body: AdminUpdateUserAccessRequest) {
    return this.access.updateUser(req.auth!, id, body);
  }

  @Get('audit')
  @RequirePermissions('admin.audit.read')
  @ApiOperation({ summary: 'Plain-language audit trail for sensitive clinic activity' })
  @ApiQuery({ name: 'limit', required: false, example: '200', description: '1–200; default 50.' })
  @ApiOkResponse({ description: 'Newest-first audit rows with safe metadata only.' })
  audit(@Req() req: Request, @Query('limit') limit?: string) {
    return this.admin.audit(req.auth!, limit);
  }
}
