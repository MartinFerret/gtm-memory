import type pg from 'pg';

export type Environment = 'demo' | 'real';

/** Thrown when something from one environment is about to touch the other. Never caught: the process stops. */
export class EnvironmentMismatchError extends Error {
  override name = 'EnvironmentMismatchError';
}

/** The first start claims the database for its environment. Any later start under the other one is refused. */
export async function assertDatabaseMatchesEnvironment(
  db: pg.Pool,
  environment: Environment,
): Promise<void> {
  await db.query(
    'insert into environment_marker (environment) values ($1) on conflict (singleton) do nothing',
    [environment],
  );
  const { rows } = await db.query<{ environment: Environment }>(
    'select environment from environment_marker',
  );
  const claimed = rows[0]?.environment;
  if (claimed !== environment) {
    throw new EnvironmentMismatchError(
      `This database belongs to the "${claimed}" environment but GTM_ENV is "${environment}". ` +
        `Point DATABASE_URL at the ${environment} database.`,
    );
  }
}

export interface CrmIdentity {
  getAccountId(): Promise<string>;
}

/** The CRM token must belong to the account pinned for this environment. */
export async function assertCrmMatchesEnvironment(
  expected: { environment: Environment; pinnedAccountId: string | undefined },
  crm: CrmIdentity,
): Promise<void> {
  const variable = `HUBSPOT_ACCOUNT_ID_${expected.environment.toUpperCase()}`;
  if (!expected.pinnedAccountId) {
    throw new EnvironmentMismatchError(
      `A HubSpot token is set but ${variable} is not. Set it to the account ID this environment may write to.`,
    );
  }
  const actual = await crm.getAccountId();
  if (actual !== expected.pinnedAccountId) {
    throw new EnvironmentMismatchError(
      `The HubSpot token belongs to account ${actual}, but ${variable} pins ${expected.pinnedAccountId}. ` +
        `Refusing to start: the ${expected.environment} environment must never write to another account.`,
    );
  }
}

/** Seeds and evals create synthetic data. They must never run where real data lives. */
export function assertSyntheticOnly(environment: Environment, what: string): void {
  if (environment !== 'demo') {
    throw new EnvironmentMismatchError(
      `"${what}" writes synthetic data and only runs with GTM_ENV=demo (current: ${environment}).`,
    );
  }
}
