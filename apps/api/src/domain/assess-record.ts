import type { Decimal } from 'decimal.js';
import type { AcceptedUnit, ClinicalConfig, TestDefinition } from './clinical-config.js';
import { fullYearsBetween, isAmbiguousDate, readDate, readTimestamp, toUkDate } from './dates.js';
import { type Flag, possibleFlags } from './flag.js';
import type { LabResult, PatientIdentity } from './lab-result.js';
import { checkNhsNumber } from './nhs-number.js';
import type { LabProfile, SourceRecord, SourceValues } from './parsers/source-record.js';
import type { NoteCode, Problem, ReasonCode } from './reason-codes.js';
import { looksDamaged, tidy, toLookupKey } from './text.js';
import { guessNumbers, readValue, type ValueReading } from './values.js';

/** What a record is judged against. */
export interface AssessmentContext {
  config: ClinicalConfig;
  profile: LabProfile;
  /** The moment of import. Passed in so that tests can control it. */
  now: Date;
  /** When the lab created the file, if known. */
  exportedAt: Date | null;
  /** True if another line in this file suggests the lab has swapped days and months. */
  dateOrderSuspect: boolean;
}

/** The outcome of checking one record on its own. */
export interface Assessment {
  /** Empty if the record is safe to import. */
  problems: Problem[];
  /** True if the number, read as written, would be critical. Used to put urgent records first. */
  mayBeCritical: boolean;
  /** Present only if every part of the patient's identity is valid. */
  patient: PatientIdentity | null;
  /** Present only if there are no problems. */
  result: LabResult | null;
}

const MAX_AGE_YEARS = 120;
const MAX_NAME_LENGTH = 100;

/** Collects problems so that staff see every reason at once, not only the first. */
class ProblemList {
  readonly items: Problem[];

  constructor(initial: Problem[]) {
    this.items = [...initial];
  }

  add(code: ReasonCode, field: string, message: string): void {
    if (!this.items.some((item) => item.code === code && item.field === field)) {
      this.items.push({ code, field, message });
    }
  }
}

/** Checks who the result belongs to. Returns null if any part is missing or invalid. */
function checkPatient(
  values: SourceValues,
  context: AssessmentContext,
  problems: ProblemList,
): PatientIdentity | null {
  const nhs = checkNhsNumber(values.nhsNumber);
  if (!nhs.ok) problems.add(nhs.code, 'nhsNumber', nhs.message);

  const { familyName, givenName } = values;
  const nameIsValid =
    !!familyName &&
    !!givenName &&
    familyName.length <= MAX_NAME_LENGTH &&
    givenName.length <= MAX_NAME_LENGTH;
  if (!nameIsValid) {
    problems.add(
      'NAME_UNREADABLE',
      'name',
      'We could not read a first name and a last name from this record.',
    );
  }

  const birth = readDate(values.birthDate, context.profile.dateOrder);
  const today = toUkDate(context.now);
  let birthDate: string | null = null;
  if (!birth.ok) {
    if (birth.problem === 'OTHER_ORDER')
      addDateOrderProblem('birthDate', values.birthDate, problems);
    else {
      problems.add(
        'DOB_INVALID',
        'birthDate',
        values.birthDate
          ? `The date of birth "${values.birthDate}" is not a valid date.`
          : 'There is no date of birth.',
      );
    }
  } else if (birth.date > today || fullYearsBetween(birth.date, today) > MAX_AGE_YEARS) {
    problems.add(
      'DOB_INVALID',
      'birthDate',
      `The date of birth "${values.birthDate}" cannot be right.`,
    );
  } else {
    birthDate = birth.date;
  }

  if (!nhs.ok || !nameIsValid || birthDate === null) return null;
  return { nhsNumber: nhs.nhsNumber, familyName, givenName, birthDate };
}

function addDateOrderProblem(field: string, text: string | null, problems: ProblemList): void {
  problems.add(
    'DATE_ORDER_SUSPECT',
    field,
    `The date "${text}" may have its day and month swapped. ` +
      'Ask the lab whether its date format has changed.',
  );
}

