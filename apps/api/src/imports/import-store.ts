import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type { EntityManager, ObjectLiteral } from 'typeorm';
import { type ActiveClinicalSettings, CLINICAL_SETTINGS } from '../clinical/clinical-settings.js';
import {
  HeldRecordEntity,
  HeldRecordReasonEntity,
  ImportEntity,
  ImportRowEntity,
  LabResultEntity,
  PatientEntity,
} from '../database/entities.js';
import type { LabResult } from '../domain/lab-result.js';
import { checkNhsNumber } from '../domain/nhs-number.js';
import type { ParsedFile } from '../domain/parsers/source-record.js';
import {
  type ExistingRecords,
  hashContent,
  type ImportPlan,
  repeatKey,
} from '../domain/plan-import.js';
import { toSearchName } from '../domain/text.js';

/** Facts about the uploaded file itself. */
export interface UploadedFileInfo {
  id: string;
  fileName: string;
  fileSha256: Buffer;
  fileBytes: number;
  uploadedBy: string;
}

/** An earlier upload of the same records. */
export interface EarlierUpload {
  id: string;
  uploadedAt: Date;
  uploadedBy: string;
}

/** Any fixed number works, as long as nothing else uses the same one. */
const IMPORT_LOCK = 7_241_001;

/** Rows saved per statement. PostgreSQL allows about 65,000 values in one statement. */
const BATCH_SIZE = 500;

type EntityClass<T> = new () => T;

/** Saves many rows in batches. */
async function insertAll<T extends ObjectLiteral>(
  manager: EntityManager,
  entity: EntityClass<T>,
  rows: Partial<T>[],
): Promise<void> {
  for (let start = 0; start < rows.length; start += BATCH_SIZE) {
    const batch = rows.slice(start, start + BATCH_SIZE);
    await manager.insert(entity, batch as Parameters<EntityManager['insert']>[1]);
  }
}

/** Reads what an import needs to know from the database, and saves what it decided. */
@Injectable()
export class ImportStore {
  constructor(@Inject(CLINICAL_SETTINGS) private readonly clinical: ActiveClinicalSettings) {}

  /**
   * Makes imports wait for each other until the transaction ends. Without this, two people
   * uploading at the same moment could both decide that a record is new.
   *
   * @param manager - The import's transaction.
   */
  async waitForTurn(manager: EntityManager): Promise<void> {
    await manager.query('SELECT pg_advisory_xact_lock($1)', [IMPORT_LOCK]);
  }

  /**
   * Looks for an earlier import with exactly the same records and values. The file's name, the
   * order of its records and how it was saved play no part.
   *
   * @param manager - The import's transaction, after waiting for its turn.
   * @param file - The file being imported.
   * @returns The first import of these records, or null if there is none.
   */
  async findSameRecords(manager: EntityManager, file: ParsedFile): Promise<EarlierUpload | null> {
    const { lab } = file.profile;
    const hashes = file.records.map((record) => Buffer.from(hashContent(lab, record), 'hex'));
    const [earlier] = await manager.query<EarlierUpload[]>(
      // Looking for the first record keeps this fast, because only a few imports can contain it.
      `SELECT i.id, i.uploaded_at AS "uploadedAt", u.display_name AS "uploadedBy"
         FROM imports i JOIN users u ON u.id = i.uploaded_by
        WHERE i.id IN (SELECT import_id FROM import_rows WHERE content_hash = $1)
          AND (SELECT array_agg(r.content_hash ORDER BY r.content_hash)
                 FROM import_rows r WHERE r.import_id = i.id)
            = (SELECT array_agg(h ORDER BY h) FROM unnest($2::bytea[]) AS h)
        ORDER BY i.uploaded_at LIMIT 1`,
      [hashes[0], hashes],
    );
    return earlier ?? null;
  }

