import { Injectable } from '@nestjs/common';
import { GameUser, UserRepository } from './repositories/user.repository';

@Injectable()
export class UserService {
  constructor(private readonly users: UserRepository) {}

  create(userId: string): Promise<GameUser> {
    return this.users.create(userId);
  }
}
