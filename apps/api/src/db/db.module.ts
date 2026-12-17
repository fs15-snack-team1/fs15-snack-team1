import { Global, Module } from '@nestjs/common';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema/index.js';
import { env } from '../env.js';

export const DB = Symbol('DB');
export type Db = NodePgDatabase<typeof schema>;

@Global()
@Module({
  providers: [
    {
      provide: DB,
      useFactory: (): Db =>
        drizzle(new Pool({ connectionString: env.DATABASE_URL }), { schema }),
    },
  ],
  exports: [DB],
})
export class DbModule {}
