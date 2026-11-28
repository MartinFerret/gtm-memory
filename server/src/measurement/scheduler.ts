import { PgBoss } from 'pg-boss';
import type pg from 'pg';
import type { Environment } from '../environment.ts';
import type { Clock } from '../ports/clock.ts';
import type { OutcomeObserver } from '../ports/outcome-observer.ts';
import { runDueOutcomeChecks } from './outcomes.ts';

const QUEUE = 'outcome-checks';

/**
 * Runs the outcome sweep every hour, with pg-boss as the scheduler. Due dates live in our own
 * table, not in the queue: a missed run loses nothing, the next one picks up whatever is due.
 */
export async function startScheduler(
  deps: { db: pg.Pool; observer: OutcomeObserver; clock: Clock; environment: Environment },
  connectionString: string,
) {
  const boss = new PgBoss(connectionString);
  boss.on('error', (error) => console.error('scheduler error', error));
  await boss.start();
  await boss.createQueue(QUEUE);
  await boss.schedule(QUEUE, '0 * * * *');
  await boss.work(QUEUE, async () => {
    await runDueOutcomeChecks(deps);
  });
  return {
    /** Queues one sweep now, without waiting for the hour. */
    runNow: () => boss.send(QUEUE),
    stop: () => boss.stop(),
  };
}
