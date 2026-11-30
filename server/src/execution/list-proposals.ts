import type pg from 'pg';

export interface ProposalView {
  id: string;
  accountName: string;
  /** The account is invented for the demo or the evals. */
  synthetic: boolean;
  actionType: string;
  status: string;
  payload: Record<string, unknown>;
  preview: { before: Record<string, unknown> | null; after: Record<string, unknown> };
  approach: { segment: string; angle: string; channel: string } | null;
  createdAt: string;
  decisionReason: string | null;
  /** Why the last execution failed, if it did. */
  failure: string | null;
  citations: {
    role: string;
    type: string;
    attribute: string;
    statement: string;
    authority: string;
    /** The exact words, when the fact comes from a conversation. */
    quote: string | null;
    speaker: string | null;
    sourceKind: string;
    sourceDate: string;
    /** 0 to 1. Always 1 for facts that were not read by a model. */
    confidence: number;
    /** The typed value of the fact, for example a resolved due date or an amount. */
    value: Record<string, unknown>;
    /** The whole segment the quote was cut from, when the fact comes from a conversation. */
    context: string | null;
    /** The day this fact stopped being true, when memory moved after the proposal was made. */
    endedAt: string | null;
  }[];
  /** The weakest link of the proof: the lowest confidence among the cited facts. Null when nothing is cited. */
  lowestConfidence: number | null;
}

/** Proposals with everything a human needs to judge them: the preview and the proof. Never for a holdout account. */
export async function listProposals(db: Pick<pg.Pool, 'query'>, filter: { status?: string } = {}): Promise<ProposalView[]> {
  const { rows } = await db.query(
    `select p.id, a.display_name, a.synthetic, p.action_type, p.status, p.payload, p.preview, p.created_at, p.decision_reason,
            ap.segment, ap.angle, ap.channel,
            (select e.verification->>'reason' from action_execution e where e.proposal_id = p.id order by e.attempt desc limit 1) as failure,
            coalesce((
              select jsonb_agg(jsonb_build_object(
                'role', c.role, 'type', f.type, 'attribute', f.attribute, 'statement', f.value_text,
                'authority', f.authority, 'quote', f.quote, 'speaker', f.speaker_label,
                'sourceKind', s.kind, 'sourceDate', to_char(s.occurred_at at time zone 'UTC', 'YYYY-MM-DD'),
                'confidence', f.confidence, 'value', f.value, 'context', case when f.quote is not null then g.text end,
                'endedAt', (select to_char(e.valid_to at time zone 'UTC', 'YYYY-MM-DD') from fact e where e.id = f.superseded_by)
              ) order by f.valid_from, f.type, f.attribute)
              from proposal_citation c join fact f on f.id = c.fact_id join source s on s.id = f.source_id
                left join source_segment g on g.id = f.segment_id
              where c.proposal_id = p.id
            ), '[]') as citations,
            (select min(f.confidence)::float8 from proposal_citation c join fact f on f.id = c.fact_id where c.proposal_id = p.id) as lowest_confidence
     from proposal p join account a on a.id = p.account_id left join approach ap on ap.id = p.approach_id
     -- A holdout account has no proposal by construction. Should one ever exist, it is not served.
     where a.arm = 'treatment' and ($1::text is null or p.status = $1)
     order by p.created_at, p.action_type`,
    [filter.status ?? null],
  );
  return rows.map((r) => ({
    id: r.id,
    accountName: r.display_name,
    synthetic: r.synthetic,
    actionType: r.action_type,
    status: r.status,
    payload: r.payload,
    preview: r.preview,
    approach: r.segment ? { segment: r.segment, angle: r.angle, channel: r.channel } : null,
    createdAt: r.created_at.toISOString(),
    decisionReason: r.decision_reason,
    failure: r.status === 'failed' ? r.failure : null,
    citations: r.citations,
    lowestConfidence: r.lowest_confidence,
  }));
}