/** Checks when the sample was collected. */
function checkCollected(
  values: SourceValues,
  context: AssessmentContext,
  problems: ProblemList,
): LabResult['collected'] | null {
  const text = values.collected;
  const moment = context.profile.dateOrder === 'YMD' ? readTimestamp(text) : null;
  if (moment) {
    if (moment > context.now) {
      problems.add('DATE_IN_FUTURE', 'collected', `The collection time ${text} is in the future.`);
    } else if (context.exportedAt && moment > context.exportedAt) {
      problems.add(
        'DATE_IN_FUTURE',
        'collected',
        `The collection time ${text} is later than the moment the lab created this file.`,
      );
    }
    return { date: toUkDate(moment), dateTime: moment.toISOString() };
  }

  const reading = readDate(text, context.profile.dateOrder);
  if (!reading.ok) {
    switch (reading.problem) {
      case 'MISSING':
        problems.add('DATE_MISSING', 'collected', 'There is no collection date.');
        break;
      case 'IMPOSSIBLE':
        problems.add('DATE_IMPOSSIBLE', 'collected', `The collection date ${text} does not exist.`);
        break;
      case 'OTHER_ORDER':
        addDateOrderProblem('collected', text, problems);
        break;
      default:
        problems.add(
          'DATE_FORMAT',
          'collected',
          `The collection date "${text}" is not in ${context.profile.name}'s usual format.`,
        );
    }
    return null;
  }
  if (reading.date > toUkDate(context.now)) {
    problems.add('DATE_IN_FUTURE', 'collected', `The collection date ${text} is in the future.`);
  }
  return { date: reading.date, dateTime: null };
}

/** Finds which test this is. If a code and a name are both sent, they must agree. */
function findTest(
  values: SourceValues,
  config: ClinicalConfig,
  problems: ProblemList,
): TestDefinition | null {
  const sent = [values.testCode, values.testName].map((text) => tidy(text ?? '')).filter(Boolean);
  const label = sent.join(' / ') || 'blank';
  const codes = sent.map((text) => config.codeByName.get(toLookupKey(text)));
  const [first] = codes;

  if (codes.every((code) => code === undefined)) {
    problems.add(
      'TEST_NO_RANGE',
      'test',
      `There is no reference range for this test (${label}), so it cannot be flagged.`,
    );
    return null;
  }
  if (first === undefined || codes.some((code) => code !== first)) {
    problems.add(
      'TEST_NAME_CONFLICT',
      'test',
      `The test code and name do not match (${label}). It is not clear which test was done.`,
    );
    return null;
  }
  return config.byCode.get(first) ?? null;
}

/** Finds how to convert the unit, or reports why it cannot be used. */
function findUnit(
  text: string | null,
  test: TestDefinition | null,
  problems: ProblemList,
): AcceptedUnit | null {
  const unit = tidy(text ?? '');
  if (unit === '') {
    problems.add('UNIT_MISSING', 'unit', 'There is no unit, so the size of the value is unknown.');
    return null;
  }
  if (!test) return null;
  const accepted = test.units.get(toLookupKey(unit));
  if (!accepted) {
    problems.add(
      'UNIT_UNKNOWN',
      'unit',
      `The unit "${unit}" is not approved for ${test.range.name}.`,
    );
  }
  return accepted ?? null;
}

/** Checks the converted number and flags it. Returns null if the flag would be uncertain. */
function checkNumber(
  reading: ValueReading & { ok: true },
  converted: Decimal,
  test: TestDefinition,
  values: SourceValues,
  problems: ProblemList,
): Flag | null {
  const { range, plausible } = test;
  if (converted.lt(plausible.low) || converted.gt(plausible.high)) {
    problems.add(
      'VALUE_IMPLAUSIBLE',
      'value',
      `${range.name} of ${values.value} ${values.unit} is very unlikely. ` +
        'The unit may be wrong. Ask the lab to confirm it.',
    );
  }
  const flags = possibleFlags(reading.comparator, converted, range);
  if (flags.length !== 1) {
    problems.add(
      'COMPARATOR_UNCLEAR',
      'value',
      `"${values.value}" could be normal or not, so it cannot be flagged safely.`,
    );
    return null;
  }
  return flags[0] ?? null;
}

/**
 * Decides whether a record could be critical, so that urgent ones come first on the review list.
 * The number is read as written, even if its unit is unusable or the value itself was refused.
 */
function couldBeCritical(
  reading: ValueReading,
  values: SourceValues,
  unit: AcceptedUnit | null,
  test: TestDefinition | null,
): boolean {
  if (!test) return false;
  const comparator = reading.ok ? reading.comparator : null;
  const numbers = reading.ok ? [reading.number] : guessNumbers(values.value);
  return numbers
    .flatMap((number) => possibleFlags(comparator, number.times(unit?.factor ?? 1), test.range))
    .some((flag) => flag.level === 'CRITICAL');
}

