# Architecture

**Why this document exists:** it shows how the portal is put together and why, so a client or new developer can judge the design without reading the code.

## The system at a glance

```mermaid
flowchart LR
  D([Doctor]) --> W
  L([Lab Staff]) --> W
  subgraph Clinic network
    W[Web app<br/>Next.js]
    A[API<br/>NestJS]
    P[(PostgreSQL)]
    W -->|private network| A
    A -->|limited database user| P
  end
```

- The browser only ever talks to the web app. The web app passes `/api` calls to the API over a private network.
- The API makes every security and clinical decision. The web app only displays what the API returns.
- PostgreSQL enforces the most important rules a second time, in case the code has a bug.

## Technology

| Part | Choice | Why |
|---|---|---|
| Web | Next.js, TypeScript, Tailwind CSS | Preferred by the brief |
| API | NestJS, TypeScript | Preferred by the brief; clear modules and access guards |
| Database | PostgreSQL 18 | Exact decimals, separate database users, and rules that block edits to the audit log |
| Database access | TypeORM with hand-written SQL migrations | Automatic schema changes are switched off, so every change is reviewed |
| Decimals | decimal.js | Ordinary JavaScript numbers can be slightly wrong near a critical limit |
| Tests | Vitest for logic and API, Playwright for the main journeys | Fast checks plus real browser checks |
| Running it | Docker Compose | One command starts all three parts with the same versions everywhere |

**Why not SQLite?** The brief allows it and it would be simpler to start. SQLite has no database users, so it can't stop the portal's own login from changing results or the audit log. For patient data, that protection is worth the extra setup.

## Folder structure

```text
CS-assessment/
├── README.md                 How to run it, data problems, assumptions
├── AI_USAGE.md               Which AI tools were used and how they were checked
├── PLAN.md                   This build, step by step
├── docker-compose.yml
├── .env.example              Setting names only, no real secrets
├── docs/                     Design documents
├── config/
│   ├── reference_ranges.json Supplied by the client, unchanged
│   ├── tests.json            Test names, accepted units, conversions
│   └── plausible_limits.json Our limits for values that look wrong
├── apps/
│   ├── api/
│   │   ├── migrations/       Numbered SQL files
│   │   └── src/
│   │       ├── domain/       Clinical rules. No framework, no database
│   │       │   └── parsers/  One reader per lab
│   │       ├── auth/         Login, sessions, MFA, roles
│   │       ├── imports/
│   │       ├── held-records/
│   │       ├── results/
│   │       ├── alerts/       Counts of urgent records, and the health check
│   │       ├── audit/
│   │       ├── clinical/     Loads the settings in config/
│   │       ├── database/     Connection, tables as classes, migrations
│   │       ├── cli/          Setup and administration commands
│   │       └── common/       Errors, logging, settings
│   └── web/                  Pages and components
├── packages/shared/          Types used by both apps
└── e2e/                      Browser tests
```

The `domain/` folder is the heart of the portal. It contains plain functions that take a record and return a decision, so each rule can be tested on its own and explained line by line.

## What happens to an uploaded file

```mermaid
flowchart TD
  U[File uploaded] --> C{Safe, readable and<br/>a known lab layout?}
  C -->|No| R[File rejected<br/>reason recorded]
  C -->|Yes| D{Exactly the same records<br/>uploaded before?}
  D -->|Yes| Q[File refused<br/>attempt recorded]
  D -->|No| S[Each record saved exactly as sent]
  S --> N[Converted to the single format]
  N --> V{Passes every check?}
  V -->|Same record seen before| X[Marked duplicate]
  V -->|No| H[Review list<br/>with all reasons]
  V -->|Yes| F[Flagged and imported]
  F --> T[Totals must equal<br/>records in the file]
  H --> T
  X --> T
```

The whole import is one database transaction. If anything fails halfway, nothing is saved and the user is told to try again. Imports run one at a time, so if two people upload the same file at once, it's imported only once.

## API

| Method and path | Role | Purpose |
|---|---|---|
| `POST /auth/login`, `/auth/mfa/setup`, `/auth/mfa`, `/auth/logout`, `GET /auth/me` | Any | Sign in and out |
| `POST /imports` | Lab Staff | Upload one file |
| `GET /imports`, `/imports/:id` | Lab Staff | Import history and totals |
| `GET /held-records`, `/held-records/:id` | Lab Staff | Review list |
| `POST /held-records/:id/close` | Lab Staff | Close with a note |
| `POST /results/search` | Doctor | List, filter and search |
| `GET /results/:id` | Doctor | One result, its original values and history |
| `POST /results/:id/review` | Doctor | Mark as reviewed |
| `GET /patients/:id/results` | Doctor | Every result for one patient. The ID is our own, not the NHS number |
| `GET /alerts` | Both | How many held records may be critical and, for doctors, how many critical results need review |
| `GET /health` | None | Is the service running? No patient data |

All paths start with `/api`. In the demo, the full description is at `/api/docs`.

- Search uses `POST` so that names and NHS numbers never appear in web addresses, browser history or server logs.
- Errors follow RFC 9457 (Problem Details), with a reference number the user can quote. They never include technical details.

## Screens

| Screen | Who | What it does |
|---|---|---|
| Sign in | Both | Password, then one-time code |
| Results | Doctor | Unreviewed critical results first; filters for flag and review status; patient search |
| Result detail | Doctor | Value, range used, original value and unit, conversion, warnings, history, review button |
| Patient | Doctor | All of one patient's results from every lab, grouped by test, newest first |
| Upload | Lab Staff | Drag and drop, progress, then a clear total of imported, held and duplicate |
| Import history | Lab Staff | Every file, including rejected ones |
| Review list | Lab Staff | Possibly critical first; plain-English reasons beside the original record |

Design rules:

- Aim for WCAG 2.2 AA. Everything works by keyboard and at 200% zoom.
- Flags use a word and an icon as well as colour, so colour-blind users don't miss a critical result.
- Details open beside the list, so filters and position are kept.
- Every screen has loading, empty and error states. Pages don't jump while loading.
- A result shows as reviewed only after the server confirms it.
- A warning appears before an inactive session ends.

## Standards used

There is no ISO standard for code comments. These are the recognised ones we follow.

| Area | Standard |
|---|---|
| Code comments | TSDoc on every exported function: purpose, inputs, result, errors. Checked automatically |
| API documentation | OpenAPI, generated from the code. Off in production |
| Architecture diagrams | C4 model style |
| Dates | ISO 8601 |
| Units | UCUM |
| Health data | HL7 FHIR R4, by mapping (see [DATA-FORMAT.md](DATA-FORMAT.md)) |
| Security | OWASP ASVS Level 2 as the target |
| Commits | Conventional Commits |

## Main decisions

| Decision | Reason | Cost we accept |
|---|---|---|
| The original record is kept unchanged | Every flag can be traced back to what the lab sent | More storage |
| Staff can't edit clinical values | A typing mistake could hide a critical result | Corrections must come from the lab |
| The lab is detected from the file layout | Choosing the wrong lab could swap days and months | A new layout needs a code change |
| Flags are saved with the range version used | Old flags stay explainable if ranges change | Re-flagging is a separate, deliberate job |
| Two apps, not many small services | One small team can run and understand it | Parts can't be scaled separately |

## Before real patients

These are outside a two-hour assessment and are **not** claimed as built: hosting in the clinic's approved cloud, HTTPS certificates, encrypted backups with restore tests, a managed secrets store, central monitoring, sign-in through the clinic's own identity system, virus scanning, an independent security test, and the approvals in [PRIVACY-UK.md](PRIVACY-UK.md).
