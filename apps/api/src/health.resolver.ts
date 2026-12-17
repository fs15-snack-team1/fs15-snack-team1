import { Args, Query, Resolver } from '@nestjs/graphql';
import { JwtService } from '@nestjs/jwt';
import { Public } from './common/auth/auth.decorators.js';
import { AppError, ErrorCode } from './common/app-error.js';
import { env } from './env.js';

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
  devToken(@Args('userId') userId: string, @Args('role') role: string) {
    if (env.NODE_ENV === 'production')
      throw new AppError(ErrorCode.NOT_FOUND, 'Not found');
    return this.jwt.sign({ sub: userId, role });
  }
}
