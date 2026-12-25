import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectEntityManager } from '@nestjs/typeorm';
import type { HeldRecordDetail, HeldRecordSummary, Page } from '@lrp/shared';
import type { EntityManager } from 'typeorm';
import { AuditService } from '../audit/audit.service.js';
import type { UserContext } from '../common/request-context.js';
import { toLabFieldNames } from '../domain/lab-field-names.js';

const PAGE_SIZE = 25;

const REASONS = `(
  SELECT json_agg(json_build_object('code', x.reason_code, 'field', x.field, 'message', x.message)
                  ORDER BY x.reason_code, x.field)
    FROM held_record_reasons x WHERE x.held_record_id = h.id) AS reasons`;

const SUMMARY_COLUMNS = `
  h.id, i.lab, r.source_result_id AS "sourceResultId", h.may_be_critical AS "mayBeCritical",
  h.created_at AS "receivedAt", h.closed_at AS "closedAt", ${REASONS}`;

const TABLES = `
  FROM held_records h
  JOIN import_rows r ON r.id = h.import_row_id
  JOIN imports i ON i.id = r.import_id`;

/** The review list: records that could not be imported safely. */
@Injectable()
export class HeldRecordsService {
  constructor(
    @InjectEntityManager() private readonly database: EntityManager,
    private readonly audit: AuditService,
  ) {}

  /**
   * Lists held records. Those that may be critical come first, then the oldest.
   *
   * @param context - The member of staff looking.
   * @param closed - True to list closed records instead of open ones.
   * @param page - Page number, starting at 1.
   * @returns One page of records, without patient details.
   */
  async list(
    context: UserContext,
    closed: boolean,
    page: number,
  ): Promise<Page<HeldRecordSummary>> {
    const where = `WHERE (h.closed_at IS NOT NULL) = $1`;
    const order = closed
      ? 'ORDER BY h.closed_at DESC, h.id'
      : 'ORDER BY h.may_be_critical DESC, h.created_at, r.row_number, h.id';
    const items = await this.database.query<HeldRecordSummary[]>(
      `SELECT ${SUMMARY_COLUMNS} ${TABLES} ${where} ${order} LIMIT $2 OFFSET $3`,
      [closed, PAGE_SIZE, (page - 1) * PAGE_SIZE],
    );
    const [count] = await this.database.query<{ total: number }[]>(
      `SELECT count(*)::int AS total FROM held_records h ${where}`,
      [closed],
    );
    await this.audit.record(context, {
      action: 'HELD_LIST_VIEWED',
      entityType: 'held_record',
      entityIds: items.map((item) => item.id),
      details: { closed, page },
    });
    return { items, total: count?.total ?? 0, page, pageSize: PAGE_SIZE };
  }

  /**
   * Shows one held record beside the original from the lab.
   *
   * @param context - The member of staff looking.
   * @param id - The held record's ID.
   * @returns The record, its reasons and how it was closed, if it was.
   * @throws NotFoundException if there is no such record.
   */
  async findDetail(context: UserContext, id: string): Promise<HeldRecordDetail> {
    const [record] = await this.database.query<Omit<HeldRecordDetail, 'problemFields'>[]>(
      `SELECT ${SUMMARY_COLUMNS}, i.id AS "importId", i.file_name AS "fileName",
              r.row_number AS "rowNumber", r.raw_record AS "rawRecord", r.fields,
              u.display_name AS "closedBy", h.close_note AS "closeNote"
              ${TABLES} LEFT JOIN users u ON u.id = h.closed_by
        WHERE h.id = $1`,
      [id],
    );
    if (!record) throw new NotFoundException('This held record does not exist.');
    await this.audit.record(context, {
      action: 'HELD_RECORD_VIEWED',
      entityType: 'held_record',
      entityIds: [id],
    });
    const fields = record.reasons.map((reason) => reason.field);
    return { ...record, problemFields: toLabFieldNames(record.lab, fields) };
  }

  /**
   * Closes a held record. The record itself is never changed or imported by this; a corrected
   * result must come from the lab in a new file.
   *
   * @param context - The member of staff closing it.
   * @param id - The held record's ID.
   * @param note - What was done about it.
   * @throws ConflictException if someone has already closed it.
   * @throws NotFoundException if there is no such record.
   */
  async close(context: UserContext, id: string, note: string): Promise<void> {
    await this.database.transaction(async (manager) => {
      const [closed] = await manager.query<[unknown[], number]>(
        `UPDATE held_records SET closed_by = $2, closed_at = now(), close_note = $3
          WHERE id = $1 AND closed_at IS NULL RETURNING id`,
        [id, context.user.id, note],
      );
      if (closed.length === 0) {
        const [exists] = await manager.query<unknown[]>(
          'SELECT 1 FROM held_records WHERE id = $1',
          [id],
        );
        if (!exists) throw new NotFoundException('This held record does not exist.');
        throw new ConflictException('Someone has already closed this record.');
      }
      await this.audit.record(
        context,
        { action: 'HELD_RECORD_CLOSED', entityType: 'held_record', entityIds: [id] },
        manager,
      );
    });
  }
}
