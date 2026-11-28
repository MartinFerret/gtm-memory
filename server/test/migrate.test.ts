import { afterAll, beforeAll, expect, test } from 'vitest';
import { migrate } from '../src/db/migrate.ts';
import { createTestDb, type TestDb } from './helpers/test-db.ts';

let db: TestDb;
beforeAll(async () => {
  db = await createTestDb({ migrate: false });
});
afterAll(() => db.dispose());

test('migrations apply once, in order, and a second run changes nothing', async () => {
  const first = await migrate(db.pool);
  expect(first.length).toBeGreaterThan(0);
  expect(first).toEqual([...first].sort());

  const second = await migrate(db.pool);
  expect(second).toEqual([]);

  const { rows } = await db.pool.query('select name from schema_migration order by name');
  expect(rows.map((r) => r.name)).toEqual(first);
});
