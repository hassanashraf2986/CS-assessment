# Data problems and how we handle them

**Why this document exists:** the brief warns that the data isn't clean. This lists the problems in the sample files and the ones future files could bring, with one agreed outcome for each.

## Principles

1. **When unsure, hold.** A held record is visible and can be fixed. A wrong result may harm someone.
2. **Never guess.** No nearest matches, filled-in blanks or edited values.
3. **Show every reason.** A record with three problems lists all three.
4. **Hold the record, not the file.** One bad row doesn't delay the others.
5. **Raise urgent ones first.** If the number as written would be critical, the record goes to the top of the review list and doctors see an alert. This includes values we can't import, such as `7.0*` or `7,0`.

## Outcomes

| Outcome | Meaning |
|---|---|
| **Import** | Safe. Flagged and shown to doctors |
| **Import + note** | Safe, with something the doctor should know |
| **Hold** | On the review list with its reasons |
| **Duplicate** | Already received. Counted, not imported again |
| **Reject file** | Nothing imported. The attempt and reason are recorded |

"In sample" lists the record IDs where we found the problem. A dash means it's prepared for but not present.

## 1. The file

| Code | Problem | Outcome | In sample |
|---|---|---|---|
| `FILE_EMPTY` | Empty, or headings only | Reject file | - |
| `FILE_TOO_LARGE` | Over 5 MB or 10,000 records | Reject file | - |
| `FILE_TYPE` | Not really CSV or JSON, such as a renamed Excel file | Reject file | - |
| `FILE_ENCODING` | Not UTF-8, so accented names would be damaged | Reject file | - |
| `FILE_LAYOUT_UNKNOWN` | Headings missing, renamed or repeated, or a different separator | Reject file | - |
| `FILE_DAMAGED` | JSON cut off, or a CSV quote never closed | Reject file | - |
| None needed | Hidden marker (BOM) at the start | Import | Lab C file |
| None needed | Columns in a different order with correct headings | Import | - |
| None needed | Blank lines | Ignored, because they hold no data | - |

## 2. The record's structure

| Code | Problem | Outcome | In sample |
|---|---|---|---|
| `COLUMN_COUNT` | Too many or too few columns, such as an unquoted comma in a name | Hold | A-1021 |
| `FIELD_TYPE` | A list or object where a value should be, or a report with no patient | Hold | - |
| `RESULT_ID_MISSING` | No result ID | Hold | - |
| `NOT_A_RESULT` | Repeated headings or a totals line in the middle | Hold | - |
| `TEXT_DAMAGED` | Broken characters, such as `ZoÃ«` | Hold | - |
| None needed | Extra spaces or different letter case | Import | A-1024 |

## 3. The patient

| Code | Problem | Outcome | In sample |
|---|---|---|---|
| `NHS_MISSING` | No NHS number. We don't match on name alone | Hold | A-1013 |
| `NHS_FORMAT` | Not 10 digits, letters, or changed by Excel to `9.99E+09` | Hold | - |
| `NHS_CHECK_DIGIT` | Fails the official check, usually a typing mistake | Hold | B014 |
| `NHS_PLACEHOLDER` | Same digit repeated, such as `1111111111`. These pass the check digit test | Hold | - |
| `PATIENT_DOB_MISMATCH` | Known NHS number, different date of birth | Hold, and warn on that patient's results | B013 |
| `PATIENT_NAME_MISMATCH` | Known NHS number, different name. Could be a twin or a new surname | Hold, and warn on that patient's results | - |
| `NAME_UNREADABLE` | Name blank, only one part, or in an unexpected layout | Hold | - |
| `DOB_INVALID` | Missing, impossible, in the future or over 120 years ago | Hold | - |
| `PATIENT_UNDER_18` | The supplied ranges are for adults only | Hold | - |
| None needed | Accents, apostrophes, capitals or `LAST, First` order | Import | Labs A, B and C |

**The first record received sets the patient's details.** If that record was the wrong one, later correct records are held, not lost, and the warning shows on both sides.

## 4. The test and unit

| Code | Problem | Outcome | In sample |
|---|---|---|---|
| `TEST_NO_RANGE` | No reference range for this test | Hold | A-1023 |
| `TEST_NAME_CONFLICT` | Code and name disagree, such as `K` with "Sodium" | Hold | - |
| `UNIT_MISSING` | No unit. 4.1 of what? | Hold | B017 |
| `UNIT_UNKNOWN` | Unit not approved for this test | Hold | - |
| None needed | Different spelling of the same unit (`umol/L`, `µmol/L`) | Import | B007 |
| None needed | US units | Converted, then import | Lab C file |

## 5. The value

