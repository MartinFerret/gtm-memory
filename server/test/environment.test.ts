import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { crmForEnvironment } from '../src/crm-for-environment.ts';
import {
  assertCrmMatchesEnvironment,
  assertDatabaseMatchesEnvironment,
  assertNotSyntheticInReal,
  assertSyntheticOnly,
  EnvironmentMismatchError,
} from '../src/environment.ts';
import { fakeCrm } from '../src/ports/crm.ts';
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

describe('only the real environment talks to a CRM, and only to its pinned standard account', () => {
  const crm = (accountId: string, type?: 'developer_test' | 'standard') => ({
    getAccountId: async () => accountId,
    ...(type ? { getAccountType: async () => type } : {}),
  });

  test('the pinned standard account starts', async () => {
    await expect(
      assertCrmMatchesEnvironment({ environment: 'real', pinnedAccountId: '111' }, crm('111', 'standard')),
    ).resolves.toBeUndefined();
  });

  test('another account than the pinned one is refused', async () => {
    await expect(
      assertCrmMatchesEnvironment({ environment: 'real', pinnedAccountId: '111' }, crm('999', 'standard')),
    ).rejects.toThrow(EnvironmentMismatchError);
  });

  test('the demo is refused whatever the account: synthetic data never goes to a CRM account', async () => {
    for (const type of ['standard', 'developer_test'] as const) {
      await expect(
        assertCrmMatchesEnvironment({ environment: 'demo', pinnedAccountId: '111' }, crm('111', type)),
      ).rejects.toThrow(/never talks to HubSpot/);
    }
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

describe('the demo never builds the HubSpot adapter', () => {
  const never = () => {
    throw new Error('the HubSpot adapter must not be built');
  };

  test('with a token and an account ID left in the configuration, the demo still gets a simulated CRM', async () => {
    const choice = await crmForEnvironment({ environment: 'demo', hubspotToken: 'pat-left-behind', pinnedHubspotAccountId: '111' }, never);
    expect(choice.crmMode).toBe('simulated');
    expect(await choice.crm.getAccountId()).toBe('fake-crm-account');
  });

  test('the real environment refuses to start without a token: real data never goes to a pretend CRM', async () => {
    await expect(crmForEnvironment({ environment: 'real', hubspotToken: undefined, pinnedHubspotAccountId: '111' }, never)).rejects.toThrow(
      /HUBSPOT_TOKEN/,
    );
  });

  test('the real environment builds the adapter and checks it against the pinned account before using it', async () => {
    const built: string[] = [];
    const build = (accountId: string) => (token: string) => {
      built.push(token);
      return Object.assign(fakeCrm({ accountId }), { getAccountType: async () => 'standard' as const });
    };
    const choice = await crmForEnvironment({ environment: 'real', hubspotToken: 't', pinnedHubspotAccountId: '111' }, build('111'));
    expect(choice.crmMode).toBe('hubspot');
    expect(built).toEqual(['t']);
    await expect(crmForEnvironment({ environment: 'real', hubspotToken: 't', pinnedHubspotAccountId: '111' }, build('999'))).rejects.toThrow(
      EnvironmentMismatchError,
    );
  });
});

describe('nothing synthetic is written to the real CRM', () => {
  test('a synthetic account is refused in real, a real account passes, and the demo accepts its synthetic accounts', () => {
    expect(() => assertNotSyntheticInReal('real', { synthetic: true, name: 'Boulangerie (synthétique)' })).toThrow(/synthetic account/);
    expect(() => assertNotSyntheticInReal('real', { synthetic: false, name: 'x' })).not.toThrow();
    expect(() => assertNotSyntheticInReal('demo', { synthetic: true, name: 'x' })).not.toThrow();
  });
});

describe('seeds and evals never run on real data', () => {
  test('allowed in demo, refused in real', () => {
    expect(() => assertSyntheticOnly('demo', 'seed')).not.toThrow();
    expect(() => assertSyntheticOnly('real', 'seed')).toThrow(EnvironmentMismatchError);
  });
});
