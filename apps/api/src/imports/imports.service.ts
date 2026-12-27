import { createHash, randomUUID } from 'node:crypto';
import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { InjectEntityManager } from '@nestjs/typeorm';
import type { ImportDetail, ImportRowSummary, ImportSummary, Page } from '@lrp/shared';
import type { EntityManager } from 'typeorm';
import { AuditService } from '../audit/audit.service.js';
import { type ActiveClinicalSettings, CLINICAL_SETTINGS } from '../clinical/clinical-settings.js';
import type { UserContext } from '../common/request-context.js';
import { ImportEntity } from '../database/entities.js';
import { parseLabFile } from '../domain/parsers/parse-lab-file.js';
import { planImport } from '../domain/plan-import.js';
import { ImportStore, type UploadedFileInfo } from './import-store.js';

/** A file as it arrived from the browser. */
export interface ReceivedFile {
  name: string;
  content: Buffer;
}

const PAGE_SIZE = 20;
const MAX_FILE_NAME_LENGTH = 255;

const SUMMARY_QUERY = `
  SELECT i.id, i.lab, i.file_name AS "fileName", i.status, i.reject_message AS "rejectMessage",
         i.total_rows AS "totalRows", i.imported_rows AS "importedRows",
         i.held_rows AS "heldRows", i.duplicate_rows AS "duplicateRows",
         u.display_name AS "uploadedBy", i.uploaded_at AS "uploadedAt"
    FROM imports i JOIN users u ON u.id = i.uploaded_by`;

const ukTime = new Intl.DateTimeFormat('en-GB', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Europe/London',
});

/** Removes folders and invisible characters from a file name. */
function cleanFileName(name: string): string {
  const cleaned = (name.split(/[\\/]/u).at(-1) ?? '').replace(/\p{C}/gu, '').trim();
  return cleaned.slice(0, MAX_FILE_NAME_LENGTH) || 'unnamed file';
}

/** Imports lab files and reports what happened to them. */
@Injectable()
export class ImportsService {
  constructor(
    @InjectEntityManager() private readonly database: EntityManager,
    @Inject(CLINICAL_SETTINGS) private readonly clinical: ActiveClinicalSettings,
    private readonly store: ImportStore,
    private readonly audit: AuditService,
  ) {}

  /**
   * Imports one file. Every record is saved with its outcome, or nothing is saved at all.
   * A file that cannot be read safely is recorded as rejected. A file with exactly the
   * same records as an earlier one is refused, so that records staff have closed cannot come back.
   *
   * @param context - The member of staff uploading the file.
   * @param file - The file's name and bytes.
   * @returns The totals, or why the file was rejected.
   * @throws ConflictException if exactly the same records were imported before.
   */
  async importFile(context: UserContext, file: ReceivedFile): Promise<ImportSummary> {
    const upload: UploadedFileInfo = {
      id: randomUUID(),
      fileName: cleanFileName(file.name),
      fileSha256: createHash('sha256').update(file.content).digest(),
      fileBytes: file.content.length,
      uploadedBy: context.user.id,
    };
    const parsed = parseLabFile(file.content);

    const earlier = await this.database.transaction(async (manager) => {
      const about = { entityType: 'import' as const, entityIds: [upload.id] };
      if (!parsed.ok) {
        await manager.insert(ImportEntity, {
          ...upload,
          lab: null,
          status: 'REJECTED',
          rejectCode: parsed.code,
          rejectMessage: parsed.message,
        });
        const details = { reason: parsed.code };
        await this.audit.record(context, { action: 'FILE_REJECTED', ...about, details }, manager);
        return null;
      }

      await this.store.waitForTurn(manager);
      const sameRecords = await this.store.findSameRecords(manager, parsed);
      if (sameRecords) {
        const first = { entityType: 'import' as const, entityIds: [sameRecords.id] };
        await this.audit.record(context, { action: 'FILE_REPEATED', ...first }, manager);
        return sameRecords;
      }
      const existing = await this.store.loadExisting(manager, parsed);
      const plan = planImport(parsed, existing, this.clinical.config, new Date());
      await this.store.savePlan(manager, upload, plan);
      const details = { lab: plan.lab, records: plan.rows.length };
      await this.audit.record(context, { action: 'FILE_IMPORTED', ...about, details }, manager);
      return null;
    });
    if (earlier) {
      // Thrown here and not inside the transaction, which would undo the audit entry.
      throw new ConflictException(
        `${upload.fileName} has the same records as the file uploaded on ` +
          `${ukTime.format(earlier.uploadedAt)} by ${earlier.uploadedBy}. Nothing was added.`,
      );
    }
    return this.findSummary(upload.id);
  }

  /**
   * Lists uploaded files, newest first.
   *
   * @param page - Page number, starting at 1.
   * @returns One page of files, including rejected ones.
   */
  async list(page: number): Promise<Page<ImportSummary>> {
    const items = await this.database.query<ImportSummary[]>(
      `${SUMMARY_QUERY} ORDER BY i.uploaded_at DESC, i.id LIMIT $1 OFFSET $2`,
      [PAGE_SIZE, (page - 1) * PAGE_SIZE],
    );
    const total = await this.database.count(ImportEntity);
    return { items, total, page, pageSize: PAGE_SIZE };
  }

  /**
   * Shows what happened to every record in one file.
   *
   * @param context - The member of staff looking.
   * @param id - The import's ID.
   * @returns The totals and one line per record, without patient details.
   * @throws NotFoundException if there is no such import.
   */
  async findDetail(context: UserContext, id: string): Promise<ImportDetail> {
    const summary = await this.findSummary(id);
    const rows = await this.database.query<ImportRowSummary[]>(
      `SELECT r.row_number AS "rowNumber", r.source_result_id AS "sourceResultId", r.outcome,
              h.id AS "heldRecordId",
              COALESCE(array_agg(x.message ORDER BY x.reason_code)
                FILTER (WHERE x.message IS NOT NULL), '{}') AS reasons
         FROM import_rows r
         LEFT JOIN held_records h ON h.import_row_id = r.id
         LEFT JOIN held_record_reasons x ON x.held_record_id = h.id
        WHERE r.import_id = $1
        GROUP BY r.id, h.id ORDER BY r.row_number`,
      [id],
    );
    await this.audit.record(context, {
      action: 'IMPORT_VIEWED',
      entityType: 'import',
      entityIds: [id],
    });
    return { ...summary, rows };
  }

  private async findSummary(id: string): Promise<ImportSummary> {
    const [summary] = await this.database.query<ImportSummary[]>(
      `${SUMMARY_QUERY} WHERE i.id = $1`,
      [id],
    );
    if (!summary) throw new NotFoundException('This import does not exist.');
    return summary;
  }
}
