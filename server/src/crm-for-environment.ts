import { hubspotCrm } from './adapters/hubspot-crm.ts';
import { assertCrmMatchesEnvironment, type CrmIdentity, type Environment } from './environment.ts';
import { fakeCrm, type Crm } from './ports/crm.ts';

export interface CrmChoice {
  crm: Crm;
  /** "simulated": writes go to an in-memory CRM and reach nothing. */
  crmMode: 'hubspot' | 'simulated';
}

/**
 * The CRM this process writes to (ADR 0019).
 *
 * The demo never talks to HubSpot: its CRM is simulated whatever the configuration holds, and
 * the HubSpot adapter is not even built. Synthetic data therefore cannot reach a real account
 * because of a token left in an env file.
 *
 * The real environment only writes to HubSpot, with a token checked against the pinned
 * account before anything else runs. Real data never goes to a pretend CRM: approvals there
 * would look done and reach nothing.
 */
export async function crmForEnvironment(
  config: { environment: Environment; hubspotToken: string | undefined; pinnedHubspotAccountId: string | undefined },
  build: (token: string) => Crm & CrmIdentity = hubspotCrm,
): Promise<CrmChoice> {
  if (config.environment === 'demo') return { crm: fakeCrm(), crmMode: 'simulated' };
  if (!config.hubspotToken) throw new Error('The real environment needs HUBSPOT_TOKEN and HUBSPOT_ACCOUNT_ID_REAL.');
  const hubspot = build(config.hubspotToken);
  await assertCrmMatchesEnvironment({ environment: 'real', pinnedAccountId: config.pinnedHubspotAccountId }, hubspot);
  return { crm: hubspot, crmMode: 'hubspot' };
}
