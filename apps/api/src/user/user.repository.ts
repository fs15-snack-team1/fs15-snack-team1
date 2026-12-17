import { Inject, Injectable } from '@nestjs/common';
import { and, eq, inArray, isNull } from 'drizzle-orm';
import { DB, type Db } from '../db/db.module.js';
import { users } from '../db/schema/index.js';

export type UserRow = typeof users.$inferSelect;

@Injectable()
export class UserRepository {
  constructor(@Inject(DB) private db: Db) {}

  async findActiveById(id: string) {
    const [row] = await this.db
      .select()
      .from(users)
      .where(and(eq(users.id, id), isNull(users.deletedAt)));
    return row;
  }

  findActiveByIds(ids: readonly string[]): Promise<UserRow[]> {
    return this.db
      .select()
      .from(users)
      .where(and(inArray(users.id, [...ids]), isNull(users.deletedAt)));
  }
}
