import { Module } from '@nestjs/common';
import { UserRepository } from './user.repository.js';
import { UserResolver } from './user.resolver.js';
import { UserService } from './user.service.js';

@Module({
  providers: [UserResolver, UserService, UserRepository],
  exports: [UserRepository],
})
export class UserModule {}
