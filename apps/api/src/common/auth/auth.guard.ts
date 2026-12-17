import {
  Injectable,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { AppError, ErrorCode } from '../app-error.js';
import {
  AUTH_RULE,
  getRequest,
  type AuthRule,
  type AuthUser,
} from './auth.decorators.js';

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private reflector: Reflector,
    private jwt: JwtService,
  ) {}

  async canActivate(ctx: ExecutionContext) {
    const rule =
      this.reflector.getAllAndOverride<AuthRule>(AUTH_RULE, [
        ctx.getHandler(),
        ctx.getClass(),
      ]) ?? 'user';
    const req = getRequest(ctx);
    const token = req.headers.authorization?.match(/^Bearer (.+)$/)?.[1];

    if (token) {
      try {
        const p = await this.jwt.verifyAsync<{
          sub: string;
          role: AuthUser['role'];
        }>(token);
        req.user = { id: p.sub, role: p.role };
      } catch {
        if (rule !== 'public')
          throw new AppError(ErrorCode.UNAUTHENTICATED, '로그인이 필요합니다');
      }
    }
    if (rule === 'public') return true;

    const user: AuthUser | undefined = req.user;
    if (!user)
      throw new AppError(ErrorCode.UNAUTHENTICATED, '로그인이 필요합니다');
    if (rule === 'user' && user.role !== 'USER')
      throw new AppError(ErrorCode.FORBIDDEN, '권한이 없습니다');
    if (rule === 'admin' && user.role !== 'ADMIN')
      throw new AppError(ErrorCode.FORBIDDEN, '권한이 없습니다');
    return true;
  }
}
