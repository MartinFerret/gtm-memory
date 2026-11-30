export interface CrmCompany {
  id: string;
  name: string;
  domain: string | null;
  phone: string | null;
  city: string | null;
}

export interface CrmDeal {
  id: string;
  name: string;
  amount: number | null;
  stage: string;
  companyId: string | null;
}

export interface CrmNote {
  id: string;
  body: string;
}

export type CompanyFields = Pick<CrmCompany, 'name' | 'domain' | 'phone' | 'city'>;
export type DealFields = Pick<CrmDeal, 'name' | 'amount'>;

/**
 * Port to the CRM. Records are addressed by our own account ID, stored on the CRM record as
 * a unique property: the workflows never handle CRM identifiers, and writing the same record
 * twice gives one record.
 */
export interface Crm {
  /** The CRM account this token belongs to. Checked against the pinned ID at start-up. */
  getAccountId(): Promise<string>;
  findCompany(accountId: string): Promise<CrmCompany | null>;
  findDeal(accountId: string): Promise<CrmDeal | null>;
  /** Creates the company for this account, or returns the one that already exists. */
  createCompany(accountId: string, fields: CompanyFields): Promise<CrmCompany>;
  /** Creates the deal for this account in the first stage of the default pipeline, linked to its company. */
  createDeal(accountId: string, fields: DealFields): Promise<CrmDeal>;
  /** Adds a note to the account's deal. `key` makes it idempotent: the same key gives the same note. */
  addDealNote(accountId: string, note: { key: string; body: string }): Promise<CrmNote>;
  findDealNote(accountId: string, key: string): Promise<CrmNote | null>;
}

export class CrmError extends Error {
  override name = 'CrmError';
}

/**
 * In-memory CRM for tests and for the demo, which never talks to HubSpot. Kept honest by the
 * contract suite, which runs the same assertions against it and against HubSpot.
 */
export function fakeCrm(options: { accountId?: string } = {}) {
  const companies = new Map<string, CrmCompany>();
  const deals = new Map<string, CrmDeal>();
  const notes = new Map<string, CrmNote>();
  let writes = 0;
  let next = 1;
  /** Tests can make the next write fail, or make the CRM silently drop a field. */
  const faults = { failNextWrite: false, dropAmount: false, loseNextAnswer: false };

  const write = () => {
    writes += 1;
    if (faults.failNextWrite) {
      faults.failNextWrite = false;
      throw new CrmError('The CRM did not answer in time.');
    }
  };
  /** The write went through, but its answer never came back: the worst case for a retry. */
  const answer = <T>(value: T): T => {
    if (faults.loseNextAnswer) {
      faults.loseNextAnswer = false;
      throw new CrmError('The CRM did not answer in time.');
    }
    return value;
  };

  const crm: Crm = {
    getAccountId: async () => options.accountId ?? 'fake-crm-account',
    findCompany: async (accountId) => companies.get(accountId) ?? null,
    findDeal: async (accountId) => deals.get(accountId) ?? null,
    async createCompany(accountId, fields) {
      write();
      const existing = companies.get(accountId);
      if (existing) return existing;
      const company = { id: `company-${next++}`, ...fields };
      companies.set(accountId, company);
      return answer(company);
    },
    async createDeal(accountId, fields) {
      write();
      const existing = deals.get(accountId);
      if (existing) return existing;
      const company = companies.get(accountId);
      if (!company) throw new CrmError('This account has no company in the CRM yet. Create the company first.');
      const deal = { id: `deal-${next++}`, name: fields.name, amount: faults.dropAmount ? null : fields.amount, stage: 'first', companyId: company.id };
      deals.set(accountId, deal);
      return answer(deal);
    },
    async addDealNote(accountId, note) {
      write();
      if (!deals.has(accountId)) throw new CrmError('This account has no deal in the CRM yet. Create the deal first.');
      const id = `${accountId}:${note.key}`;
      const existing = notes.get(id);
      if (existing) return existing;
      const created = { id: `note-${next++}`, body: note.body };
      notes.set(id, created);
      return answer(created);
    },
    findDealNote: async (accountId, key) => notes.get(`${accountId}:${key}`) ?? null,
  };
  return Object.assign(crm, {
    companies,
    deals,
    notes,
    faults,
    /** Number of write calls received, successful or not. */
    writeCount: () => writes,
  });
}
