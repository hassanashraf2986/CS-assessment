# The single result format

**Why this document exists:** three labs send three layouts. This defines the one format they all become, so every check, flag and screen works from the same thing.

## The choice

We use our own small JSON format, **LabResult 1.0**. Every field maps to **HL7 FHIR R4 Observation**, the format behind the NHS pathology reporting standard ([DAPB4101][dapb]).

| Option | Decision | Reason |
|---|---|---|
| Copy one lab's layout | No | None of the three can hold everything, such as the original unit |
| Store full FHIR documents | No | Large and nested for ten simple tests, and harder to check by eye |
| **Small format that maps to FHIR** | **Yes** | Easy to read and test, and can be exported to NHS systems later |

## Example

This patient is made up. Lab C sends:

```csv
T9001,"EXAMPLE, Alex",04/09/1980,9990000107,GLUCOSE,40,mg/dL,12/05/2026
```

It becomes:

```json
{
  "schemaVersion": "1.0",
  "source": { "lab": "LAB_C", "resultId": "T9001", "reportId": null, "rowNumber": 1 },
  "patient": {
    "nhsNumber": "9990000107",
    "familyName": "Example",
    "givenName": "Alex",
    "birthDate": "1980-04-09"
  },
  "test": { "code": "GLU", "name": "Glucose (fasting)" },
  "collected": { "date": "2026-12-05", "dateTime": null },
  "value": { "comparator": null, "number": "2.220296", "unit": "mmol/L" },
  "original": {
    "test": "GLUCOSE",
    "value": "40",
    "unit": "mg/dL",
    "collected": "12/05/2026",
    "labFlag": null
  },
  "conversion": { "rule": "GLU_MG_DL", "factor": "0.0555074" },
  "flag": { "level": "CRITICAL", "direction": "LOW", "rangeVersion": "1.0" },
  "notes": ["NOTE_FASTING_NOT_STATED"]
}
```

## Fields

| Field | Rule | FHIR equivalent |
|---|---|---|
| `source.lab` | `LAB_A`, `LAB_B` or `LAB_C` | `performer` |
| `source.resultId` | Exactly as sent; unique within one lab | `identifier` |
| `source.reportId` | Lab B only | `DiagnosticReport.identifier` |
| `patient.nhsNumber` | 10 digits, no spaces, valid check digit | `Patient.identifier` |
| `patient.familyName`, `givenName` | Tidied spacing; accents kept | `Patient.name` |
| `patient.birthDate` | `YYYY-MM-DD` | `Patient.birthDate` |
| `test.code`, `test.name` | From `reference_ranges.json` | `code` |
| `collected.date` | `YYYY-MM-DD`, UK date | `effectiveDateTime` |
| `collected.dateTime` | Only when the lab sends a time; stored in UTC | `effectiveDateTime` |
| `value.comparator` | `<`, `<=`, `>`, `>=` or none | `valueQuantity.comparator` |
| `value.number` | Exact decimal, sent as text so no digits are lost | `valueQuantity.value` |
| `value.unit` | The unit used in `reference_ranges.json` | `valueQuantity.unit` |
| `original.*` | Exactly as the lab sent it | Extension |
| `conversion.*` | Which rule and factor were used; none if the unit already matched | Extension |
| `flag.level`, `direction` | Our own calculation | `interpretation` (N, L, H, LL, HH) |
| `notes` | Codes for things a doctor should know | `note` |

SNOMED CT codes, which NHS reporting needs, are left for the clinic's pathology lead to supply. We don't guess clinical codes.

## Differences between the labs

| | Lab A | Lab B | Lab C |
|---|---|---|---|
| File | CSV | JSON, several results per report | CSV with a hidden marker (BOM) at the start |
| Dates | `DD/MM/YYYY` | `YYYY-MM-DD`, with time in UTC | `MM/DD/YYYY` |
| Name | `First Last` | Two fields | `LAST, First` |
| NHS number | 10 digits | With spaces | 10 digits |
| Tests | Codes | Full names | US short names |
| Units | Same as ranges | Same as ranges, two spellings of µmol/L | US units |
| Lab's own flag | None | N, H, L (unreliable) | None |

Lab A gives a full name in one field. The last word is taken as the family name, and matching compares the whole name, so a two-word surname still matches.

## Test names

| Code | Also accepted |
|---|---|
| `GLU` | Glucose, GLUCOSE |
| `K` | Potassium, K+ |
| `NA` | Sodium, NA+ |
| `CREA` | Creatinine, CREAT |
| `HGB` | Haemoglobin |
| `WBC` | White Cell Count |
| `PLT` | Platelets, Platelet Count |
| `TSH`, `CRP`, `HBA1C` | HbA1c |

Extra spaces and letter case are ignored. Any other name goes to the review list; we never guess the nearest match.

## Units and conversions

| Test | Final unit | UCUM code | Converted from | Multiply by |
|---|---|---|---|---|
| Glucose | mmol/L | `mmol/L` | mg/dL | 0.0555074 |
| Potassium, sodium | mmol/L | `mmol/L` | mEq/L | 1 |
| Creatinine | umol/L | `umol/L` | mg/dL | 88.4 |
| Haemoglobin | g/L | `g/L` | g/dL | 10 |
| White cells, platelets | 10^9/L | `10*9/L` | K/uL | 1 |
| TSH | mIU/L | `m[IU]/L` | uIU/mL | 1 |
| CRP | mg/L | `mg/L` | mg/dL | 10 |
| HbA1c | mmol/mol | `mmol/mol` | None | |

- Both forms of the micro sign (µ and μ) and plain `u` are treated as the same letter.
- The glucose figure comes from its molar mass, 180.156 g/mol. Some people divide by 18 instead, which is slightly less exact. For whole numbers, only two values get a different flag: 72 mg/dL (abnormal here, normal if divided) and 450 mg/dL (abnormal here, critical if divided). No sample result is affected. A clinician should confirm which one to use.
- Any unit not listed for that test goes to the review list, including HbA1c in %, which needs a different formula approved by the clinic first.

## Flags

The rules come from `reference_ranges.json`, checked in this order:

1. **Critical:** at or beyond a critical limit.
2. **Normal:** within the normal range, including the limits themselves.
3. **Abnormal:** everything else.

- Flags use the exact converted value, never the rounded one on screen.
- `<0.1` and `>300` are flagged only if every value they could mean gives the same flag. Otherwise the record is held.

[dapb]: https://digital.nhs.uk/services/pathology-standards-and-implementation/pathology-fhir-specification
