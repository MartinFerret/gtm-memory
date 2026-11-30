import { createHash } from 'node:crypto';
import { parsePhoneNumberFromString, type CountryCode } from 'libphonenumber-js';
import { getDomain } from 'tldts';

export type KeyKind = 'place_id' | 'domain' | 'phone';
export interface IdentityKey {
  kind: KeyKind;
  value: string;
}

/**
 * Domains that many unrelated businesses share. Using one as an identity key would merge
 * every bakery with a Facebook page into one account.
 */
const sharedDomains = new Set([
  // Mailbox providers
  'gmail.com', 'googlemail.com', 'outlook.com', 'outlook.fr', 'hotmail.com', 'hotmail.fr', 'live.fr',
  'live.com', 'yahoo.com', 'yahoo.fr', 'icloud.com', 'me.com', 'orange.fr', 'wanadoo.fr', 'free.fr',
  'sfr.fr', 'neuf.fr', 'laposte.net', 'bbox.fr', 'gmx.fr', 'gmx.com', 'proton.me', 'protonmail.com',
  // Social networks, directories and site builders that host a page, not a site
  'facebook.com', 'fb.com', 'instagram.com', 'linkedin.com', 'tiktok.com', 'x.com', 'twitter.com',
  'youtube.com', 'google.com', 'goo.gl', 'linktr.ee', 'pagesjaunes.fr', 'tripadvisor.fr',
  'tripadvisor.com', 'thefork.fr', 'lafourchette.com', 'planity.com', 'doctolib.fr', 'booking.com',
  'wixsite.com', 'business.site', 'sites.google.com', 'wordpress.com', 'jimdofree.com',
  // Stand-ins under the reserved .example domain (RFC 2606), so synthetic fixtures and tests can show
  // a shared mailbox or a hosted page without naming a real one. They resolve nowhere.
  'webmail.example', 'social.example',
]);

function ownDomain(urlOrEmail: string | undefined): string | undefined {
  if (!urlOrEmail) return undefined;
  const host = urlOrEmail.includes('@') ? urlOrEmail.slice(urlOrEmail.lastIndexOf('@') + 1) : urlOrEmail;
  const domain = getDomain(host.trim().toLowerCase());
  if (!domain || sharedDomains.has(domain)) return undefined;
  return domain;
}

function e164(phone: string | undefined, country: string | undefined): string | undefined {
  if (!phone) return undefined;
  const parsed = parsePhoneNumberFromString(phone, (country?.toUpperCase() ?? 'FR') as CountryCode);
  return parsed?.isPossible() ? parsed.number : undefined;
}

/** Identity keys of a lead, in priority order: place ID, then own domain, then phone. */
export function identityKeys(lead: {
  placeId: string;
  website?: string | undefined;
  emails?: string[] | undefined;
  phone?: string | undefined;
  countryCode?: string | undefined;
}): IdentityKey[] {
  const keys: IdentityKey[] = [{ kind: 'place_id', value: lead.placeId }];
  const domains = new Set(
    [ownDomain(lead.website), ...(lead.emails ?? []).map(ownDomain)].filter((d) => d !== undefined),
  );
  for (const value of domains) keys.push({ kind: 'domain', value });
  const phone = e164(lead.phone, lead.countryCode);
  if (phone) keys.push({ kind: 'phone', value: phone });
  return keys;
}

/** Share of accounts the system never acts on. */
export const HOLDOUT_SHARE = 0.2;
const ARM_SALT = 'gtm-memory/arm/v1';

/** Deterministic: the same first key always gives the same arm, on any machine. */
export function assignArm(firstKey: IdentityKey): 'treatment' | 'holdout' {
  const digest = createHash('sha256').update(`${ARM_SALT}:${firstKey.kind}:${firstKey.value}`).digest();
  return digest.readUInt32BE(0) / 2 ** 32 < HOLDOUT_SHARE ? 'holdout' : 'treatment';
}
