import { existsSync } from 'node:fs';
import { z } from 'zod';

if (existsSync('.env')) process.loadEnvFile();

const schema = z.object({
  NODE_ENV: z
    .enum(['development', 'production', 'test'])
    .default('development'),
  PORT: z.coerce.number().default(4000),
  DATABASE_URL: z.url(),
  WEB_URL: z.url(),
  JWT_ACCESS_SECRET: z.string().min(32),
});

export const env = schema.parse(process.env);
