import * as chrono from 'chrono-node';

const weekdays = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const iso = (d: Date) => d.toISOString().slice(0, 10);
const addDays = (d: Date, days: number) => new Date(d.getTime() + days * 86_400_000);

/**
 * "jeudi en huit" is the Thursday one week after this week's Thursday.
 * "en quinze" adds 14. chrono-node drops the "en huit" part.
 */
function weekdayEnHuit(text: string, reference: Date): string | null {
  const match = text.match(/\b(dimanche|lundi|mardi|mercredi|jeudi|vendredi|samedi)\s+en\s+(huit|quinze)\b/);
  if (!match) return null;
  const target = weekdays.indexOf(match[1]!);
  // This week's occurrence, today included: said on a Thursday, "jeudi en huit" is in 7 days.
  const untilThisWeeks = (target - reference.getUTCDay() + 7) % 7;
  return iso(addDays(reference, untilThisWeeks + (match[2] === 'huit' ? 7 : 14)));
}

/** Rewrites what chrono-node misreads in French into forms it handles. */
function normalise(text: string): string {
  return text
    .replace(/\bapr[eè]s[- ]demain\b/g, 'dans 2 jours')
    .replace(/\b(dans|sous)\s+(une\s+)?quinz(e\s+jours|aine)\b/g, 'dans 15 jours')
    .replace(/\bd['’]ici\s+/g, 'dans ');
}

/**
 * Resolves a French date expression against the date of its source. Returns YYYY-MM-DD,
 * or null when nothing can be resolved: a missing date is better than a wrong one.
 * `future` is for things that have not happened yet, such as a next step.
 */
export function resolveRelativeDate(text: string, sourceDate: string, options: { future?: boolean } = {}): string | null {
  const lowered = text.toLowerCase().trim();
  if (!lowered) return null;
  // Noon UTC keeps the calendar day stable whatever the machine's timezone.
  const reference = new Date(`${sourceDate}T12:00:00Z`);

  const enHuit = weekdayEnHuit(lowered, reference);
  if (enHuit) return enHuit;

  const [result] = chrono.fr.parse(normalise(lowered), { instant: reference, timezone: 'UTC' });
  if (!result) return null;
  const { start } = result;
  const pad = (n: number | null) => String(n).padStart(2, '0');
  const resolved = `${start.get('year')}-${pad(start.get('month'))}-${pad(start.get('day'))}`;

  // "On se voit mardi", said on a Tuesday about something still to happen, is next Tuesday.
  // Only for a bare weekday: "vendredi dernier" and explicit dates are left alone.
  const bareWeekday = /^(dimanche|lundi|mardi|mercredi|jeudi|vendredi|samedi)$/.test(result.text.trim());
  if (options.future && bareWeekday && resolved <= sourceDate) {
    return iso(addDays(new Date(`${resolved}T12:00:00Z`), 7));
  }
  return resolved;
}
