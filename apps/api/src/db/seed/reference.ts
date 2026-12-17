import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { env } from '../../env.js';
import * as schema from '../schema/index.js';

const pool = new Pool({ connectionString: env.DATABASE_URL });
const db = drizzle(pool, { schema });

type Seed = (
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
) => Promise<void>;

const seeds: Seed[] = [];

try {
  await db.transaction(async (tx) => {
    for (const seed of seeds) await seed(tx);
  });
  console.log(`reference seed 완료 (${seeds.length}건)`);
} finally {
  await pool.end();
}
