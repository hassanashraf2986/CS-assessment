import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectEntityManager } from '@nestjs/typeorm';
import type { FlagLevel, Page, PatientResults, ResultDetail, ResultSummary } from '@lrp/shared';
import type { EntityManager } from 'typeorm';
import { AuditService } from '../audit/audit.service.js';
import type { UserContext } from '../common/request-context.js';
import { toSearchName } from '../domain/text.js';
import {
  RESULT_COLUMNS,
  RESULT_TABLES,
  type ResultRow,
  toPatientResults,
  toResultDetail,
  toResultSummary,
} from './result-row.js';

const PAGE_SIZE = 25;
const HISTORY_LENGTH = 50;

/** Unreviewed results first, the most serious at the top, then the newest. */
const ORDER = `
  ORDER BY (v.result_id IS NOT NULL),
           CASE l.flag WHEN 'CRITICAL' THEN 0 WHEN 'ABNORMAL' THEN 1 ELSE 2 END,
           l.collected_on DESC, l.id`;

/** Filters chosen by the doctor. */
export interface ResultFilters {
  flag?: FlagLevel;
  reviewed?: boolean;
  /** Part of a name, or an NHS number. */
  patient?: string;
  page: number;
}

/** Turns the filters into SQL. Values are always passed separately, never placed in the text. */
function buildConditions(filters: ResultFilters): { where: string; values: unknown[] } {
  const conditions = ['true'];
  const values: unknown[] = [];
  const add = (value: unknown, condition: (parameter: string) => string): void => {
    values.push(value);
    conditions.push(condition(`$${values.length}`));
  };

  if (filters.flag) add(filters.flag, (parameter) => `l.flag = ${parameter}`);
  if (filters.reviewed !== undefined) {
    add(filters.reviewed, (parameter) => `(v.result_id IS NOT NULL) = ${parameter}`);
  }
  const digits = (filters.patient ?? '').replace(/[\s-]/gu, '');
  if (/^\d+$/u.test(digits)) {
    add(digits, (parameter) => `starts_with(p.nhs_number, ${parameter})`);
  } else {
    // Each word must appear, in any order, so "example alex" also works.
    for (const word of toSearchName(filters.patient ?? '')
      .split(' ')
      .filter(Boolean)) {
      add(word, (parameter) => `position(${parameter} in p.search_name) > 0`);
    }
  }
  return { where: conditions.join(' AND '), values };
}

/** Lab results as doctors see them. */
@Injectable()
export class ResultsService {
  constructor(
    @InjectEntityManager() private readonly database: EntityManager,
    private readonly audit: AuditService,
  ) {}

  /**
   * Lists results that match the filters, and records which ones were shown.
   *
   * @param context - The doctor.
   * @param filters - What to show.
   * @returns One page of results.
   */
  async search(context: UserContext, filters: ResultFilters): Promise<Page<ResultSummary>> {
    const { where, values } = buildConditions(filters);
    const rows = await this.database.query<ResultRow[]>(
      `SELECT ${RESULT_COLUMNS} ${RESULT_TABLES} WHERE ${where} ${ORDER}
        LIMIT ${PAGE_SIZE} OFFSET $${values.length + 1}`,
      [...values, (filters.page - 1) * PAGE_SIZE],
    );
    const [count] = await this.database.query<{ total: number }[]>(
      `SELECT count(*)::int AS total ${RESULT_TABLES} WHERE ${where}`,
      values,
    );
    await this.audit.record(context, {
      action: 'RESULT_LIST_VIEWED',
      entityType: 'result',
      entityIds: rows.map((row) => row.id),
      // The search text itself is not recorded, because it is a name or an NHS number.
      details: {
        flag: filters.flag ?? null,
        reviewed: filters.reviewed ?? null,
        searchedForPatient: !!filters.patient,
        page: filters.page,
      },
    });
    return {
      items: rows.map(toResultSummary),
      total: count?.total ?? 0,
      page: filters.page,
      pageSize: PAGE_SIZE,
    };
  }

