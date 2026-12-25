-- Lab Results Portal: first version of the PostgreSQL schema.
-- Explained in docs/DATABASE.md. Never edit this file after release; add a new migration.
--
-- Two database roles are used:
--   lrp_owner  owns the tables and runs migrations. The running portal never uses it.
--   lrp_app    used by the running portal. Its rights are at the end of this file.
-- Their passwords come from secrets. The setup command creates lrp_app and runs this file
-- inside one transaction.

-- ---------------------------------------------------------------------------
-- Staff accounts and sessions
-- ---------------------------------------------------------------------------

CREATE TABLE users (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email                text NOT NULL CHECK (email = lower(btrim(email)) AND length(email) <= 254),
  display_name         text NOT NULL CHECK (length(display_name) BETWEEN 1 AND 100),
  role                 text NOT NULL CHECK (role IN ('DOCTOR', 'LAB_STAFF')),
  password_hash        text NOT NULL CHECK (password_hash LIKE '$argon2id$%'),
  mfa_secret_encrypted bytea,
  mfa_enabled_at       timestamptz,
  mfa_last_used_step   bigint,
  failed_login_count   integer NOT NULL DEFAULT 0 CHECK (failed_login_count >= 0),
  locked_until         timestamptz,
  is_active            boolean NOT NULL DEFAULT true,
  created_at           timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT users_email_unique UNIQUE (email),
  CONSTRAINT users_mfa_complete CHECK (mfa_enabled_at IS NULL OR mfa_secret_encrypted IS NOT NULL)
);
COMMENT ON COLUMN users.mfa_last_used_step IS 'Stops the same one-time code being used twice.';

CREATE TABLE sessions (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         uuid NOT NULL REFERENCES users (id),
  token_hash      bytea NOT NULL UNIQUE CHECK (octet_length(token_hash) = 32),
  mfa_verified_at timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now(),
  last_seen_at    timestamptz NOT NULL DEFAULT now(),
  expires_at      timestamptz NOT NULL,
  revoked_at      timestamptz,
  CONSTRAINT sessions_expiry_after_start CHECK (expires_at > created_at)
);
COMMENT ON COLUMN sessions.token_hash IS 'SHA-256 of the cookie token. The token itself is never stored.';
CREATE INDEX sessions_user_idx ON sessions (user_id) WHERE revoked_at IS NULL;

-- ---------------------------------------------------------------------------
-- Reference ranges, kept by version so that every old flag can be explained
-- ---------------------------------------------------------------------------

