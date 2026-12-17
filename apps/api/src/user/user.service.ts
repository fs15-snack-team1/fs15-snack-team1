import { Injectable } from '@nestjs/common';
import { AppError, ErrorCode } from '../common/app-error.js';
import { UserRepository } from './user.repository.js';

@Injectable()
export class UserService {
  constructor(private repo: UserRepository) {}

  async getMe(userId: string) {
    const user = await this.repo.findActiveById(userId);
    if (!user)
      throw new AppError(ErrorCode.NOT_FOUND, '사용자를 찾을 수 없습니다.');
    return user;
  }
}
