# Database design

**Why this document exists:** it explains what is stored, how it connects, and which safety rules the database enforces itself. The full SQL is in [0001_initial_schema.sql](../apps/api/migrations/0001_initial_schema.sql), and later changes are in the same folder.

## Tables

```mermaid
erDiagram
  users ||--o{ sessions : "signs in with"
  users ||--o{ imports : uploads
  users ||--o{ result_reviews : makes
  users ||--o{ audit_events : "is recorded in"
  imports ||--o{ import_rows : contains
  import_rows ||--o| lab_results : "becomes"
  import_rows ||--o| held_records : "or is held as"
  held_records ||--|{ held_record_reasons : "has"
  patients ||--o{ lab_results : has
  reference_range_sets ||--|{ reference_ranges : contains
  reference_ranges ||--o{ lab_results : "used to flag"
  lab_results ||--o| result_reviews : "reviewed once"
```

| Table | What it holds |
|---|---|
| `users` | Staff accounts, role, password hash, MFA and lock state |
| `sessions` | Active sign-ins, stored as a hash |
| `reference_range_sets`, `reference_ranges` | Every version of the ranges ever used |
| `patients` | One row per NHS number |
| `imports` | One row per uploaded file, including rejected ones |
| `import_rows` | Every record exactly as sent, with its outcome |
| `lab_results` | Results in the single format, with the original values |
| `result_reviews` | Who reviewed a result and when |
| `held_records`, `held_record_reasons` | The review list and its reasons |
| `audit_events` | Who did what and when |

## Rules the database enforces

| Rule | How |
|---|---|
| Nothing is dropped silently | An import can't be saved unless imported + held + duplicate = total |
| A lab's result ID is imported once | Unique on lab and result ID |
| Every flag can be explained | Each result must point to the exact range used |
| No impossible values | Negative, infinite and "not a number" values are refused |
| Results can't be altered | The portal's database user has no right to change values, units, dates or flags |
| One review per result | The result ID is the primary key of `result_reviews` |
| Held records close properly | A person, time and note are all required |
| The audit log, reviews and original records are permanent | No update right, plus a trigger that also stops the table owner |
| Passwords are never plain text | Only Argon2id hashes are accepted |

## Choices worth explaining

- **`numeric`, not `float`:** decimals are exact, which matters at limits such as potassium 6.5.
- **Random IDs:** record addresses can't be guessed by counting.
- **Dates and times are separate:** Labs A and C send only a date, so we don't invent a time.
- **Reviews have their own table:** results stay unchanged after import.
- **No index for the patient search:** it looks for any part of a name, which an ordinary index can't help with. With 50,000 made-up patients it took about 5 milliseconds without one.
- **Some values are stored twice on purpose:** the original and converted values sit side by side so a doctor can check the conversion.

## Changes, deletion and backup

- Every change is a numbered SQL migration, reviewed in Git. Automatic schema changes are off.
- The portal never deletes patient data. When the clinic's retention period ends, a separate, approved job must do it. That job isn't part of this build.
- Production needs encrypted daily backups and a regular test restore.

## Tested

Before the build, each rule above was tested by trying to break it. That found that a held record could be closed without a note, which is now fixed. The automated tests in `apps/api/test` start a temporary PostgreSQL 18 and check the rules that protect results, reviews and the audit log on every run.
