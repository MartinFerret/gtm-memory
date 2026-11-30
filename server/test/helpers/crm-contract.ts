import { randomUUID } from 'node:crypto';
import { describe, expect, test } from 'vitest';
import type { Crm } from '../../src/ports/crm.ts';

/**
 * What every CRM adapter must do. Runs against the fake on every push. The run against
 * HubSpot is switched off: it writes synthetic records and no account may hold them (ADR 0021).
 * Account IDs are random: the suite can run again and again on the same CRM.
 */
export function crmContract(name: string, makeCrm: () => Crm | Promise<Crm>) {
  describe(`CRM contract: ${name}`, () => {
    const company = { name: 'Entreprise synthétique (test de contrat)', domain: null, phone: '+33199001234', city: 'Testville' };

    test('the token knows which account it belongs to', async () => {
      const crm = await makeCrm();
      expect(await crm.getAccountId()).toMatch(/\S/);
    });

    test('an unknown account has no company and no deal', async () => {
      const crm = await makeCrm();
      const id = randomUUID();
      expect(await crm.findCompany(id)).toBeNull();
      expect(await crm.findDeal(id)).toBeNull();
    });

    test('a created company can be read back by our account ID, with what was written', async () => {
      const crm = await makeCrm();
      const id = randomUUID();
      const created = await crm.createCompany(id, company);
      expect(await crm.findCompany(id)).toEqual({ id: created.id, ...company });
    });

    test('creating the same company twice gives one company', async () => {
      const crm = await makeCrm();
      const id = randomUUID();
      const first = await crm.createCompany(id, company);
      const second = await crm.createCompany(id, company);
      expect(second.id).toBe(first.id);
    });

    test('a deal is linked to its company, keeps its amount, and is created once', async () => {
      const crm = await makeCrm();
      const id = randomUUID();
      const { id: companyId } = await crm.createCompany(id, company);
      const first = await crm.createDeal(id, { name: 'Affaire synthétique', amount: 1500 });
      const second = await crm.createDeal(id, { name: 'Affaire synthétique', amount: 1500 });

      expect(second.id).toBe(first.id);
      expect(await crm.findDeal(id)).toMatchObject({ id: first.id, name: 'Affaire synthétique', amount: 1500, companyId });
      expect(first.stage).toMatch(/\S/);
    });

    test('a deal cannot be created before its company, and the error says what to do', async () => {
      const crm = await makeCrm();
      await expect(crm.createDeal(randomUUID(), { name: 'x', amount: null })).rejects.toThrow(/company first/i);
    });

    test('a note on the deal is written once per key and can be read back', async () => {
      const crm = await makeCrm();
      const id = randomUUID();
      await crm.createCompany(id, company);
      await crm.createDeal(id, { name: 'Affaire synthétique', amount: null });
      const first = await crm.addDealNote(id, { key: 'k1', body: 'Note synthétique\ngtm-trace: abc' });
      const second = await crm.addDealNote(id, { key: 'k1', body: 'Note synthétique\ngtm-trace: abc' });

      expect(second.id).toBe(first.id);
      expect((await crm.findDealNote(id, 'k1'))?.body).toContain('gtm-trace: abc');
      expect(await crm.findDealNote(id, 'other')).toBeNull();
    });
  });
}
