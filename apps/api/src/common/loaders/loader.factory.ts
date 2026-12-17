import { Injectable } from '@nestjs/common';
import DataLoader from 'dataloader';
import {
  UserRepository,
  type UserRow,
} from '../../user/user.repository.js';

@Injectable()
export class LoaderFactory {
  constructor(private users: UserRepository) {}

  create() {
    return {
      userById: new DataLoader<string, UserRow | null>(async (ids) => {
        const rows = await this.users.findActiveByIds(ids);
        const map = new Map(rows.map((r) => [r.id, r]));
        return ids.map((id) => map.get(id) ?? null);
      }),
    };
  }
}

export type Loaders = ReturnType<LoaderFactory['create']>;
