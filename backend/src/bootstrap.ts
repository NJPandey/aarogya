import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { APP_VERSION } from './version';

/**
 * Shared HTTP hardening for main.ts and Nest testing modules.
 * Content-Security-Policy is owned by the Next.js web app.
 */
export function configureApp(app: INestApplication): void {
  app.setGlobalPrefix('api');
  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginResourcePolicy: { policy: 'same-origin' },
      frameguard: { action: 'deny' },
      referrerPolicy: { policy: 'no-referrer' },
    }),
  );
  const expressInstance = app.getHttpAdapter().getInstance() as { disable?: (key: string) => void };
  expressInstance?.disable?.('x-powered-by');
}

/**
 * OpenAPI 3.1 contract + Swagger UI. Exposed at `/api/docs` with the raw
 * document at `/api/openapi.json` (and YAML at `/api/openapi.yaml`).
 *
 * Authentication is the HttpOnly `aarogya_session` cookie set by
 * `POST /api/auth/login` or `POST /api/auth/demo`. Every protected route also
 * enforces its required capabilities through PermissionsGuard; an OpenAPI "Try it out" call
 * must first sign in in the same browser/cookie jar.
 */
export function configureSwagger(app: INestApplication): void {
  const config = new DocumentBuilder()
    .setTitle('AarogyaOS API')
    .setDescription(
      'Multi-role OPD and day-care operations API. All routes below are prefixed with /api. ' +
        'Errors use the envelope { error: { code, message, details? } }. ' +
        'Permission-based roles: admin (* wildcard), doctor, assistant, receptionist, nurse, pharmacist, lab, patient, plus custom roles. ' +
        'Every route is capability-gated by @RequirePermissions; levels control delegation. ' +
        'Full role guide: docs/11-RBAC-AND-ROLE-GUIDE.md; contracts/state machines: docs/04-LLD.md.',
    )
    .setVersion(APP_VERSION)
    .setOpenAPIVersion('3.1.0')
    .addCookieAuth('aarogya_session', {
      type: 'apiKey',
      in: 'cookie',
      name: 'aarogya_session',
      description: 'HttpOnly session cookie. Use POST /api/auth/login or /api/auth/demo first.',
    })
    .addTag('Auth', 'Session, password login, demo login and role config')
    .addTag('Access', 'Role catalogue, custom roles and hierarchy-scoped team accounts')
    .addTag('Patients', 'Registration, patient 360 and role-projected search')
    .addTag('Reception & appointments', 'Front desk board, booking, check-in, cancel and handoff')
    .addTag('Doctor', 'Today overview for the signed-in doctor')
    .addTag('Visits', 'Consultation draft and atomic finalize')
    .addTag('Intake vitals', 'Reception pre-consult vitals, BMI and doctor notification')
    .addTag('Lab', 'Worklist transitions and result release')
    .addTag('Pharmacy', 'Prescription queue, transactional dispense and inventory')
    .addTag('Care', 'Day-care vitals, observations and status transitions')
    .addTag('Billing & receipts', 'Payment receipt ledger, totals and numbering')
    .addTag('Patient portal', 'Session-bound own final prescriptions, released labs and receipts')
    .addTag('Admin', 'Business overview, team access and audit trail')
    .addTag('Notifications', 'Role-scoped inbox and read state')
    .addTag('Meta', 'Public health check')
    .build();

  const document = SwaggerModule.createDocument(app, config, {
    deepScanRoutes: true,
  });

  SwaggerModule.setup('api/docs', app, document, {
    customSiteTitle: 'AarogyaOS API Reference',
    jsonDocumentUrl: 'api/openapi.json',
    yamlDocumentUrl: 'api/openapi.yaml',
    swaggerOptions: {
      persistAuthorization: true,
      displayRequestDuration: true,
      docExpansion: 'list',
      filter: true,
    },
  });
}
