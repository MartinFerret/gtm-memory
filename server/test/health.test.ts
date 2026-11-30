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
  expect(await response.json()).toEqual({ status: 'ok', environment: 'demo', crm: 'simulated', confirmWrites: false });
  const spans = exporter.getFinishedSpans();
  expect(spans.map((s) => s.name)).toEqual(['health']);
});

test('only writes to the real CRM ask for a second confirmation: the server decides, from its environment and its CRM', async () => {
  const confirmWrites = async (environment: 'demo' | 'real', crmMode: 'simulated' | 'hubspot') => {
    const app = createApp({ db: db.pool, environment, crm: fakeCrm(), crmMode, clock: systemClock });
    return ((await (await app.request('/api/health')).json()) as { confirmWrites: boolean }).confirmWrites;
  };
  expect(await confirmWrites('real', 'hubspot')).toBe(true);
  expect(await confirmWrites('demo', 'hubspot')).toBe(false);
  expect(await confirmWrites('demo', 'simulated')).toBe(false);
});
