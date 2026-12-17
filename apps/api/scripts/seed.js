import pg from 'pg';

process.loadEnvFile();
const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();

await client.query(`
  INSERT INTO users (id, email, nickname, role) VALUES
    ('00000000-0000-4000-8000-000000000001', 'user@zest.dev', '테스트유저', 'USER'),
    ('00000000-0000-4000-8000-000000000002', 'admin@zest.dev', '테스트관리자', 'ADMIN')
  ON CONFLICT (id) DO NOTHING;
`);

console.log('seed 완료');
await client.end();
