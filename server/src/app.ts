import { serveStatic } from '@hono/node-server/serve-static';
import { Hono } from 'hono';
import type pg from 'pg';
import type { Environment } from './environment.ts';
import { tracer } from './telemetry.ts';

export interface AppDeps {
  db: pg.Pool;
  environment: Environment;
  /** Directory of the built UI, served by this same process. */
  webDist?: string;
}

export function createApp(deps: AppDeps) {
  const app = new Hono();

  app.get('/api/health', (c) =>
    tracer().startActiveSpan('health', async (span) => {
      try {
        await deps.db.query('select 1');
        return c.json({ status: 'ok', environment: deps.environment });
      } finally {
        span.end();
      }
    }),
  );

  if (deps.webDist) {
    app.use('/*', serveStatic({ root: deps.webDist }));
    // Client-side routes fall back to the UI shell.
    app.get('/*', serveStatic({ root: deps.webDist, path: 'index.html' }));
  }

  return app;
}
