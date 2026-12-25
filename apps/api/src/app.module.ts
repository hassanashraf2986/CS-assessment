import { type DynamicModule, Module } from '@nestjs/common';
import { AuditModule } from './audit/audit.module.js';
import type { ApiSettings } from './common/settings.js';
import { DatabaseModule } from './database/database.module.js';
import { ImportsModule } from './imports/imports.module.js';

/** The whole API. */
@Module({})
export class AppModule {
  /**
   * Creates the API.
   *
   * @param settings - Checked settings.
   * @returns The root module.
   */
  static forRoot(settings: ApiSettings): DynamicModule {
    return {
      module: AppModule,
      imports: [DatabaseModule.forRoot(settings), AuditModule, ImportsModule],
    };
  }
}
