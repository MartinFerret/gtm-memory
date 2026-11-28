/**
 * The CRM contract against a HubSpot developer test account. Same assertions as the fake.
 *
 *   pnpm test:contract
 *
 * Creates a few synthetic companies, deals and notes under random account IDs. It refuses to
 * run against anything but a developer test account.
 */
import { beforeAll } from 'vitest';
import { hubspotCrm } from '../../src/adapters/hubspot-crm.ts';
import { assertCrmMatchesEnvironment } from '../../src/environment.ts';
import { crmContract } from '../helpers/crm-contract.ts';

const token = process.env.HUBSPOT_TOKEN;
if (!token) throw new Error('The HubSpot contract needs HUBSPOT_TOKEN and HUBSPOT_ACCOUNT_ID_DEMO in .env.');
const crm = hubspotCrm(token);

beforeAll(async () => {
  // Same guard as the server: synthetic data only ever goes to a developer test account.
  await assertCrmMatchesEnvironment({ environment: 'demo', pinnedAccountId: process.env.HUBSPOT_ACCOUNT_ID_DEMO }, crm);
});

crmContract('HubSpot developer test account', () => crm);
