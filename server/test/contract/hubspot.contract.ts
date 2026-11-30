/**
 * The CRM contract against HubSpot. Same assertions as the fake.
 *
 * SWITCHED OFF since 2026-11-30 (ADRs 0019 and 0021). This suite creates synthetic companies,
 * deals and notes. The only HubSpot account is the operator's standard one, and nothing
 * synthetic is ever written to it. The guard below refuses the demo environment before any
 * request is sent, so `pnpm test:contract` fails on purpose, whatever the token.
 *
 * Kept, not deleted: roadmap step 2 decides how HubSpot is held to the contract again.
 */
import { beforeAll } from 'vitest';
import { hubspotCrm } from '../../src/adapters/hubspot-crm.ts';
import { assertCrmMatchesEnvironment } from '../../src/environment.ts';
import { crmContract } from '../helpers/crm-contract.ts';

const crm = hubspotCrm(process.env.HUBSPOT_TOKEN ?? 'no-token');

beforeAll(async () => {
  // Synthetic data never goes to a CRM account: this throws without calling HubSpot.
  await assertCrmMatchesEnvironment({ environment: 'demo', pinnedAccountId: undefined }, crm);
});

crmContract('HubSpot', () => crm);
