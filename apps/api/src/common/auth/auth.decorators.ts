import {
  SetMetadata,
  createParamDecorator,
  type ExecutionContext,
} from '@nestjs/common';
import { GqlExecutionContext } from '@nestjs/graphql';

export type AuthRule = 'public' | 'auth' | 'user' | 'admin';
export interface AuthUser {
  id: string;
  role: 'USER' | 'ADMIN';
}

export const AUTH_RULE = 'authRule';
export const Public = () => SetMetadata(AUTH_RULE, 'public');
export const RequireAuth = () => SetMetadata(AUTH_RULE, 'auth');
export const RequireUser = () => SetMetadata(AUTH_RULE, 'user');
export const RequireAdmin = () => SetMetadata(AUTH_RULE, 'admin');

export function getRequest(ctx: ExecutionContext) {
  return ctx.getType<string>() === 'graphql'
    ? GqlExecutionContext.create(ctx).getContext().req
    : ctx.switchToHttp().getRequest();
}

export const CurrentUser = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): AuthUser | undefined =>
    getRequest(ctx).user,
);
