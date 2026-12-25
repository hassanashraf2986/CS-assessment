import { Decimal } from 'decimal.js';
import { z } from 'zod';
import { toLookupKey } from './text.js';

/** A lower and upper limit. Null means there is no limit on that side. */
export interface Limits {
  low: Decimal | null;
  high: Decimal | null;
}

/** The normal and critical limits for one test. */
export interface ReferenceRange {
  code: string;
  name: string;
  unit: string;
  normal: Limits;
  critical: Limits;
}

/** A unit we accept for a test, and how to convert it. */
export interface AcceptedUnit {
  factor: Decimal;
  /** Name of the conversion, or null when the unit is already the final one. */
  rule: string | null;
}

/** Everything the clinical rules need to know about one test. */
export interface TestDefinition {
  range: ReferenceRange;
  units: Map<string, AcceptedUnit>;
  plausible: { low: Decimal; high: Decimal };
}

/** All clinical settings, checked and ready to use. */
export interface ClinicalConfig {
  rangeVersion: string;
  byCode: Map<string, TestDefinition>;
  /** Finds a test code from any accepted name. */
  codeByName: Map<string, string>;
}

const limit = z.number().nonnegative().nullable();
const rangesSchema = z.object({
  version: z.string().min(1),
  tests: z
    .array(
      z.object({
        test_code: z.string().min(1),
        test_name: z.string().min(1),
        unit: z.string().min(1),
        normal: z.object({ low: limit, high: limit }),
        critical: z.object({ low: limit, high: limit }),
      }),
    )
    .min(1),
});
const testsSchema = z.object({
  tests: z.array(
    z.object({
      code: z.string().min(1),
      names: z.array(z.string().min(1)),
      units: z
        .array(
          z.object({
            names: z.array(z.string().min(1)).min(1),
            factor: z.string().regex(/^\d+(\.\d+)?$/u),
            rule: z.string().nullable(),
          }),
        )
        .min(1),
    }),
  ),
});
const limitsSchema = z.object({
  limits: z.record(z.string(), z.object({ low: z.number(), high: z.number() })),
});

const toDecimal = (value: number | null): Decimal | null =>
  value === null ? null : new Decimal(value);

/** Fails if the limits are not in the order critical low, normal low, normal high, critical high. */
function assertInOrder(range: ReferenceRange): void {
  const limits = [range.critical.low, range.normal.low, range.normal.high, range.critical.high];
  const present = limits.filter((value) => value !== null);
  if (present.some((value, index) => index > 0 && value.lte(present[index - 1] ?? value))) {
    throw new Error(`Reference range for ${range.code} has limits in the wrong order.`);
  }
}

/**
 * Checks the three clinical settings files against each other and prepares them for use.
 * The portal must not start with incomplete or contradictory clinical settings.
 *
 * @param ranges - Parsed content of reference_ranges.json.
 * @param tests - Parsed content of tests.json.
 * @param limits - Parsed content of plausible_limits.json.
 * @returns Settings that are safe to use.
 * @throws Error if anything is missing, repeated or inconsistent.
 */
export function buildClinicalConfig(
  ranges: unknown,
  tests: unknown,
  limits: unknown,
): ClinicalConfig {
  const rangeFile = rangesSchema.parse(ranges);
  const testFile = testsSchema.parse(tests);
  const limitFile = limitsSchema.parse(limits);
  const byCode = new Map<string, TestDefinition>();
  const codeByName = new Map<string, string>();

  for (const entry of rangeFile.tests) {
    const range: ReferenceRange = {
      code: entry.test_code,
      name: entry.test_name,
      unit: entry.unit,
      normal: { low: toDecimal(entry.normal.low), high: toDecimal(entry.normal.high) },
      critical: { low: toDecimal(entry.critical.low), high: toDecimal(entry.critical.high) },
    };
    assertInOrder(range);

    const settings = testFile.tests.find((test) => test.code === range.code);
    const plausible = limitFile.limits[range.code];
    if (!settings || !plausible) {
      throw new Error(`Test ${range.code} is missing from tests.json or plausible_limits.json.`);
    }
    if (byCode.has(range.code)) throw new Error(`Test ${range.code} has two reference ranges.`);

    const units = new Map<string, AcceptedUnit>();
    for (const unit of settings.units) {
      for (const name of unit.names) {
        units.set(toLookupKey(name), { factor: new Decimal(unit.factor), rule: unit.rule });
      }
    }
    if (units.get(toLookupKey(range.unit))?.rule !== null) {
      throw new Error(`Test ${range.code} must accept its own unit ${range.unit} unchanged.`);
    }

    for (const name of [range.code, range.name, ...settings.names]) {
      const owner = codeByName.get(toLookupKey(name));
      if (owner !== undefined && owner !== range.code) {
        throw new Error(`The name "${name}" is used by both ${owner} and ${range.code}.`);
      }
      codeByName.set(toLookupKey(name), range.code);
    }
    byCode.set(range.code, {
      range,
      units,
      plausible: { low: new Decimal(plausible.low), high: new Decimal(plausible.high) },
    });
  }
  return { rangeVersion: rangeFile.version, byCode, codeByName };
}
