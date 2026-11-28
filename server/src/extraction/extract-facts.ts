import { createHash } from 'node:crypto';
import type pg from 'pg';
import type { Environment } from '../environment.ts';
import type { StructuredModel } from '../ports/model.ts';
import { parseCallNote, type ParsedSegment } from '../sources/call-note.ts';
import { tracer } from '../telemetry.ts';
import { modelOutput, type Candidate, type FactValue, type ModelFact, type Rejection } from './candidate.ts';
import { resolveRelativeDate } from './dates.ts';

export const EXTRACTION_PROMPT_VERSION = 'extract-facts/2';

const system = `You extract sales facts from a conversation between a seller ("us") and a prospect, or from the seller's own recap of a call.

Rules:
- Only extract what is stated. Never infer, never use outside knowledge. When in doubt, leave it out.
- Every fact needs a quote: words copied from one segment, character for character. Give that segment's number.
- Keep the quote short: the few words that prove the fact.
- An empty list is a valid answer.
- Write "statement" in the language of the conversation.
- confidence: 1 when stated outright, lower when implied.
- In a recap, the seller reports what the prospect said: extract those facts about the prospect. The prospect is not their own decision maker unless the recap says who decides.

Fact types:
- icp_attribute: what kind of business the prospect runs. Set "attribute":
  - sector: their trade (bakery, plumber, accounting firm).
  - company_size: number of people, or another stated measure of size.
  - has_website: whether they have their own website.
  - online_presence: where they exist online apart from their own site (a Facebook page, a Google Maps listing).
  - location: their town or area.
  - current_tools: software or providers they use today.
- objection: a reason the prospect gives against buying, or against changing.
- buying_reason: a problem or wish the prospect states that the purchase would address.
- decision_maker: the person who decides or must approve. Set "person_name". Only when the conversation says who decides.
- budget: the amount the prospect says they can or will spend on this purchase. Not a price quoted by the seller, not a competitor's quote, not money already spent, not a figure the seller recalls.
- next_step: what was agreed to happen next. Set "date_text" to the full date expression as said, including words like "dans" or "prochain" (for example "dans six mois", "mardi prochain"). Do not compute the date. One next step per agreed action.
- status: where the prospect stands, only when their words make it clear: not_interested, curious, evaluating (comparing options), ready_to_buy, customer. Set "stage".

Fields that do not apply to a fact's type are null.`;

export interface ExtractFactsDeps {
  db: pg.Pool;
  model: StructuredModel;
  environment: Environment;
}

export interface ExtractFactsResult {
  sourceId: string;
  accountId: string;
  /** Date of the source, YYYY-MM-DD. Facts become valid from this date. */
  sourceDate: string;
  candidates: Candidate[];
  rejections: Rejection[];
  model: string;
  usage: { inputTokens: number; outputTokens: number };
}

/**
 * Stores a call note as a source with one segment per speaker turn, then asks the model for
 * facts and keeps only those proven by an exact quote. Returns candidates; memory is not touched.
 */
export async function extractFacts(
  deps: ExtractFactsDeps,
  input: { kind: 'call_transcript' | 'call_recap'; raw: string },
): Promise<ExtractFactsResult> {
  return tracer().startActiveSpan('extract_facts', async (span) => {
    try {
      const note = parseCallNote(input.raw);
      const account = await deps.db.query<{ account_id: string }>(
        `select account_id from account_key where kind = 'place_id' and value = $1`,
        [note.placeId],
      );
      const accountId = account.rows[0]?.account_id;
      if (!accountId) {
        throw new Error(`No account has the place ID "${note.placeId}". Ingest the lead first, or fix the "account" line of the note.`);
      }

      const sourceId = await storeSource(deps, { ...input, accountId, date: note.date, language: note.language, segments: note.segments });

      const response = await deps.model.generate({
        functionId: 'extract-facts',
        system,
        prompt: renderPrompt(note.date, note.segments),
        schema: modelOutput,
      });

      const candidates: Candidate[] = [];
      const rejections: Rejection[] = [];
      for (const fact of response.object.facts) {
        const outcome = toCandidate(fact, note.segments, note.date);
        if ('reason' in outcome) rejections.push(outcome);
        else candidates.push(outcome);
      }

      span.setAttributes({
        'gtm.source.id': sourceId,
        'gtm.account.id': accountId,
        'gtm.extraction.prompt_version': EXTRACTION_PROMPT_VERSION,
        'gtm.extraction.candidates': candidates.length,
        'gtm.extraction.rejected': rejections.length,
      });
      return { sourceId, accountId, sourceDate: note.date, candidates, rejections, model: response.model, usage: response.usage };
    } finally {
      span.end();
    }
  });
}

