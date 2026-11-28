import { createHash } from 'node:crypto';

export interface Observation {
  replied: boolean;
  meetingBooked: boolean;
  dealAdvanced: boolean;
  /** Debug signal only. */
  opened?: boolean;
  /** True when nothing was actually observed: demo data only. */
  simulated: boolean;
}

/** Port to what can be seen of an account after first contact: the mailbox and the CRM, read-only. */
export interface OutcomeObserver {
  observe(query: { accountId: string; since: Date; until: Date; windowDays: number }): Promise<Observation>;
}

/** Outcomes from a script, for tests and the demo. Always marked as simulated. */
export function simulatedObserver(script: (query: { accountId: string; windowDays: number }) => Omit<Observation, 'simulated'>): OutcomeObserver {
  return { observe: async (query) => ({ ...script(query), simulated: true }) };
}

/**
 * The demo's observer: outcomes drawn from a hash of the account ID, so a demo run always
 * shows the same thing. Nothing is observed. Roughly one account in three "replies".
 */
export function demoObserver(): OutcomeObserver {
  return simulatedObserver(({ accountId, windowDays }) => {
    const draw = createHash('sha256').update(`demo-outcome:${accountId}`).digest().readUInt8(0);
    const replied = draw % 3 === 0;
    return { replied, meetingBooked: replied && windowDays === 30 && draw % 2 === 0, dealAdvanced: false };
  });
}
