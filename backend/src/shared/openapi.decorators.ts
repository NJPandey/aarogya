import { applyDecorators } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCookieAuth,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { ApiErrorResponse } from './openapi.models';

/**
 * Composite Swagger decorators. They describe the same security + error
 * envelope enforced by AuthGuard, PermissionsGuard and AllExceptionsFilter.
 */
export function ApiProtected() {
  return applyDecorators(
    ApiCookieAuth(),
    ApiUnauthorizedResponse({
      description: 'UNAUTHENTICATED — missing, expired or revoked `aarogya_session` cookie.',
      type: ApiErrorResponse,
    }),
    ApiForbiddenResponse({
      description: 'FORBIDDEN — the signed-in role cannot access this lane.',
      type: ApiErrorResponse,
    }),
  );
}

export function ApiValidationError() {
  return ApiBadRequestResponse({
    description: 'VALIDATION_ERROR — field-level issues are returned in `error.details`.',
    type: ApiErrorResponse,
  });
}

export function ApiConflictError(description = 'CONFLICT — state transition or duplicate is not allowed.') {
  return ApiConflictResponse({ description, type: ApiErrorResponse });
}

export function ApiNotFoundError(description = 'The requested record does not exist or is outside your lane.') {
  return ApiNotFoundResponse({ description, type: ApiErrorResponse });
}