CREATE TABLE reference_range_sets (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  version     text NOT NULL,
  file_sha256 bytea NOT NULL UNIQUE CHECK (octet_length(file_sha256) = 32),
  loaded_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE reference_ranges (
  range_set_id  uuid NOT NULL REFERENCES reference_range_sets (id),
  test_code     text NOT NULL,
  test_name     text NOT NULL,
  unit          text NOT NULL,
  normal_low    numeric,
  normal_high   numeric,
  critical_low  numeric,
  critical_high numeric,
  PRIMARY KEY (range_set_id, test_code),
  CONSTRAINT ranges_has_normal_limit CHECK (normal_low IS NOT NULL OR normal_high IS NOT NULL),
  CONSTRAINT ranges_in_order CHECK (
    (normal_low   IS NULL OR normal_high   IS NULL OR normal_low   < normal_high) AND
    (critical_low IS NULL OR normal_low    IS NULL OR critical_low < normal_low) AND
    (critical_high IS NULL OR normal_high  IS NULL OR critical_high > normal_high)
  )
);

-- ---------------------------------------------------------------------------
-- Patients
-- ---------------------------------------------------------------------------

CREATE TABLE patients (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nhs_number           char(10) NOT NULL UNIQUE CHECK (nhs_number ~ '^[0-9]{10}$'),
  family_name          text NOT NULL CHECK (length(family_name) BETWEEN 1 AND 100),
  given_name           text NOT NULL CHECK (length(given_name) BETWEEN 1 AND 100),
  search_name          text NOT NULL,
  birth_date           date NOT NULL,
  identity_disputed_at timestamptz,
  created_at           timestamptz NOT NULL DEFAULT now()
);
COMMENT ON COLUMN patients.search_name IS 'Lower case, accents removed. Used for matching and search, never shown.';
COMMENT ON COLUMN patients.identity_disputed_at IS 'Set when a later record has the same NHS number but a different name or date of birth.';
CREATE INDEX patients_search_name_idx ON patients (search_name text_pattern_ops);

-- ---------------------------------------------------------------------------
-- Imports. import_rows is the proof that nothing was dropped.
-- ---------------------------------------------------------------------------

CREATE TABLE imports (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lab             text CHECK (lab IN ('LAB_A', 'LAB_B', 'LAB_C')),
  file_name       text NOT NULL CHECK (length(file_name) <= 255),
  file_sha256     bytea NOT NULL CHECK (octet_length(file_sha256) = 32),
  file_bytes      integer NOT NULL CHECK (file_bytes >= 0),
  status          text NOT NULL CHECK (status IN ('COMPLETED', 'REJECTED')),
  reject_code     text,
  reject_message  text,
  total_rows      integer NOT NULL DEFAULT 0 CHECK (total_rows >= 0),
  imported_rows   integer NOT NULL DEFAULT 0 CHECK (imported_rows >= 0),
  held_rows       integer NOT NULL DEFAULT 0 CHECK (held_rows >= 0),
  duplicate_rows  integer NOT NULL DEFAULT 0 CHECK (duplicate_rows >= 0),
  uploaded_by     uuid NOT NULL REFERENCES users (id),
  uploaded_at     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT imports_rows_add_up CHECK (total_rows = imported_rows + held_rows + duplicate_rows),
  CONSTRAINT imports_reject_has_reason CHECK (
    (status = 'REJECTED') = (reject_code IS NOT NULL) AND
    (status = 'REJECTED') = (reject_message IS NOT NULL)
  ),
  CONSTRAINT imports_completed_has_lab CHECK (status = 'REJECTED' OR lab IS NOT NULL)
);
CREATE INDEX imports_uploaded_at_idx ON imports (uploaded_at DESC);

CREATE TABLE import_rows (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  import_id        uuid NOT NULL REFERENCES imports (id),
  row_number       integer NOT NULL CHECK (row_number > 0),
  source_result_id text,
  raw_record       text NOT NULL,
  fields           json,
  content_hash     bytea NOT NULL CHECK (octet_length(content_hash) = 32),
  outcome          text NOT NULL CHECK (outcome IN ('IMPORTED', 'HELD', 'DUPLICATE')),
  UNIQUE (import_id, row_number)
);
COMMENT ON COLUMN import_rows.raw_record IS 'The record exactly as the lab sent it. Never changed.';
COMMENT ON COLUMN import_rows.fields IS 'The same record split into named fields, in the lab''s own order. Null if its columns did not line up.';
CREATE INDEX import_rows_content_idx ON import_rows (content_hash);
CREATE INDEX import_rows_source_idx ON import_rows (source_result_id);

-- ---------------------------------------------------------------------------
-- Results in the single format (docs/DATA-FORMAT.md)
-- ---------------------------------------------------------------------------

CREATE TABLE lab_results (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  import_row_id      uuid NOT NULL UNIQUE REFERENCES import_rows (id),
  patient_id         uuid NOT NULL REFERENCES patients (id),
  lab                text NOT NULL CHECK (lab IN ('LAB_A', 'LAB_B', 'LAB_C')),
  source_result_id   text NOT NULL,
  source_report_id   text,
  range_set_id       uuid NOT NULL,
  test_code          text NOT NULL,
  comparator         text CHECK (comparator IN ('<', '<=', '>', '>=')),
  value              numeric NOT NULL CHECK (value >= 0 AND value < 'Infinity'::numeric),
  unit               text NOT NULL,
  original_test      text NOT NULL,
  original_value     text NOT NULL,
  original_unit      text NOT NULL,
  original_collected text NOT NULL,
  original_lab_flag  text,
  conversion_rule    text,
  conversion_factor  numeric NOT NULL DEFAULT 1 CHECK (conversion_factor > 0),
  collected_on       date NOT NULL,
  collected_at       timestamptz,
  flag               text NOT NULL CHECK (flag IN ('NORMAL', 'ABNORMAL', 'CRITICAL')),
  flag_direction     text CHECK (flag_direction IN ('LOW', 'HIGH')),
  note_codes         text[] NOT NULL DEFAULT '{}',
  disputed_at        timestamptz,
  created_at         timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT results_source_unique UNIQUE (lab, source_result_id),
  CONSTRAINT results_range_exists FOREIGN KEY (range_set_id, test_code)
    REFERENCES reference_ranges (range_set_id, test_code),
  CONSTRAINT results_direction_matches_flag CHECK ((flag = 'NORMAL') = (flag_direction IS NULL)),
  CONSTRAINT results_factor_has_rule CHECK (conversion_factor = 1 OR conversion_rule IS NOT NULL)
);
COMMENT ON COLUMN lab_results.disputed_at IS 'Set when the lab later sends a different value under the same result ID.';
CREATE INDEX lab_results_patient_idx ON lab_results (patient_id, collected_on DESC);
CREATE INDEX lab_results_flag_idx ON lab_results (flag, collected_on DESC);

-- One row per reviewed result. The primary key makes a second review impossible.
CREATE TABLE result_reviews (
  result_id   uuid PRIMARY KEY REFERENCES lab_results (id),
  reviewed_by uuid NOT NULL REFERENCES users (id),
  reviewed_at timestamptz NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------------
-- Review list: records that could not be imported safely
-- ---------------------------------------------------------------------------

CREATE TABLE held_records (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  import_row_id     uuid NOT NULL UNIQUE REFERENCES import_rows (id),
  may_be_critical   boolean NOT NULL DEFAULT false,
  created_at        timestamptz NOT NULL DEFAULT now(),
  closed_by         uuid REFERENCES users (id),
  closed_at         timestamptz,
  close_note        text,
  CONSTRAINT held_closed_is_complete CHECK (
    (closed_at IS NULL AND closed_by IS NULL AND close_note IS NULL) OR
    (closed_at IS NOT NULL AND closed_by IS NOT NULL AND close_note IS NOT NULL
      AND length(btrim(close_note)) >= 5)
  )
);
CREATE INDEX held_open_idx ON held_records (may_be_critical DESC, created_at) WHERE closed_at IS NULL;

CREATE TABLE held_record_reasons (
  held_record_id uuid NOT NULL REFERENCES held_records (id),
  reason_code    text NOT NULL,
  field          text NOT NULL,
  message        text NOT NULL,
  PRIMARY KEY (held_record_id, reason_code, field)
);

-- ---------------------------------------------------------------------------
-- Audit log
-- ---------------------------------------------------------------------------

CREATE TABLE audit_events (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  user_id     uuid REFERENCES users (id),
  user_role   text,
  action      text NOT NULL,
  outcome     text NOT NULL CHECK (outcome IN ('SUCCESS', 'DENIED', 'FAILED')),
  entity_type text,
  entity_ids  uuid[] NOT NULL DEFAULT '{}',
  request_id  uuid NOT NULL,
  ip_address  inet,
  details     jsonb NOT NULL DEFAULT '{}'
);
COMMENT ON TABLE audit_events IS 'Holds IDs and codes only. Never names, NHS numbers or result values.';
CREATE INDEX audit_events_time_idx ON audit_events (occurred_at DESC);
CREATE INDEX audit_events_entity_idx ON audit_events USING gin (entity_ids);

-- ---------------------------------------------------------------------------
-- Permanent records: no edits or deletions, even by the table owner by mistake
-- ---------------------------------------------------------------------------

CREATE FUNCTION forbid_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% rows are permanent: % is not allowed', TG_TABLE_NAME, TG_OP;
END;
$$;

CREATE TRIGGER audit_events_permanent   BEFORE UPDATE OR DELETE OR TRUNCATE ON audit_events
  FOR EACH STATEMENT EXECUTE FUNCTION forbid_change();
CREATE TRIGGER result_reviews_permanent BEFORE UPDATE OR DELETE OR TRUNCATE ON result_reviews
  FOR EACH STATEMENT EXECUTE FUNCTION forbid_change();
CREATE TRIGGER import_rows_permanent    BEFORE UPDATE OR DELETE OR TRUNCATE ON import_rows
  FOR EACH STATEMENT EXECUTE FUNCTION forbid_change();

-- ---------------------------------------------------------------------------
-- What the running portal may do. Anything not listed is refused.
-- No DELETE on any table, and clinical values can never be updated.
-- ---------------------------------------------------------------------------

-- Staff accounts and reference ranges are created by the setup command as lrp_owner.
GRANT SELECT ON users, reference_range_sets, reference_ranges TO lrp_app;
GRANT SELECT, INSERT ON sessions, patients, imports, import_rows, lab_results,
  result_reviews, held_records, held_record_reasons, audit_events TO lrp_app;

GRANT UPDATE (password_hash, mfa_secret_encrypted, mfa_enabled_at, mfa_last_used_step,
              failed_login_count, locked_until) ON users TO lrp_app;
GRANT UPDATE (mfa_verified_at, last_seen_at, revoked_at) ON sessions TO lrp_app;
GRANT UPDATE (identity_disputed_at) ON patients TO lrp_app;
GRANT UPDATE (disputed_at) ON lab_results TO lrp_app;
GRANT UPDATE (closed_by, closed_at, close_note) ON held_records TO lrp_app;