  /**
   * Shows one result with everything needed to check its flag, and records the view.
   *
   * @param context - The doctor.
   * @param id - The result's ID.
   * @returns The full result and its history.
   * @throws NotFoundException if there is no such result.
   */
  async findDetail(context: UserContext, id: string): Promise<ResultDetail> {
    const [row] = await this.database.query<ResultRow[]>(
      `SELECT ${RESULT_COLUMNS} ${RESULT_TABLES} WHERE l.id = $1`,
      [id],
    );
    if (!row) throw new NotFoundException('This result does not exist.');
    await this.audit.record(context, {
      action: 'RESULT_VIEWED',
      entityType: 'result',
      entityIds: [id],
    });
    return toResultDetail(row, await this.findHistory(id));
  }

  /**
   * Shows every imported result for one patient, and records which ones were shown. The list is
   * never cut short, because a doctor must be able to trust that it is complete.
   *
   * @param context - The doctor.
   * @param patientId - Our own ID for the patient, not the NHS number.
   * @returns The patient and all their results.
   * @throws NotFoundException if there is no such patient.
   */
  async findByPatient(context: UserContext, patientId: string): Promise<PatientResults> {
    const [first, ...others] = await this.database.query<ResultRow[]>(
      `SELECT ${RESULT_COLUMNS} ${RESULT_TABLES} WHERE l.patient_id = $1
        ORDER BY g.test_name, l.collected_on DESC, l.collected_at DESC NULLS LAST, l.id`,
      [patientId],
    );
    // A patient is only ever saved together with a result, so no results means no patient.
    if (!first) throw new NotFoundException('This patient does not exist.');
    const rows: [ResultRow, ...ResultRow[]] = [first, ...others];
    await this.audit.record(context, {
      action: 'PATIENT_RESULTS_VIEWED',
      entityType: 'result',
      entityIds: rows.map((row) => row.id),
      details: { patientId },
    });
    return toPatientResults(rows);
  }

  /**
   * Marks a result as reviewed. The reviewer is the signed-in doctor and the time is the
   * server's, so neither can be chosen by the browser. The first review is permanent.
   *
   * @param context - The doctor.
   * @param id - The result's ID.
   * @returns The updated result.
   * @throws ConflictException if it was already reviewed.
   * @throws NotFoundException if there is no such result.
   */
  async review(context: UserContext, id: string): Promise<ResultDetail> {
    await this.database.transaction(async (manager) => {
      const [exists] = await manager.query<unknown[]>('SELECT 1 FROM lab_results WHERE id = $1', [
        id,
      ]);
      if (!exists) throw new NotFoundException('This result does not exist.');

      const created = await manager.query<unknown[]>(
        `INSERT INTO result_reviews (result_id, reviewed_by) VALUES ($1, $2)
         ON CONFLICT (result_id) DO NOTHING RETURNING result_id`,
        [id, context.user.id],
      );
      if (created.length === 0) {
        const [review] = await manager.query<{ name: string }[]>(
          `SELECT u.display_name AS name FROM result_reviews v JOIN users u ON u.id = v.reviewed_by
            WHERE v.result_id = $1`,
          [id],
        );
        throw new ConflictException(`This result was already reviewed by ${review?.name}.`);
      }
      await this.audit.record(
        context,
        { action: 'RESULT_REVIEWED', entityType: 'result', entityIds: [id] },
        manager,
      );
    });
    return this.findDetail(context, id);
  }

  /** Lists who opened or reviewed a result, newest first. */
  private findHistory(id: string): Promise<ResultDetail['history']> {
    return this.database.query<ResultDetail['history']>(
      `SELECT a.occurred_at AS at, u.display_name AS by,
              CASE a.action WHEN 'RESULT_REVIEWED' THEN 'Reviewed' ELSE 'Viewed' END AS action
         FROM audit_events a JOIN users u ON u.id = a.user_id
        WHERE a.entity_ids @> ARRAY[$1]::uuid[] AND a.action IN ('RESULT_VIEWED', 'RESULT_REVIEWED')
        ORDER BY a.id DESC LIMIT ${HISTORY_LENGTH}`,
      [id],
    );
  }
}
