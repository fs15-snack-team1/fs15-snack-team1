import { Args, Query, Resolver } from '@nestjs/graphql';
import { JwtService } from '@nestjs/jwt';
import {
  Public,
  RequireAdmin,
  RequireAuth,
  CurrentUser,
  type AuthUser,
} from './common/auth/auth.decorators.js';

@Resolver()
export class HealthResolver {
  constructor(private jwt: JwtService) {}

  @Public()
  @Query(() => String)
  health() {
    return 'ok';
  }

  @Public()
  @Query(() => String)
  devToken(@Args('role') role: string) {
    return this.jwt.sign({ sub: 'test-user-id', role });
  }

  @RequireAuth()
  @Query(() => String)
  whoami(@CurrentUser() user: AuthUser) {
    return `${user.id} / ${user.role}`;
  }

  @RequireAdmin()
  @Query(() => String)
  adminOnly() {
    return 'admin ok';
  }
}
