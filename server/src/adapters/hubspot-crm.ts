import type { CrmAccountType } from '../environment.ts';
import { CrmError, type CompanyFields, type Crm, type CrmCompany, type CrmDeal, type CrmNote, type DealFields } from '../ports/crm.ts';

const API = 'https://api.hubapi.com';
/** Unique property that holds our account ID on companies and deals: the idempotency key. */
const ID_PROPERTY = 'gtm_account_id';
// HubSpot-defined association types.
const DEAL_TO_COMPANY = 341;
const NOTE_TO_DEAL = 214;

interface HubSpotObject {
  id: string;
  properties: Record<string, string | null>;
  associations?: Record<string, { results: { id: string }[] }>;
}

/**
 * The CRM port on HubSpot's REST API, with a service key. Scopes needed, and no others:
 * crm.objects.companies.read/write, crm.objects.deals.read/write, crm.objects.notes.read/write,
 * crm.schemas.companies.write, crm.schemas.deals.write.
 *
 * Status on 2026-11-30: the read paths were exercised against a live account. The write
 * paths have never run against HubSpot. Only the real environment builds this adapter
 * (ADR 0019); the first write is roadmap step 2.
 */
export function hubspotCrm(token: string): Crm & { getAccountType(): Promise<CrmAccountType> } {
  async function call<T>(method: string, path: string, body?: unknown): Promise<{ status: number; data: T }> {
    const response = await fetch(`${API}${path}`, {
      method,
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(15_000),
    });
    const data = (await response.json().catch(() => ({}))) as T;
    if (response.status === 403) {
      const message = (data as { message?: string }).message ?? '';
      throw new CrmError(`HubSpot refused ${method} ${path.split('?')[0]}: a scope is missing on the service key. ${message}`);
    }
    return { status: response.status, data };
  }

  const fail = (what: string, r: { status: number; data: unknown }) =>
    new CrmError(`HubSpot could not ${what} (HTTP ${r.status}): ${(r.data as { message?: string }).message ?? 'no detail'}`);

  let details: Promise<{ portalId: number; accountType: string }> | undefined;
  const accountDetails = () =>
    (details ??= call<{ portalId: number; accountType: string }>('GET', '/account-info/v3/details').then((r) => {
      if (r.status !== 200) throw fail('identify the account', r);
      return r.data;
    }));

  /** Creates the unique property on companies and deals the first time it is needed. */
  let propertiesReady: Promise<void> | undefined;
  const ensureProperties = () =>
    (propertiesReady ??= (async () => {
      for (const [object, group] of [['companies', 'companyinformation'], ['deals', 'dealinformation']] as const) {
        const existing = await call('GET', `/crm/v3/properties/${object}/${ID_PROPERTY}`);
        if (existing.status === 200) continue;
        const created = await call('POST', `/crm/v3/properties/${object}`, {
          name: ID_PROPERTY, label: 'gtm-memory account ID', groupName: group, type: 'string', fieldType: 'text', hasUniqueValue: true,
          description: 'Set by gtm-memory. Links this record to its account in the shared memory.',
        });
        if (created.status !== 201 && created.status !== 409) throw fail(`create the ${ID_PROPERTY} property on ${object}`, created);
      }
    })());

  const byOurId = (object: string, accountId: string, query: string) =>
    call<HubSpotObject>('GET', `/crm/v3/objects/${object}/${encodeURIComponent(accountId)}?idProperty=${ID_PROPERTY}&${query}`);

  const toCompany = (o: HubSpotObject): CrmCompany => ({
    id: o.id, name: o.properties.name ?? '', domain: o.properties.domain || null, phone: o.properties.phone || null, city: o.properties.city || null,
  });
  const toDeal = (o: HubSpotObject): CrmDeal => ({
    id: o.id,
    name: o.properties.dealname ?? '',
    amount: o.properties.amount ? Number(o.properties.amount) : null,
    stage: o.properties.dealstage ?? '',
    companyId: o.associations?.companies?.results[0]?.id ?? null,
  });

  async function findCompany(accountId: string): Promise<CrmCompany | null> {
    const r = await byOurId('companies', accountId, 'properties=name,domain,phone,city');
    // 404: no such record. 400: the unique property does not exist yet, so no record can.
    if (r.status === 404 || r.status === 400) return null;
    if (r.status !== 200) throw fail('read the company', r);
    return toCompany(r.data);
  }

  async function findDeal(accountId: string): Promise<CrmDeal | null> {
    const r = await byOurId('deals', accountId, 'properties=dealname,amount,dealstage&associations=companies');
    if (r.status === 404 || r.status === 400) return null;
    if (r.status !== 200) throw fail('read the deal', r);
    return toDeal(r.data);
  }

  const marker = (key: string) => `gtm-note: ${key}`;

  async function findDealNote(accountId: string, key: string): Promise<CrmNote | null> {
    const deal = await findDeal(accountId);
    if (!deal) return null;
    const linked = await call<{ results: { toObjectId: number }[] }>('GET', `/crm/v4/objects/deals/${deal.id}/associations/notes`);
    if (linked.status !== 200) throw fail('list the notes of the deal', linked);
    for (const { toObjectId } of linked.data.results ?? []) {
      const note = await call<HubSpotObject>('GET', `/crm/v3/objects/notes/${toObjectId}?properties=hs_note_body`);
      const body = note.data.properties?.hs_note_body ?? '';
      if (note.status === 200 && body.includes(marker(key))) return { id: note.data.id, body };
    }
    return null;
  }

  return {
    getAccountId: async () => String((await accountDetails()).portalId),
    async getAccountType() {
      const type = (await accountDetails()).accountType;
      return type === 'DEVELOPER_TEST' ? 'developer_test' : type === 'STANDARD' ? 'standard' : 'other';
    },
    findCompany,
    findDeal,
    findDealNote,

    async createCompany(accountId, fields: CompanyFields) {
      await ensureProperties();
      const existing = await findCompany(accountId);
      if (existing) return existing;
      const properties = Object.fromEntries(Object.entries({ ...fields, [ID_PROPERTY]: accountId }).filter(([, v]) => v !== null));
      const created = await call<HubSpotObject>('POST', '/crm/v3/objects/companies', { properties });
      // 409: another attempt created it between our read and our write. The unique property guarantees one record.
      if (created.status === 409) return (await findCompany(accountId))!;
      if (created.status !== 201) throw fail('create the company', created);
      return (await findCompany(accountId)) ?? toCompany(created.data);
    },

    async createDeal(accountId, fields: DealFields) {
      await ensureProperties();
      const existing = await findDeal(accountId);
      if (existing) return existing;
      const company = await findCompany(accountId);
      if (!company) throw new CrmError('This account has no company in the CRM yet. Create the company first.');

      const pipelines = await call<{ results: { id: string; stages: { id: string; displayOrder: number }[] }[] }>('GET', '/crm/v3/pipelines/deals');
      if (pipelines.status !== 200) throw fail('read the deal pipelines', pipelines);
      const pipeline = pipelines.data.results.find((p) => p.id === 'default') ?? pipelines.data.results[0]!;
      const firstStage = [...pipeline.stages].sort((a, b) => a.displayOrder - b.displayOrder)[0]!;

      const created = await call<HubSpotObject>('POST', '/crm/v3/objects/deals', {
        properties: {
          dealname: fields.name, pipeline: pipeline.id, dealstage: firstStage.id, [ID_PROPERTY]: accountId,
          ...(fields.amount === null ? {} : { amount: String(fields.amount) }),
        },
        associations: [{ to: { id: company.id }, types: [{ associationCategory: 'HUBSPOT_DEFINED', associationTypeId: DEAL_TO_COMPANY }] }],
      });
      if (created.status === 409) return (await findDeal(accountId))!;
      if (created.status !== 201) throw fail('create the deal', created);
      return (await findDeal(accountId)) ?? toDeal(created.data);
    },

    async addDealNote(accountId, note) {
      const existing = await findDealNote(accountId, note.key);
      if (existing) return existing;
      const deal = await findDeal(accountId);
      if (!deal) throw new CrmError('This account has no deal in the CRM yet. Create the deal first.');
      // Notes have no unique property: the key travels in the body and is looked up before writing.
      const body = `${note.body}\n${marker(note.key)}`.replaceAll('\n', '<br>');
      const created = await call<HubSpotObject>('POST', '/crm/v3/objects/notes', {
        properties: { hs_timestamp: new Date().toISOString(), hs_note_body: body },
        associations: [{ to: { id: deal.id }, types: [{ associationCategory: 'HUBSPOT_DEFINED', associationTypeId: NOTE_TO_DEAL }] }],
      });
      if (created.status !== 201) throw fail('add the note to the deal', created);
      return { id: created.data.id, body };
    },
  };
}
