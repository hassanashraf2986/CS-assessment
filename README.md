# Lab Results Portal

Imports results from three labs into one format, holds anything unsafe, flags what needs attention, and records which doctor reviewed each result and when.

## Run it

You need [Docker Desktop](https://www.docker.com/products/docker-desktop/) and [Node.js 22 or newer](https://nodejs.org).

```bash
npm run setup:env
npm start
```

Open <http://localhost:3000>. The first start takes several minutes. `npm stop` stops it and keeps the data.

| Test login | Email | Password |
|---|---|---|
| Lab Staff | `lab@demo.example` | `copper-window-maple-17` |
| Doctor | `doctor@demo.example` | `paper-lantern-river-42` |

As Lab Staff, upload the lab files in the order A, B, C. The same records can't be uploaded twice. Then sign in as the Doctor. **Tests:** `npm install`, `npm test`, and `npm run test:browser` (needs Google Chrome).

## Problems found in the data

Of 64 records, **46 were imported** (13 critical, 12 abnormal, 21 normal), **16 held** for review and **2 marked as duplicates**. Every record is kept as sent, with its outcome and reasons.

| Problem | Records | What the portal does |
|---|---|---|
| Different layouts, test names, units and date orders | All | Converts to one format, keeps the original |
| Same record sent twice | A-1011, C7017 | Marks as duplicate |
| Same ID, two different values | A-1012 (two rows) | Holds both |
| NHS number missing or mistyped | A-1013, B014 | Holds. Never matches on name alone |
| Same NHS number, different date of birth | B013 | Holds, and warns on that patient's results |
| Value missing, pending, unusable, negative or impossible | A-1016, A-1022, A-1025, B010, B019, C7015 | Holds |
| Date impossible or in the future | A-1018, A-1020 | Holds |
| No unit, or no reference range | B017, A-1023 | Holds |
| Extra comma moved the columns | A-1021 | Holds. Never guesses |
| `<` or `>`, thousands commas, numbers as text | A-1007, B003, B011, C7009 | Imports, because the flag is certain |
| The lab's own flag is wrong | B003, B006 | Uses our flag and tells the doctor |

A-1022 and one A-1012 row **may be critical**, so both roles see an alert until they are dealt with.

## Assumptions

- Lab A writes day/month and Lab C month/day. Each file has dates that prove it.
- A value exactly on a critical limit is critical. Flags use exact values, before rounding.
- Labs B and C don't say if glucose patients were fasting. The fasting range is used, with a note.
- Staff can't edit clinical values. The lab sends a corrected file.
- Glucose in mg/dL is multiplied by 0.0555074, not divided by 18. For whole numbers, only 72 and 450 mg/dL get a different flag. A clinician should confirm this.
- The limits for "impossible" values are mine. **A clinician must approve them.**
- The lab files are treated as real patient data, so they are not in Git.

**More:** [AI use](AI_USAGE.md) · [Plan](PLAN.md) · [Architecture](docs/ARCHITECTURE.md) · [Data format](docs/DATA-FORMAT.md) · [Validation](docs/VALIDATION.md) · [Database](docs/DATABASE.md) · [Security](docs/SECURITY.md) · [UK privacy](docs/PRIVACY-UK.md)
