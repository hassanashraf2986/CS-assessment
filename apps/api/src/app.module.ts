import { type DynamicModule, Module } from '@nestjs/common';
import { AlertsController } from './alerts/alerts.controller.js';
import { AuditModule } from './audit/audit.module.js';
import { AuthModule } from './auth/auth.module.js';
import type { ApiSettings } from './common/settings.js';
import { DatabaseModule } from './database/database.module.js';
import { HeldRecordsModule } from './held-records/held-records.module.js';
import { ImportsModule } from './imports/imports.module.js';
import { ResultsModule } from './results/results.module.js';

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
      imports: [
        DatabaseModule.forRoot(settings),
        AuditModule,
        AuthModule,
        ImportsModule,
        HeldRecordsModule,
        ResultsModule,
      ],
      controllers: [AlertsController],
    };
  }
}