  /**
   * Loads everything already stored that could affect this file.
   *
   * @param manager - The import's transaction.
   * @param file - The file being imported.
   * @returns Known hashes, IDs and patients, limited to those mentioned in the file.
   */
  async loadExisting(manager: EntityManager, file: ParsedFile): Promise<ExistingRecords> {
    const { lab } = file.profile;
    const hashes = file.records.map((record) => Buffer.from(hashContent(lab, record), 'hex'));
    const ids = file.records.flatMap((record) => record.resultId ?? []);
    const nhsNumbers = file.records.flatMap((record) => {
      const check = checkNhsNumber(record.values?.nhsNumber ?? null);
      return check.ok ? check.nhsNumber : [];
    });

    const received = await manager.query<{ hash: string }[]>(
      // A held record that staff have closed no longer counts. If the lab confirms it by sending
      // it again unchanged, it must be checked again and not be ignored as a duplicate.
      `SELECT encode(r.content_hash, 'hex') AS hash
         FROM import_rows r LEFT JOIN held_records h ON h.import_row_id = r.id
        WHERE r.content_hash = ANY($1)
          AND (r.outcome = 'IMPORTED' OR (r.outcome = 'HELD' AND h.closed_at IS NULL))`,
      [hashes],
    );
    const imported = await manager.query<{ id: string }[]>(
      `SELECT source_result_id AS id FROM lab_results
        WHERE lab = $1 AND source_result_id = ANY($2)`,
      [lab, ids],
    );
    const conflicts = await manager.query<{ id: string }[]>(
      `SELECT DISTINCT r.source_result_id AS id
         FROM held_records h
         JOIN held_record_reasons x ON x.held_record_id = h.id
         JOIN import_rows r ON r.id = h.import_row_id
         JOIN imports i ON i.id = r.import_id
        WHERE h.closed_at IS NULL AND i.lab = $1 AND r.source_result_id = ANY($2)
          AND x.reason_code IN ('RESULT_CONFLICT', 'RESULT_CHANGED', 'CONFLICT_OPEN')`,
      [lab, ids],
    );
    const patients = await manager.query<
      { nhs_number: string; birth_date: string; search_name: string }[]
    >('SELECT nhs_number, birth_date, search_name FROM patients WHERE nhs_number = ANY($1)', [
      nhsNumbers,
    ]);
    const results = await manager.query<
      {
        nhs_number: string;
        test_code: string;
        collected_on: string;
        collected_at: Date | null;
        comparator: string | null;
        value: string;
      }[]
    >(
      `SELECT p.nhs_number, l.test_code, l.collected_on, l.collected_at, l.comparator, l.value
         FROM lab_results l JOIN patients p ON p.id = l.patient_id
        WHERE l.lab = $1 AND p.nhs_number = ANY($2)`,
      [lab, nhsNumbers],
    );

    return {
      receivedHashes: new Set(received.map((row) => row.hash)),
      importedResultIds: new Set(imported.map((row) => row.id)),
      openConflictIds: new Set(conflicts.map((row) => row.id)),
      patients: new Map(
        patients.map((row) => [
          row.nhs_number,
          { birthDate: row.birth_date, searchName: row.search_name },
        ]),
      ),
      repeatKeys: new Set(
        results.map((row) =>
          repeatKey({
            nhsNumber: row.nhs_number,
            testCode: row.test_code,
            collected: row.collected_at?.toISOString() ?? row.collected_on,
            comparator: row.comparator,
            number: row.value,
          }),
        ),
      ),
    };
  }

