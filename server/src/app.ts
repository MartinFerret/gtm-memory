import { serveStatic } from '@hono/node-server/serve-static';
import { Hono } from 'hono';
import type pg from 'pg';
import { z } from 'zod';
import { EnvironmentMismatchError, type Environment } from './environment.ts';
import { getAccount, listAccounts } from './memory/account-view.ts';
import { decideProposal, executeProposal, ProposalChangedError, ProposalStateError } from './execution/execute-proposal.ts';
import { listProposals } from './execution/list-proposals.ts';
import { simulateWeek } from './demo/seed.ts';
import { getScoreboard, MIN_ACCOUNTS_PER_ARM } from './measurement/scoreboard.ts';
import type { Clock } from './ports/clock.ts';
import type { Crm } from './ports/crm.ts';
import { tracer } from './telemetry.ts';

export interface AppDeps {
  db: pg.Pool;
  environment: Environment;
  crm: Crm;
  /** "simulated" in the demo, always: writes go to an in-memory CRM. */
  crmMode: 'hubspot' | 'simulated';
  clock: Clock;
  /** Directory of the built UI, served by this same process. */
  webDist?: string;
}

const decisionBody = z.object({
  decision: z.enum(['approve', 'reject']),
  reason: z.string().optional(),
  editedPayload: z.record(z.string(), z.unknown()).optional(),
});

export function createApp(deps: AppDeps) {
  const app = new Hono();

  app.onError((error, c) => {
    if (error instanceof ProposalChangedError) return c.json({ error: error.message, status: 'pending' }, 409);
    if (error instanceof ProposalStateError) return c.json({ error: error.message }, 409);
    // A refusal the operator can read: for example a synthetic account in the real environment.
    if (error instanceof EnvironmentMismatchError) return c.json({ error: error.message }, 409);
    console.error(error);
    return c.json({ error: 'Unexpected server error. See the server log.' }, 500);
  });

  app.get('/api/health', (c) =>
    tracer().startActiveSpan('health', async (span) => {
      try {
        await deps.db.query('select 1');
        return c.json({
          status: 'ok',
          environment: deps.environment,
          crm: deps.crmMode,
          // Decided here, not in the UI: a write that reaches the operator's real CRM is confirmed a second time.
          confirmWrites: deps.environment === 'real' && deps.crmMode === 'hubspot',
        });
      } finally {
        span.end();
      }
    }),
  );

  app.get('/api/proposals', async (c) => {
    const status = c.req.query('status');
    return c.json(await listProposals(deps.db, status ? { status } : {}));
  });

  // The only way an action reaches the CRM: a human decision on one proposal.
  app.post('/api/proposals/:id/decision', async (c) => {
    const body = decisionBody.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: 'Send {"decision": "approve" | "reject", "reason"?, "editedPayload"?}.' }, 400);
    if (body.data.decision === 'reject' && !body.data.reason?.trim()) {
      return c.json({ error: 'Rejecting a proposal needs a reason: say what was wrong with it.' }, 400);
    }
    const proposalId = c.req.param('id');
    await decideProposal(deps, { proposalId, ...body.data });
    if (body.data.decision === 'reject') return c.json({ status: 'rejected' });
    return c.json(await executeProposal(deps, { proposalId }));
  });

  app.get('/api/accounts', async (c) => c.json(await listAccounts(deps.db)));

  app.get('/api/accounts/:id', async (c) => {
    const account = await getAccount(deps.db, c.req.param('id'));
    return account ? c.json(account) : c.json({ error: 'No such account.' }, 404);
  });

  app.get('/api/results', async (c) =>
    c.json({ minimumPerArm: MIN_ACCOUNTS_PER_ARM, canSimulate: deps.environment === 'demo', rows: await getScoreboard(deps.db) }),
  );

  // Demo only: pretend a week has passed since first contact. Outcomes are simulated and marked so.
  app.post('/api/demo/simulate-week', async (c) => {
    if (deps.environment !== 'demo') return c.json({ error: 'Simulation only exists in the demo environment.' }, 404);
    return c.json(await simulateWeek(deps));
  });

  // Retry of an approved proposal whose write or verification failed.
  app.post('/api/proposals/:id/execute', async (c) => c.json(await executeProposal(deps, { proposalId: c.req.param('id') })));

  if (deps.webDist) {
    app.use('/*', serveStatic({ root: deps.webDist }));
    // Client-side routes fall back to the UI shell.
    app.get('/*', serveStatic({ root: deps.webDist, path: 'index.html' }));
  }

  return app;
}
