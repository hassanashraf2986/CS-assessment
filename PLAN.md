# Build plan: Lab Results Portal

**Status:** waiting for approval. The design documents are written. No application code exists yet.

## Goal

Import results from three labs, hold anything unsafe, flag what needs attention, and let doctors review results with a clear record of who did what.

## Documents

| File | Question it answers for the client |
|---|---|
| `README.md` *(written with the build)* | How do I run it? What was wrong with the data? What did you assume? One page, as the brief asks |
| `PLAN.md` | What is being built, in what order, and how do we know it works? |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | How is it put together, and why? |
| [`docs/DATA-FORMAT.md`](docs/DATA-FORMAT.md) | What single format do all labs become? |
| [`docs/VALIDATION.md`](docs/VALIDATION.md) | What can go wrong with the data, and what happens then? |
| [`docs/DATABASE.md`](docs/DATABASE.md) and [the SQL](apps/api/migrations/0001_initial_schema.sql) | What is stored, and which rules does the database enforce? |
| [`docs/SECURITY.md`](docs/SECURITY.md) | How are logins, access and secrets protected? |
| [`docs/PRIVACY-UK.md`](docs/PRIVACY-UK.md) | Which UK rules apply, and who is responsible for each? |
| `AI_USAGE.md` *(written with the build)* | Which AI tools were used, and how was their work checked? The brief asks for this |

## Scope

| Group | Items |
|---|---|
| **Required by the brief** | Login with two roles, import, validation and review list, flags, doctor view with reviews, README, tests, AI note, real commit history |
| **Bonus in the brief** | Audit log, patient search, cleaner UI |
| **Added for safety** | One-time login codes (MFA), database-level protection, alert for held records that may be critical |
| **Designed but not built** | The production items listed in ARCHITECTURE.md |

## Build order

Required features come first, so the portal is complete even if time runs out before the later steps. Each step ends with passing tests and at least one commit.

| # | Step | Done when |
|---|---|---|
| 1 | Project setup: folders, strict TypeScript, code checks, secret scanner, Docker, settings check | All three parts start; the portal refuses to start without its secrets |
| 2 | Clinical rules: readers, single format, checks, conversions, flags | Every code in VALIDATION.md has a test |
| 3 | Database and import service | Totals always add up; uploading a file again creates only duplicates |
| 4 | Login, sessions, roles, audit log | Every route has a role rule; the wrong role is refused |
| 5 | Doctor and Lab Staff API | A second review of the same result is refused |
| 6 | Web pages | Both roles can finish their tasks using only the keyboard |
| 7 | One-time login codes (MFA) | A code can't be used twice |
| 8 | Full check with the real files, browser tests, README and AI note | Results match the table below |

## Expected results

Checked by hand and by a separate script, before any portal code was written. Files are uploaded in the order A, B, C.

| Outcome | Records |
|---|---|
| Imported | **46**: 13 critical, 12 abnormal, 21 normal |
| Held | **16**, of which 2 may be critical (one A-1012 row and A-1022) |
| Duplicates | **2**: A-1011 and C7017 |
| **Total** | **64** |

**Critical:** A-1008, A-1015, A-1019, B003, B004, B006, B011, B018, C7003, C7005, C7007, C7009, C7016.

**Held:** A-1012 (two rows), A-1013, A-1016, A-1018, A-1020, A-1021, A-1022, A-1023, A-1025, B010, B013, B014, B017, B019, C7015.

## Tests

| Type | What it covers |
|---|---|
| Clinical rules | Every reason code, exact limits, conversions, dates for each lab |
| Import | Totals, repeats, conflicts, failure halfway |
| Access | Every route tried as Doctor, Lab Staff and signed out |
| Security | Lockout, session expiry, no patient data in logs |
| Database | The portal's user can't change results or the audit log |
| Browser | Upload to review, as both roles, plus an automatic accessibility check |

Tests use made-up patients. The check against the supplied files runs only where those files exist, because they stay out of Git.

## Choices to confirm

| # | Question | Default |
|---|---|---|
| 1 | Database? | PostgreSQL in Docker, not SQLite |
| 2 | One-time login codes in the demo? | Built, and required in production. Off for the demo logins so reviewers get in quickly; one setting turns them on |
| 3 | Who sees the full audit log? | Only the system administrator, by command. Doctors see each result's history |
| 4 | Can staff correct held records? | No. They close them with a note and the lab sends a correction |
| 5 | Glucose from Labs B and C? | Use the fasting range and add a note |
| 6 | Are the supplied lab files in Git? | No, they are treated as real patient data |

## Risks

| Risk | What we do |
|---|---|
| The brief says to spend no more than 2 hours | Required features come first; extras are last and can be dropped |
| Reviewers may find it more than they asked for | The README stays at one page; the rest is optional reading |
| Our limits for implausible values are not clinical advice | Kept in one settings file and clearly marked for approval |
| The portal may count as a medical device | Explained in PRIVACY-UK.md for the clinic to settle |
