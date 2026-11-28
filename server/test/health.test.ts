import { trace } from '@opentelemetry/api';
import { InMemorySpanExporter, SimpleSpanProcessor, TracerProvider } from '@opentelemetry/sdk-trace';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { createApp } from '../src/app.ts';
import { systemClock } from '../src/ports/clock.ts';
import { fakeCrm } from '../src/ports/crm.ts';
import { createTestDb, type TestDb } from './helpers/test-db.ts';

let db: TestDb;
const exporter = new InMemorySpanExporter();

beforeAll(async () => {
  db = await createTestDb();
  trace.setGlobalTracerProvider(
    new TracerProvider({ spanProcessors: [new SimpleSpanProcessor({ exporter })] }),
  );
});
afterAll(() => db.dispose());

test('health answers with the environment and produces one span', async () => {
  const app = createApp({ db: db.pool, environment: 'demo', crm: fakeCrm(), crmMode: 'simulated', clock: systemClock });

  const response = await app.request('/api/health');

  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ status: 'ok', environment: 'demo', crm: 'simulated' });
  const spans = exporter.getFinishedSpans();
  expect(spans.map((s) => s.name)).toEqual(['health']);
});
