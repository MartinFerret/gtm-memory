import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import {
  assertCrmMatchesEnvironment,
  assertDatabaseMatchesEnvironment,
  assertSyntheticOnly,
  EnvironmentMismatchError,
} from '../src/environment.ts';
import { createTestDb, type TestDb } from './helpers/test-db.ts';

let db: TestDb;
beforeAll(async () => {
  db = await createTestDb();
});
afterAll(() => db.dispose());

describe('a database belongs to one environment for good', () => {
  test('the first start claims it, the same environment starts again, the other one is refused', async () => {
    await assertDatabaseMatchesEnvironment(db.pool, 'demo');
    await assertDatabaseMatchesEnvironment(db.pool, 'demo');
    await expect(assertDatabaseMatchesEnvironment(db.pool, 'real')).rejects.toThrow(
      EnvironmentMismatchError,
    );
  });
});

describe('the CRM token must belong to the account pinned for the environment', () => {
  const crm = (accountId: string, type?: 'developer_test' | 'standard') => ({
    getAccountId: async () => accountId,
    ...(type ? { getAccountType: async () => type } : {}),
  });

  test('a matching account starts', async () => {
    await expect(
      assertCrmMatchesEnvironment({ environment: 'demo', pinnedAccountId: '111' }, crm('111')),
    ).resolves.toBeUndefined();
  });

  test('the real account under the demo environment is refused', async () => {
    await expect(
      assertCrmMatchesEnvironment({ environment: 'demo', pinnedAccountId: '111' }, crm('999')),
    ).rejects.toThrow(EnvironmentMismatchError);
  });

  test('synthetic data never goes to a standard account, even when its ID was pinned on purpose', async () => {
    await expect(
      assertCrmMatchesEnvironment({ environment: 'demo', pinnedAccountId: '111' }, crm('111', 'standard')),
    ).rejects.toThrow(/only accepts a developer test account/);
    await expect(
      assertCrmMatchesEnvironment({ environment: 'demo', pinnedAccountId: '111' }, crm('111', 'developer_test')),
    ).resolves.toBeUndefined();
  });

  test('real data never goes to a test account', async () => {
    await expect(
      assertCrmMatchesEnvironment({ environment: 'real', pinnedAccountId: '111' }, crm('111', 'developer_test')),
    ).rejects.toThrow(/only accepts a standard account/);
  });

  test('a token with no pinned account ID is refused', async () => {
    await expect(
      assertCrmMatchesEnvironment({ environment: 'real', pinnedAccountId: undefined }, crm('999')),
    ).rejects.toThrow(/HUBSPOT_ACCOUNT_ID_REAL/);
  });
});

describe('seeds and evals never run on real data', () => {
  test('allowed in demo, refused in real', () => {
    expect(() => assertSyntheticOnly('demo', 'seed')).not.toThrow();
    expect(() => assertSyntheticOnly('real', 'seed')).toThrow(EnvironmentMismatchError);
  });
});
