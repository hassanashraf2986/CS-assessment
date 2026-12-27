import { readFileSync } from 'node:fs';
import type { MigrationInterface, QueryRunner } from 'typeorm';

/** Removes an index that no search can use. The SQL is in apps/api/migrations. */
export class DropUnusedIndex1798329600000 implements MigrationInterface {
  /** Runs the SQL file inside TypeORM's transaction. */
  async up(queryRunner: QueryRunner): Promise<void> {
    const file = new URL('../../../migrations/0002_drop_unused_index.sql', import.meta.url);
    await queryRunner.query(readFileSync(file, 'utf8'));
  }

  /** Puts the index back. */
  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'CREATE INDEX patients_search_name_idx ON patients (search_name text_pattern_ops)',
    );
  }
}
