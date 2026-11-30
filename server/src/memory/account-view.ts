import type pg from 'pg';

type Db = Pick<pg.Pool, 'query'>;

export interface AccountSummary {
  id: string;
  name: string;
  synthetic: boolean;
  arm: 'treatment' | 'holdout';
  /** Null for a holdout account: its memory is hidden. */
  factCount: number | null;
  lastSource: { kind: string; date: string } | null;
  pendingProposals: number | null;
  /** The latest source or proposal. For a holdout account, only the day it was first seen. */
  lastActivity: string;
}

export interface FactRef {
  factId: string;
  statement: string;
  quote: string | null;
  sourceKind: string;
  sourceDate: string;
}

export interface AccountFact {
  id: string;
  type: string;
  attribute: string;
  statement: string;
  value: Record<string, unknown>;
  quote: string | null;
  speaker: string | null;
  authority: string;
  confidence: number;
  /** The whole segment the quote was cut from. */
  context: string | null;
  validFrom: string;
  /** The day the fact stopped being true. Null while it holds. */
  endedAt: string | null;
  /** The fact that ended this one. */
  replacedBy: FactRef | null;
  /** The facts this one ended. */
  replaces: FactRef[];
  /** Proposals waiting for the operator that cite this fact. */
  citedInPending: number;
}

export type AccountDetail =
  | { id: string; name: string; synthetic: boolean; arm: 'holdout'; hidden: true }
  | {
      id: string;
      name: string;
      synthetic: boolean;
      arm: 'treatment';
      hidden: false;
      pendingProposals: number;
      /** One entry per source, newest first, with the facts it stated. */
      sources: { id: string; kind: string; date: string; facts: AccountFact[] }[];
    };

const day = (column: string) => `to_char(${column} at time zone 'UTC', 'YYYY-MM-DD')`;

/**
 * Every account, most recent activity first. For a holdout account nothing about its memory
 * is returned, not even counts: the operator must not be able to treat it differently.
 */
export async function listAccounts(db: Db): Promise<AccountSummary[]> {
  const { rows } = await db.query(
    `select a.id, a.display_name, a.synthetic, a.arm,
            case when a.arm = 'treatment' then (select count(*)::int from fact f where f.account_id = a.id and f.superseded_at is null) end as fact_count,
            case when a.arm = 'treatment' then (
              select jsonb_build_object('kind', s.kind, 'date', ${day('s.occurred_at')}) from source s
              where s.account_id = a.id order by s.occurred_at desc, s.id limit 1) end as last_source,
            case when a.arm = 'treatment' then (select count(*)::int from proposal p where p.account_id = a.id and p.status in ('pending', 'failed')) end as pending,
            case when a.arm = 'treatment' then greatest(
              a.created_at,
              (select max(s.occurred_at) from source s where s.account_id = a.id),
              (select max(greatest(p.created_at, coalesce(p.decided_at, p.created_at))) from proposal p where p.account_id = a.id)
            ) else a.created_at end as last_activity
     from account a
     order by last_activity desc, a.display_name, a.id`,
  );
  return rows.map((r) => ({
    id: r.id, name: r.display_name, synthetic: r.synthetic, arm: r.arm, factCount: r.fact_count, lastSource: r.last_source,
    pendingProposals: r.pending, lastActivity: r.last_activity.toISOString(),
  }));
}

/** One account's memory as a timeline. A holdout account answers with its name and nothing else. */
export async function getAccount(db: Db, id: string): Promise<AccountDetail | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const account = (await db.query('select id, display_name, synthetic, arm from account where id = $1', [id])).rows[0];
  if (!account) return null;
  const head = { id: account.id as string, name: account.display_name as string, synthetic: account.synthetic as boolean };
  if (account.arm === 'holdout') return { ...head, arm: 'holdout', hidden: true };

  // Our current record of each fact: live facts, and the closed copies of facts that stopped being true.
  // The fact that ended another was written in the same transaction, starting the day the other ended.
  const { rows } = await db.query(
    `select f.id, f.type, f.attribute, f.value_text, f.value, f.quote, f.speaker_label, f.authority, f.confidence,
            ${day('f.valid_from')} as valid_from, ${day('f.valid_to')} as ended_at,
            case when f.quote is not null then g.text end as context,
            s.id as source_id, s.kind as source_kind, ${day('s.occurred_at')} as source_date, s.occurred_at,
            coalesce(n.superseded_by, n.id) as replaced_by,
            (select count(distinct c.proposal_id)::int from proposal_citation c join proposal p on p.id = c.proposal_id
              where p.status in ('pending', 'failed')
                and (c.fact_id = f.id or c.fact_id in (select o.id from fact o where o.superseded_by = f.id))) as cited
     from fact f
       join source s on s.id = f.source_id
       left join source_segment g on g.id = f.segment_id
       left join lateral (
         select n.id, n.superseded_by from fact n
         where f.valid_to is not null and n.account_id = f.account_id and n.type = f.type and n.attribute = f.attribute
           and n.id <> f.id and n.valid_from = f.valid_to and n.recorded_at = f.recorded_at
         order by n.id limit 1
       ) n on true
     where f.account_id = $1 and f.superseded_at is null
     order by s.occurred_at desc, s.id, f.type, f.attribute, f.valid_from, f.id`,
    [id],
  );

  const ref = (r: (typeof rows)[number]): FactRef => ({ factId: r.id, statement: r.value_text, quote: r.quote, sourceKind: r.source_kind, sourceDate: r.source_date });
  const byId = new Map(rows.map((r) => [r.id as string, r]));
  const sources: Extract<AccountDetail, { hidden: false }>['sources'] = [];
  for (const r of rows) {
    let source = sources.find((s) => s.id === r.source_id);
    if (!source) sources.push((source = { id: r.source_id, kind: r.source_kind, date: r.source_date, facts: [] }));
    const successor = r.replaced_by ? byId.get(r.replaced_by) : undefined;
    source.facts.push({
      id: r.id, type: r.type, attribute: r.attribute, statement: r.value_text, value: r.value, quote: r.quote, speaker: r.speaker_label,
      authority: r.authority, confidence: r.confidence, context: r.context, validFrom: r.valid_from, endedAt: r.ended_at,
      replacedBy: successor ? ref(successor) : null,
      replaces: rows.filter((o) => o.replaced_by === r.id).map(ref),
      citedInPending: r.cited,
    });
  }
  const pending = (await db.query(`select count(*)::int as n from proposal where account_id = $1 and status in ('pending', 'failed')`, [id])).rows[0].n;
  return { ...head, arm: 'treatment', hidden: false, pendingProposals: pending, sources };
}
