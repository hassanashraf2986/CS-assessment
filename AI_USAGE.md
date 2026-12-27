# How AI was used

**Tool:** Claude Code (Claude Opus 5.6). It wrote the plan, documents, code and tests. The portal itself has no AI features.

## How it was guided

1. It read the brief and all data files, and planned before writing any code.
2. The plan was sent back to be made stricter: production-ready architecture, secrets kept out of code, stronger sign-in, UK privacy law, and data problems beyond those in the sample.
3. The design documents came first. The code was then built to match them, one step and commit at a time.
4. Rules it had to follow: refer to patients by record ID only, use made-up patients in tests, never commit the lab files or secrets.

## How its work was checked

| Check | What it caught |
|---|---|
| A separate script worked out the expected outcome of all 64 records before the portal's code existed | Nothing. The portal gave the same answer |
| Tests that try to break each database rule | A held record could be closed without a note |
| Tests for every reason code, exact limit and route | Mistakes in the tests themselves, checked against the client's files before changing them |
| Trying to cheat the running portal by hand | **A faked network address was believed.** That would have avoided the sign-in limit and put false addresses in the audit log |
| Looking at every page with made-up patients | Held records showed the lab's fields in the wrong order, the problem field was not marked, and the review button came before the patient's details |
| A browser test of both roles, with an accessibility check | After closing a result, the keyboard lost its place in the list. An idle sign-out left the page without ending the session on the server first |
| Starting everything in Docker | The API could not start, because Docker can't pass secrets to a container with a read-only disk |
| A final review of all the code, trying unusual values and a large database | A value such as `7.0*` was held without the "may be critical" mark. A lab's `HH` (critical) flag was treated like `H`. A failed check for urgent results showed nothing. One database index was never used |
| Uploading a file again after closing one of its records | The closed records came back as new, because the first test only repeated a file with nothing closed. The same records are now refused |

## What to be careful about

- Legal and clinical points came from public sources and are marked where they could not be confirmed. A data protection officer and a clinician must check them.
- AI-written tests can share the same wrong idea as AI-written code. That is why the expected results were worked out separately.
