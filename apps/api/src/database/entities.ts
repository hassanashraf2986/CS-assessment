/**
 * TypeORM classes for each table. The SQL migrations are the real definition of the database;
 * these only describe it. What each table is for is explained in docs/DATABASE.md.
 */
import type { FlagDirection, FlagLevel, LabCode, Role } from '@lrp/shared';
import { Column, Entity, PrimaryColumn, PrimaryGeneratedColumn } from 'typeorm';

/** A member of staff. */
@Entity('users')
export class UserEntity {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column('text') email: string;
  @Column('text', { name: 'display_name' }) displayName: string;
  @Column('text') role: Role;
  @Column('text', { name: 'password_hash' }) passwordHash: string;
  @Column('bytea', { name: 'mfa_secret_encrypted', nullable: true })
  mfaSecretEncrypted: Buffer | null;
  @Column('timestamptz', { name: 'mfa_enabled_at', nullable: true }) mfaEnabledAt: Date | null;
  @Column('bigint', { name: 'mfa_last_used_step', nullable: true }) mfaLastUsedStep: string | null;
  @Column('integer', { name: 'failed_login_count', default: 0 }) failedLoginCount: number;
  @Column('timestamptz', { name: 'locked_until', nullable: true }) lockedUntil: Date | null;
  @Column('boolean', { name: 'is_active', default: true }) isActive: boolean;
}

/** One sign-in on one browser. */
@Entity('sessions')
export class SessionEntity {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column('uuid', { name: 'user_id' }) userId: string;
  @Column('bytea', { name: 'token_hash' }) tokenHash: Buffer;
  @Column('timestamptz', { name: 'mfa_verified_at', nullable: true }) mfaVerifiedAt: Date | null;
  @Column('timestamptz', { name: 'last_seen_at', default: () => 'now()' }) lastSeenAt: Date;
  @Column('timestamptz', { name: 'expires_at' }) expiresAt: Date;
  @Column('timestamptz', { name: 'revoked_at', nullable: true }) revokedAt: Date | null;
}

/** One person, identified by NHS number. */
@Entity('patients')
export class PatientEntity {
  @PrimaryColumn('uuid') id: string;
  @Column('char', { name: 'nhs_number', length: 10 }) nhsNumber: string;
  @Column('text', { name: 'family_name' }) familyName: string;
  @Column('text', { name: 'given_name' }) givenName: string;
  @Column('text', { name: 'search_name' }) searchName: string;
  @Column('date', { name: 'birth_date' }) birthDate: string;
  @Column('timestamptz', { name: 'identity_disputed_at', nullable: true })
  identityDisputedAt: Date | null;
}

/** One uploaded file. */
@Entity('imports')
export class ImportEntity {
  @PrimaryColumn('uuid') id: string;
  @Column('text', { nullable: true }) lab: LabCode | null;
  @Column('text', { name: 'file_name' }) fileName: string;
  @Column('bytea', { name: 'file_sha256' }) fileSha256: Buffer;
  @Column('integer', { name: 'file_bytes' }) fileBytes: number;
  @Column('text') status: 'COMPLETED' | 'REJECTED';
  @Column('text', { name: 'reject_code', nullable: true }) rejectCode: string | null;
  @Column('text', { name: 'reject_message', nullable: true }) rejectMessage: string | null;
  @Column('integer', { name: 'total_rows', default: 0 }) totalRows: number;
  @Column('integer', { name: 'imported_rows', default: 0 }) importedRows: number;
  @Column('integer', { name: 'held_rows', default: 0 }) heldRows: number;
  @Column('integer', { name: 'duplicate_rows', default: 0 }) duplicateRows: number;
  @Column('uuid', { name: 'uploaded_by' }) uploadedBy: string;
  @Column('timestamptz', { name: 'uploaded_at', default: () => 'now()' }) uploadedAt: Date;
}

/** One record in an uploaded file, exactly as sent. */
@Entity('import_rows')
export class ImportRowEntity {
  @PrimaryColumn('uuid') id: string;
  @Column('uuid', { name: 'import_id' }) importId: string;
  @Column('integer', { name: 'row_number' }) rowNumber: number;
  @Column('text', { name: 'source_result_id', nullable: true }) sourceResultId: string | null;
  @Column('text', { name: 'raw_record' }) rawRecord: string;
  @Column('jsonb', { nullable: true }) fields: Record<string, string | null> | null;
  @Column('bytea', { name: 'content_hash' }) contentHash: Buffer;
  @Column('text') outcome: 'IMPORTED' | 'HELD' | 'DUPLICATE';
}

