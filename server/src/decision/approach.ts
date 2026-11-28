import type pg from 'pg';
import type { FactRow } from '../memory/facts.ts';

export interface Approach {
  id: string;
  segment: string;
  angle: string;
  channel: string;
  applies_to: { sectorIncludes?: string[]; hasWebsite?: boolean };
}

const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** The first active approach whose segment covers an account with these facts, if any. */
export async function matchApproach(db: Pick<pg.Pool, 'query'>, facts: FactRow[]): Promise<Approach | undefined> {
  const sector = facts.find((f) => f.type === 'icp_attribute' && f.attribute === 'sector');
  const website = facts.find((f) => f.type === 'icp_attribute' && f.attribute === 'has_website');
  const approaches = (await db.query<Approach>('select id, segment, angle, channel, applies_to from approach where active order by created_at, id')).rows;
  return approaches.find(({ applies_to: rule }) => {
    const sectorFits = !rule.sectorIncludes || (sector !== undefined && rule.sectorIncludes.some((s) => fold(sector.value_text).includes(fold(s))));
    const websiteFits = rule.hasWebsite === undefined || (website?.value as { present?: boolean } | undefined)?.present === rule.hasWebsite;
    return sectorFits && websiteFits;
  });
}
