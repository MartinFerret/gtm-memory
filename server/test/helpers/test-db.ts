import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { migrate } from '../../src/db/migrate.ts';

const adminUrl =
  process.env.TEST_DATABASE_ADMIN_URL ?? 'postgres://gtm:gtm@localhost:54329/postgres';

export interface TestDb {
  pool: pg.Pool;
  url: string;
  dispose(): Promise<void>;
}

/** A fresh, migrated database that only this test file uses. Dropped on dispose. */
export async function createTestDb(options: { migrate?: boolean } = {}): Promise<TestDb> {
  const name = `gtm_test_${randomUUID().replaceAll('-', '')}`;
  const admin = new pg.Client({ connectionString: adminUrl });
  await admin.connect();
  await admin.query(`create database ${name}`);
  await admin.end();

  const url = new URL(adminUrl);
  url.pathname = `/${name}`;
  const pool = new pg.Pool({ connectionString: url.toString() });
  if (options.migrate !== false) await migrate(pool);

  return {
    pool,
    url: url.toString(),
    async dispose() {
      await pool.end();
      const cleanup = new pg.Client({ connectionString: adminUrl });
      await cleanup.connect();
      await cleanup.query(`drop database if exists ${name} with (force)`);
      await cleanup.end();
    },
  };
}
