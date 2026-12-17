import { Query, Resolver } from '@nestjs/graphql';
import {
  CurrentUser,
  RequireAuth,
  type AuthUser,
} from '../common/auth/auth.decorators.js';
import { User } from './user.model.js';
import { UserService } from './user.service.js';

@Resolver(() => User)
export class UserResolver {
  constructor(private service: UserService) {}

  @RequireAuth()
  @Query(() => User)
  me(@CurrentUser() user: AuthUser) {
    return this.service.getMe(user.id);
  }
}
