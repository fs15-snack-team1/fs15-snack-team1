import { Global, Module } from '@nestjs/common';
import { UserModule } from '../../user/user.module.js';
import { LoaderFactory } from './loader.factory.js';

@Global()
@Module({
  imports: [UserModule],
  providers: [LoaderFactory],
  exports: [LoaderFactory],
})
export class LoadersModule {}