function renderPrompt(date: string, segments: ParsedSegment[]): string {
  const lines = segments.map((s) => `[${s.ordinal}] ${s.speakerLabel ?? 'Unknown'} (${s.speakerRole}): ${s.text}`);
  return `Date of the conversation: ${date}\n\nSegments:\n${lines.join('\n')}`;
}

async function storeSource(
  deps: ExtractFactsDeps,
  source: { kind: string; raw: string; accountId: string; date: string; language: string; segments: ParsedSegment[] },
): Promise<string> {
  const contentHash = createHash('sha256').update(source.raw).digest('hex');
  const client = await deps.db.connect();
  try {
    await client.query('begin');
    const inserted = await client.query<{ id: string }>(
      `insert into source (kind, account_id, content_hash, occurred_at, language, synthetic)
       values ($1, $2, $3, $4, $5, $6) on conflict (content_hash) do nothing returning id`,
      [source.kind, source.accountId, contentHash, `${source.date}T12:00:00Z`, source.language, deps.environment === 'demo'],
    );
    let sourceId = inserted.rows[0]?.id;
    if (sourceId) {
      for (const s of source.segments) {
        await client.query(
          `insert into source_segment (source_id, ordinal, speaker_role, speaker_label, text, start_char, end_char)
           values ($1, $2, $3, $4, $5, $6, $7)`,
          [sourceId, s.ordinal, s.speakerRole, s.speakerLabel, s.text, s.startChar, s.endChar],
        );
      }
    } else {
      // Already ingested: same content, same source.
      sourceId = (await client.query<{ id: string }>('select id from source where content_hash = $1', [contentHash])).rows[0]!.id;
    }
    await client.query('commit');
    return sourceId;
  } catch (error) {
    await client.query('rollback');
    throw error;
  } finally {
    client.release();
  }
}

/**
 * Same length as the input, with letter case and apostrophe or space variants folded, so a
 * position found in it is a position in the original. A model that writes "je suis" for
 * "Je suis", or a straight apostrophe for a curly one, is still quoting.
 */
function comparable(text: string): string {
  return [...text]
    .map((ch) => {
      if (ch === '\u2019' || ch === '\u2018') return "'";
      if (ch === '\u00a0' || ch === '\u202f') return ' ';
      const lower = ch.toLowerCase();
      return lower.length === ch.length ? lower : ch;
    })
    .join('');
}

/** Checks the proof and the type-specific fields. Returns a candidate, or why it was rejected. */
export function toCandidate(fact: ModelFact, segments: ParsedSegment[], sourceDate: string): Candidate | Rejection {
  const reject = (reason: Rejection['reason'], detail: string): Rejection => ({ reason, detail, fact });

  const segment = segments.find((s) => s.ordinal === fact.segment);
  if (!segment) return reject('unknown_segment', `There is no segment ${fact.segment}.`);
  const claimed = fact.quote.trim();
  if (!claimed) return reject('empty_quote', 'A fact needs a quote.');
  const quoteStart = comparable(segment.text).indexOf(comparable(claimed));
  if (quoteStart === -1) return reject('quote_not_in_segment', `Segment ${fact.segment} does not contain these words.`);
  // What is stored is cut from the source itself, never the model's retyping of it.
  const quote = segment.text.slice(quoteStart, quoteStart + claimed.length);

  const text = fact.statement.trim() || quote;
  let attribute: string = fact.type;
  let value: FactValue;
  switch (fact.type) {
    case 'icp_attribute':
      if (!fact.attribute) return reject('missing_field', 'icp_attribute needs "attribute".');
      attribute = fact.attribute;
      value = { text };
      break;
    case 'decision_maker':
      if (!fact.person_name?.trim()) return reject('missing_field', 'decision_maker needs "person_name".');
      value = { name: fact.person_name.trim(), text };
      break;
    case 'budget':
      if (fact.amount === null) return reject('missing_field', 'budget needs "amount".');
      value = { amount: fact.amount, currency: fact.currency?.trim().toUpperCase() || 'EUR', text };
      break;
    case 'next_step': {
      const dueText = fact.date_text?.trim() || null;
      // Models trim the expression ("six mois" for "dans six mois"): the quote still has all of it.
      const dueDate = dueText
        ? (resolveRelativeDate(dueText, sourceDate, { future: true }) ?? resolveRelativeDate(quote, sourceDate, { future: true }))
        : null;
      value = { text, dueText, dueDate };
      break;
    }
    case 'status':
      if (!fact.stage) return reject('missing_field', 'status needs "stage".');
      value = { stage: fact.stage, text };
      break;
    default:
      value = { text };
  }

  return {
    type: fact.type,
    attribute,
    value,
    valueText: text,
    segmentOrdinal: segment.ordinal,
    quote,
    quoteStart,
    quoteEnd: quoteStart + quote.length,
    speakerRole: segment.speakerRole,
    speakerLabel: segment.speakerLabel,
    confidence: fact.confidence,
  };
}