| Code | Problem | Outcome | In sample |
|---|---|---|---|
| `VALUE_MISSING` | Blank or null | Hold | A-1025, B010 |
| `SAMPLE_UNUSABLE` | Words such as HAEMOLYSED, CLOTTED or INSUFFICIENT. A new sample is needed | Hold | A-1016 |
| `RESULT_PENDING` | PENDING or TO FOLLOW. The final result is still to come | Hold | C7015 |
| `VALUE_NOT_NUMBER` | Any other text, a range such as `4.2-4.8`, or `6.5 H` | Hold | - |
| `VALUE_NEGATIVE` | Below zero, impossible for these tests | Hold | B019 |
| `VALUE_FORMAT` | Unclear number, such as `4,4` or `1.2E3` | Hold | - |
| `VALUE_IMPLAUSIBLE` | Outside the limits below, usually a wrong unit | Hold | A-1022 |
| `COMPARATOR_UNCLEAR` | `<5.0` could be normal or critical | Hold | - |
| None needed | `<0.1` or `>300` where the flag is certain | Import | A-1007, B011 |
| None needed | Thousands comma in Lab C, such as `1,250` | Import | C7009 |
| None needed | Number sent as text | Import | B003 |

### Limits for implausible values

**These are our assumptions, not the client's, and a clinician must approve them.** They catch wrong units. They don't judge the patient.

| Test | Hold below | Hold above | Unit |
|---|---|---|---|
| Glucose | 1 | 60 | mmol/L |
| Potassium | 1 | 12 | mmol/L |
| Sodium | 80 | 200 | mmol/L |
| Creatinine | 10 | 3000 | umol/L |
| Haemoglobin | 25 | 260 | g/L |
| White cells | 0 | 500 | 10^9/L |
| Platelets | 0 | 3000 | 10^9/L |
| TSH | 0 | 500 | mIU/L |
| CRP | 0 | 1000 | mg/L |
| HbA1c | 15 | 200 | mmol/mol |

A genuine extreme value is held, not hidden. It's marked as possibly critical and doctors are alerted.

## 6. Dates

| Code | Problem | Outcome | In sample |
|---|---|---|---|
| `DATE_MISSING` | No collection date | Hold | - |
| `DATE_IMPOSSIBLE` | A date that doesn't exist, such as 31 November | Hold | A-1018 |
| `DATE_FORMAT` | Two-digit year, Excel number, or not that lab's format | Hold | - |
| `DATE_IN_FUTURE` | Collected after today, or after the lab's export time | Hold | A-1020 |
| `DATE_BEFORE_BIRTH` | Collected before the patient was born | Hold | - |
| `DATE_ORDER_SUSPECT` | One row fits only the other day/month order, so the lab may have changed format. Rows that could be read either way are held | Hold | - |
| `NOTE_OLD_RESULT` | Collected more than 12 months ago | Import + note | - |

## 7. Repeats and corrections

| Code | Problem | Outcome | In sample |
|---|---|---|---|
| None needed | Same record sent again, in this file or a later one | Duplicate | A-1011, C7017 |
| None needed | Record that staff have closed, sent again in a different file | Checked again from the start, because the lab may be confirming it | - |
| None needed | File with exactly the same records and values as an earlier one, even if renamed or saved again | Refused with "These lab tests were already uploaded", the date and who uploaded them. Nothing is added. The attempt goes in the audit log | - |
| `RESULT_CONFLICT` | Same ID twice in one file with different content. We can't tell which is right | Hold both | A-1012 (two rows) |
| `RESULT_CHANGED` | An imported ID arrives later with different content | Hold, and mark the existing result as disputed | - |
| `CONFLICT_OPEN` | Another record arrives for an ID that already has an open conflict | Hold until staff close it | - |
| `NOTE_POSSIBLE_REPEAT` | Same lab, patient, test, date and value under a new ID | Import + note | - |

## 8. Other notes for the doctor

| Code | When it appears | In sample |
|---|---|---|
| `NOTE_LAB_FLAG_DIFFERS` | The lab's flag and ours disagree: normal or not, high or low, or the lab says critical (`HH`, `LL`) and we don't | B003, B006 |
| `NOTE_FASTING_NOT_STATED` | Glucose from Lab B or C, judged against the fasting range | B004, B016, C7002, C7003, C7014 |
| `NOTE_IDENTITY_DISPUTED` | Another record for this patient has different details | After B013 arrives |

## 9. When the system itself has a problem

| Problem | What happens |
|---|---|
| Failure halfway through an import | Nothing is saved. The user is asked to try again |
| Two people upload the same file together | It is imported once. The second person is told it was already uploaded |
| Two doctors review the same result | The first is kept. The second sees who reviewed it and when |
| Reference ranges missing or invalid | The portal refuses to start |
| Reference ranges change | New imports use the new version. Old flags keep theirs |
| Session ends during work | The user signs in again. Everything the portal confirmed before that is saved |
| Code or spreadsheet formulas typed into a name | Shown as plain text, never run |

## What staff do with a held record

Staff see the original record beside plain reasons, for example: *"The collection date 31/11/2026 does not exist. Ask Lab A for the correct date."* They contact the lab, then close the record with a note. The corrected result arrives in a new file and goes through every check again.

**Known limits**

- A record closed by mistake can't be opened again, and uploading the same file won't bring it back. The lab must send that record in a new file.
- If a record's columns don't line up, or it isn't clear which test was done, the portal can't tell how urgent it is. It's held without the "may be critical" mark, so staff should check these soon.
- If a result was already imported, a later correction with the same ID is held and the doctor sees a warning, but it can't replace the first value yet. The lab must send it under a new ID. Replacing results safely needs rules from the clinic about who approves it.
