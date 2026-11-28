import pg from 'pg';
import { loadConfig } from '../config.ts';
import { migrate } from './migrate.ts';

const pool = new pg.Pool({ connectionString: loadConfig().databaseUrl });
const applied = await migrate(pool);
console.log(applied.length ? `Applied: ${applied.join(', ')}` : 'Nothing to apply.');
await pool.end();
