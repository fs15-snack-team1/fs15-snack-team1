import { GraphQLModule } from '@nestjs/graphql';
import { ApolloDriver, type ApolloDriverConfig } from '@nestjs/apollo';
import { Module } from '@nestjs/common';
import { HealthResolver } from './health.resolver.js';
import { AuthModule } from './common/auth/auth.module.js';
import type { Request, Response } from 'express';
import type { GqlContext } from './common/gql-context.js';
import { LoaderFactory } from './common/loaders/loader.factory.js';
import { LoadersModule } from './common/loaders/loaders.module.js';
import { DbModule } from './db/db.module.js';
import { UserModule } from './user/user.module.js';

@Module({
  imports: [
    AuthModule,
    DbModule,
    UserModule,
    LoadersModule,
    GraphQLModule.forRootAsync<ApolloDriverConfig>({
      driver: ApolloDriver,
      imports: [LoadersModule],
      inject: [LoaderFactory],
      useFactory: (factory: LoaderFactory) => ({
        autoSchemaFile: 'schema.gql',
        sortSchema: true,
        context: ({
          req,
          res,
        }: {
          req: Request;
          res: Response;
        }): GqlContext => ({ req, res, loaders: factory.create() }),
        formatError: (err) => {
          const code = err.extensions?.code as string | undefined;
          const known = code && code !== 'INTERNAL_SERVER_ERROR';
          if (!known) console.error(err);
          return {
            message: known ? err.message : '서버 오류가 발생했습니다.',
            extensions: {
              code: known ? code : 'INTERNAL_SERVER_ERROR',
              ...(err.extensions?.fieldErrors
                ? { fieldErrors: err.extensions.fieldErrors }
                : {}),
            },
          };
        },
      }),
    }),
  ],
  providers: [HealthResolver],
})
export class AppModule {}
