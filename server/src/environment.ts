import type pg from 'pg';

export type Environment = 'demo' | 'real';

/**
 * Thrown when something from one environment is about to touch the other. At start-up it is
 * never caught: the process stops. On a request, the API answers 409 with its message.
 */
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

export type CrmAccountType = 'developer_test' | 'standard' | 'other';

export interface CrmIdentity {
  getAccountId(): Promise<string>;
  /** Kind of CRM account, when the CRM can tell. */
  getAccountType?(): Promise<CrmAccountType>;
}

/**
 * Only the real environment talks to a CRM, and its token must belong to the account pinned
 * for it, of the standard kind. A pinned ID alone is not enough, since a human can pin the
 * wrong one. The demo is refused outright: synthetic data never goes to a CRM account, of
 * any kind (ADR 0019).
 */
export async function assertCrmMatchesEnvironment(
  expected: { environment: Environment; pinnedAccountId: string | undefined },
  crm: CrmIdentity,
): Promise<void> {
  if (expected.environment === 'demo') {
    throw new EnvironmentMismatchError(
      'The demo environment never talks to HubSpot: it writes synthetic data, and its CRM is simulated. ' +
        'Remove HUBSPOT_TOKEN from the demo configuration.',
    );
  }
  if (!expected.pinnedAccountId) {
    throw new EnvironmentMismatchError(
      'A HubSpot token is set but HUBSPOT_ACCOUNT_ID_REAL is not. Set it to the account ID the real environment may write to.',
    );
  }
  const actual = await crm.getAccountId();
  if (actual !== expected.pinnedAccountId) {
    throw new EnvironmentMismatchError(
      `The HubSpot token belongs to account ${actual}, but HUBSPOT_ACCOUNT_ID_REAL pins ${expected.pinnedAccountId}. ` +
        'Refusing to start: the real environment must never write to another account.',
    );
  }
  const type = await crm.getAccountType?.();
  if (type !== undefined && type !== 'standard') {
    throw new EnvironmentMismatchError(
      `HubSpot account ${actual} is a ${type.replace('_', ' ')} account. The real environment only accepts a standard account.`,
    );
  }
}

/**
 * A synthetic account is never written to the real CRM, whoever approved it. Second line of
 * defence behind the separate databases: it holds even if a synthetic row ends up in the real one.
 */
export function assertNotSyntheticInReal(environment: Environment, account: { synthetic: boolean; name: string }): void {
  if (environment === 'real' && account.synthetic) {
    throw new EnvironmentMismatchError(
      `"${account.name}" is a synthetic account. Nothing synthetic is written to the real CRM. Nothing was sent.`,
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
