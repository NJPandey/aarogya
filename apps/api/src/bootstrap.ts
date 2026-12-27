import type { INestApplication } from '@nestjs/common';
import helmet from 'helmet';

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
