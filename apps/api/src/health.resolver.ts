import { Args, Query, Resolver } from '@nestjs/graphql';
import { JwtService } from '@nestjs/jwt';
import {
  Public,
  RequireAdmin,
  RequireAuth,
  CurrentUser,
  type AuthUser,
} from './common/auth/auth.decorators.js';
import { AppError, ErrorCode } from './common/app-error.js';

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
  devToken(@Args('userId') userId:string, @Args('role') role: string) {
      if (process.env.NODE_ENV === 'production') throw new AppError(ErrorCode.NOT_FOUND, 'Not found');
    return this.jwt.sign({ sub: userId, role });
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
