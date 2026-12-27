import { Body, Controller, Get, Inject, Param, Patch, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import {
  ApiBody,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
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
  CreateRoleRequest,
  UpdateAccessUserRequest,
  UpdateRoleRequest,
} from '../../shared/openapi.models';
import { AccessService } from './access.service';

@ApiTags('Access')
@ApiProtected()
@Controller('access')
export class AccessController {
  constructor(@Inject(AccessService) private readonly access: AccessService) {}

  @Get('roles')
  @RequirePermissions('staff.read')
  @ApiOperation({
    summary: 'List clinic roles, permissions and what the current actor can assign',
    description:
      'Returns role level, permission grants, user counts and assignable/editable flags. The permission catalogue is included for role editors.',
  })
  @ApiOkResponse({ description: 'Role catalogue + permission metadata for the signed-in manager.' })
  roles(@Req() req: Request) {
    return this.access.roles(req.auth!);
  }

  @Post('roles')
  @RequirePermissions('roles.manage')
  @ApiOperation({
    summary: 'Create a custom role below your level',
    description:
      'Grants must be a subset of the actor’s permissions; the level must be strictly below the actor. Admin (*) is the only wildcard.',
  })
  @ApiBody({ type: CreateRoleRequest })
  @ApiCreatedResponse({ description: 'The custom role; it is immediately assignable to lower accounts.' })
  @ApiValidationError()
  @ApiConflictError('ROLE_LEVEL_TOO_HIGH / PERMISSION_ESCALATION — hierarchy guard.')
  createRole(@Req() req: Request, @Body() body: CreateRoleRequest) {
    return this.access.createRole(req.auth!, body);
  }

  @Patch('roles/:id')
  @RequirePermissions('roles.manage')
  @ApiOperation({
    summary: 'Edit a custom role below your level',
    description: 'Built-in roles are immutable. Permissions must remain a subset of the actor’s grants.',
  })
  @ApiParam({ name: 'id', example: 'role-custom-123' })
  @ApiBody({ type: UpdateRoleRequest })
  @ApiOkResponse({ description: 'Updated custom role.' })
  @ApiValidationError()
  @ApiNotFoundError()
  @ApiConflictError('SYSTEM_ROLE_IMMUTABLE / ROLE_LEVEL_TOO_HIGH / PERMISSION_ESCALATION')
  updateRole(
    @Req() req: Request,
    @Param('id') id: string,
    @Body() body: UpdateRoleRequest,
  ) {
    return this.access.updateRole(req.auth!, id, body);
  }

  @Get('users')
  @RequirePermissions('staff.read')
  @ApiOperation({
    summary: 'Team directory scoped to manageable levels',
    description:
      'Admin sees the clinic; less senior managers see themselves and accounts below their level. Includes manageability flags.',
  })
  @ApiOkResponse({ description: 'Team accounts with role name, level, manager and patient link.' })
  users(@Req() req: Request) {
    return this.access.users(req.auth!);
  }

  @Post('users')
  @RequirePermissions('staff.manage')
  @ApiOperation({
    summary: 'Create an account and assign a lower role',
    description:
      'Admin can assign doctor/assistant/lower; a doctor can assign assistant/lower; an assistant assigns only below their level. The creator becomes the account manager.',
  })
  @ApiBody({ type: AdminCreateUserRequest })
  @ApiCreatedResponse({ description: 'Created team account (no password hash).' })
  @ApiValidationError()
  @ApiConflictError('EMAIL_TAKEN / PATIENT_ACCOUNT_TAKEN / ROLE_LEVEL_TOO_HIGH / ROLE_NOT_ALLOWED')
  createUser(@Req() req: Request, @Body() body: AdminCreateUserRequest) {
    return this.access.createUser(req.auth!, body);
  }

  @Patch('users/:id')
  @RequirePermissions('staff.manage')
  @ApiOperation({
    summary: 'Pause/restore an account or change its role within your level',
    description:
      'Cannot manage self or an administrator; cannot assign a role at your level or above; patient-role accounts require a patientId.',
  })
  @ApiParam({ name: 'id', example: 'usr-assistant' })
  @ApiBody({ type: UpdateAccessUserRequest })
  @ApiOkResponse({ description: 'Updated account.' })
  @ApiValidationError()
  @ApiNotFoundError()
  @ApiConflictError('SELF_ACTION_NOT_ALLOWED / ROLE_NOT_ALLOWED / ROLE_LEVEL_TOO_HIGH')
  updateUser(
    @Req() req: Request,
    @Param('id') id: string,
    @Body() body: UpdateAccessUserRequest,
  ) {
    return this.access.updateUser(req.auth!, id, body);
  }
}
