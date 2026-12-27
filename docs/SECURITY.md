# Security

**Why this document exists:** the client scores login and access control directly. This shows what protects patient data and where the limits are.

No system can be called 100% secure. Our target is OWASP ASVS Level 2, a recognised level for applications that handle sensitive data. Meeting it formally needs an independent test.

## Signing in

| Control | What we do |
|---|---|
| Passwords | Hashed with Argon2id: at least 19 MiB memory, 2 passes, 1 thread ([OWASP minimum][pw]) |
| New passwords | Created by the portal from 144 random bits and shown once, so nobody can choose a weak one |
| Second step | One-time code from an authenticator app (MFA). Each code works once |
| Failed attempts | After 5 wrong passwords or codes the account pauses for 1 minute, then 5, then 15. Attempts are also limited by IP address |
| Error message | The same words and similar timing for every refusal, so nobody can discover which accounts exist |
| New accounts | No sign-up page. An administrator creates accounts with a command on the server |
| Lost phone | An administrator resets the one-time code after checking who the person is. The user is signed out everywhere |

One-time codes are off in the demo so reviewers get in quickly. To try them, set `MFA_REQUIRED=true` in `.env` and run `npm start` again. The portal refuses to start in production without them.

## Staying signed in

We use sessions stored on the server, not tokens stored in the browser (JWT). A server session can be ended immediately, for example when someone leaves.

- The cookie holds a random 256-bit token. The database stores only its SHA-256 hash.
- In production the cookie is `__Host-lrp_session` with `Secure`, `HttpOnly` and `SameSite=Strict`. JavaScript can't read it.
- A new session is created at login and again after the one-time code.
- Sessions end after **15 minutes** without activity and always after **8 hours**. [OWASP][session] suggests 2 to 5 minutes for high-risk systems. We chose 15 because doctors read between clicks; the clinic can shorten it.
- Signing out ends the session on the server and clears the browser's stored data.

## Who can do what

Every API route is refused unless it names the role allowed to use it. A test lists all routes and fails if one has no rule.

| Task | Doctor | Lab Staff |
|---|---|---|
| Upload files and see import history | No | Yes |
| See and close held records | No | Yes |
| See the count of held records that may be critical | Yes | Yes |
| See results and search patients | Yes | No |
| Mark a result as reviewed | Yes | No |
| Change a clinical value | No | No |
| Read the full audit log | No | No |

The brief has no manager role, so the full audit log is exported by the system administrator with a command. Doctors see the history of each result on its own page.

## Second line of defence in the database

The portal signs in to PostgreSQL as a limited user that:

- can't delete from any table;
- can't change a result value, unit, date or flag;
- can't create users or change their roles;
- can't edit or delete audit entries, reviews or original records.

## Common attacks

| Attack | Protection |
|---|---|
| SQL injection | Values are always passed separately from the SQL text |
| Script injection, including through patient names | React escapes text; a strict Content Security Policy blocks unknown scripts |
| Forged requests from another site (CSRF) | `SameSite=Strict`, plus a check of `Sec-Fetch-Site` with `Origin` as the fallback ([OWASP][csrf]) |
| Harmful uploads | 5 MB and 10,000 record limits; content is checked, not just the file extension; files are read in memory and never run or saved to disk |
| Faking an IP address to avoid the sign-in limits | The address comes from the connection itself, not from anything the browser claims |
| Guessing record addresses | Random IDs, and the role check still applies |
| Patient data left in browser caches | `Cache-Control: no-store` on every page and response with patient data |
| Patient data in logs | Logs hold route patterns, codes and request numbers only. Database error messages are never logged, because they can contain values. Tests check that names and NHS numbers don't appear |
| Vulnerable packages | Exact versions locked, and checked for known problems on every change |
| Taking over the server | The apps run as an unprivileged user who can't change the program's files. The API and database have no route to the internet |

## Secrets

**Rule: no secret is ever written in code or saved in Git.**

| Where | How secrets are kept |
|---|---|
| Your computer | `.env`, ignored by Git and readable only by you. The setup command creates strong random values |
| Git | `.env.example` lists setting names with no real values |
| Production | A secrets manager such as AWS Secrets Manager or Azure Key Vault, delivered to the app as a file |

**Is `.env` good enough?** Yes for local use. For production there is a better approach: [OWASP][secrets] advises avoiding environment variables where possible, because they can leak through logs and crash reports. So every secret setting can also be read from a file, for example `APP_DB_PASSWORD_FILE`. The same code works in both places.

| Secret | Used for | If it leaks |
|---|---|---|
| `OWNER_DB_PASSWORD` | Migrations and setup only | Change it in PostgreSQL |
| `APP_DB_PASSWORD` | The running portal | Change it and restart |
| `MFA_ENCRYPTION_KEY` | Encrypts one-time code secrets (AES-256-GCM) | Replace it; staff set up MFA again |

- The portal refuses to start if a secret is missing, too short or still a placeholder.
- A secret scanner (gitleaks) checks the code and its full history on every change pushed to GitHub. `npm run scan:secrets` runs it on your computer.
- **Demo logins are the one exception.** The brief requires them in the README. They work only when `APP_ENV=demo`. Setting up the same database for production blocks them.

## Administration

These commands run on the server and need the database owner's password, which the portal itself never has:

```bash
docker compose run --rm --no-deps setup node dist/cli/admin.js create-user name@clinic.example DOCTOR "Full Name"
```

```bash
docker compose run --rm --no-deps setup node dist/cli/admin.js reset-mfa name@clinic.example
```

```bash
npm run --silent audit:export > audit-export.jsonl
```

## Audit log

Recorded: sign-in success and failure, sign-out, refused access, every file upload, every held record viewed or closed, every results list, search, patient page and result viewed, every review, and every administration command.

Each entry has the user, role, action, time, record IDs and a request number. It never contains names, NHS numbers, search text or result values.

## Known limits

- Someone with full control of the database server could still tamper with it. Production should also copy the audit log to separate storage that can't be changed.
- There is no page for changing a password yet. An administrator creates a new account instead.
- A user who has not set up one-time codes yet is protected by the password alone until their first sign-in.
- In the demo, the database owner is a PostgreSQL superuser. Production should use an owner without those rights.
- Login limits by IP address are held in memory, so running several API copies would need a shared store such as Redis.
- Data on the local demo disk is only as safe as the computer. Production needs encrypted disks and backups.

[pw]: https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html
[session]: https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html
[csrf]: https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html
[secrets]: https://cheatsheetseries.owasp.org/cheatsheets/Secrets_Management_Cheat_Sheet.html
