import type pg from 'pg';
import type { Clock } from '../ports/clock.ts';
import type { Authority } from './authority.ts';

export interface FactRow {
  id: string;
  account_id: string;
  type: string;
  attribute: string;
  value: unknown;
  value_text: string;
  authority: Authority | 'measured_outcome';
  confidence: number;
  source_id: string;
  segment_id: string | null;
  quote: string | null;
  speaker_role: string | null;
  speaker_label: string | null;
  valid_from: Date;
  valid_to: Date | null;
  recorded_at: Date;
  superseded_at: Date | null;
}

type Queryable = Pick<pg.Pool, 'query'>;

/** What is true now, as far as we know. */
export async function currentFacts(db: Queryable, accountId: string): Promise<FactRow[]> {
  const { rows } = await db.query<FactRow>(
    `select * from fact where account_id = $1 and superseded_at is null and valid_to is null
     order by valid_from, recorded_at, id`,
    [accountId],
  );
  return rows;
}

/** Everything we currently hold to have been true at some point, oldest first. */
export async function factHistory(db: Queryable, accountId: string): Promise<FactRow[]> {
  const { rows } = await db.query<FactRow>(
    'select * from fact where account_id = $1 and superseded_at is null order by valid_from, recorded_at, id',
    [accountId],
  );
  return rows;
}

/** What the system held to be true at a past moment: its records as they stood then. */
export async function factsAsKnownAt(db: Queryable, accountId: string, at: Date): Promise<FactRow[]> {
  const { rows } = await db.query<FactRow>(
    `select * from fact
     where account_id = $1 and recorded_at <= $2 and (superseded_at is null or superseded_at > $2) and valid_to is null
     order by valid_from, recorded_at, id`,
    [accountId, at],
  );
  return rows;
}

/**
 * A human says a fact was wrong from the start. The old record is superseded and the corrected
 * one keeps the same start date: the world did not change, our knowledge did.
 */
export async function correctFact(
  deps: { db: pg.Pool; clock: Clock },
  correction: { factId: string; value: unknown; valueText: string; reason: string },
): Promise<string> {
  const client = await deps.db.connect();
  try {
    await client.query('begin');
    const { rows } = await client.query<FactRow>('select * from fact where id = $1 for update', [correction.factId]);
    const old = rows[0];
    if (!old) throw new Error(`No fact ${correction.factId}.`);
    if (old.superseded_at) throw new Error(`Fact ${old.id} is no longer current. Correct the fact that replaced it.`);
    if (old.authority === 'crm_human_field') {
      throw new Error('This value comes from a CRM field. Correct it in the CRM: it is the authority.');
    }
    const now = deps.clock.now();
    const inserted = await client.query<{ id: string }>(
      `insert into fact (account_id, type, attribute, value, value_text, authority, confidence, source_id,
                         segment_id, quote, quote_start, quote_end, speaker_role, speaker_label, valid_from, valid_to, recorded_at)
       select account_id, type, attribute, $2, $3, 'human_note', 1, source_id,
              null, null, null, null, null, null, valid_from, valid_to, $4
       from fact where id = $1 returning id`,
      [old.id, JSON.stringify(correction.value), correction.valueText, now],
    );
    const newId = inserted.rows[0]!.id;
    await client.query('update fact set superseded_at = $2, superseded_by = $3 where id = $1', [old.id, now, newId]);
    await client.query(
      `insert into memory_decision (account_id, source_id, candidate, operation, compared_fact_ids, result_fact_id, decided_by, reason, created_at)
       values ($1, $2, $3, 'invalidate', $4, $5, 'human', $6, $7)`,
      [old.account_id, old.source_id, JSON.stringify({ value: correction.value, valueText: correction.valueText }), [old.id], newId, correction.reason, now],
    );
    await client.query('commit');
    return newId;
  } catch (error) {
    await client.query('rollback');
    throw error;
  } finally {
    client.release();
  }
}
