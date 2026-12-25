import { readFileSync } from 'node:fs';
import { z } from 'zod';

const secret = z
  .string()
  .min(32, 'must be at least 32 characters. Run "npm run setup:env" to create strong values')
  .refine((value) => value !== 'GENERATE');
const flag = z.enum(['true', 'false']).transform((value) => value === 'true');

const baseSchema = z.object({
  APP_ENV: z.enum(['demo', 'production']),
  DB_HOST: z.string().min(1).default('localhost'),
  DB_PORT: z.coerce.number().int().positive().default(5432),
  DB_NAME: z.string().min(1).default('lab_results'),
});

const apiSchema = baseSchema
  .extend({
    // Only this computer by default. Docker opens it to its own private network.
    API_HOST: z.string().min(1).default('127.0.0.1'),
    API_PORT: z.coerce.number().int().positive().default(4000),
    WEB_ORIGIN: z.url(),
    APP_DB_PASSWORD: secret,
    MFA_ENCRYPTION_KEY: secret,
    MFA_REQUIRED: flag.default(true),
    SESSION_IDLE_MINUTES: z.coerce.number().int().min(1).max(60).default(15),
    SESSION_MAX_HOURS: z.coerce.number().int().min(1).max(12).default(8),
  })
  .refine((value) => value.APP_ENV !== 'production' || value.MFA_REQUIRED, {
    path: ['MFA_REQUIRED'],
    message: 'must be true in production',
  })
  .refine((value) => value.APP_ENV !== 'production' || value.WEB_ORIGIN.startsWith('https://'), {
    path: ['WEB_ORIGIN'],
    message: 'must start with https:// in production',
  });

const setupSchema = baseSchema.extend({
  OWNER_DB_PASSWORD: secret,
  APP_DB_PASSWORD: secret,
  DEMO_DOCTOR_PASSWORD: z.string().min(15).optional(),
  DEMO_LAB_PASSWORD: z.string().min(15).optional(),
});

/** Settings for the running API. */
export type ApiSettings = z.infer<typeof apiSchema>;

/** Settings for the setup and administration commands. */
export type SetupSettings = z.infer<typeof setupSchema>;

/** Injection token for {@link ApiSettings}. */
export const API_SETTINGS = Symbol('API_SETTINGS');

/**
 * Replaces NAME_FILE settings with the content of the file they point to.
 * Files are safer than environment variables, which can appear in logs and crash reports.
 */
function readSecretFiles(env: NodeJS.ProcessEnv): Record<string, string | undefined> {
  // A blank setting means the same as a missing one.
  const values: Record<string, string | undefined> = Object.fromEntries(
    Object.entries(env).filter(([, value]) => value !== ''),
  );
  for (const [name, path] of Object.entries(env)) {
    if (name.endsWith('_FILE') && path) {
      values[name.slice(0, -'_FILE'.length)] = readFileSync(path, 'utf8').trim();
    }
  }
  return values;
}

function parse<T>(schema: z.ZodType<T>, env: NodeJS.ProcessEnv): T {
  const result = schema.safeParse(readSecretFiles(env));
  if (result.success) return result.data;
  // Only names and rules are shown. Printing a value could reveal a secret.
  const problems = result.error.issues.map(
    (issue) => `- ${issue.path.join('.')}: ${issue.message}`,
  );
  throw new Error(
    `The portal cannot start because some settings are wrong:\n${problems.join('\n')}`,
  );
}

/**
 * Reads and checks the settings for the running API.
 *
 * @param env - Environment variables.
 * @returns Checked settings.
 * @throws Error listing every missing or unsafe setting, without showing any value.
 */
export function loadApiSettings(env: NodeJS.ProcessEnv): ApiSettings {
  return parse(apiSchema, env);
}

/**
 * Reads and checks the settings for the setup and administration commands.
 *
 * @param env - Environment variables.
 * @returns Checked settings.
 * @throws Error listing every missing or unsafe setting, without showing any value.
 */
export function loadSetupSettings(env: NodeJS.ProcessEnv): SetupSettings {
  return parse(setupSchema, env);
}
