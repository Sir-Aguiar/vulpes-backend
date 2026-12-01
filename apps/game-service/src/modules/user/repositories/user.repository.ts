export type GameUser = {
  userId: string;
  xp: number;
  level: number;
};

export abstract class UserRepository {
  abstract create(userId: string): Promise<GameUser>;
}
