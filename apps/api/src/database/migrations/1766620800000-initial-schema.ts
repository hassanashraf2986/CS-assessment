import { readFileSync } from 'node:fs';
import type { MigrationInterface, QueryRunner } from 'typeorm';

/** Creates every table, rule and permission. The SQL is in apps/api/migrations. */
export class InitialSchema1766620800000 implements MigrationInterface {
  /** Runs the SQL file inside TypeORM's transaction. */
  async up(queryRunner: QueryRunner): Promise<void> {
    const file = new URL('../../../migrations/0001_initial_schema.sql', import.meta.url);
    await queryRunner.query(readFileSync(file, 'utf8'));
  }

  /** Refuses to run, because it would delete patient records. Restore a backup instead. */
  async down(): Promise<void> {
    throw new Error('The first migration cannot be undone, because that would delete all data.');
  }
}
