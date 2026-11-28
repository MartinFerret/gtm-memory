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

/**
 * Port to the CRM. Records are addressed by our own account ID, stored on the CRM record as
 * a unique property: the workflows never handle CRM identifiers.
 */
export interface Crm {
  /** The CRM account this token belongs to. Checked against the pinned ID at start-up. */
  getAccountId(): Promise<string>;
  findCompany(accountId: string): Promise<CrmCompany | null>;
  findDeal(accountId: string): Promise<CrmDeal | null>;
}

/** In-memory CRM for tests and the demo. Kept honest by the contract tests against HubSpot. */
export function fakeCrm(options: { accountId?: string } = {}) {
  const companies = new Map<string, CrmCompany>();
  const deals = new Map<string, CrmDeal>();
  const crm: Crm = {
    getAccountId: async () => options.accountId ?? 'fake-crm-account',
    findCompany: async (accountId) => companies.get(accountId) ?? null,
    findDeal: async (accountId) => deals.get(accountId) ?? null,
  };
  return Object.assign(crm, { companies, deals });
}
