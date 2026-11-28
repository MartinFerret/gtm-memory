import type pg from 'pg';

export interface ProposalView {
  id: string;
  accountName: string;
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
  }[];
}

/** Proposals with everything a human needs to judge them: the preview and the proof. */
export async function listProposals(db: Pick<pg.Pool, 'query'>, filter: { status?: string } = {}): Promise<ProposalView[]> {
  const { rows } = await db.query(
    `select p.id, a.display_name, p.action_type, p.status, p.payload, p.preview, p.created_at, p.decision_reason,
            ap.segment, ap.angle, ap.channel,
            (select e.verification->>'reason' from action_execution e where e.proposal_id = p.id order by e.attempt desc limit 1) as failure,
            coalesce((
              select jsonb_agg(jsonb_build_object(
                'role', c.role, 'type', f.type, 'attribute', f.attribute, 'statement', f.value_text,
                'authority', f.authority, 'quote', f.quote, 'speaker', f.speaker_label,
                'sourceKind', s.kind, 'sourceDate', to_char(s.occurred_at at time zone 'UTC', 'YYYY-MM-DD')
              ) order by f.valid_from, f.type, f.attribute)
              from proposal_citation c join fact f on f.id = c.fact_id join source s on s.id = f.source_id
              where c.proposal_id = p.id
            ), '[]') as citations
     from proposal p join account a on a.id = p.account_id left join approach ap on ap.id = p.approach_id
     where ($1::text is null or p.status = $1)
     order by p.created_at, p.action_type`,
    [filter.status ?? null],
  );
  return rows.map((r) => ({
    id: r.id,
    accountName: r.display_name,
    actionType: r.action_type,
    status: r.status,
    payload: r.payload,
    preview: r.preview,
    approach: r.segment ? { segment: r.segment, angle: r.angle, channel: r.channel } : null,
    createdAt: r.created_at.toISOString(),
    decisionReason: r.decision_reason,
    failure: r.status === 'failed' ? r.failure : null,
    citations: r.citations,
  }));
}
