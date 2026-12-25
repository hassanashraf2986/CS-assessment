import { type DynamicModule, Global, Module } from '@nestjs/common';
import { getDataSourceToken, TypeOrmModule } from '@nestjs/typeorm';
import type { DataSource } from 'typeorm';
import {
  type ActiveClinicalSettings,
  CLINICAL_SETTINGS,
  readClinicalSettings,
} from '../clinical/clinical-settings.js';
import { API_SETTINGS, type ApiSettings } from '../common/settings.js';
import { APP_ROLE, buildDataSourceOptions } from './data-source.js';

/** Finds the stored copy of the current reference ranges, or stops the portal from starting. */
async function activateClinicalSettings(database: DataSource): Promise<ActiveClinicalSettings> {
  const settings = readClinicalSettings();
  const rows = await database.query<{ id: string }[]>(
    'SELECT id FROM reference_range_sets WHERE file_sha256 = $1',
    [settings.rangesSha256],
  );
  const [stored] = rows;
  if (!stored) {
    throw new Error('These reference ranges are not in the database yet. Run the setup command.');
  }
  return { ...settings, rangeSetId: stored.id };
}

/** Connects to PostgreSQL as the limited user, and loads the clinical settings. */
@Global()
@Module({})
export class DatabaseModule {
  /**
   * Creates the module.
   *
   * @param settings - Checked settings.
   * @returns A module that provides the database, the settings and the clinical settings.
   */
  static forRoot(settings: ApiSettings): DynamicModule {
    return {
      module: DatabaseModule,
      imports: [
        TypeOrmModule.forRoot({
          ...buildDataSourceOptions({
            ...settings,
            username: APP_ROLE,
            password: settings.APP_DB_PASSWORD,
          }),
          retryAttempts: 3,
        }),
      ],
      providers: [
        { provide: API_SETTINGS, useValue: settings },
        {
          provide: CLINICAL_SETTINGS,
          inject: [getDataSourceToken()],
          useFactory: activateClinicalSettings,
        },
      ],
      exports: [API_SETTINGS, CLINICAL_SETTINGS],
    };
  }
}
