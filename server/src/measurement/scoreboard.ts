import type pg from 'pg';

/**
 * Under this many measured accounts in either arm, counts are shown without any comparison.
 * 30 is a floor for showing a comparison at all, not a claim of significance.
 */
export const MIN_ACCOUNTS_PER_ARM = 30;

export interface ArmCounts {
  accounts: number;
  replied: number;
  meetings: number;
  dealsAdvanced: number;
  simulated: number;
}

export interface ScoreboardRow {
  approach: { id: string; segment: string; angle: string; channel: string };
  windowDays: number;
  treatment: ArmCounts;
  holdout: ArmCounts;
  /** False until both arms reach the minimum sample. */
  enoughSample: boolean;
  /** What a reader may and may not conclude, in words. */
  reading: string;
}

const none: ArmCounts = { accounts: 0, replied: 0, meetings: 0, dealsAdvanced: 0, simulated: 0 };

/** Counts per approach and window, both arms side by side, with what can be concluded from them. */
export async function getScoreboard(db: Pick<pg.Pool, 'query'>): Promise<ScoreboardRow[]> {
  const { rows } = await db.query(
    `select s.*, ap.segment, ap.angle, ap.channel from approach_scoreboard s join approach ap on ap.id = s.approach_id
     order by ap.segment, ap.angle, ap.channel, s.window_days, s.arm`,
  );
  const byKey = new Map<string, ScoreboardRow>();
  for (const r of rows) {
    const key = `${r.approach_id}:${r.window_days}`;
    const row = byKey.get(key) ?? {
      approach: { id: r.approach_id, segment: r.segment, angle: r.angle, channel: r.channel },
      windowDays: r.window_days, treatment: none, holdout: none, enoughSample: false, reading: '',
    };
    row[r.arm as 'treatment' | 'holdout'] = { accounts: r.accounts, replied: r.replied, meetings: r.meetings, dealsAdvanced: r.deals_advanced, simulated: r.simulated };
    byKey.set(key, row);
  }
  return [...byKey.values()].map((row) => {
    const smallest = Math.min(row.treatment.accounts, row.holdout.accounts);
    const enoughSample = smallest >= MIN_ACCOUNTS_PER_ARM;
    const simulated = row.treatment.simulated + row.holdout.simulated > 0;
    const reading = enoughSample
      ? 'Both arms reached the minimum sample. The counts can be compared; they are not a proof.'
      : `Sample too small to conclude: ${row.treatment.accounts} treated and ${row.holdout.accounts} holdout accounts measured, ${MIN_ACCOUNTS_PER_ARM} needed in each arm.`;
    return { ...row, enoughSample, reading: simulated ? `${reading} These outcomes are simulated.` : reading };
  });
}