/** One result in the single format. PostgreSQL decimals arrive as text, so no digit is lost. */
@Entity('lab_results')
export class LabResultEntity {
  @PrimaryColumn('uuid') id: string;
  @Column('uuid', { name: 'import_row_id' }) importRowId: string;
  @Column('uuid', { name: 'patient_id' }) patientId: string;
  @Column('text') lab: LabCode;
  @Column('text', { name: 'source_result_id' }) sourceResultId: string;
  @Column('text', { name: 'source_report_id', nullable: true }) sourceReportId: string | null;
  @Column('uuid', { name: 'range_set_id' }) rangeSetId: string;
  @Column('text', { name: 'test_code' }) testCode: string;
  @Column('text', { nullable: true }) comparator: string | null;
  @Column('numeric') value: string;
  @Column('text') unit: string;
  @Column('text', { name: 'original_test' }) originalTest: string;
  @Column('text', { name: 'original_value' }) originalValue: string;
  @Column('text', { name: 'original_unit' }) originalUnit: string;
  @Column('text', { name: 'original_collected' }) originalCollected: string;
  @Column('text', { name: 'original_lab_flag', nullable: true }) originalLabFlag: string | null;
  @Column('text', { name: 'conversion_rule', nullable: true }) conversionRule: string | null;
  @Column('numeric', { name: 'conversion_factor' }) conversionFactor: string;
  @Column('date', { name: 'collected_on' }) collectedOn: string;
  @Column('timestamptz', { name: 'collected_at', nullable: true }) collectedAt: Date | null;
  @Column('text') flag: FlagLevel;
  @Column('text', { name: 'flag_direction', nullable: true }) flagDirection: FlagDirection | null;
  @Column('text', { name: 'note_codes', array: true }) noteCodes: string[];
  @Column('timestamptz', { name: 'disputed_at', nullable: true }) disputedAt: Date | null;
}

/** Proof that a doctor reviewed a result. */
@Entity('result_reviews')
export class ResultReviewEntity {
  @PrimaryColumn('uuid', { name: 'result_id' }) resultId: string;
  @Column('uuid', { name: 'reviewed_by' }) reviewedBy: string;
  @Column('timestamptz', { name: 'reviewed_at', default: () => 'now()' }) reviewedAt: Date;
}

/** A record that could not be imported safely. */
@Entity('held_records')
export class HeldRecordEntity {
  @PrimaryColumn('uuid') id: string;
  @Column('uuid', { name: 'import_row_id' }) importRowId: string;
  @Column('boolean', { name: 'may_be_critical' }) mayBeCritical: boolean;
  @Column('uuid', { name: 'closed_by', nullable: true }) closedBy: string | null;
  @Column('timestamptz', { name: 'closed_at', nullable: true }) closedAt: Date | null;
  @Column('text', { name: 'close_note', nullable: true }) closeNote: string | null;
}

/** One reason why a record was held. */
@Entity('held_record_reasons')
export class HeldRecordReasonEntity {
  @PrimaryColumn('uuid', { name: 'held_record_id' }) heldRecordId: string;
  @PrimaryColumn('text', { name: 'reason_code' }) reasonCode: string;
  @PrimaryColumn('text') field: string;
  @Column('text') message: string;
}

/** One entry in the permanent audit log. */
@Entity('audit_events')
export class AuditEventEntity {
  @PrimaryGeneratedColumn('identity', { type: 'bigint', generatedIdentity: 'ALWAYS' }) id: string;
  @Column('timestamptz', { name: 'occurred_at', default: () => 'now()' }) occurredAt: Date;
  @Column('uuid', { name: 'user_id', nullable: true }) userId: string | null;
  @Column('text', { name: 'user_role', nullable: true }) userRole: string | null;
  @Column('text') action: string;
  @Column('text') outcome: 'SUCCESS' | 'DENIED' | 'FAILED';
  @Column('text', { name: 'entity_type', nullable: true }) entityType: string | null;
  @Column('uuid', { name: 'entity_ids', array: true }) entityIds: string[];
  @Column('uuid', { name: 'request_id' }) requestId: string;
  @Column('inet', { name: 'ip_address', nullable: true }) ipAddress: string | null;
  @Column('jsonb') details: Record<string, string | number | boolean | null>;
}

/** Every table, for the database connection. */
export const ENTITIES = [
  UserEntity,
  SessionEntity,
  PatientEntity,
  ImportEntity,
  ImportRowEntity,
  LabResultEntity,
  ResultReviewEntity,
  HeldRecordEntity,
  HeldRecordReasonEntity,
  AuditEventEntity,
];