  /**
   * Saves every decision in a plan.
   *
   * @param manager - The import's transaction.
   * @param upload - Facts about the file.
   * @param plan - The decision for every record.
   */
  async savePlan(
    manager: EntityManager,
    upload: UploadedFileInfo,
    plan: ImportPlan,
  ): Promise<void> {
    const count = (outcome: string): number =>
      plan.rows.filter((row) => row.outcome === outcome).length;
    // The database refuses this row unless the three counts add up to the total.
    await manager.insert(ImportEntity, {
      ...upload,
      lab: plan.lab,
      status: 'COMPLETED',
      totalRows: plan.rows.length,
      importedRows: count('IMPORTED'),
      heldRows: count('HELD'),
      duplicateRows: count('DUPLICATE'),
    });

    const patientIds = await this.savePatients(manager, plan);
    const importRows: Partial<ImportRowEntity>[] = [];
    const results: Partial<LabResultEntity>[] = [];
    const held: Partial<HeldRecordEntity>[] = [];
    const reasons: Partial<HeldRecordReasonEntity>[] = [];

    for (const row of plan.rows) {
      const importRowId = randomUUID();
      importRows.push({
        id: importRowId,
        importId: upload.id,
        rowNumber: row.record.rowNumber,
        sourceResultId: row.record.resultId,
        rawRecord: row.record.raw,
        fields: row.record.fields,
        contentHash: Buffer.from(row.contentHash, 'hex'),
        outcome: row.outcome,
      });
      if (row.outcome === 'IMPORTED') {
        results.push(this.toResultRow(row.result, importRowId, patientIds));
      } else if (row.outcome === 'HELD') {
        const heldRecordId = randomUUID();
        held.push({ id: heldRecordId, importRowId, mayBeCritical: row.mayBeCritical });
        for (const { code, field, message } of row.problems) {
          reasons.push({ heldRecordId, reasonCode: code, field, message });
        }
      }
    }

    await insertAll(manager, ImportRowEntity, importRows);
    await insertAll(manager, LabResultEntity, results);
    await insertAll(manager, HeldRecordEntity, held);
    await insertAll(manager, HeldRecordReasonEntity, reasons);
    await this.saveWarnings(manager, plan);
  }

  /** Creates new patients and returns the ID of every patient in the plan. */
  private async savePatients(
    manager: EntityManager,
    plan: ImportPlan,
  ): Promise<Map<string, string>> {
    await insertAll(
      manager,
      PatientEntity,
      plan.newPatients.map((patient) => ({
        ...patient,
        id: randomUUID(),
        searchName: toSearchName(`${patient.givenName} ${patient.familyName}`),
      })),
    );
    const nhsNumbers = plan.rows.flatMap((row) =>
      row.outcome === 'IMPORTED' ? row.result.patient.nhsNumber : [],
    );
    const rows = await manager.query<{ id: string; nhs_number: string }[]>(
      'SELECT id, nhs_number FROM patients WHERE nhs_number = ANY($1)',
      [nhsNumbers],
    );
    return new Map(rows.map((row) => [row.nhs_number, row.id]));
  }

  /** Marks earlier results and patients that this file has cast doubt on. */
  private async saveWarnings(manager: EntityManager, plan: ImportPlan): Promise<void> {
    await manager.query(
      `UPDATE patients SET identity_disputed_at = now()
        WHERE nhs_number = ANY($1) AND identity_disputed_at IS NULL`,
      [[...plan.disputedNhsNumbers]],
    );
    await manager.query(
      `UPDATE lab_results SET disputed_at = now()
        WHERE lab = $1 AND source_result_id = ANY($2) AND disputed_at IS NULL`,
      [plan.lab, [...plan.disputedResultIds]],
    );
  }

  /** Turns a result in the single format into a database row. */
  private toResultRow(
    result: LabResult,
    importRowId: string,
    patientIds: Map<string, string>,
  ): Partial<LabResultEntity> {
    const patientId = patientIds.get(result.patient.nhsNumber);
    if (!patientId) throw new Error('A result was planned for a patient that was not saved.');
    return {
      id: randomUUID(),
      importRowId,
      patientId,
      lab: result.source.lab,
      sourceResultId: result.source.resultId,
      sourceReportId: result.source.reportId,
      rangeSetId: this.clinical.rangeSetId,
      testCode: result.test.code,
      comparator: result.value.comparator,
      value: result.value.number,
      unit: result.value.unit,
      originalTest: result.original.test,
      originalValue: result.original.value,
      originalUnit: result.original.unit,
      originalCollected: result.original.collected,
      originalLabFlag: result.original.labFlag,
      conversionRule: result.conversion?.rule ?? null,
      conversionFactor: result.conversion?.factor ?? '1',
      collectedOn: result.collected.date,
      collectedAt: result.collected.dateTime ? new Date(result.collected.dateTime) : null,
      flag: result.flag.level,
      flagDirection: result.flag.direction,
      noteCodes: result.notes,
    };
  }
}