/** Reports whether the lab's own flag tells a different story from ours. */
function labFlagDiffers(labFlag: string | null, flag: Flag): boolean {
  const isCritical = flag.level === 'CRITICAL';
  switch (tidy(labFlag ?? '').toUpperCase()) {
    case '':
      return false;
    case 'N':
      return flag.level !== 'NORMAL';
    case 'H':
      return flag.direction !== 'HIGH';
    case 'L':
      return flag.direction !== 'LOW';
    case 'HH':
      return flag.direction !== 'HIGH' || !isCritical;
    case 'LL':
      return flag.direction !== 'LOW' || !isCritical;
    default:
      // We do not know this flag, but labs only mark results that are not normal.
      return flag.level === 'NORMAL';
  }
}

/** Lists what a doctor should know about a result that is safe to import. */
function collectNotes(
  values: SourceValues,
  test: TestDefinition,
  flag: Flag,
  collectedOn: string,
  context: AssessmentContext,
): NoteCode[] {
  const notes: NoteCode[] = [];
  if (labFlagDiffers(values.labFlag, flag)) notes.push('NOTE_LAB_FLAG_DIFFERS');
  if (/fasting/iu.test(test.range.name) && !/fasting/iu.test(values.testName ?? '')) {
    notes.push('NOTE_FASTING_NOT_STATED');
  }
  if (fullYearsBetween(collectedOn, toUkDate(context.now)) >= 1) notes.push('NOTE_OLD_RESULT');
  return notes;
}

/**
 * Checks one record against every rule that does not need other records.
 * If everything passes, it returns the result in the single format, already flagged.
 *
 * @param record - A record as read from the lab's file.
 * @param context - Clinical settings, the lab's habits and the current time.
 * @returns Every problem found, or a result that is safe to import.
 */
export function assessRecord(record: SourceRecord, context: AssessmentContext): Assessment {
  const problems = new ProblemList(record.problems);
  const { values, resultId } = record;
  if (!values) {
    return { problems: problems.items, mayBeCritical: false, patient: null, result: null };
  }

  if (!resultId) {
    problems.add(
      'RESULT_ID_MISSING',
      'resultId',
      'There is no result ID, so it cannot be tracked.',
    );
  }
  for (const [field, text] of Object.entries(record.fields ?? {})) {
    if (text && looksDamaged(text)) {
      problems.add('TEXT_DAMAGED', field, `The text "${text}" contains damaged characters.`);
    }
  }

  const patient = checkPatient(values, context, problems);
  const collected = checkCollected(values, context, problems);
  if (context.dateOrderSuspect) {
    for (const field of ['birthDate', 'collected'] as const) {
      if (isAmbiguousDate(values[field])) addDateOrderProblem(field, values[field], problems);
    }
  }
  if (patient && collected) {
    const age = fullYearsBetween(patient.birthDate, collected.date);
    if (collected.date < patient.birthDate) {
      problems.add(
        'DATE_BEFORE_BIRTH',
        'collected',
        'The sample is dated before the patient was born.',
      );
    } else if (age < 18) {
      problems.add(
        'PATIENT_UNDER_18',
        'birthDate',
        `The patient was ${age} when the sample was taken. The reference ranges are for adults only.`,
      );
    }
  }

  const test = findTest(values, context.config, problems);
  const unit = findUnit(values.unit, test, problems);
  const reading = readValue(values.value, context.profile.thousandsCommas);
  if (!reading.ok) problems.add(reading.code, 'value', reading.message);

  const mayBeCritical = couldBeCritical(reading, values, unit, test);
  const converted = reading.ok && unit ? reading.number.times(unit.factor) : null;
  const flag =
    test && unit && reading.ok && converted
      ? checkNumber(reading, converted, test, values, problems)
      : null;

  if (
    problems.items.length > 0 ||
    !(resultId && patient && collected && test && unit && reading.ok && converted && flag)
  ) {
    return { problems: problems.items, mayBeCritical, patient, result: null };
  }

  return {
    problems: [],
    mayBeCritical,
    patient,
    result: {
      schemaVersion: '1.0',
      source: {
        lab: context.profile.lab,
        resultId,
        reportId: values.reportId,
        rowNumber: record.rowNumber,
      },
      patient,
      test: { code: test.range.code, name: test.range.name },
      collected,
      value: {
        comparator: reading.comparator,
        number: converted.toFixed(),
        unit: test.range.unit,
      },
      original: {
        test: values.testCode ?? values.testName ?? '',
        value: values.value ?? '',
        unit: values.unit ?? '',
        collected: values.collected ?? '',
        labFlag: values.labFlag,
      },
      conversion: unit.rule ? { rule: unit.rule, factor: unit.factor.toFixed() } : null,
      flag: { ...flag, rangeVersion: context.config.rangeVersion },
      notes: collectNotes(values, test, flag, collected.date, context),
    },
  };
}
