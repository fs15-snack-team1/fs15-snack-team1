import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { env } from '../../env.js';
import * as schema from '../schema/index.js';
import { users } from '../schema/index.js';

if (env.NODE_ENV === 'production') {
  throw new Error('dev seed는 production에서 실행할 수 없습니다');
}

const pool = new Pool({ connectionString: env.DATABASE_URL });
const db = drizzle(pool, { schema });

try {
  await db
    .insert(users)
    .values([
      {
        id: '00000000-0000-4000-8000-000000000001',
        email: 'user@zest.dev',
        nickname: '테스트유저',
        role: 'USER',
      },
      {
        id: '00000000-0000-4000-8000-000000000002',
        email: 'admin@zest.dev',
        nickname: '테스트관리자',
        role: 'ADMIN',
      },
    ])
    .onConflictDoNothing();
  console.log('dev seed 완료');
} finally {
  await pool.end();
}
