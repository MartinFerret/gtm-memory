import { z } from 'zod';

export interface ParsedSegment {
  ordinal: number;
  speakerRole: 'prospect' | 'us' | 'unknown';
  speakerLabel: string | null;
  text: string;
  startChar: number;
  endChar: number;
}

export interface ParsedCallNote {
  /** Date of the call, YYYY-MM-DD. The reference for every relative date in the note. */
  date: string;
  /** Google place ID of the account the call was with. */
  placeId: string;
  language: string;
  segments: ParsedSegment[];
}

const header = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'date must be YYYY-MM-DD'),
  account: z.string().min(1),
  speakers: z.string().min(1),
  language: z.string().default('fr'),
});

export class CallNoteFormatError extends Error {
  override name = 'CallNoteFormatError';
}

/**
 * Parses a call note or transcript:
 *
 *     date: 2026-11-03
 *     account: <Google place ID>
 *     speakers: Martin=us, Mme Durand=prospect
 *     ---
 *     Martin: Bonjour, ...
 *     Mme Durand: Bonjour. ...
 *
 * Each speaker turn becomes one segment. A line that does not start with a declared speaker
 * continues the previous turn. Text before the first speaker is a segment with an unknown speaker.
 */
export function parseCallNote(raw: string): ParsedCallNote {
  const separator = raw.indexOf('\n---');
  if (separator === -1) {
    throw new CallNoteFormatError('Missing "---" line between the header and the conversation.');
  }
  const fields: Record<string, string> = {};
  for (const line of raw.slice(0, separator).split('\n')) {
    const colon = line.indexOf(':');
    if (colon > 0) fields[line.slice(0, colon).trim().toLowerCase()] = line.slice(colon + 1).trim();
  }
  const parsed = header.safeParse(fields);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new CallNoteFormatError(`Invalid header (${problems}). Expected "date", "account" and "speakers" lines.`);
  }

  const roles = new Map<string, 'prospect' | 'us'>();
  for (const entry of parsed.data.speakers.split(',')) {
    const [label, role] = entry.split('=').map((part) => part.trim());
    if (!label || (role !== 'us' && role !== 'prospect')) {
      throw new CallNoteFormatError(`Invalid speaker "${entry.trim()}". Write "Name=us" or "Name=prospect".`);
    }
    roles.set(label, role);
  }

  const bodyStart = raw.indexOf('\n', separator + 1) + 1;
  const segments: ParsedSegment[] = [];
  let offset = bodyStart;
  for (const line of raw.slice(bodyStart).split('\n')) {
    const lineStart = offset;
    offset += line.length + 1;
    if (!line.trim()) continue;

    const colon = line.indexOf(':');
    const label = colon > 0 ? line.slice(0, colon).trim() : '';
    const role = roles.get(label);
    if (role) {
      const text = line.slice(colon + 1).trim();
      const startChar = lineStart + line.indexOf(text, colon + 1);
      segments.push({ ordinal: segments.length, speakerRole: role, speakerLabel: label, text, startChar, endChar: startChar + text.length });
      continue;
    }
    const previous = segments.at(-1);
    if (previous) {
      // Continuation of the previous turn: keep the raw span, newline included.
      const endChar = lineStart + line.trimEnd().length;
      previous.text = raw.slice(previous.startChar, endChar);
      previous.endChar = endChar;
    } else {
      const text = line.trim();
      const startChar = lineStart + line.indexOf(text);
      segments.push({ ordinal: 0, speakerRole: 'unknown', speakerLabel: null, text, startChar, endChar: startChar + text.length });
    }
  }
  if (segments.length === 0) throw new CallNoteFormatError('The conversation is empty.');

  return { date: parsed.data.date, placeId: parsed.data.account, language: parsed.data.language, segments };
}
