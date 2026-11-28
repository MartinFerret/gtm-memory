import type pg from 'pg';
import type { Candidate } from '../extraction/candidate.ts';
import { authorities } from '../memory/authority.ts';
import type { FactRow } from '../memory/facts.ts';
import { factHistory, currentFacts } from '../memory/facts.ts';
import { updateMemory } from '../memory/update-memory.ts';
import type { Clock } from '../ports/clock.ts';
import type { StructuredModel } from '../ports/model.ts';
import type { MemoryCase, MemoryStep } from './memory-cases.ts';

const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();

/** The key a case's expectations are written in: the amount, the stage, the name, or the text. */
export function keyOf(type: string, value: unknown, text: string): string {
  const v = value as Record<string, unknown>;
  if (type === 'budget') return `${v.amount} ${v.currency}`;
  if (type === 'status') return String(v.stage);
  if (type === 'decision_maker') return fold(String(v.name));
  return fold(text);
}

export interface Observed {
  current: string[];
  history: [string, string | null][];
  conflict: boolean;
}

export interface MemoryVariant {
  name: string;
  run(db: pg.Pool, accountId: string, steps: MemoryStep[]): Promise<Observed>;
}

async function sourceFor(db: pg.Pool, accountId: string, step: MemoryStep): Promise<string> {
  const s = await db.query<{ id: string }>(
    `insert into source (kind, account_id, content_hash, occurred_at, synthetic) values ('call_transcript', $1, gen_random_uuid()::text, $2, true) returning id`,
    [accountId, `${step.date}T12:00:00Z`],
  );
  await db.query(
    `insert into source_segment (source_id, ordinal, speaker_role, text, start_char, end_char) values ($1, 0, 'prospect', $2, 0, $3)`,
    [s.rows[0]!.id, step.text, step.text.length],
  );
  return s.rows[0]!.id;
}

const toCandidate = (step: MemoryStep): Candidate => ({
  type: step.type, attribute: step.attribute ?? step.type, value: step.value, valueText: step.text,
  segmentOrdinal: 0, quote: step.text, quoteStart: 0, quoteEnd: step.text.length, speakerRole: 'prospect', speakerLabel: null, confidence: 1,
});

const day = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

/** The memory as built: an explicit decision per candidate, at write time. */
export function explicitUpdate(deps: { model: StructuredModel; clock: Clock }): MemoryVariant {
  return {
    name: 'explicit update step',
    async run(db, accountId, steps) {
      for (const step of steps) {
        await updateMemory({ db, ...deps }, {
          accountId, sourceId: await sourceFor(db, accountId, step), sourceDate: step.date, authority: step.authority, candidates: [toCandidate(step)],
        });
      }
      const conflict = (await db.query('select 1 from memory_decision where account_id = $1 and conflict', [accountId])).rowCount! > 0;
      return {
        current: (await currentFacts(db, accountId)).map((f) => keyOf(f.type, f.value, f.value_text)),
        history: (await factHistory(db, accountId)).map((f) => [keyOf(f.type, f.value, f.value_text), day(f.valid_to)]),
        conflict,
      };
    },
  };
}

const singleValued = new Set(['budget', 'status', 'sector', 'company_size', 'has_website', 'location']);

/**
 * The alternative: store every candidate, decide nothing at write time, and resolve when
 * reading. This is the direction Mem0's open-source version took in April 2026. Read rule,
 * made as strong as a rule can be without a model: for a single-valued fact the highest
 * authority wins, then the most recent; for the others, everything distinct is current.
 * No model is called, so nothing here can tell two wordings of the same fact apart.
 */
export function addOnly(deps: { clock: Clock }): MemoryVariant {
  return {
    name: 'add-only, resolved at read time',
    async run(db, accountId, steps) {
      for (const step of steps) {
        const sourceId = await sourceFor(db, accountId, step);
        const c = toCandidate(step);
        await db.query(
          `insert into fact (account_id, type, attribute, value, value_text, authority, confidence, source_id, segment_id, quote, valid_from, recorded_at)
           values ($1, $2, $3, $4, $5, $6, 1, $7, (select id from source_segment where source_id = $7), $8, $9, $10)`,
          [accountId, c.type, c.attribute, JSON.stringify(c.value), c.valueText, step.authority, sourceId, c.quote, `${step.date}T12:00:00Z`, deps.clock.now()],
        );
      }
      const rows = (await db.query<FactRow>('select * from fact where account_id = $1 order by valid_from, id', [accountId])).rows;
      const rank = (f: FactRow) => authorities.indexOf(f.authority as (typeof authorities)[number]);
      const groups = new Map<string, FactRow[]>();
      for (const f of rows) groups.set(`${f.type}/${f.attribute}`, [...(groups.get(`${f.type}/${f.attribute}`) ?? []), f]);

      const current: string[] = [];
      const history: [string, string | null][] = [];
      for (const facts of groups.values()) {
        const distinct = [...new Map(facts.map((f) => [keyOf(f.type, f.value, f.value_text), f])).values()];
        if (!singleValued.has(facts[0]!.attribute)) {
          for (const f of distinct) {
            current.push(keyOf(f.type, f.value, f.value_text));
            history.push([keyOf(f.type, f.value, f.value_text), null]);
          }
          continue;
        }
        // Only facts of the winning authority form the timeline; the rest are outranked.
        const top = Math.max(...distinct.map(rank));
        const timeline = distinct.filter((f) => rank(f) === top).sort((a, b) => a.valid_from.getTime() - b.valid_from.getTime());
        timeline.forEach((f, i) => history.push([keyOf(f.type, f.value, f.value_text), day(timeline[i + 1]?.valid_from ?? null)]));
        current.push(keyOf(timeline.at(-1)!.type, timeline.at(-1)!.value, timeline.at(-1)!.value_text));
      }
      // Nothing records that two sources disagreed.
      return { current, history, conflict: false };
    },
  };
}

export interface CaseResult {
  id: string;
  kind: string;
  passed: boolean;
  failures: string[];
}

const same = (a: unknown[], b: unknown[]) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());

export function grade(c: MemoryCase, observed: Observed): CaseResult {
  const failures: string[] = [];
  if (!same(observed.current, c.expectCurrent)) failures.push(`current: expected ${JSON.stringify(c.expectCurrent)}, got ${JSON.stringify(observed.current)}`);
  if (c.expectHistory && !same(observed.history.map(String), c.expectHistory.map(String))) {
    failures.push(`history: expected ${JSON.stringify(c.expectHistory)}, got ${JSON.stringify(observed.history)}`);
  }
  if (c.expectConflict !== undefined && observed.conflict !== c.expectConflict) {
    failures.push(c.expectConflict ? 'the disagreement between sources was not surfaced' : 'a conflict was raised where sources agree');
  }
  return { id: c.id, kind: c.kind, passed: failures.length === 0, failures };
}
