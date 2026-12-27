import { DynamicModule, Global, Module } from '@nestjs/common';
import type { Db } from './database/db';
import { CONFIG_TOKEN, DB_TOKEN } from './shared/tokens';
import type { AppConfig } from './shared/types';

/**
 * Global infrastructure providers. The database handle and runtime config are
 * injected into feature services through explicit tokens, which keeps the
 * application easy to instantiate with an isolated database in tests.
 */
@Global()
@Module({})
export class CoreModule {
  static register(db: Db, config: AppConfig): DynamicModule {
    return {
      module: CoreModule,
      providers: [
        { provide: DB_TOKEN, useValue: db },
        { provide: CONFIG_TOKEN, useValue: config },
      ],
      exports: [DB_TOKEN, CONFIG_TOKEN],
    };
  }
}
