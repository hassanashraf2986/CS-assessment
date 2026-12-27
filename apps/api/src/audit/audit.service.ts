import { Injectable } from '@nestjs/common';
import { InjectEntityManager } from '@nestjs/typeorm';
import type { EntityManager } from 'typeorm';
import type { RequestContext } from '../common/request-context.js';
import { AuditEventEntity } from '../database/entities.js';

/** Every action that is recorded. */
export type AuditAction =
  | 'SIGN_IN'
  | 'SIGN_IN_CODE'
  | 'MFA_ENABLED'
  | 'SIGN_OUT'
  | 'ACCESS'
  | 'FILE_IMPORTED'
  | 'FILE_REJECTED'
  | 'FILE_REPEATED'
  | 'IMPORT_VIEWED'
  | 'HELD_LIST_VIEWED'
  | 'HELD_RECORD_VIEWED'
  | 'HELD_RECORD_CLOSED'
  | 'RESULT_LIST_VIEWED'
  | 'RESULT_VIEWED'
  | 'PATIENT_RESULTS_VIEWED'
  | 'RESULT_REVIEWED';

/** One thing to record. Details must never contain names, NHS numbers or result values. */
export interface AuditEntry {
  action: AuditAction;
  outcome?: 'SUCCESS' | 'DENIED' | 'FAILED';
  entityType?: 'result' | 'held_record' | 'import' | 'user';
  entityIds?: string[];
  details?: Record<string, string | number | boolean | null>;
}

/** Writes to the permanent audit log. */
@Injectable()
export class AuditService {
  constructor(@InjectEntityManager() private readonly database: EntityManager) {}

  /**
   * Records one action. Callers wait for this, so patient data is never shown and no change is
   * ever saved without a matching entry.
   *
   * @param context - Who did it, and from where.
   * @param entry - What was done, and to which records.
   * @param manager - The current transaction. Pass it when recording a change, so that the
   *   change and its audit entry are saved together or not at all.
   */
  async record(
    context: RequestContext,
    entry: AuditEntry,
    manager: EntityManager = this.database,
  ): Promise<void> {
    await manager.insert(AuditEventEntity, {
      userId: context.user?.id ?? null,
      userRole: context.user?.role ?? null,
      action: entry.action,
      outcome: entry.outcome ?? 'SUCCESS',
      entityType: entry.entityType ?? null,
      entityIds: entry.entityIds ?? [],
      requestId: context.requestId,
      ipAddress: context.ipAddress,
      details: entry.details ?? {},
    });
  }
}
