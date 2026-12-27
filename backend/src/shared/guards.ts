import {
  type ArgumentsHost,
  type CanActivate,
  Catch,
  type ExceptionFilter,
  type ExecutionContext,
  HttpException,
  Inject,
  Injectable,
  SetMetadata,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import type { Db } from '../database/db';
import {
  COOKIE_NAME,
  clearSessionCookie,
  parseCookieHeader,
  publicUserFromRow,
  sessionFromToken,
  sha256,
} from './auth';
import { AppError } from './errors';
import { DB_TOKEN } from './tokens';
import { hasPermission, type Permission } from './permissions';

const PUBLIC_KEY = 'aarogya:public';
const PERMISSIONS_KEY = 'aarogya:permissions';

export const Public = () => SetMetadata(PUBLIC_KEY, true);
export const RequirePermissions = (...permissions: Permission[]) =>
  SetMetadata(PERMISSIONS_KEY, permissions);

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(@Inject(DB_TOKEN) private readonly db: Db) {}

  canActivate(context: ExecutionContext): boolean {
    const isPublic =
      Reflect.getMetadata(PUBLIC_KEY, context.getHandler()) ||
      Reflect.getMetadata(PUBLIC_KEY, context.getClass());
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest<Request>();
    const token = parseCookieHeader(request.headers.cookie)[COOKIE_NAME];
    const row = sessionFromToken(this.db, token);
    if (!row) {
      const response = context.switchToHttp().getResponse<Response>();
      if (token) clearSessionCookie(response);
      throw new AppError(401, 'UNAUTHENTICATED', 'Your session has ended. Please sign in again.');
    }
    request.auth = {
      user: publicUserFromRow(row),
      tokenHash: sha256(token as string),
      expiresAt: row.session_expires_at,
    };
    return true;
  }
}

@Injectable()
export class PermissionsGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const required =
      (Reflect.getMetadata(PERMISSIONS_KEY, context.getHandler()) as Permission[] | undefined) ??
      (Reflect.getMetadata(PERMISSIONS_KEY, context.getClass()) as Permission[] | undefined);
    if (!required || required.length === 0) return true;
    const request = context.switchToHttp().getRequest<Request>();
    const user = request.auth?.user;
    if (!user) {
      throw new AppError(401, 'UNAUTHENTICATED', 'Please sign in to continue.');
    }
    const missing = required.filter((permission) => !hasPermission(user, permission));
    if (missing.length > 0) {
      throw new AppError(
        403,
        'FORBIDDEN',
        'Your role does not have access to this area.',
        { required, missing, actualRole: user.role },
      );
    }
    return true;
  }
}

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    if (response.headersSent) return;

    if (exception instanceof AppError) {
      response.status(exception.status).json({
        error: {
          code: exception.code,
          message: exception.message,
          ...(exception.details !== undefined ? { details: exception.details } : {}),
        },
      });
      return;
    }

    const candidate = exception as {
      type?: string;
      status?: number;
      statusCode?: number;
      message?: unknown;
    };
    if (candidate?.type === 'entity.parse.failed') {
      response.status(400).json({
        error: { code: 'INVALID_JSON', message: 'The request body is not valid JSON.' },
      });
      return;
    }

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const body = exception.getResponse();
      let message = exception.message;
      if (typeof body === 'string') message = body;
      else if (body && typeof body === 'object' && 'message' in body) {
        const raw = (body as { message?: unknown }).message;
        message = Array.isArray(raw) ? raw.join(' ') : String(raw ?? message);
      }
      let code = 'HTTP_ERROR';
      if (status === 404) code = 'NOT_FOUND';
      else if (status === 400) code = 'BAD_REQUEST';
      else if (status === 401) code = 'UNAUTHENTICATED';
      else if (status === 403) code = 'FORBIDDEN';
      else if (status === 409) code = 'CONFLICT';
      const parseProbe = `${typeof body === 'string' ? body : JSON.stringify(body)} ${exception.message}`;
      if (
        status === 400 &&
        /Unexpected end of JSON|Unexpected token|JSON at position|entity\.parse\.failed|invalid json/i.test(
          parseProbe,
        )
      ) {
        code = 'INVALID_JSON';
        message = 'The request body is not valid JSON.';
      }
      response.status(status).json({ error: { code, message } });
      return;
    }

    console.error('[aarogya] Unhandled error:', exception);
    response.status(500).json({
      error: { code: 'INTERNAL_ERROR', message: 'Something went wrong. Please try again.' },
    });
  }
}
