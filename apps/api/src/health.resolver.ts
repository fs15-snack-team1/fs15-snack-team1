import { Query, Resolver } from '@nestjs/graphql';
import { Public } from './common/auth/auth.decorators.js';

@Resolver()
export class HealthResolver {
  @Public()
  @Query(() => String)
  health() {
    return 'ok';
  }
}