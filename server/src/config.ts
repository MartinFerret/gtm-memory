import { z } from 'zod';

const schema = z.object({
  GTM_ENV: z.enum(['demo', 'real']),
  DATABASE_URL: z.string().min(1),
  PORT: z.coerce.number().int().default(8787),
  /** OTLP/HTTP endpoint for traces, e.g. Phoenix at http://localhost:6006/v1/traces. Unset: no export. */
  OTLP_TRACES_URL: z.string().url().optional(),
  HUBSPOT_TOKEN: z.string().min(1).optional(),
  HUBSPOT_ACCOUNT_ID_DEMO: z.string().min(1).optional(),
  HUBSPOT_ACCOUNT_ID_REAL: z.string().min(1).optional(),
  /** Directory of the built UI. Unset: API only. */
  WEB_DIST: z.string().min(1).optional(),
});

export type Config = ReturnType<typeof loadConfig>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env) {
  const parsed = schema.safeParse(env);
  if (!parsed.success) {
    // Names only: a value could be a secret.
    const names = parsed.error.issues.map((i) => i.path.join('.')).join(', ');
    throw new Error(`Invalid or missing configuration: ${names}. See .env.example.`);
  }
  const e = parsed.data;
  return {
    environment: e.GTM_ENV,
    databaseUrl: e.DATABASE_URL,
    port: e.PORT,
    otlpTracesUrl: e.OTLP_TRACES_URL,
    hubspotToken: e.HUBSPOT_TOKEN,
    pinnedHubspotAccountId: e.GTM_ENV === 'demo' ? e.HUBSPOT_ACCOUNT_ID_DEMO : e.HUBSPOT_ACCOUNT_ID_REAL,
    webDist: e.WEB_DIST,
  };
}
